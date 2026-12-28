# Dev Log — 2026-12-29 — Webapp AI Assistant

## Summary
- Reviewed another AI's assistant patch (chat tab + Edge Function proxy + memory tables), found 6 must-fix issues, repaired and extended it, verified end to end on the local pilot, and published.
- Decisions locked: real LLM (B) on Supabase Edge Functions, Assistant tab coexists with New project, cloud gpt-4o-mini + local Ollama with an Orca-style model picker.
- Built the repo's test tree (42 categories mirrored from company-governance) and a one-command setup+verify script; `--live` passes on cloud and local models.

## Key Decisions
- Proxy owns all LLM keys; browser holds only the Supabase anon key (public repo rule).
- Per-request model routing: picker sends a model id, proxy resolves adapter/base/key per adapter; `LLM_MODELS` JSON overrides the catalog.
- Standing rules from Jason: hand him Python scripts instead of CLI sequences; all test files go under tests/ without asking.
- `tests/03_INTEGRATION_TESTS/local_verify.py` is the webapp dev-environment setup+verify script; extend it, don't add new ones.

## Commits & Key Paths
- `f38deed` (aiyo-web-app, branch `chore/20261229-080938-all-sync`, pushed, NOT merged — public repo policy) — assistant chat, picker, folder upload, memory; tests tree; smoke.mjs moved to tests/21_SMOKE_TESTS.
- `f5a2931` (aiyo-engine main, PR #28 squash-merged) — `register_input` gains `path text default null` + `uploaded_assets.path` column.
- `manage_repos_v003.py` (uncommitted, Project root) — `.env.example` exempted from the secret-file refusal (false positive).
- Key files: `aiyo-web-app/src/assistant.jsx`, `aiyo-web-app/supabase/functions/chat/index.ts`, `aiyo-web-app/supabase/migrations/202612290001_assistant.sql`, `aiyo-engine/supabase/migrations/20261229000100_assistant_input_path.sql`.

## Verification
- Passed: `vite build` (2295 modules) + static bundle asserts; esbuild TS parse of the function; `local_verify.py --live` ALL PASS (gpt-4o-mini 95 chars + 2 rows persisted, ollama 32 chars, 401 gate, catalog of 4); engine pre-push gate 695 passed; PR #28 CI green.
- Passed: 17 LLM keys in `~/Project/env` checked via free list endpoints — 11 OK; GROQ/DEEPSEEK/TOGETHER/HUGGINGFACE invalid; QWEN valid on domestic endpoint only; PERPLEXITY has no free check endpoint.
- Skipped: browser-driven UI test (no browser automation in sandbox); `npm test` HTTP half (sandbox blocks ports); Perplexity paid verification.

## Open Items / Risks
- Jason to re-apply 4 dead keys; optionally verify Perplexity with a paid call.
- `~/.local/bin/supabase` is kill-on-launch (adhoc signature invalid); script auto-falls-back to npx 3.8.0. Reinstall at will.
- Web-app branch still needs a manual PR to main on GitHub.
- Not built yet: file-delete UI (RPC exists), thread-history reload, native function calling (fence-based now), v2 image provenance index, 2D-vs-v2 consistency check.
