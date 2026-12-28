import { createClient } from "jsr:@supabase/supabase-js@2";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const digest = /^[a-f0-9]{64}$/;
const origins = (Deno.env.get("ALLOWED_ORIGINS") || "").split(",").map((s) => s.trim()).filter(Boolean);

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = {
    "Access-Control-Allow-Origin": origins.length ? origin || origins[0] : "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  const reply = (status: number, code: string) =>
    Response.json({ deleted: status === 200, code }, { status, headers });

  if (origin && origins.length && !origins.includes(origin)) return new Response(null, { status: 403 });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, "method_not_allowed");
  const authorization = req.headers.get("authorization") || "";
  if (!/^Bearer \S+$/i.test(authorization)) return reply(401, "unauthorized");

  const body = await req.json().catch(() => null);
  const { p_pid, p_digest, p_asset_id } = body || {};
  if (typeof p_pid !== "string" || !uuid.test(p_pid) ||
      typeof p_asset_id !== "string" || !uuid.test(p_asset_id) ||
      typeof p_digest !== "string" || !digest.test(p_digest)) {
    return reply(400, "invalid_file");
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const { data: { user }, error } = await db.auth.getUser(authorization.slice(7));
    if (error || !user) return reply(401, "unauthorized");

    const reservation = await db.rpc("prepare_input_delete", { p_pid, p_digest, p_asset_id });
    if (reservation.error) return reply(503, "retry");
    if (reservation.data !== true) return reply(409, "unavailable");

    const path = "projects/" + p_pid + "/inputs/" + p_digest;
    const removed = await db.storage.from("case-inputs").remove([path]);
    if (removed.error) return reply(503, "retry");

    const result = await db.rpc("delete_input", { p_pid, p_digest });
    if (result.error || result.data !== true) return reply(503, "retry");
    return reply(200, "deleted");
  } catch {
    return reply(503, "retry");
  }
});
