# Handoff — 2026-12-29 — Webapp AI Assistant

## Current State
- Webapp: branch `chore/20261229-080938-all-sync` @ `f38deed` (pushed, NOT on main — public repo; open a GitHub PR to merge). Engine: main @ `f5a2931`.
- Completed: Assistant tab works end to end (picker, folders, memory, tools); `local_verify.py --live` ALL PASS on gpt-4o-mini + ollama.

## Immediate Next Steps (Priority Order)
1. Continue webapp dev on the branch above (or main after Jason merges it).
2. Next features queued: file-delete UI (`delete_input` RPC ready), thread-history reload, native function calling.
3. If touching the proxy/tools, re-run the verify script with `--live` before handing back.

## Guardrails (Do Not Break)
- LLM keys live ONLY in function secrets; never in the browser bundle or the public repo.
- `create_study` requires `Site_Information_Service` in services (plain names, PROP codes retired).
- Never commit/push/merge without Jason's explicit say-so; hand him Python scripts, never CLI pastes; all test files go under `tests/`.
- `functions serve` must run with engine cwd (script stages `chat/` there transiently); local `supabase` binary is killed, script falls back to npx.

## First Command to Run
```bash
python3 ~/Project/aiyo-web-app/tests/03_INTEGRATION_TESTS/local_verify.py
```
