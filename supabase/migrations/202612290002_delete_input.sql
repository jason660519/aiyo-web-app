-- A reservation survives timeouts between Storage and the final RPC.
alter table public.uploaded_assets add column if not exists delete_pending boolean not null default false;

create or replace function public.prepare_input_delete(p_pid uuid, p_digest text, p_asset_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.projects
    where project_id = p_pid and owner_id = auth.uid() and not intake_payload ? 'submitted'
    for update;
  if not found or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  -- The same content can be uploaded again after a delete. A stale dialog must
  -- never reserve the replacement, even though its digest is identical.
  update public.uploaded_assets set delete_pending = true
    where asset_id = p_asset_id and project_id = p_pid and sha256 = p_digest
      and storage_uri = 'projects/' || p_pid || '/inputs/' || p_digest;
  return found;
end;
$$;

create or replace function public.guard_input_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.uploaded_assets where project_id = old.project_id and delete_pending) then
    raise exception 'Finish deleting case files before submitting.';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_input_submission on public.projects;
create trigger guard_input_submission before update of intake_payload on public.projects
  for each row when (new.intake_payload ? 'submitted' and not old.intake_payload ? 'submitted')
  execute function public.guard_input_submission();

-- The Edge Function uses the caller's JWT. Storage can only remove an exact
-- reserved object, and the same path cannot be reused until finalization.
drop policy if exists delete_reserved_input on storage.objects;
create policy delete_reserved_input on storage.objects for delete to authenticated
  using (
    bucket_id = 'case-inputs' and exists (
      select 1 from public.uploaded_assets a join public.projects p using (project_id)
      where a.storage_uri = objects.name and a.delete_pending
        and p.owner_id = (select auth.uid()) and not p.intake_payload ? 'submitted'
    )
  );

drop policy if exists block_reserved_upload on storage.objects;
create policy block_reserved_upload on storage.objects as restrictive for insert to authenticated
  with check (
    bucket_id <> 'case-inputs' or not exists (
      select 1 from public.uploaded_assets a where a.storage_uri = objects.name and a.delete_pending
    )
  );

create or replace function public.delete_input(p_pid uuid, p_digest text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  object_path text := 'projects/' || p_pid || '/inputs/' || p_digest;
begin
  perform 1 from public.projects
    where project_id = p_pid and owner_id = auth.uid() and not intake_payload ? 'submitted'
    for update;
  if not found or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  -- Storage may return an empty result on retry or when RLS denies deletion.
  if exists (select 1 from storage.objects where bucket_id = 'case-inputs' and name = object_path) then
    return false;
  end if;

  delete from public.uploaded_assets
    where project_id = p_pid and sha256 = p_digest and storage_uri = object_path and delete_pending;
  return found;
end;
$$;

revoke all on function public.guard_input_submission() from public, anon, authenticated;
revoke all on function public.prepare_input_delete(uuid, text, uuid) from public, anon;
revoke all on function public.delete_input(uuid, text) from public, anon;
grant execute on function public.prepare_input_delete(uuid, text, uuid) to authenticated;
grant execute on function public.delete_input(uuid, text) to authenticated;
notify pgrst, 'reload schema';
