import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import {
  Plus,
  FolderOpen,
  MapPin,
  ArrowRight,
  UploadCloud,
  Check,
  LogOut,
  ArrowLeft,
  Download,
  Layers,
  LockKeyhole,
  Building2,
  FileText,
  MessageSquare,
} from "lucide-react";
import { REQUIRED, groups, jobName, price, toggle } from "./services.js";
import Assistant from "./assistant.jsx";
import "./style.css";
const api = import.meta.env.VITE_SUPABASE_URL || "http://127.0.0.1:54321";
const key =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_LOCAL_PUBLISHABLE_KEY ||
  "missing-local-config";
const db = createClient(api, key);
/* Browser never holds an LLM key: the assistant proxy owns it. */
const assistantEndpoint =
  import.meta.env.VITE_ASSISTANT_URL || api + "/functions/v1/chat";
/* The only service the pilot processes. */
const first = "Site_Information_Service";
const read = async (query) => {
  const { data, error } = await query;
  if (error) throw error;
  return data;
};
function Tower() {
  return (
    <svg className="tower" viewBox="0 -30 380 340" aria-hidden="true">
      <g stroke="currentColor" strokeWidth=".85" fill="none">
        <path
          d="M10 230L172 152 372 242 210 306Z M20 260L220 167M144 301L362 211M12 211L214 304 M190 165L362 243"
          opacity=".35"
        />
        {Array.from({ length: 8 }, (_, i) => (
          <g key={i} transform={"translate(0 " + -23 * i + ")"}>
            <path d="M92 203L192 161 287 206 187 249Z" fill="#d3e1d5" />
            <path d="M92 203L187 249V227L92 181Z" fill="#edf2e7" />
            <path d="M187 249L287 206V184L187 227Z" fill="#b3cdbf" />
            {Array.from({ length: 9 }, (_, j) => (
              <path
                key={j}
                d={`M${92 + j * 10.55} ${203 + j * 5.1}v-22 M${187 + j * 11.1} ${249 - j * 4.77}v-22`}
              />
            ))}
            <path d="M87 181L187 230 292 185V181L187 226 87 177Z" fill="#fff" />
          </g>
        ))}
        <path d="M87 16L186 -24 292 20 187 65Z" fill="#e3ece1" />
      </g>
    </svg>
  );
}
function Auth({ onBack }) {
  const [error, setError] = useState(""),
    [signup, setSignup] = useState(false);
  async function login(e) {
    e.preventDefault();
    const info = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const { session } = await read(
        signup ? db.auth.signUp(info) : db.auth.signInWithPassword(info),
      );
      if (!session) setError("Check the local confirmation inbox.");
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <form className="panel narrow" onSubmit={login}>
      <button type="button" className="link" onClick={onBack}>
        <ArrowLeft /> Back
      </button>
      <h2>{signup ? "Create local account" : "Sign in"}</h2>
      <p>
        Local test data stays on this Mac until removed by the operator. Use a
        test email, a unique password and synthetic files only.
      </p>
      <label>
        Email
        <input name="email" type="email" required />
      </label>
      <label>
        Password
        <input type="password" name="password" minLength="10" required />
      </label>
      <button className="primary">
        {signup ? "Create account" : "Sign in"}
      </button>
      <button
        type="button"
        className="link"
        onClick={() => {
          setError("");
          setSignup(!signup);
        }}
      >
        {signup ? "Use existing account" : "Create local account"}
      </button>
      <p role="alert">{error}</p>
    </form>
  );
}
function App() {
  const [user, setUser] = useState(null),
    [session, setSession] = useState(null),
    [tab, setTab] = useState("New project"),
    [site, setSite] = useState(""),
    [building, setBuilding] = useState("Shop top housing"),
    [files, setFiles] = useState([]),
    [selected, pick] = useState([REQUIRED]),
    [projects, setProjects] = useState([]),
    [error, fail] = useState(""),
    [busy, work] = useState(false),
    [active, setActive] = useState(null),
    [pending, setPending] = useState(null);
  const loadVersion = useRef(0);
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((_, s) => {
      setUser(s?.user || null);
      setSession(s || null);
      if (s) setTab((t) => (t === "Account" ? "New project" : t));
      else {
        setProjects([]);
        setActive(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  function go(t) {
    fail("");
    setTab(t);
  }
  async function load() {
    if (!user) return;
    const version = ++loadVersion.current;
    const rows = await read(
      db
        .from("projects")
        .select(
          "*,compute_jobs(status,job_kind),artifacts(*),uploaded_assets(asset_id,original_filename,path,sha256,delete_pending)",
        )
        .order("created_at", { ascending: false }),
    );
    if (version === loadVersion.current) setProjects(rows);
  }
  useEffect(() => {
    if (user && (tab === "Projects" || tab === "Assistant")) {
      load().catch((e) => fail(e.message));
      const timer = setInterval(
        () => load().catch((e) => fail(e.message)),
        5000,
      );
      return () => {
        clearInterval(timer);
        loadVersion.current++;
      };
    }
  }, [user, tab]);
  async function save(e) {
    e.preventDefault();
    if (!user) return go("Account");
    work(true);
    fail("");
    try {
      const id = pending || crypto.randomUUID();
      setPending(id);
      await read(
        db.rpc("create_study", {
          site,
          building,
          services: null,
          offers: selected,
          request_id: id,
        }),
      );
      for (const file of files) {
        const bytes = await file.arrayBuffer(),
          hash = Array.from(
            new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
            (x) => x.toString(16).padStart(2, "0"),
          ).join("");
        const key = "projects/" + id + "/inputs/" + hash;
        const { error } = await db.storage
          .from("case-inputs")
          .upload(key, file);
        if (error && String(error.statusCode) !== "409") throw error;
        await read(
          db.rpc("register_input", {
            pid: id,
            filename: file.name,
            digest: hash,
          }),
        );
      }
      await read(db.rpc("submit_intake", { pid: id }));
      setActive(id);
      go("Projects");
      setPending(null);
      setSite("");
      setFiles([]);
      pick([REQUIRED]);
    } catch (e) {
      fail(e.message);
    } finally {
      work(false);
    }
  }
  async function attachFiles(pid, list) {
    if (!user) throw new Error("Sign in before attaching files.");
    for (const item of list) {
      const bytes = await item.file.arrayBuffer();
      const hash =
        item.hash ||
        Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          (x) => x.toString(16).padStart(2, "0"),
        ).join("");
      const key = "projects/" + pid + "/inputs/" + hash;
      const { error } = await db.storage.from("case-inputs").upload(key, item.file);
      if (error && String(error.statusCode) !== "409") throw error;
      /* The engine may not expose the path column yet: retry without it. */
      try {
        await read(
          db.rpc("register_input", {
            pid,
            filename: item.name,
            digest: hash,
            path: item.path,
          }),
        );
      } catch (e) {
        await read(db.rpc("register_input", { pid, filename: item.name, digest: hash }));
      }
    }
    load().catch(() => fail("Files uploaded. Could not refresh the project list."));
  }
  async function deleteFile(pid, file) {
    if (!user) throw new Error("Sign in before deleting a file.");
    const { data, error } = await db.functions.invoke("delete-input", {
      body: { p_pid: pid, p_digest: file.sha256, p_asset_id: file.asset_id },
    });
    if (error || data?.deleted !== true) {
      load().catch(() => fail("Could not refresh the project list."));
      const status = error?.context?.status;
      if (status === 401) throw new Error("Sign in again before deleting a file.");
      if (status === 409) throw new Error("This file is no longer available for deletion.");
      throw new Error("Deletion could not be confirmed. Check your connection and retry.");
    }
    // A poll started before the delete may still contain the old asset.
    loadVersion.current++;
    setProjects((rows) => rows.map((p) => p.project_id !== pid ? p : {
      ...p, uploaded_assets: p.uploaded_assets.filter((a) => a.asset_id !== file.asset_id),
    }));
    load().catch(() => fail("File deleted. Could not refresh the project list."));
  }
  async function download(a) {
    try {
      const blob = await read(
        db.storage.from("deliverables").download(a.storage_uri),
      );
      const sum = await crypto.subtle.digest(
        "SHA-256",
        await blob.arrayBuffer(),
      );
      if (
        Array.from(new Uint8Array(sum), (x) =>
          x.toString(16).padStart(2, "0"),
        ).join("") !== a.sha256
      )
        throw Error("File integrity check failed");
      const el = document.createElement("a");
      el.href = URL.createObjectURL(blob);
      el.download = a.display_name_en;
      el.click();
      setTimeout(() => URL.revokeObjectURL(el.href), 10000);
    } catch (e) {
      fail(e.message);
    }
  }
  const current = projects.find((x) => x.project_id === active);
  return (
    <>
      <aside>
        <strong className="logo">
          AIYO<span>.</span>
        </strong>
        <div className="product">
          <Layers /> Property
        </div>
        <small>WORKSPACE</small>
        {[
          ["New project", Plus],
          ["Projects", FolderOpen],
          ["Assistant", MessageSquare],
        ].map(([n, Icon]) => (
          <button
            key={n}
            className={tab === n ? "current" : ""}
            disabled={busy}
            onClick={() => {
              setActive(null);
              go(n);
            }}
          >
            <Icon />
            {n}
          </button>
        ))}
        <footer>
          <small>
            <i /> LOCAL PILOT
          </small>
          {user ? (
            <>
              <p>{user.email}</p>
              <button
                disabled={busy}
                onClick={async () => {
                  await db.auth.signOut({ scope: "local" });
                  location.reload();
                }}
              >
                <LogOut />
                Sign out
              </button>
            </>
          ) : (
            <button onClick={() => go("Account")}>
              <LockKeyhole />
              Sign in
            </button>
          )}
        </footer>
      </aside>
      <main>
        <header>
          Property <span>/</span> {tab}
          <em>Concept studies</em>
        </header>
        {tab === "Account" ? (
          <Auth onBack={() => go("New project")} />
        ) : tab === "Assistant" ? (
          <Assistant
            user={user}
            db={db}
            projects={projects}
            activeProject={active}
            onGo={go}
            token={session?.access_token || ""}
            endpoint={assistantEndpoint}
            onUpload={attachFiles}
            onDelete={deleteFile}
          />
        ) : tab === "Projects" ? (
          <section>
            <h1>Projects</h1>
            {!user ? (
              <button className="primary" onClick={() => go("Account")}>
                Sign in to view projects
              </button>
            ) : current ? (
              <div className="panel">
                <button className="link" onClick={() => setActive(null)}>
                  <ArrowLeft />
                  All projects
                </button>
                <h2>{current.address}</h2>
                <p>
                  {current.purpose} · {current.jurisdiction}
                </p>
                {current.compute_jobs.map((j) => (
                  <div className="row" key={j.job_kind}>
                    {jobName(j.job_kind, current.intake_payload.offers)}
                    <b>
                      {!current.intake_payload.submitted
                        ? "Draft"
                        : j.job_kind === first
                          ? j.status
                          : "Requested · pending review"}
                    </b>
                  </div>
                ))}
                <h3>Supporting files</h3>
                {current.uploaded_assets.map((f) => (
                  <p key={f.asset_id}>{f.path || f.original_filename}{f.delete_pending ? " · Deletion pending" : ""}</p>
                ))}
                {!current.uploaded_assets.length && <p>No supporting files</p>}
                <h3>Outputs</h3>
                {current.artifacts.map((a) => (
                  <button key={a.artifact_id} onClick={() => download(a)}>
                    <Download />
                    {a.display_name_en}
                  </button>
                ))}
                {!current.artifacts.length && <p>Awaiting local processing.</p>}
              </div>
            ) : (
              <div className="panel">
                {projects.length === 0 && <p>No projects yet.</p>}
                {projects.map((r) => (
                  <button
                    className="row"
                    key={r.project_id}
                    onClick={() => setActive(r.project_id)}
                  >
                    <Building2 />
                    {r.address}
                    <ArrowRight />
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section>
            <div className="hero">
              <div>
                <small>01 &nbsp; / &nbsp; PROJECT INTAKE</small>
                <h1>Start a site study</h1>
                <p>
                  Use a sample address and synthetic files for this local pilot.
                </p>
              </div>
              <Tower />
            </div>
            <form onSubmit={save}>
              <fieldset disabled={busy || !!pending}>
                <div className="pair">
                  <label>
                    Property address
                    <div className="input">
                      <MapPin />
                      <input
                        aria-label="Property address"
                        placeholder="Street, suburb, state and postcode"
                        value={site}
                        required
                        maxLength="240"
                        onChange={(e) => setSite(e.target.value)}
                      />
                    </div>
                  </label>
                  <label>
                    Building type
                    <select
                      value={building}
                      onChange={(e) => setBuilding(e.target.value)}
                    >
                      {[
                        "Shop top housing",
                        "Residential apartments",
                        "Boarding house",
                        "Childcare centre",
                        "Undecided",
                      ].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="drop">
                  <UploadCloud />
                  {files.length
                    ? files.map((f) => f.name).join(", ")
                    : "Add photos, survey or sketches"}
                  <span>JPG, PNG or PDF · up to 6 MB each</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,application/pdf"
                    onChange={(e) => {
                      const items = Array.from(e.target.files);
                      if (
                        items.some(
                          (f) =>
                            f.size > 6000000 ||
                            ![
                              "image/jpeg",
                              "image/png",
                              "application/pdf",
                            ].includes(f.type),
                        )
                      ) {
                        e.target.value = "";
                        setFiles([]);
                        return fail("Choose a supported file under 6 MB.");
                      }
                      setFiles(items);
                      fail("");
                    }}
                  />
                </label>
                <h2>
                  Services <sup>{selected.length} selected</sup>
                </h2>
                <p>
                  The pilot generates a site intake summary. Other requests are
                  recorded for review. Prices are in Australian dollars and
                  include GST. No payment is taken here.
                </p>
                {groups.map((group) => (
                  <div className="offers" role="group" aria-label={group.title} key={group.title}>
                    <h3>{group.title}</h3>
                    <div className="grid">
                      {group.offers.map((o) => {
                        const on = selected.includes(o.service_code);
                        return (
                          <button
                            key={o.service_code}
                            type="button"
                            title={o.description_en}
                            aria-pressed={on}
                            disabled={o.service_code === REQUIRED || !o.workspace_service}
                            onClick={() => pick(toggle(selected, o))}
                          >
                            <span>{on ? <Check /> : null}</span>
                            <div>
                              {o.name_en}
                              <small>{price(o)}</small>
                              {!o.workspace_service && <small>Not available to order yet</small>}
                            </div>
                            {o.service_code === REQUIRED && <small>Required</small>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </fieldset>
              <div className="submit">
                <span>
                  <LockKeyhole /> Private workspace
                </span>
                {pending && !busy && (
                  <button
                    type="button"
                    onClick={() => {
                      setPending(null);
                      fail(
                        "Previous submission retained. Check Projects before creating another study.",
                      );
                    }}
                  >
                    Edit as new study
                  </button>
                )}
                <button className="primary" disabled={busy || !site.trim()}>
                  {busy
                    ? "Saving…"
                    : pending
                      ? "Retry submission"
                      : user
                        ? "Create study"
                        : "Sign in to continue"}
                  <ArrowRight />
                </button>
              </div>
            </form>
          </section>
        )}
        {error && <p role="alert">{error}</p>}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
