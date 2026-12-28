-- AIYO Property — assistant conversations, memory and input paths.
--
-- Apply against the pilot stack:
--   npx --yes supabase@3.8.0 db push
-- or paste into the SQL editor. The engine owns the project schema; confirm
-- column names with the engine repo before running the delete helper below.

/* ---------------- conversations ---------------- */
create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New study',
  project_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.threads(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system', 'tool')),
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

/* ---------------- structured memory ----------------
   First release: no vector search. Known addresses, building types and
   preferred services are facts the proxy feeds into the prompt. */
create table if not exists public.memory (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('address', 'building', 'service', 'preference')),
  value text not null,
  weight numeric not null default 1,
  updated_at timestamptz not null default now(),
  unique (user_id, kind, value)
);

alter table public.threads enable row level security;
alter table public.messages enable row level security;
alter table public.memory enable row level security;

drop policy if exists "threads own rows" on public.threads;
create policy "threads own rows" on public.threads
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "messages of own threads" on public.messages;
create policy "messages of own threads" on public.messages
  for all
  using (exists (select 1 from public.threads t where t.id = messages.thread_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.threads t where t.id = messages.thread_id and t.user_id = auth.uid()));

drop policy if exists "memory own rows" on public.memory;
create policy "memory own rows" on public.memory
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists messages_thread_created_idx on public.messages (thread_id, created_at desc);
create index if not exists threads_user_updated_idx on public.threads (user_id, updated_at desc);

/* ---------------- folder structure reaches the backend ----------------
   The browser sends webkitRelativePath; uploaded_assets keeps it so a study
   can be read back with its folder shape intact. */
alter table public.uploaded_assets add column if not exists path text;

-- Engine change required (lives in aiyo-engine, not this repository):
--   create or replace function public.register_input(
--     pid uuid, filename text, digest text, path text default null)
--   ... upsert into uploaded_assets (project_id, original_filename, digest, path)
-- The web client already retries without the path argument when the engine
-- has not shipped it yet.

/* ---------------- file management ----------------
   Delete one attached input and its stored object.
   Verified against aiyo-engine 20261228000100_intake.sql: the digest lives in
   uploaded_assets.sha256, and ownership is checked via projects.owner_id, so a
   caller can only delete their own project's files. */
create or replace function public.delete_input(p_pid uuid, p_digest text)
returns boolean
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  v_found boolean;
  v_key text;
begin
  select true into v_found
  from public.uploaded_assets a
  join public.projects p on p.project_id = a.project_id
  where a.project_id = p_pid and a.sha256 = p_digest and p.owner_id = auth.uid()
  limit 1;

  if v_found is null then
    return false;
  end if;

  delete from public.uploaded_assets
  where project_id = p_pid and sha256 = p_digest;

  v_key := 'projects/' || p_pid::text || '/inputs/' || p_digest;
  delete from storage.objects where bucket_id = 'case-inputs' and name = v_key;

  return true;
end;
$$;

grant execute on function public.delete_input(uuid, text) to authenticated;
