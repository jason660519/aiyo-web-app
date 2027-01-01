# Dev Log — 2026-12-29 — M2 history reload

## Summary
- Assistant History menu lists recent threads, reloads messages, restores the project; New chat starts fresh.
- Migration `202612290003_thread_activity.sql` (now `aiyo-database`, `20261229000400_thread_activity.sql`) bumps `threads.updated_at` on message insert for activity ordering.
- `local_verify.py` extended with history checks (ordering, reload, per-user RLS); browser verified via Orca.

## Key Decisions
- Reuse the main.jsx Supabase client via a `db` prop; RLS rides the existing session, no second client.
- Thread list capped at 20, messages at 100; rename/delete/sync stay out of scope per ROADMAP.

## Commits & Key Paths
- `src/assistant.jsx`, `src/main.jsx`, `src/assistant.css`,
  `aiyo-database/supabase/migrations/20261229000400_thread_activity.sql`,
  `tests/03_INTEGRATION_TESTS/local_verify.py`, `docs/prd/PRD.md`, `docs/prd/ROADMAP.md`

## Verification
- Passed: `npm test` (SMOKE PASS); `local_verify.py` RESULT: ALL PASS (incl. 5 new history checks);
  Orca browser: sign-in, history list/order, thread load, project restore, new chat,
  reload persistence, clean console, screenshot reviewed.
- Skipped: `--live` (no LLM spend needed for history).

## Review before merge (2027-01-01)
- Fixed: a thread over 100 messages loaded its oldest 100; it now loads the newest 100.
- Fixed: New chat stays locked while an answer streams, so the answer cannot land in the new chat.
- Fixed: `npm test` failed when the checkout path holds a space (`All AIYOs`).
- Fixed: `chat` used any `thread_id` it was given. It now answers 404 unless the caller owns the thread.
- Fixed: the model saw the oldest 20 messages of a thread; it now sees the newest 20.
- Fixed: a study created in a chat is saved on its thread, and a thread without a project clears the selected one.
- Migrations moved to `aiyo-database` after a byte-for-byte check; `local_verify.py` reads them there.
- `local_verify.py` asks for the cloud model key only with `--live`.

## Open Items / Risks
- M3 native function calling is next; fenced aiyo JSON remains until then.
