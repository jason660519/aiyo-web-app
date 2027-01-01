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
  Trash2,
  RotateCw,
  History,
} from "lucide-react";
import { offers, price, profileText } from "./services.js";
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

function CaseFiles({ project, onSelect, onDelete, disabled }) {
  const dialog = useRef(null);
  const [target, setTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const assets = project?.uploaded_assets || [];
  const locked = Object.hasOwn(project?.intake_payload || {}, "submitted");
  const available = target && !locked && assets.some((a) => a.asset_id === target.asset_id);

  useEffect(() => {
    if (target) dialog.current?.showModal();
  }, [target]);

  function confirm(file) {
    setFeedback("");
    setError("");
    setTarget(file);
  }

  async function remove() {
    if (deleting || disabled || !available) return;
    setDeleting(true);
    setError("");
    try {
      await onDelete(project.project_id, target);
      setFeedback("Deleted " + (target.path || target.original_filename));
      dialog.current?.close();
    } catch (e) {
      setError(e.message);
    } finally {
      setDeleting(false);
    }
  }

  if (!project) return (
    <button className="aiyo-item" onClick={onSelect}>
      <FolderOpen />
      <span>Select a project to view its files</span>
    </button>
  );

  return (
    <div className="aiyo-case">
      <div className="aiyo-case-header">
        <strong>{project.address}</strong>
        <span>{locked ? "Submitted · Read only" : "Draft"}</span>
      </div>
      <div role="status" className="aiyo-case-feedback">{feedback}</div>
      {!assets.length && <div className="aiyo-case-empty">{locked ? "No files." : "No files yet. Drop files on the card to attach."}</div>}
      {assets.map((file) => {
        const name = file.path || file.original_filename;
        const action = file.delete_pending ? "Retry deleting " : "Delete ";
        return (
          <div className="aiyo-case-row" key={file.asset_id}>
            <FileText aria-hidden="true" />
            <div className="aiyo-case-name">
              <span>{file.original_filename}</span>
              {name !== file.original_filename && <span>{name}</span>}
              {file.delete_pending && <span className="aiyo-pending">Deletion pending · Retry to finish</span>}
            </div>
            {!locked && (
              <button
                type="button"
                className="aiyo-trash"
                aria-label={action + name}
                title={action + name}
                disabled={disabled || deleting}
                onClick={() => confirm(file)}
              >
                {file.delete_pending ? <RotateCw /> : <Trash2 />}
              </button>
            )}
          </div>
        );
      })}
      <dialog
        ref={dialog}
        className="aiyo-delete-dialog"
        aria-labelledby="delete-title"
        aria-describedby="delete-file delete-warning"
        onCancel={(e) => { if (deleting) e.preventDefault(); }}
        onClose={() => setTarget(null)}
      >
        <h2 id="delete-title">{target?.delete_pending ? "Finish deleting this file?" : "Delete file?"}</h2>
        <div id="delete-file">
          <strong>{target?.path || target?.original_filename}</strong>
          <span>{project.address}</span>
        </div>
        <p id="delete-warning">This permanently deletes the file from this project. You can’t undo this action.</p>
        {error && <div role="alert">{error}</div>}
        <div className="aiyo-dialog-actions">
          <button type="button" disabled={deleting} onClick={() => dialog.current.close()}>Cancel</button>
          <button
            type="button"
            disabled={deleting || disabled || !available}
            onClick={remove}
            className="aiyo-confirm-delete"
          >
            {deleting && <Loader aria-hidden="true" />}
            {deleting ? "Deleting…" : error || target?.delete_pending ? "Retry" : "Delete"}
          </button>
        </div>
      </dialog>
    </div>
  );
}

export default function Assistant({
  user,
  db,
  projects = [],
  activeProject,
  onGo,
  onUpload,
  onDelete,
  token,
  endpoint,
}) {
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(null);
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(0);
  const [attachments, setAttachments] = useState([]);
  const [uploadState, setUploadState] = useState("");
  const [messages, setMessages] = useState([]);
  const [threadId, setThreadId] = useState(null);
  const [threads, setThreads] = useState([]);
  const [historyState, setHistoryState] = useState("");
  const [opening, setOpening] = useState(false);
  const [models, setModels] = useState([
    { id: "gpt-4o-mini", label: "GPT-4o mini", hint: "Cloud", adapter: "openai" },
  ]);
  const [model, setModel] = useState("gpt-4o-mini");
  const [modelQuery, setModelQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(offers[0].name_en);
  const [projectId, setProjectId] = useState(activeProject || "");
  const [notice, setNotice] = useState("");
  const taRef = useRef(null);
  const popRef = useRef(null);
  const fileInput = useRef(null);
  const folderInput = useRef(null);
  const project = projects.find((p) => p.project_id === projectId);
  const files = attachments.filter((file) => !file.pid || file.pid === projectId);
  const folders = new Map();
  for (const file of files) {
    if (!file.folder) continue;
    const group = folders.get(file.folder) || { name: file.folder, count: 0, size: 0 };
    group.size += file.size;
    group.count++;
    folders.set(file.folder, group);
  }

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
    if (!user || !db) return;
    loadThreads();
  }, [user, db]);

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
  async function ingest(list) {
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
        id: crypto.randomUUID(),
        pid: projectId,
        folder: path.includes("/") ? path.split("/")[0] : null,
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
    setAttachments((prev) => [...prev, ...picked]);
    if (projectId && onUpload) await flushPending(projectId, picked);
    else setUploadState("pending");
  }

  async function flushPending(pid, list) {
    const todo = list.filter((f) => !f.pid || f.pid === pid);
    if (!todo.length || !onUpload) return;
    setAttachments((prev) => prev.map((f) => todo.includes(f) ? { ...f, pid } : f));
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
    ingest(list);
  }

  /* ---------------- menus ---------------- */
  function slashItems(q) {
    return SLASH.filter((s) => !q || (s.cmd + s.name).toLowerCase().includes(q));
  }
  function mentionItems(q) {
    const list = [
      ...projects.map((p) => ({ kind: "project", name: p.address, hint: "project" })),
      ...files.map((f) => ({ kind: "file", name: f.path, hint: "file" })),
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

  /* ---------------- history ---------------- */
  async function loadThreads() {
    if (!db || !user) return;
    setHistoryState("loading");
    try {
      const { data, error } = await db
        .from("threads")
        .select("id,title,project_id,updated_at")
        .order("updated_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      setThreads(data || []);
      setHistoryState("");
    } catch (e) {
      setHistoryState("error");
      setNotice(e.message);
    }
  }

  async function loadThread(thread) {
    if (!db || busy || opening) return;
    setOpening(true);
    try {
      const { data, error } = await db
        .from("messages")
        .select("role,content,attachments")
        .eq("thread_id", thread.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      /* Newest 100, shown oldest first. */
      setMessages(
        (data || [])
          .reverse()
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map((m) => ({
            role: m.role === "user" ? "user" : "bot",
            text: m.content,
            refs: m.role === "user" ? (m.attachments || []).map((a) => a.path) : undefined,
          })),
      );
      setThreadId(thread.id);
      /* A thread without a project must not keep the one selected before. */
      setProjectId(thread.project_id || "");
      setMenu(null);
      if (thread.project_id && uploadState === "pending") await flushPending(thread.project_id, files);
    } catch (e) {
      setNotice(e.message);
    } finally {
      setOpening(false);
    }
  }

  function newChat() {
    setThreadId(null);
    setMessages([]);
    setMenu(null);
  }

  /* ---------------- send ---------------- */
  async function send() {
    if (busy || opening) return;
    const body = text.trim();
    if (!body && !files.length) return;
    const wasNew = !threadId;
    setMessages((m) => [
      ...m,
      { role: "user", text: body, refs: files.map((f) => f.path) },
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
          profile: profileText(profile),
          project_id: projectId || null,
          attachments: files.map((f) => ({ name: f.name, path: f.path, size: f.size, type: f.type, digest: f.hash })),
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
          if (payload.thread_id) setThreadId(payload.thread_id);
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
      if (wasNew) loadThreads();
    }
  }

  async function deleteFile(pid, file) {
    await onDelete(pid, file);
    setAttachments((prev) => prev.filter((f) => f.pid !== pid || f.hash !== file.sha256));
  }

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
          ingest(list);
        }}>
          <span className="aiyo-caret" />
          {files.length > 0 && (
            <div className="aiyo-attachments">
              {Array.from(folders.values()).map((f) => (
                <div className="aiyo-att" key={"folder:" + f.name}>
                  <FolderUp />
                  <span className="name">{f.name}</span>
                  <span className="meta">
                    {f.count} {f.count === 1 ? "file" : "files"} · {human(f.size)}
                  </span>
                  <button className="x" aria-label={"Hide folder summary for " + f.name}
                    onClick={() => setAttachments((prev) => prev.map((item) =>
                      files.includes(item) && item.folder === f.name ? { ...item, folder: null } : item))}>
                    <X />
                  </button>
                </div>
              ))}
              {files.map((f) => (
                <div className="aiyo-att" key={f.id} title={f.path}>
                  <FileText />
                  <span className="name">{f.name}</span>
                  <span className="meta">{human(f.size)}</span>
                  <button className="x" aria-label={"Detach " + f.path + " from message"}
                    onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== f.id))}>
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
            <div className={"aiyo-pop open" + (menu === "files" ? " aiyo-case-pop" : "")} ref={popRef} style={{ bottom: 74, left: 18 }}>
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
              {menu === "history" && (
                <>
                  <div className="aiyo-pop-title">History</div>
                  <button className="aiyo-item" disabled={busy || opening} onClick={newChat}>
                    <Plus />
                    <span className="row">
                      <span>New chat</span>
                      <span className="hint">Start a fresh thread</span>
                    </span>
                  </button>
                  {(opening || historyState === "loading") && (
                    <div className="aiyo-item"><Loader /><span className="row"><span>Loading…</span></span></div>
                  )}
                  {!threads.length && historyState !== "loading" && (
                    <div className="aiyo-item"><span className="row"><span>No conversations yet</span></span></div>
                  )}
                  {threads.map((t) => (
                    <button
                      className={"aiyo-item" + (t.id === threadId ? " sel" : "")}
                      key={t.id}
                      disabled={busy || opening}
                      onClick={() => loadThread(t)}
                    >
                      <MessageSquare />
                      <span className="row">
                        <span>{t.title || "Untitled"}</span>
                        <span className="hint">{new Date(t.updated_at).toLocaleString()}</span>
                      </span>
                    </button>
                  ))}
                </>
              )}
              {menu === "files" && (
                <>
                  <div className="aiyo-pop-title">Case files</div>
                  <CaseFiles
                    key={projectId}
                    project={project}
                    onSelect={() => setMenu("project")}
                    onDelete={deleteFile}
                    disabled={busy || uploadState === "uploading"}
                  />
                </>
              )}
              {menu === "profile" && (
                <>
                  <div className="aiyo-pop-title">Service profile</div>
                  {offers.map((o) => (
                    <button
                      className={"aiyo-item" + (o.name_en === profile ? " sel" : "")}
                      key={o.service_code}
                      disabled={!o.workspace_service}
                      onClick={() => {
                        setProfile(o.name_en);
                        setMenu(null);
                      }}
                    >
                      <MessageSquare />
                      <span className="row">
                        <span>{o.name_en}</span>
                        <span className="hint">{o.workspace_service ? price(o) + " incl. GST" : "Not available to order yet"}</span>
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
            <button className="aiyo-dockbtn" onClick={() => { loadThreads(); setMenu(menu === "history" ? null : "history"); }}>
              <History />
              History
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
          ingest(list);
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
