# Handoff — 2026-12-29 — M2 history reload

## Current State
- Repo / Branch / Commit: `aiyo-web-app` main, M2 merged
- Completed: History menu, thread reload, project restore, New chat; PRD/ROADMAP 1.1.0.

## Immediate Next Steps (Priority Order)
1. Done 2027-01-01: M2 diff reviewed and approved for merge. Migrations now live in `aiyo-database`.
2. M3: native function calling in the chat proxy (openai/anthropic/gemini tool schemas).
3. M4: pilot hardening (08/22 scripts, P0/P1 case IDs, accessibility pass).

## Guardrails (Do Not Break)
- No commit/push/merge without Jason's explicit yes.
- LLM keys stay in Edge Function secrets; synthetic data only; no keys or tracebacks in output.

## First Command to Run
```bash
python3 tests/03_INTEGRATION_TESTS/local_verify.py
```
