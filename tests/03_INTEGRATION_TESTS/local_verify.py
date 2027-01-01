#!/usr/bin/env python3
"""Verify the web-app local pilot: stack, migrations, assistant proxy.

Runs every step and reports PASS/FAIL per step, so pasting the output back
is the bug report. Stdlib only. Reads secrets only to use them; prints none.

  python3 tests/03_INTEGRATION_TESTS/local_verify.py          cheap checks (no LLM spend)
  python3 tests/03_INTEGRATION_TESTS/local_verify.py --live   plus real cloud + ollama chats
  python3 tests/03_INTEGRATION_TESTS/local_verify.py --ui     keep synthetic files for browser checks
"""
import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import time
import urllib.request
import urllib.error
import uuid

WEBAPP = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# aiyo-database holds the migrations and the config of the local stack.
DATABASE = os.environ.get("AIYO_DATABASE_DIR") or os.path.join(os.path.dirname(WEBAPP), "aiyo-database")
MIGRATIONS = os.path.join(DATABASE, "supabase", "migrations")
DB_CONTAINER = "supabase_db_aiyo-engine"  # project_id in aiyo-database/supabase/config.jsonc
PROJECT_ENV = os.path.join(os.path.dirname(WEBAPP), "env")
SERVE_PORT = 54329  # Kong owns 54321; the served function gets its own port
FAILED = []


def log(step, ok, detail=""):
    print(f"[{'PASS' if ok else 'FAIL'}] {step}" + (f" — {detail}" if detail else ""), flush=True)
    if not ok:
        FAILED.append(step)


def run(argv, cwd=None, timeout=120, stdin=None):
    try:
        done = subprocess.run(argv, cwd=cwd, timeout=timeout, input=stdin,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    except FileNotFoundError:
        return None, f"not found: {argv[0]}"
    except subprocess.TimeoutExpired:
        return None, f"timed out after {timeout}s: {' '.join(argv)}"
    out = done.stdout.decode("utf-8", "replace")
    if done.returncode != 0:
        tail = "\n".join(out.strip().splitlines()[-8:])
        return None, f"exit {done.returncode}: {' '.join(argv)}\n{tail}"
    return out.strip(), ""


def http(method, url, body=None, headers=None, timeout=20):
    data = body if body is None or isinstance(body, bytes) else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as e:
        try:
            return e.code, e.read(2000)
        except Exception:
            return e.code, b""
    except Exception as e:
        return None, f"{type(e).__name__}: {e}".encode()


def load_project_env():
    values = {}
    try:
        with open(PROJECT_ENV, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    values[k.strip()] = v.strip().strip("'\"")
    except OSError:
        pass
    return values


def find_supabase():
    out, err = run(["supabase", "--version"], cwd=DATABASE, timeout=30)
    if out is not None:
        return ["supabase"], out.splitlines()[0][:60]
    if shutil.which("npx") is None:
        return None, f"supabase broken ({err.splitlines()[0][:100]}) and npx missing"
    out, err = run(["npx", "--yes", "supabase@3.8.0", "--version"], cwd=DATABASE, timeout=180)
    if out is not None:
        return ["npx", "--yes", "supabase@3.8.0"], "npx fallback: " + out.splitlines()[0][:60]
    return None, f"supabase broken and npx fallback failed ({err.splitlines()[0][:100]})"


def stack_status(sb):
    out, _ = run(sb + ["status", "-o", "json"], cwd=DATABASE, timeout=60)
    if out is None:
        return None
    try:
        return json.loads(out[out.index("{"):])
    except ValueError:
        return None


def db_container():
    out, _ = run(["docker", "ps", "--format", "{{.Names}}"], timeout=30)
    if out is None:
        return None
    for name in out.splitlines():
        if name == DB_CONTAINER:
            return name.strip()
    return None


def psql(container, sql):
    argv = ["docker", "exec", "-i", container, "psql", "-U", "postgres",
           "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tAX"]
    return run(argv + ["-c", sql], timeout=60)


def pick_ollama_model():
    code, body = http("GET", "http://127.0.0.1:11434/api/tags", timeout=5)
    if code != 200:
        return None, []
    try:
        tags = [m.get("name", "") for m in json.loads(body).get("models", [])]
    except ValueError:
        return None, []
    for name in tags:
        if name == "llama3.1" or name.startswith("llama3.1:"):
            return "llama3.1", tags
    return (tags[0] if tags else None), tags


def chat_once(base, token, message, model, timeout):
    """POST one chat turn; return (text, done, thread_id, error)."""
    req = urllib.request.Request(base, data=json.dumps(
        {"message": message, "model": model}).encode(), method="POST",
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token})
    try:
        res = urllib.request.urlopen(req, timeout=timeout)
        raw = res.read().decode("utf-8", "replace")
    except Exception as e:
        return "", False, "", f"{type(e).__name__}: {str(e)[:150]}"
    text, done, tid = "", False, ""
    for chunk in raw.split("\n\n"):
        for line in chunk.splitlines():
            if not line.startswith("data:"):
                continue
            try:
                payload = json.loads(line[5:].strip())
            except ValueError:
                continue
            if payload.get("delta"):
                text += payload["delta"]
            if payload.get("done"):
                done = True
                tid = payload.get("thread_id", "")
            if payload.get("error"):
                return text, False, "", str(payload["error"])[:200]
    if not done:
        return text, False, "", "no done event; tail: " + raw[-200:]
    return text, done, tid, ""


def write_function_env(status, secrets, ollama_model="llama3.1", live=False):
    """Secrets for `functions serve`. Inside its container, the host Mac is
    host.docker.internal, so loopback URLs are rewritten for that hop."""
    api = status.get("API_URL", "http://127.0.0.1:54321")
    host_api = api.replace("127.0.0.1", "host.docker.internal").replace("localhost", "host.docker.internal")
    lines = [
        f"SUPABASE_URL={host_api}",
        f"SUPABASE_ANON_KEY={status.get('ANON_KEY', '')}",
        f"SUPABASE_SERVICE_ROLE_KEY={status.get('SERVICE_ROLE_KEY', '')}",
        f"LLM_OPENAI_API_KEY={secrets.get('OPENAI_API_KEY', '')}",
        f"LLM_OLLAMA_MODEL={ollama_model}",
        "LLM_OLLAMA_BASE_URL=http://host.docker.internal:11434/v1",
    ]
    target = os.path.join(WEBAPP, "supabase", ".env.local")
    with open(target, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    # Only --live calls a cloud model, so only --live needs its key.
    needed = ("SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY") + (("LLM_OPENAI_API_KEY",) if live else ())
    missing = [k for k in needed
               if not dict(l.split("=", 1) for l in lines).get(k)]
    return target, missing


STAGED = []


def stage_function():
    """Only stage in unoccupied paths in the project that owns the local stack."""
    for name in ("chat", "delete-input"):
        target = os.path.join(DATABASE, "supabase", "functions", name)
        if os.path.lexists(target):
            raise FileExistsError("Function staging target already exists")
        shutil.copytree(os.path.join(WEBAPP, "supabase", "functions", name), target)
        STAGED.append(target)


def unstage_function():
    while STAGED:
        shutil.rmtree(STAGED.pop())


def start_serve(sb, env_path):
    """Build argv from the CLI's own help (flag sets differ by version)."""
    stage_function()
    out, _ = run(sb + ["functions", "serve", "--help"], cwd=DATABASE, timeout=120)
    help_text = out or ""
    argv = sb + ["functions", "serve", "--env-file", env_path,
                "--workdir", DATABASE]
    port = None
    if "--port" in help_text:
        argv += ["--port", str(SERVE_PORT)]
        port = SERVE_PORT
    if "--no-verify-jwt" in help_text:
        argv.append("--no-verify-jwt")
    proc = subprocess.Popen(argv, cwd=DATABASE, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT)
    return proc, argv, port


def main(live):
    print("webapp:", WEBAPP, flush=True)
    log("aiyo-database checkout", os.path.isdir(MIGRATIONS), DATABASE)
    if not os.path.isdir(MIGRATIONS):
        return 1
    out, err = run(["docker", "info"], timeout=30)
    log("docker running", out is not None, "" if out else err.splitlines()[0][:150])
    if out is None:
        return 1
    sb, detail = find_supabase()
    log("supabase CLI", sb is not None, detail if sb else detail)
    if sb is None:
        return 1

    status = stack_status(sb)
    if status is None:
        print("stack is down, starting (first run can take minutes) ...", flush=True)
        out, err = run(sb + ["start"], cwd=DATABASE, timeout=900)
        log("supabase start", out is not None, "" if out else err[-300:])
        status = stack_status(sb) if out else None
    log("stack status readable", status is not None)
    if status is None:
        return 1
    api = status.get("API_URL", "http://127.0.0.1:54321")

    container = db_container()
    log("db container found", container is not None, container or "")
    if container is None:
        return 1
    checks = {
        "create_study uses plain service names": (
            "SELECT COUNT(*) FROM pg_proc WHERE proname='create_study'"
            " AND pg_get_functiondef(oid) LIKE '%Site_Information_Service%'"
            " AND pg_get_functiondef(oid) NOT LIKE '%PROP-00%'", "1"),
        "create_study takes offers": (
            "SELECT pronargs FROM pg_proc WHERE proname='create_study'", "5"),
        "service_catalog table": ("SELECT to_regclass('public.service_catalog') IS NOT NULL", "t"),
        "submit_intake uses plain service names": (
            "SELECT COUNT(*) FROM pg_proc WHERE proname='submit_intake'"
            " AND pg_get_functiondef(oid) LIKE '%Site_Information_Service%'"
            " AND pg_get_functiondef(oid) NOT LIKE '%PROP-00%'", "1"),
        "uploaded_assets.path column": (
            "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public'"
            " AND table_name='uploaded_assets' AND column_name='path'", "1"),
        "register_input has path arg": (
            "SELECT pronargs FROM pg_proc WHERE proname='register_input'", "4"),
        "threads/messages/memory tables": (
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'"
            " AND table_name IN ('threads','messages','memory')", "3"),
        "delete_input function": (
            "SELECT COUNT(*) FROM pg_proc WHERE proname='delete_input'", "1"),
        "thread activity trigger": (
            "SELECT COUNT(*) FROM pg_trigger WHERE tgname='touch_thread_on_message'", "1"),
    }
    for label, (sql, want) in checks.items():
        out, err = psql(container, sql=sql)
        log("db: " + label, out == want, f"got {out!r}" if out != want else "")

    if FAILED:
        # Never replay migrations here: an old create_study would come back beside the new one.
        print("The database is behind aiyo-database. There, run: npx --yes supabase@3.8.0 migration up", flush=True)
        return 1
    out, err = psql(container, sql="SELECT COUNT(*) FROM public.service_catalog WHERE country_code='AU' AND is_active")
    log("db: service_catalog has Australian prices", (out or "0") != "0", err[-300:])
    if FAILED:
        print("migration up adds no prices. Run supabase/seeds/countries/au/service_catalog.sql of aiyo-database on"
              " this database. It is safe to repeat. Do not use db reset: it deletes local data.", flush=True)
        return 1
    verify_services(container)

    ollama_model, ollama_tags = pick_ollama_model()
    print("ollama tags:", ollama_tags or "daemon unreachable", flush=True)
    env_path, missing = write_function_env(status, load_project_env(), ollama_model or "llama3.1", live)
    log("function env file", not missing, ("missing " + ",".join(missing)) if missing else env_path)
    if missing:
        return 1
    try:
        serve, argv, port = start_serve(sb, env_path)
    except OSError:
        unstage_function()
        log("stage functions", False, "check for existing engine functions or a missing CLI")
        return 1
    print("serve argv:", " ".join(argv), flush=True)
    candidates = [f"http://127.0.0.1:{port}/functions/v1/chat"] if port else []
    candidates.append("http://127.0.0.1:54321/functions/v1/chat")
    print(f"probing {', '.join(candidates)} (up to 300s, first run pulls an image) ...", flush=True)
    base, ready = None, None
    try:
        for i in range(150):
            time.sleep(2)
            for url in candidates:
                code, body = http("GET", url, timeout=5)
                if code == 200 and b"models" in body:
                    base, ready = url, body
                    break
            if base or serve.poll() is not None:
                break
            if (i + 1) % 5 == 0:
                print(f"  ... still waiting ({(i + 1) * 2}s)", flush=True)
        log("function serves GET /models", ready is not None, base or "")
        if ready is None:
            serve.terminate()
            try:
                serve.wait(timeout=20)
            except subprocess.TimeoutExpired:
                serve.kill()
            return 1
        try:
            listed = json.loads(ready)
            ids = [m["id"] for m in listed.get("models", [])]
        except ValueError:
            ids = []
        log("model catalog", ids == ["gpt-4o-mini", "claude-sonnet", "gemini-flash", "ollama"],
            f"got {ids}")
        code, _ = http("POST", base, body={"message": "hi"}, timeout=10)
        log("POST without token is 401", code == 401, f"got {code}")
        verify_delete(api, status, base.rsplit("/", 1)[0] + "/delete-input")
        verify_history(api, status, base)
        verify_offers(api, status)
        if live:
            live_chat(api, status.get("SERVICE_ROLE_KEY", ""), base, container, ollama_model)
    finally:
        serve.terminate()
        try:
            serve.wait(timeout=15)
        except subprocess.TimeoutExpired:
            serve.kill()
        unstage_function()
    print("RESULT:", "FAIL — " + ",".join(FAILED) if FAILED else "ALL PASS", flush=True)
    return 1 if FAILED else 0


# As in aiyo-database/scripts/export_price_list.py --with-service-ids.
SERVICE_FIELDS = ("service_code", "stage", "name_en", "description_en", "currency", "tax_rate", "price_inc_tax",
                  "is_starting_price", "billing_unit", "addon_fees_json", "usage_limits_json",
                  "deliverable_formats", "workspace_service")


def verify_services(container):
    """src/services.json holds what service_catalog lets a visitor read. Changes nothing: always rolls back."""
    with open(os.path.join(WEBAPP, "src", "services.json"), encoding="utf-8") as f:
        ours = json.load(f)
    script = ["BEGIN;"]
    try:
        # The seed updates existing rows, so an old local database is compared with the current prices too.
        with open(os.path.join(DATABASE, "supabase", "seeds", "countries", ours["country"].lower(),
                               "service_catalog.sql"), encoding="utf-8") as f:
            script.append(f.read())
    except OSError as error:
        log("services.json matches service_catalog", False, type(error).__name__)
        return
    script.append("SET LOCAL ROLE anon; SELECT row_to_json(p) FROM (SELECT " + ",".join(SERVICE_FIELDS)
                  + " FROM public.service_catalog WHERE country_code='" + ours["country"]
                  + "' ORDER BY sort_order) p; ROLLBACK;")
    out, err = run(["docker", "exec", "-i", container, "psql", "-U", "postgres", "-d", "postgres",
                    "-v", "ON_ERROR_STOP=1", "-qtAX", "-f", "-"], stdin="\n".join(script).encode())
    rows = [json.loads(line) for line in (out or "").splitlines() if line.startswith("{")]
    log("services.json matches service_catalog", rows == ours["services"],
        err[-300:] if out is None else f"{len(rows)} in the database, {len(ours['services'])} here")


class CheckFailed(Exception):
    pass


def verify_delete(api, status, endpoint):
    """Use isolated local fixtures even when the engine's intake catalog changes."""
    if api.rstrip("/") not in ("http://127.0.0.1:54321", "http://localhost:54321"):
        log("local-only delete tests", False)
        return
    api = api.rstrip("/")
    rest = api + "/rest/v1/"
    auth = api + "/auth/v1/"
    bucket = api + "/storage/v1/object/case-inputs"
    key = status["SERVICE_ROLE_KEY"]
    admin = {"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}
    users, projects, paths = [], [], set()

    def request(label, method, url, headers, body=None, expect=(200, 201, 204)):
        code, raw = http(method, url, body, headers)
        if code not in expect:
            log(label, False, f"HTTP {code}")
            raise CheckFailed
        return json.loads(raw) if raw else None

    def account():
        credentials = {"email": f"files-{uuid.uuid4().hex[:12]}@example.com",
                       "password": "verify-pass-123"}
        row = request("create file tester", "POST", auth + "admin/users", admin,
                      {**credentials, "email_confirm": True})
        users.append(row["id"])
        login = request("sign in file tester", "POST", auth + "token?grant_type=password",
                        admin, credentials)
        return {"apikey": status["ANON_KEY"], "Content-Type": "application/json",
                "Authorization": "Bearer " + login["access_token"]}, credentials["email"]

    def project(name):
        pid = str(uuid.uuid4())
        request("create synthetic project", "POST", rest + "projects", admin,
                {"project_id": pid, "project_code": pid, "owner_id": users[0],
                 "address": name, "jurisdiction": "unverified", "purpose": "Synthetic study",
                 "intake_payload": {"services": ["Site_Information_Service"]}})
        projects.append(pid)
        return pid

    def assets(pid, digest):
        return request("inspect file record", "GET",
                       rest + f"uploaded_assets?project_id=eq.{pid}&sha256=eq.{digest}", admin)

    def path_for(pid, digest):
        return f"projects/{pid}/inputs/{digest}"

    def upload(pid, folder):
        content = f"%PDF-1.4\n% synthetic {folder}\n%%EOF\n".encode()
        digest = hashlib.sha256(content).hexdigest()
        path = path_for(pid, digest)
        paths.add(path)
        request("upload synthetic file", "POST", bucket + "/" + path,
                {**owner, "Content-Type": "application/pdf"}, content)
        request("register synthetic file", "POST", rest + "rpc/register_input", owner,
                {"pid": pid, "filename": "plan.pdf", "digest": digest, "path": folder + "/plan.pdf"})
        rows = assets(pid, digest)
        if len(rows) != 1:
            log("registered asset count", False)
            raise CheckFailed
        return {"p_pid": pid, "p_digest": digest, "p_asset_id": rows[0]["asset_id"]}

    def stored(file):
        pid, digest = file["p_pid"], file["p_digest"]
        code, _ = http("GET", bucket + "/" + path_for(pid, digest), headers=admin)
        return bool(assets(pid, digest)), code

    def remove(file, who, expected=200):
        result = request("delete endpoint", "POST", endpoint, who, file, (expected,))
        return result.get("deleted") is True

    try:
        owner, email = account()
        other, _ = account()
        draft = project("Draft · Sample Street")
        locked = project("Submitted · Sample Street")
        first = upload(draft, "Survey")
        second = upload(draft, "Drawings")
        submitted = upload(locked, "Survey")
        submit = {"intake_payload": {"services": ["Site_Information_Service"], "submitted": True}}
        request("prepare submitted fixture", "PATCH", rest + "projects?project_id=eq." + locked, admin, submit)
        log("synthetic case files uploaded", all(stored(f) == (True, 200) for f in (first, second, submitted)))
        code, _ = http("POST", endpoint, first, {"Content-Type": "application/json"})
        log("delete requires login", code == 401, f"HTTP {code}")
        log("invalid digest rejected", not remove({**first, "p_digest": "../file"}, owner, 400))
        log("other account denied", not remove(first, other, 409) and stored(first) == (True, 200))
        log("submitted project locked", not remove(submitted, owner, 409) and stored(submitted) == (True, 200))
        log("draft file deleted", remove(first, owner))
        row, code = stored(first)
        log("record and object gone", not row and code in (400, 404), f"object HTTP {code}")
        log("other path with same filename unchanged", stored(second) == (True, 200))
        log("repeat delete refused", not remove(first, owner, 409))
        replacement = upload(draft, "Survey")
        log("re-upload and stale dialog protection",
            not remove(first, owner, 409) and stored(replacement) == (True, 200))

        target = path_for(draft, second["p_digest"])
        request("unreserved Storage delete", "DELETE", bucket, owner, {"prefixes": [target]}, (200, 400, 403, 404))
        log("direct Storage deletion denied", stored(second) == (True, 200))
        reserved = request("reserve delete", "POST", rest + "rpc/prepare_input_delete", owner, second)
        args = {"p_pid": draft, "p_digest": second["p_digest"]}
        early = request("early finalize", "POST", rest + "rpc/delete_input", owner, args)
        log("RPC waits for Storage", reserved is True and early is False and stored(second) == (True, 200))
        code, raw = http("PATCH", rest + "projects?project_id=eq." + draft, submit, admin)
        log("submission blocked during delete",
            code == 400 and b"Finish deleting case files" in raw, f"HTTP {code}")
        request("simulate interrupted delete", "DELETE", bucket, owner, {"prefixes": [target]})
        row, code = stored(second)
        log("interruption leaves retryable record", row and code in (400, 404))
        code, _ = http("POST", bucket + "/" + target, b"%PDF-1.4\n% synthetic Drawings\n%%EOF\n",
                       {**owner, "Content-Type": "application/pdf"})
        log("re-upload blocked until retry", code in (400, 403), f"HTTP {code}")
        log("retry completes deletion", remove(second, owner) and not stored(second)[0])
        if "--ui" not in sys.argv[1:]:
            code, _ = http("PATCH", rest + "projects?project_id=eq." + draft, submit, admin)
            log("submission unlocked after retry", code == 204, f"HTTP {code}")
            log("newly submitted file locked", not remove(replacement, owner, 409)
                and stored(replacement) == (True, 200))
        if "--ui" in sys.argv[1:] and not FAILED:
            upload(draft, "Drawings")
            with subprocess.Popen(["npm", "run", "dev", "--", "--port", "5197"], cwd=WEBAPP,
                                  env={**os.environ, "VITE_LOCAL_PUBLISHABLE_KEY": status["ANON_KEY"],
                                       "VITE_SUPABASE_URL": ""},
                                  start_new_session=True, stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL) as vite:
                try:
                    for _ in range(30):
                        time.sleep(0.25)
                        if vite.poll() is not None:
                            break
                        if http("GET", "http://127.0.0.1:5197/", timeout=2)[0] == 200:
                            log("Vite started", True, "http://127.0.0.1:5197/ — " + email)
                            input("Use synthetic files only. Press Enter to remove test projects and files. ")
                            break
                    else:
                        log("Vite started", False)
                    if vite.poll() is not None:
                        log("Vite running", False)
                finally:
                    if vite.poll() is None:
                        os.killpg(vite.pid, signal.SIGTERM)
    except CheckFailed:
        pass
    finally:
        clean = True
        if "--ui" in sys.argv[1:]:
            for pid in projects:
                code, raw = http("POST", api + "/storage/v1/object/list/case-inputs",
                                 {"prefix": f"projects/{pid}/inputs/", "limit": 1000}, admin)
                clean &= code == 200
                if code == 200:
                    for item in json.loads(raw):
                        name = item["name"]
                        if len(name) == 64 and all(c in "0123456789abcdef" for c in name):
                            paths.add(path_for(pid, name))
        if paths:
            code, _ = http("DELETE", bucket, {"prefixes": sorted(paths)}, admin)
            clean &= code == 200
        for pid in projects:
            code, _ = http("DELETE", rest + "projects?project_id=eq." + pid + "&owner_id=eq." + users[0],
                           headers=admin)
            clean &= code == 204
        for uid in users:
            code, _ = http("DELETE", auth + "admin/users/" + uid, headers=admin)
            clean &= code == 200
        log("synthetic file fixtures cleaned up", clean)


def verify_history(api, status, chat):
    """Thread history: activity ordering, reload, per-user isolation."""
    if api.rstrip("/") not in ("http://127.0.0.1:54321", "http://localhost:54321"):
        log("local-only history tests", False)
        return
    api = api.rstrip("/")
    rest = api + "/rest/v1/"
    auth = api + "/auth/v1/"
    key = status["SERVICE_ROLE_KEY"]
    admin = {"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}
    users = []
    try:
        tokens = []
        for _ in range(2):
            credentials = {"email": f"history-{uuid.uuid4().hex[:12]}@example.com",
                           "password": "verify-pass-123"}
            code, raw = http("POST", auth + "admin/users",
                             {**credentials, "email_confirm": True}, admin)
            if code not in (200, 201):
                log("create history tester", False, f"HTTP {code}")
                raise CheckFailed
            users.append(json.loads(raw)["id"])
            code, raw = http("POST", auth + "token?grant_type=password", credentials, admin)
            if code != 200:
                log("sign in history tester", False, f"HTTP {code}")
                raise CheckFailed
            tokens.append({"apikey": status["ANON_KEY"], "Content-Type": "application/json",
                           "Authorization": "Bearer " + json.loads(raw)["access_token"]})
        owner, other = tokens
        own = dict(owner, Prefer="return=representation")

        def post(label, url, headers, body, expect=(200, 201)):
            code, raw = http("POST", url, body, headers)
            if code not in expect:
                log(label, False, f"HTTP {code}")
                raise CheckFailed
            return json.loads(raw) if raw else None

        first = post("create first thread", rest + "threads", own,
                     {"user_id": users[0], "title": "first"})[0]["id"]
        second = post("create second thread", rest + "threads", own,
                      {"user_id": users[0], "title": "second"})[0]["id"]
        post("message in first", rest + "messages", own,
             {"thread_id": first, "role": "user", "content": "hello"})
        post("message in second", rest + "messages", own,
             {"thread_id": second, "role": "user", "content": "hi"})
        post("later message in first", rest + "messages", own,
             {"thread_id": first, "role": "assistant", "content": "welcome"})
        code, raw = http("GET", rest + "threads?select=id&order=updated_at.desc", headers=owner)
        rows = json.loads(raw) if code == 200 else []
        log("history orders by activity",
            code == 200 and [r["id"] for r in rows[:2]] == [first, second], f"HTTP {code}")
        code, raw = http("GET", rest + f"messages?thread_id=eq.{first}&select=role,content&order=created_at",
                         headers=owner)
        rows = json.loads(raw) if code == 200 else []
        log("thread messages reload",
            code == 200 and [(r["role"], r["content"]) for r in rows]
            == [("user", "hello"), ("assistant", "welcome")], f"HTTP {code}")
        code, raw = http("GET", rest + "threads?select=id", headers=other)
        code2, raw2 = http("GET", rest + f"messages?thread_id=eq.{first}&select=id", headers=other)
        log("history is per-user", (code, raw, code2, raw2) == (200, b"[]", 200, b"[]"),
            f"HTTP {code}/{code2}")
        # "ollama" needs no key and the owner check answers before any model is called.
        code, _ = http("POST", chat, {"message": "hi", "model": "ollama", "thread_id": first}, other)
        log("chat refuses another user's thread", code == 404, f"HTTP {code}")
        code, raw = http("GET", rest + f"messages?thread_id=eq.{first}&select=id", headers=owner)
        log("refused chat writes nothing", code == 200 and len(json.loads(raw)) == 2, f"HTTP {code}")
    except CheckFailed:
        pass
    finally:
        clean = True
        for uid in users:
            code, _ = http("DELETE", auth + "admin/users/" + uid, headers=admin)
            clean &= code == 200
        log("history fixtures cleaned up", clean)


def verify_offers(api, status):
    """A study keeps the chosen offers, two of which share one workspace service."""
    if api.rstrip("/") not in ("http://127.0.0.1:54321", "http://localhost:54321"):
        log("local-only offer tests", False)
        return
    api = api.rstrip("/")
    key = status["SERVICE_ROLE_KEY"]
    admin = {"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}
    credentials = {"email": f"offers-{uuid.uuid4().hex[:12]}@example.com", "password": "verify-pass-123"}
    code, raw = http("POST", api + "/auth/v1/admin/users", {**credentials, "email_confirm": True}, admin)
    if code not in (200, 201):
        log("create offers tester", False, f"HTTP {code}")
        return
    uid = json.loads(raw)["id"]
    try:
        code, raw = http("POST", api + "/auth/v1/token?grant_type=password", credentials, admin)
        if code != 200:
            log("sign in offers tester", False, f"HTTP {code}")
            return
        user = {"apikey": status["ANON_KEY"], "Content-Type": "application/json",
                "Authorization": "Bearer " + json.loads(raw)["access_token"]}

        def study(**choice):
            return http("POST", api + "/rest/v1/rpc/create_study",
                        {"site": "1 Example St, Testville", "building": "Undecided", **choice}, user)[0]

        pid = str(uuid.uuid4())
        offers = ["SVC-DES-01", "SVC-DES-08", "SVC-DES-09"]
        code = study(services=None, offers=offers, request_id=pid)
        again = study(services=None, offers=offers[::-1], request_id=pid)
        log("study with two offers of one service", (code, again) == (200, 200), f"HTTP {code}, retry {again}")
        code, raw = http("GET", api + f"/rest/v1/projects?project_id=eq.{pid}"
                         "&select=intake_payload,compute_jobs(job_kind)", headers=user)
        row = (json.loads(raw) or [{}])[0] if code == 200 else {}
        saved = {o["service_code"]: o["price_inc_tax"] for o in row.get("intake_payload", {}).get("offers", [])}
        with open(os.path.join(WEBAPP, "src", "services.json"), encoding="utf-8") as f:
            prices = {o["service_code"]: o["price_inc_tax"] for o in json.load(f)["services"]}
        log("offers and prices saved", saved == {c: prices[c] for c in offers}, str(saved))
        log("one job for each workspace service", len(row.get("compute_jobs", [])) == 2)
        code = study(services=None, offers=["SVC-DES-01", "SVC-DES-02"], request_id=str(uuid.uuid4()))
        log("offer that cannot be ordered yet refused", code == 400, f"HTTP {code}")
        code = study(services=["Site_Information_Service"], request_id=str(uuid.uuid4()))
        log("call without offers still works", code == 200, f"HTTP {code}")
    finally:
        code, _ = http("DELETE", api + "/rest/v1/projects?owner_id=eq." + uid, headers=admin)
        code2, _ = http("DELETE", api + "/auth/v1/admin/users/" + uid, headers=admin)
        log("offer fixtures cleaned up", (code, code2) == (204, 200), f"HTTP {code}/{code2}")


def live_chat(api, service_key, base, container, ollama_model):
    """Real round trips with a throwaway user. Cloud call costs a fraction of a cent."""
    admin = {"apikey": service_key, "Authorization": "Bearer " + service_key,
             "Content-Type": "application/json"}
    email = f"verify{int(time.time())}@example.com"
    code, body = http("POST", api + "/auth/v1/admin/users",
                      {"email": email, "password": "verify-pass-123", "email_confirm": True,
                       "user_metadata": {"pilot": "local-verify"}}, admin)
    log("test user created", code in (200, 201), f"got {code}")
    if code not in (200, 201):
        return
    uid = json.loads(body).get("id", "")
    code, body = http("POST", api + "/auth/v1/token?grant_type=password",
                      {"email": email, "password": "verify-pass-123"},
                      {"apikey": service_key, "Content-Type": "application/json"})
    token = json.loads(body).get("access_token", "") if code == 200 else ""
    log("test user signed in", bool(token), f"got {code}")
    if not token:
        return
    text, done, tid, err = chat_once(base, token, "What can you help me with?", "gpt-4o-mini", 90)
    ok = done and bool(tid) and len(text.strip()) > 0
    log("live chat streams an answer", ok,
        err if not ok else f"{len(text)} chars, thread {tid[:8]}")
    if tid:
        out, _ = psql(container, sql=f"SELECT COUNT(*) FROM messages WHERE thread_id='{tid}'")
        log("answer persisted to messages", out == "2", f"got {out!r} (want user+assistant)")
    else:
        log("answer persisted to messages", False, "no thread to check")
    if ollama_model:
        text, done, tid, err = chat_once(base, token, "Say hello in five words.", "ollama", 180)
        ok = done and len(text.strip()) > 0
        log("live ollama chat streams an answer", ok,
            err if not ok else f"{len(text)} chars via {ollama_model}")
    else:
        print("SKIP live ollama chat — daemon has no models (ollama pull llama3.1 to enable)")
    code, _ = http("DELETE", f"{api}/auth/v1/admin/users/{uid}", None, admin)
    log("test user removed", code == 200, f"got {code}")


if __name__ == "__main__":
    try:
        sys.exit(main("--live" in sys.argv[1:]))
    except (Exception, KeyboardInterrupt) as error:
        log("local verification", False, type(error).__name__)
        sys.exit(1)

