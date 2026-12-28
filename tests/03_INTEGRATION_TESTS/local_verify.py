#!/usr/bin/env python3
"""Verify the web-app local pilot: stack, migrations, assistant proxy.

Runs every step and reports PASS/FAIL per step, so pasting the output back
is the bug report. Stdlib only. Reads secrets only to use them; prints none.

  python3 tests/03_INTEGRATION_TESTS/local_verify.py          cheap checks (no LLM spend)
  python3 tests/03_INTEGRATION_TESTS/local_verify.py --live   plus real cloud + ollama chats
"""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import urllib.error

WEBAPP = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENGINE = os.path.join(os.path.dirname(WEBAPP), "aiyo-engine")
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
    data = json.dumps(body).encode() if body is not None else None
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
    out, err = run(["supabase", "--version"], timeout=30)
    if out is not None:
        return ["supabase"], out.splitlines()[0][:60]
    if shutil.which("npx") is None:
        return None, f"supabase broken ({err.splitlines()[0][:100]}) and npx missing"
    out, err = run(["npx", "--yes", "supabase@3.8.0", "--version"], timeout=180)
    if out is not None:
        return ["npx", "--yes", "supabase@3.8.0"], "npx fallback: " + out.splitlines()[0][:60]
    return None, f"supabase broken and npx fallback failed ({err.splitlines()[0][:100]})"


def stack_status(sb):
    out, _ = run(sb + ["status", "-o", "json"], cwd=ENGINE, timeout=60)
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
        if name.startswith("supabase_db_"):
            return name.strip()
    return None


def psql(container, sql=None, path=None):
    argv = ["docker", "exec", "-i", container, "psql", "-U", "postgres",
           "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tAX"]
    if path:
        with open(path, "rb") as f:
            blob = f.read()
        return run(argv + ["-f", "-"], timeout=120, stdin=blob)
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


def write_function_env(status, secrets, ollama_model="llama3.1"):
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
    missing = [k for k in ("SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "LLM_OPENAI_API_KEY")
               if not dict(l.split("=", 1) for l in lines).get(k)]
    return target, missing


STAGED = os.path.join(ENGINE, "supabase", "functions", "chat")


def stage_function():
    """Serve runs in the engine project (the stack's owner), so the chat
    function is staged there for the run and removed afterwards."""
    src = os.path.join(WEBAPP, "supabase", "functions", "chat")
    if os.path.exists(STAGED):
        shutil.rmtree(STAGED)
    shutil.copytree(src, STAGED)


def unstage_function():
    if os.path.exists(STAGED):
        shutil.rmtree(STAGED)


def start_serve(sb, env_path):
    """Build argv from the CLI's own help (flag sets differ by version)."""
    stage_function()
    out, _ = run(sb + ["functions", "serve", "--help"], timeout=120)
    help_text = out or ""
    argv = sb + ["functions", "serve", "chat", "--env-file", env_path,
                "--workdir", ENGINE]
    port = None
    if "--port" in help_text:
        argv += ["--port", str(SERVE_PORT)]
        port = SERVE_PORT
    if "--no-verify-jwt" in help_text:
        argv.append("--no-verify-jwt")
    proc = subprocess.Popen(argv, cwd=ENGINE, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT)
    return proc, argv, port


def main(live):
    print("webapp:", WEBAPP, flush=True)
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
        out, err = run(sb + ["start"], cwd=ENGINE, timeout=900)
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
    for label, path in (
        ("engine input-path migration",
         os.path.join(ENGINE, "supabase", "migrations", "20261229000100_assistant_input_path.sql")),
        ("assistant migration",
         os.path.join(WEBAPP, "supabase", "migrations", "202612290001_assistant.sql")),
    ):
        if not os.path.exists(path):
            log(label, False, "file missing: " + path)
            continue
        out, err = psql(container, path=path)
        log(label + " applied", out is not None, "" if out else err[-300:])
    checks = {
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
    }
    for label, (sql, want) in checks.items():
        out, err = psql(container, sql=sql)
        log("db: " + label, out == want, f"got {out!r}" if out != want else "")

    ollama_model, ollama_tags = pick_ollama_model()
    print("ollama tags:", ollama_tags or "daemon unreachable", flush=True)
    env_path, missing = write_function_env(status, load_project_env(), ollama_model or "llama3.1")
    log("function env file", not missing, ("missing " + ",".join(missing)) if missing else env_path)
    if missing:
        return 1
    serve, argv, port = start_serve(sb, env_path)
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
            blob = (serve.stdout.read(6000) if serve.stdout else b"").decode("utf-8", "replace")
            lines = blob.splitlines()
            print("--- serve log head ---")
            print("\n".join(lines[:25]))
            print("--- serve log tail ---")
            print("\n".join(lines[-25:]))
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
    sys.exit(main("--live" in sys.argv[1:]))

