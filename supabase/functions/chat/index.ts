// AIYO Property — assistant proxy.
//
// The browser never holds an LLM key. This function owns the key, verifies the
// caller, recalls memory, streams the answer back, and can drive the engine
// RPCs (create_study / register_input / submit_intake) on the user's behalf.
//
// Deploy:  supabase functions deploy chat
// Secrets: LLM_API_KEY plus per-adapter LLM_<ADAPTER>_API_KEY / _BASE_URL /
// _MODEL, and optional LLM_MODELS (a JSON catalog override).
// Config:  SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY

import { createClient } from "jsr:@supabase/supabase-js@2";

const FENCE = String.fromCharCode(96).repeat(3);

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

type ModelEntry = { id: string; label: string; hint: string; adapter: string; model?: string };

const ADAPTER_BASE: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  ollama: "http://127.0.0.1:11434/v1",
};

/* The browser lists these in its model picker and sends back an id. */
function catalog(): ModelEntry[] {
  const raw = Deno.env.get("LLM_MODELS") || "";
  if (raw) {
    try {
      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length) return list;
    } catch {
      /* fall through to the pilot default */
    }
  }
  return [
    { id: "gpt-4o-mini", label: "GPT-4o mini", hint: "Cloud", adapter: "openai" },
    {
      id: "claude-sonnet",
      label: "Claude Sonnet",
      hint: "Cloud",
      adapter: "anthropic",
      model: Deno.env.get("LLM_ANTHROPIC_MODEL") || "claude-sonnet-4-5",
    },
    {
      id: "gemini-flash",
      label: "Gemini Flash",
      hint: "Cloud",
      adapter: "gemini",
      model: Deno.env.get("LLM_GEMINI_MODEL") || "gemini-2.5-flash",
    },
    {
      id: "ollama",
      label: "Ollama (local)",
      hint: "This Mac",
      adapter: "ollama",
      model: Deno.env.get("LLM_OLLAMA_MODEL") || "llama3.1",
    },
  ];
}

type Route = { adapter: string; model: string; base: string; key: string };

function routeFor(id: string | null): Route {
  const models = catalog();
  const entry = models.find((m) => m.id === id) || models[0];
  const adapter = Deno.env.get("LLM_ADAPTER") || entry.adapter;
  const tag = adapter.toUpperCase();
  const base = (
    Deno.env.get("LLM_" + tag + "_BASE_URL") ||
    Deno.env.get("LLM_BASE_URL") ||
    ADAPTER_BASE[adapter] ||
    ADAPTER_BASE.openai
  ).replace(/\/$/, "");
  return {
    adapter,
    model: Deno.env.get("LLM_" + tag + "_MODEL") || entry.model || entry.id,
    base,
    key: Deno.env.get("LLM_" + tag + "_API_KEY") || Deno.env.get("LLM_API_KEY") || "",
  };
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const SYSTEM = [
  "You are the AIYO Property assistant for a local pilot.",
  "You help with site studies: property intake, service requests, supporting files and status.",
  "Keep answers short and concrete. Never invent project data.",
  "",
  "The user picks a service profile. Address, building type and services come from the intake form; ask for what is missing.",
  "",
  "When an action is needed, emit it as one fenced block and nothing else:",
  FENCE + "aiyo",
  '{"tool":"create_study","args":{"site":"12 Smith St, Parramatta","building":"Residential apartments","services":["Site_Information_Service","Property_Feasibility_Report_Service"]}}',
  FENCE,
  "Valid service ids (use exactly these): Site_Information_Service, Existing_Site_Modelling_Service, Building_Regulations_Assessment_Service, Property_Feasibility_Report_Service, CAD_Drawing_Service, BIM_3D_Modelling_Service, Exterior_Concept_Visualisation_Service, Interior_Concept_Visualisation_Service, Architectural_Animation_Service, Structural_Analysis_Service, Construction_Parameters_Service, Manufacturing_Shop_Drawing_Service, Property_Development_Application_Service, Construction_Certificate_Documents_Service.",
  "Every study must include Site_Information_Service.",
  "Available tools: create_study, submit_intake, register_input, list_projects, project_status.",
  "After the tool block, continue with one short line of plain text.",
].join("\n");

const toolHandlers: Record<string, (db: any, args: any) => Promise<unknown>> = {
  create_study: async (db, args) => {
    const { data, error } = await db.rpc("create_study", {
      site: args.site,
      building: args.building,
      services: args.services || [],
      request_id: args.request_id || crypto.randomUUID(),
    });
    if (error) throw error;
    return { project_id: data };
  },
  submit_intake: async (db, args) => {
    const { error } = await db.rpc("submit_intake", { pid: args.pid });
    if (error) throw error;
    return { submitted: args.pid };
  },
  register_input: async (db, args) => {
    /* The engine may not expose the path column yet: retry without it. */
    try {
      const { error } = await db.rpc("register_input", {
        pid: args.pid,
        filename: args.filename,
        digest: args.digest,
        path: args.path,
      });
      if (error) throw error;
    } catch {
      const { error } = await db.rpc("register_input", {
        pid: args.pid,
        filename: args.filename,
        digest: args.digest,
      });
      if (error) throw error;
    }
    return { registered: args.filename, path: args.path };
  },
  list_projects: async (db) => {
    const { data, error } = await db
      .from("projects")
      .select("project_id,address,purpose")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return { projects: data };
  },
  project_status: async (db, args) => {
    const { data, error } = await db
      .from("projects")
      .select(
        "address,intake_payload,compute_jobs(status,job_kind),artifacts(display_name_en),uploaded_assets(original_filename,path)",
      )
      .eq("project_id", args.pid)
      .maybeSingle();
    if (error) throw error;
    return { project: data };
  },
};

function corsHeaders(origin: string) {
  const allowed = ALLOWED_ORIGINS.length ? ALLOWED_ORIGINS.includes(origin) : true;
  return {
    "Access-Control-Allow-Origin": allowed ? origin || "*" : ALLOWED_ORIGINS[0] || "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function sse(data: Record<string, unknown>) {
  return new TextEncoder().encode("data: " + JSON.stringify(data) + "\n\n");
}

async function* openaiStream(body: Record<string, unknown>, route: Route) {
  const res = await fetch(route.base + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + route.key },
    body: JSON.stringify({ ...body, model: route.model, stream: true }),
  });
  if (!res.ok) throw new Error("LLM " + res.status + ": " + (await res.text()).slice(0, 400));
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      const raw = line.slice(5).trim();
      if (raw === "[DONE]") return;
      try {
        const json = JSON.parse(raw);
        const delta = json.choices?.[0]?.delta?.content;
        if (delta) yield delta;
      } catch {
        /* keep-alive frame */
      }
    }
  }
}

async function* anthropicStream(body: Record<string, unknown>, route: Route) {
  const res = await fetch(route.base + "/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": route.key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({ ...body, model: route.model, stream: true }),
  });
  if (!res.ok) throw new Error("LLM " + res.status + ": " + (await res.text()).slice(0, 400));
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      try {
        const json = JSON.parse(line.slice(5).trim());
        if (json.type === "content_block_delta" && json.delta?.text) yield json.delta.text;
      } catch {
        /* keep-alive frame */
      }
    }
  }
}

async function* geminiStream(body: Record<string, unknown>, route: Route) {
  const res = await fetch(route.base + "/models/" + route.model + ":streamGenerateContent?alt=sse", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": route.key },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("LLM " + res.status + ": " + (await res.text()).slice(0, 400));
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      try {
        const json = JSON.parse(line.slice(5).trim());
        const chunk = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (chunk) yield chunk;
      } catch {
        /* keep-alive frame */
      }
    }
  }
}

type Turn = { role: string; content: string };

function toProviderMessages(turns: Turn[], adapter: string) {
  if (adapter === "anthropic")
    return {
      system: SYSTEM,
      messages: turns
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role, content: m.content })),
    };
  if (adapter === "gemini")
    return {
      system_instruction: { parts: [{ text: SYSTEM }] },
      contents: turns
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
    };
  return { messages: [{ role: "system", content: SYSTEM }, ...turns] };
}

function parseTool(text: string) {
  const match = text.match(new RegExp(FENCE + "aiyo\\s*([\\s\\S]*?)" + FENCE));
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1].trim());
    return parsed && typeof parsed.tool === "string" ? parsed : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const headers = corsHeaders(origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method === "GET") {
    /* Model list only; no keys are exposed. */
    const models = catalog();
    return new Response(JSON.stringify({ models, default: models[0].id }), {
      headers: { ...headers, "Content-Type": "application/json" },
    });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers });

  const auth = req.headers.get("authorization") || "";
  const jwt = auth.replace(/^Bearer\s+/i, "");
  const userClient = createClient(SUPABASE_URL, ANON, {
    global: { headers: { Authorization: "Bearer " + jwt } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser(jwt);
  if (userErr || !userData?.user) return new Response("unauthorized", { status: 401, headers });
  const userId = userData.user.id;

  let payload: {
    message?: string;
    profile?: string;
    project_id?: string | null;
    thread_id?: string | null;
    model?: string | null;
    attachments?: { name: string; path: string; size: number; type: string; digest?: string }[];
  };
  try {
    payload = await req.json();
  } catch {
    return new Response("bad request", { status: 400, headers });
  }

  const admin = createClient(SUPABASE_URL, SERVICE);
  const route = routeFor(payload.model || null);
  if (!route.key && route.adapter !== "ollama")
    return new Response("no API key configured for " + route.adapter, { status: 500, headers });

  async function remember(kind: string, value: string) {
    if (!value) return;
    const { data: rows } = await admin
      .from("memory")
      .select("id,weight")
      .eq("user_id", userId)
      .eq("kind", kind)
      .eq("value", value)
      .limit(1);
    if (rows && rows.length)
      await admin
        .from("memory")
        .update({ weight: Number(rows[0].weight) + 1, updated_at: new Date().toISOString() })
        .eq("id", rows[0].id);
    else await admin.from("memory").insert({ user_id: userId, kind, value });
  }

  let threadId = payload.thread_id || null;
  if (threadId) {
    /* The admin client below skips row level security, so check the owner here. */
    const { data: own } = await userClient.from("threads").select("id").eq("id", threadId).maybeSingle();
    if (!own) return new Response("thread not found", { status: 404, headers });
  } else {
    const { data: thread, error } = await admin
      .from("threads")
      .insert({
        user_id: userId,
        title: (payload.message || "New study").slice(0, 80),
        project_id: payload.project_id || null,
      })
      .select("id")
      .single();
    if (error) return new Response("thread insert failed: " + error.message, { status: 500, headers });
    threadId = thread.id as string;
  }

  const { data: memory } = await admin
    .from("memory")
    .select("kind,value,weight")
    .eq("user_id", userId)
    .order("weight", { ascending: false })
    .limit(20);
  const { data: recent } = await admin
    .from("messages")
    .select("role,content")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(20);

  const context = [
    "Service profile: " + (payload.profile || "Site Information") + ".",
    memory && memory.length
      ? "Known facts about this user:\n" + memory.map((m) => "- " + m.kind + ": " + m.value).join("\n")
      : "",
    payload.project_id ? "Active project id: " + payload.project_id + "." : "",
    payload.attachments && payload.attachments.length
      ? "Attached files (relative paths):\n" +
        payload.attachments.map((a) => "- " + a.path + " (" + a.type + ", " + a.size + " bytes)").join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  /* Newest 20, oldest first. */
  const history: Turn[] = (recent || []).reverse().map((m) => ({ role: m.role, content: m.content }));
  const turns: Turn[] = [
    ...history,
    { role: "user", content: context ? (payload.message || "") + "\n\n" + context : payload.message || "" },
  ];

  await admin.from("messages").insert({
    thread_id: threadId,
    role: "user",
    content: payload.message || "",
    attachments: payload.attachments || [],
  });

  const routeStream = (b: Record<string, unknown>) =>
    route.adapter === "anthropic"
      ? anthropicStream(b, route)
      : route.adapter === "gemini"
        ? geminiStream(b, route)
        : openaiStream(b, route);
  const body = toProviderMessages(turns, route.adapter);
  const first = routeStream(body);

  const encoder = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      let answer = "";
      const send = (data: Record<string, unknown>) => controller.enqueue(sse(data));
      try {
        for await (const chunk of first) {
          answer += chunk;
          send({ delta: chunk });
        }
        const call = parseTool(answer);
        if (call && toolHandlers[call.tool]) {
          send({ tool: call.tool, status: "running" });
          const result = await toolHandlers[call.tool](userClient, call.args || {});
          if (call.tool === "create_study") {
            const a = call.args || {};
            const { project_id } = result as { project_id: string };
            await admin.from("threads").update({ project_id }).eq("id", threadId);
            await remember("address", a.site);
            await remember("building", a.building);
            for (const s of a.services || []) await remember("service", s);
          }
          send({ tool: call.tool, status: "done", result });
          const followUp: Turn[] = [
            ...turns,
            { role: "assistant", content: answer },
            { role: "user", content: "Tool result: " + JSON.stringify(result) },
          ];
          const second = toProviderMessages(followUp, route.adapter);
          const follow = routeStream(second);
          for await (const chunk of follow) {
            answer += chunk;
            send({ delta: chunk });
          }
        }
        await admin.from("messages").insert({ thread_id: threadId, role: "assistant", content: answer });
        send({ done: true, thread_id: threadId });
      } catch (e) {
        send({ error: e.message, thread_id: threadId });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(out, {
    headers: {
      ...headers,
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    },
  });
});
