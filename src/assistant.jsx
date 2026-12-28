import React, { useEffect, useRef, useState } from "react";
import {
  Plus,
  FolderUp,
  Paperclip,
  Image as ImageIcon,
  Mic,
  ChevronDown,
  ArrowUp,
  X,
  FileText,
  FolderOpen,
  Layers,
  MessageSquare,
  ArrowRight,
  Loader,
  Bot,
  Cloud,
  Cpu,
  Check,
} from "lucide-react";
import services from "./services.json";
import "./assistant.css";

/* Pilot limits from README: JPG, PNG or PDF, 6 MB per file. */
const ALLOWED = ["image/jpeg", "image/png", "application/pdf"];
const MAX_BYTES = 6000000;

const SLASH = [
  { cmd: "/intake", name: "Start site intake", hint: "Create a study for an address" },
  { cmd: "/files", name: "Attach files", hint: "Attach photos, survey or sketches" },
  { cmd: "/services", name: "Services", hint: "List the service catalogue" },
  { cmd: "/status", name: "Status", hint: "Check compute and artifact status" },
  { cmd: "/help", name: "Help", hint: "What this workspace can do" },
];

const PLUS = [
  { key: "files", name: "Attach files", hint: "JPG, PNG or PDF up to 6 MB", Icon: Paperclip },
  { key: "folder", name: "Upload local folder", hint: "Whole folder, subfolders included", Icon: FolderUp },
  { key: "media", name: "Attach images or video", hint: "Kept in the top strip", Icon: ImageIcon },
  { key: "voice", name: "Voice input", hint: "Dictate into the composer", Icon: Mic },
  { key: "workspace", name: "Select workspace", hint: "Bind a project and branch", Icon: FolderOpen },
];

const human = (b) => {
  if (!b) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  let i = Math.floor(Math.log(b) / Math.log(1024));
  i = Math.min(Math.max(i, 0), 3);
  return (b / 1024 ** i).toFixed(i ? 1 : 0) + " " + u[i];
};

async function digest(file) {
  const bytes = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, "0")).join("");
}

/* Recursive directory read for drag and drop (webkitGetAsEntry). */
function readEntry(entry, prefix, out) {
  return new Promise((resolve) => {
    if (entry.isFile) {
      entry.file(
        (f) => {
          f.relPath = prefix + f.name;
          out.push(f);
          resolve();
        },
        () => resolve(),
      );
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      let all = [];
      const batch = () =>
        reader.readEntries(
          (entries) => {
            if (!entries.length)
              Promise.all(all.map((e) => readEntry(e, prefix + entry.name + "/", out))).then(resolve);
            else {
              all = all.concat(Array.from(entries));
              batch();
            }
          },
          () => resolve(),
        );
      batch();
    } else resolve();
  });
}

function readDrop(dt) {
  const items = dt.items ? Array.from(dt.items) : [];
  const entries = items.map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
  if (!entries.length) return Promise.resolve(Array.from(dt.files || []));
  const collected = [];
  return Promise.all(entries.map((e) => readEntry(e, "", collected))).then(() => collected);
}

function Ridge() {
  return (
    <svg className="aiyo-ridge" viewBox="0 0 1200 84" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="aiyoRidgeFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2f6f2" />
          <stop offset="60%" stopColor="#cbd8ce" />
          <stop offset="100%" stopColor="#7f8f85" />
        </linearGradient>
        <filter id="aiyoRidgeNoise" x="-8%" y="-25%" width="116%" height="160%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.005 0.011" numOctaves="4" seed="9" result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale="46" xChannelSelector="R" yChannelSelector="G" result="crest" />
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="4" result="grain" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="grainA" />
          <feComponentTransfer in="grainA" result="speck">
            <feFuncA type="table" tableValues="0 0.06 0.34 0.72" />
          </feComponentTransfer>
          <feComposite in="crest" in2="speck" operator="arithmetic" k1="0" k2="1" k3="-0.9" k4="0.03" result="textured" />
        </filter>
      </defs>
      <g filter="url(#aiyoRidgeNoise)">
        <path
          fill="url(#aiyoRidgeFill)"
          d="M0,84 L0,52 C 52,48 66,34 108,38 C 150,42 164,26 206,30 C 248,34 266,50 310,54 C 354,58 370,32 416,30 C 462,28 476,46 520,50 C 564,54 588,24 640,22 C 692,20 710,44 756,50 C 802,56 822,34 866,32 C 910,30 928,50 972,54 C 1016,58 1040,34 1084,32 C 1128,30 1156,44 1200,50 L1200,84 Z"
        />
      </g>
    </svg>
  );
}

export default function Assistant({
  user,
  projects = [],
  activeProject,
  onGo,
  onUpload,
  token,
  endpoint,
}) {
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(null);
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(0);
  const [files, setFiles] = useState([]);
  const [uploadState, setUploadState] = useState("");
  const [messages, setMessages] = useState([]);
  const [threadId, setThreadId] = useState(null);
  const [models, setModels] = useState([
    { id: "gpt-4o-mini", label: "GPT-4o mini", hint: "Cloud", adapter: "openai" },
  ]);
  const [model, setModel] = useState("gpt-4o-mini");
  const [modelQuery, setModelQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(services[Object.keys(services)[0]]);
  const [projectId, setProjectId] = useState(activeProject || "");
  const [notice, setNotice] = useState("");
  const taRef = useRef(null);
  const popRef = useRef(null);
  const fileInput = useRef(null);
  const folderInput = useRef(null);
  const project = projects.find((p) => p.project_id === projectId);

  useEffect(() => {
    setProjectId(activeProject || "");
  }, [activeProject]);

  useEffect(() => {
    if (!user) return;
    fetch(endpoint, { headers: token ? { Authorization: "Bearer " + token } : {} })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !d.models || !d.models.length) return;
        setModels(d.models);
        setModel((m) => (d.models.some((x) => x.id === m) ? m : d.default || d.models[0].id));
      })
      .catch(() => {});
  }, [user, endpoint, token]);

  useEffect(() => {
    const onDoc = (e) => {
      if (!popRef.current || popRef.current.contains(e.target)) return;
      if (e.target.closest("button")) return;
      setMenu(null);
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, []);

  /* ---------------- attachments ---------------- */
  async function ingest(list, folderName) {
    const picked = [];
    const rejected = [];
    for (const f of list) {
      const path = f.relPath || f.webkitRelativePath || f.name;
      if (!ALLOWED.includes(f.type)) {
        rejected.push(f.name + " (unsupported type)");
        continue;
      }
      if (f.size > MAX_BYTES) {
        rejected.push(f.name + " (over 6 MB)");
        continue;
      }
      picked.push({
        file: f,
        name: f.name,
        path,
        folder: folderName || path.split("/")[0] || null,
        size: f.size,
        type: f.type,
        hash: await digest(f),
      });
    }
    if (rejected.length)
      setNotice(
        "Skipped " +
          rejected.length +
          " file(s): " +
          rejected.slice(0, 3).join(", ") +
          ". JPG, PNG or PDF up to 6 MB each.",
      );
    else setNotice("");
    if (!picked.length) return;
    setFiles((prev) => [...prev, ...picked]);
    const root = folderName || picked[0].folder;
    if (root) {
      const total = picked.reduce((s, a) => s + a.size, 0);
      setFiles((prev) => [
        ...prev.slice(0, -picked.length),
        ...picked,
        { name: root, path: root + "/", size: total, type: "folder", count: picked.length },
      ]);
    }
    if (projectId && onUpload) await flushPending(projectId, picked);
    else setUploadState("pending");
  }

  async function flushPending(pid, list) {
    const todo = (list || []).filter((f) => f.file);
    if (!todo.length || !onUpload) return;
    setUploadState("uploading");
    try {
      await onUpload(pid, todo);
      setUploadState("done");
    } catch (e) {
      setUploadState("error");
      setNotice(e.message);
    }
  }

  function onFolderPick(e) {
    const list = Array.from(e.target.files || []);
    e.target.value = "";
    if (!list.length) return;
    const root = list[0].webkitRelativePath ? list[0].webkitRelativePath.split("/")[0] : "";
    ingest(list, root || null);
  }

  /* ---------------- menus ---------------- */
  function slashItems(q) {
    return SLASH.filter((s) => !q || (s.cmd + s.name).toLowerCase().includes(q));
  }
  function mentionItems(q) {
    const list = [
      ...projects.map((p) => ({ kind: "project", name: p.address, hint: "project" })),
      ...files
        .filter((f) => f.type !== "folder")
        .map((f) => ({ kind: "file", name: f.path, hint: "file" })),
    ];
    return list.filter((m) => !q || m.name.toLowerCase().includes(q));
  }
  function syncMenus(value) {
    const token_ = (value ?? text).split(/\s+/).pop() || "";
    if (token_.startsWith("/") && !token_.includes(" ")) {
      setMenu("slash");
      setItems(slashItems(token_.slice(1).toLowerCase()));
      setCursor(0);
    } else if (token_.startsWith("@")) {
      setMenu("mention");
      setItems(mentionItems(token_.slice(1).toLowerCase()));
      setCursor(0);
    } else if (menu === "slash" || menu === "mention") setMenu(null);
  }

  function pick(it) {
    if (menu === "slash")
      setText((t) => t.replace(/\s*\/[^\s]*$/, " " + it.cmd + " "));
    if (menu === "mention")
      setText((t) => t.replace(/\s*@[^\s]*$/, " @" + it.name.split("/").pop() + " "));
    setMenu(null);
    taRef.current?.focus();
  }

  function runPlus(it) {
    setMenu(null);
    if (it.key === "files" || it.key === "media") {
      fileInput.current?.click();
      return;
    }
    if (it.key === "folder") {
      folderInput.current?.click();
      return;
    }
    if (it.key === "voice") {
      setNotice("Voice input is not wired to a speech service in this pilot.");
      return;
    }
    if (it.key === "workspace") setMenu("project");
  }

  /* ---------------- send ---------------- */
  async function send() {
    const body = text.trim();
    if (!body && !files.length) return;
    setMessages((m) => [
      ...m,
      { role: "user", text: body, refs: files.filter((f) => f.type !== "folder").map((f) => f.path) },
    ]);
    setText("");
    setBusy(true);
    setNotice("");
    let answer = "",
      createdPid = null;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify({
          message: body,
          thread_id: threadId,
          model,
          profile,
          project_id: projectId || null,
          attachments: files
            .filter((f) => f.type !== "folder")
            .map((f) => ({ name: f.name, path: f.path, size: f.size, type: f.type, digest: f.hash })),
        }),
      });
      if (!res.ok || !res.body) throw new Error("Assistant proxy returned " + res.status);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop();
        for (const chunk of chunks) {
          const line = chunk.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          const payload = JSON.parse(line.slice(5).trim());
          if (payload.delta) {
            answer += payload.delta;
            setMessages((m) => {
              const next = [...m];
              const last = next[next.length - 1];
              if (last && last.role === "bot" && last.streaming)
                next[next.length - 1] = { ...last, text: answer, streaming: true };
              else next.push({ role: "bot", text: answer, streaming: true });
              return next;
            });
          }
          if (payload.done && payload.thread_id) setThreadId(payload.thread_id);
          if (
            payload.tool === "create_study" &&
            payload.status === "done" &&
            payload.result &&
            payload.result.project_id
          )
            createdPid = payload.result.project_id;
          if (payload.error) throw new Error(payload.error);
        }
      }
      setMessages((m) => {
        const next = [...m];
        const last = next[next.length - 1];
        if (last && last.role === "bot" && last.streaming)
          next[next.length - 1] = { ...last, streaming: false };
        return next;
      });
      if (createdPid) {
        setProjectId(createdPid);
        if (uploadState === "pending") await flushPending(createdPid, files);
      }
    } catch (e) {
      setMessages((m) => [...m, { role: "bot", text: "Assistant unavailable: " + e.message }]);
    } finally {
      setBusy(false);
    }
  }

  const fileChips = files.filter((f) => f.type !== "folder");
  const folderChips = files.filter((f) => f.type === "folder");

  return (
    <div className="aiyo-view">
      <div className="aiyo">
        <h1 className="aiyo-head">AIYO Property makes your work easier</h1>
        <div className="aiyo-ridge-slot">
          <Ridge />
        </div>

        {notice && (
          <p className="aiyo-banner">
            <b>Heads up.</b> {notice}
          </p>
        )}

        <div className="aiyo-card" onDragOver={(e) => e.preventDefault()} onDrop={async (e) => {
          e.preventDefault();
          const list = await readDrop(e.dataTransfer);
          const root = list.length ? (list[0].relPath || list[0].webkitRelativePath || "").split("/")[0] : "";
          ingest(list, root || null);
        }}>
          <span className="aiyo-caret" />
          {fileChips.length + folderChips.length > 0 && (
            <div className="aiyo-attachments">
              {folderChips.map((f) => (
                <div className="aiyo-att" key={"f" + f.path}>
                  <FolderUp />
                  <span className="name">{f.name}</span>
                  <span className="meta">
                    {f.count} files · {human(f.size)}
                  </span>
                  <button className="x" onClick={() => setFiles((p) => p.filter((x) => x !== f))}>
                    <X />
                  </button>
                </div>
              ))}
              {fileChips.map((f) => (
                <div className="aiyo-att" key={f.path} title={f.path}>
                  <FileText />
                  <span className="name">{f.name}</span>
                  <span className="meta">{human(f.size)}</span>
                  <button className="x" onClick={() => setFiles((p) => p.filter((x) => x !== f))}>
                    <X />
                  </button>
                </div>
              ))}
              {uploadState && (
                <div className={"aiyo-att " + (uploadState === "error" ? "error" : "uploading")}>
                  <Loader />
                  <span className="name">
                    {uploadState === "done" ? "Uploaded" : uploadState === "error" ? "Upload failed" : "Uploading"}
                  </span>
                  <span className="meta">
                    {uploadState === "done" ? "stored with the project" : uploadState === "pending" ? "sent with the message" : "…"}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="aiyo-field">
            <textarea
              ref={taRef}
              rows={2}
              placeholder="Use / to use Skill"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                syncMenus(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if ((menu === "slash" || menu === "mention") && items.length)
                    pick(items[cursor % items.length]);
                  else send();
                }
                if (e.key === "Escape") setMenu(null);
                if ((e.key === "ArrowDown" || e.key === "ArrowUp") && menu) {
                  e.preventDefault();
                  const next = e.key === "ArrowDown" ? cursor + 1 : cursor - 1;
                  setCursor((next + items.length) % items.length);
                }
              }}
            />
          </div>

          <div className="aiyo-actions">
            <button className="aiyo-iconbtn" title="Attach" onClick={() => setMenu(menu === "plus" ? null : "plus")}>
              <Plus />
            </button>
            <div className="aiyo-right">
              <button className="aiyo-chip" onClick={() => setMenu(menu === "model" ? null : "model")} title="Model">
                <Bot />
                {(models.find((m) => m.id === model) || {}).label || model}
                <ChevronDown />
              </button>
              <button className="aiyo-chip" onClick={() => setMenu(menu === "profile" ? null : "profile")}>
                {profile}
                <span className="dim">default</span>
                <ChevronDown />
              </button>
              <button
                className={"aiyo-send" + (text.trim() || files.length ? " ready" : "") + (busy ? " busy" : "")}
                onClick={send}
                disabled={busy}
                title="Send"
              >
                <ArrowUp />
              </button>
            </div>
          </div>

          {menu && (
            <div className="aiyo-pop open" ref={popRef} style={{ bottom: 74, left: 18 }}>
              {menu === "plus" && (
                <>
                  <div className="aiyo-pop-title">Attach</div>
                  {PLUS.map((it) => (
                    <button className="aiyo-item" key={it.key} onClick={() => runPlus(it)}>
                      <it.Icon />
                      <span className="row">
                        <span>{it.name}</span>
                        <span className="hint">{it.hint}</span>
                      </span>
                    </button>
                  ))}
                </>
              )}
              {menu === "slash" &&
                items.map((it, i) => (
                  <button
                    className={"aiyo-item" + (i === cursor ? " sel" : "")}
                    key={it.cmd}
                    onClick={() => pick(it)}
                  >
                    <FileText />
                    <span className="row">
                      <span>{it.name}</span>
                      <span className="hint">{it.hint}</span>
                    </span>
                    <span className="key">{it.cmd}</span>
                  </button>
                ))}
              {menu === "mention" &&
                items.map((it, i) => (
                  <button
                    className={"aiyo-item" + (i === cursor ? " sel" : "")}
                    key={it.name}
                    onClick={() => pick(it)}
                  >
                    {it.kind === "project" ? <Layers /> : <FileText />}
                    <span className="row">
                      <span>{it.name}</span>
                      <span className="hint">{it.hint}</span>
                    </span>
                  </button>
                ))}
              {menu === "model" && (
                <>
                  <div className="aiyo-pop-title">Model</div>
                  <input
                    className="aiyo-search"
                    placeholder="Search models..."
                    value={modelQuery}
                    onChange={(e) => setModelQuery(e.target.value)}
                    autoFocus
                  />
                  {models
                    .filter(
                      (m) =>
                        !modelQuery ||
                        (m.label + m.id).toLowerCase().includes(modelQuery.toLowerCase()),
                    )
                    .map((m) => (
                      <button
                        className={"aiyo-item" + (m.id === model ? " sel" : "")}
                        key={m.id}
                        onClick={() => {
                          setModel(m.id);
                          setMenu(null);
                          setModelQuery("");
                        }}
                      >
                        {m.adapter === "ollama" ? <Cpu /> : <Cloud />}
                        <span className="row">
                          <span>{m.label}</span>
                          <span className="hint">{m.hint || m.adapter}</span>
                        </span>
                        {m.id === model && (
                          <span className="key">
                            <Check />
                          </span>
                        )}
                      </button>
                    ))}
                </>
              )}
              {menu === "files" && (
                <>
                  <div className="aiyo-pop-title">Case files</div>
                  {!project && (
                    <button className="aiyo-item" onClick={() => setMenu("project")}>
                      <span className="row">
                        <span>No project selected</span>
                        <span className="hint">Select a project first</span>
                      </span>
                    </button>
                  )}
                  {(project?.uploaded_assets || []).map((f) => (
                    <div className="aiyo-item" key={f.original_filename}>
                      <FileText />
                      <span className="row">
                        <span>{f.original_filename}</span>
                        <span className="hint">stored with the project</span>
                      </span>
                    </div>
                  ))}
                  {project && !(project.uploaded_assets || []).length && (
                    <div className="aiyo-item">
                      <span className="row">
                        <span>No files yet</span>
                        <span className="hint">Drop files on the card to attach</span>
                      </span>
                    </div>
                  )}
                </>
              )}
              {menu === "profile" && (
                <>
                  <div className="aiyo-pop-title">Service profile</div>
                  {Object.entries(services).map(([id, name]) => (
                    <button
                      className={"aiyo-item" + (name === profile ? " sel" : "")}
                      key={id}
                      onClick={() => {
                        setProfile(name);
                        setMenu(null);
                      }}
                    >
                      <MessageSquare />
                      <span className="row">
                        <span>{name}</span>
                        <span className="hint">{id}</span>
                      </span>
                    </button>
                  ))}
                </>
              )}
              {menu === "project" && (
                <>
                  <div className="aiyo-pop-title">Select project</div>
                  {projects.length === 0 && (
                    <button className="aiyo-item" onClick={() => setMenu(null)}>
                      <span className="row">
                        <span>No projects yet</span>
                        <span className="hint">Create a study first</span>
                      </span>
                    </button>
                  )}
                  {projects.map((p) => (
                    <button
                      className={"aiyo-item" + (p.project_id === projectId ? " sel" : "")}
                      key={p.project_id}
                      onClick={() => {
                        setProjectId(p.project_id);
                        setMenu(null);
                        if (uploadState === "pending") flushPending(p.project_id, files);
                      }}
                    >
                      <Layers />
                      <span className="row">
                        <span>{p.address}</span>
                        <span className="hint">{p.purpose}</span>
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

        <div className="aiyo-dock">
          <div className="aiyo-dockgroup">
            <button className="aiyo-dockbtn" onClick={() => setMenu(menu === "project" ? null : "project")}>
              <FolderOpen />
              Select project
            </button>
            <button className="aiyo-dockbtn" onClick={() => setMenu(menu === "files" ? null : "files")}>
              <FileText />
              Case files
            </button>
            <button className="aiyo-dockbtn" onClick={() => setMenu(menu === "profile" ? null : "profile")}>
              <Layers />
              Services
            </button>
          </div>
          <div className="aiyo-dockgroup">
            <button className="aiyo-dockbtn" onClick={() => onGo && onGo("Projects")}>
              <ArrowRight />
              Review requests
            </button>
          </div>
        </div>

        {messages.length > 0 && (
          <div className="aiyo-thread on">
            {messages.map((m, i) => (
              <div className={"aiyo-msg " + m.role} key={i}>
                {m.text}
                {m.refs && m.refs.length > 0 && <span className="refs">refs: {m.refs.join(", ")}</span>}
              </div>
            ))}
          </div>
        )}

        <p className="aiyo-hint">
          {user ? (
            <>
              Signed in as <b>{user.email}</b> · files attach to the selected project
            </>
          ) : (
            <>
              <b>Sign in</b> to attach files and submit studies. The assistant proxy is not configured in this
              build.
            </>
          )}
        </p>
      </div>

      <input
        ref={fileInput}
        type="file"
        multiple
        accept={ALLOWED.join(",")}
        style={{ display: "none" }}
        onChange={(e) => {
          const list = Array.from(e.target.files || []);
          e.target.value = "";
          ingest(list, null);
        }}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        webkitdirectory=""
        directory=""
        style={{ display: "none" }}
        onChange={onFolderPick}
      />
    </div>
  );
}
