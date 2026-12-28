# Dev Logs & Handoff Prompts

Working journal and AI/engineer handoff notes for this project.

> This repository is PUBLIC. Never write secrets, API keys, customer data,
> or case figures into these logs. Anything sensitive belongs in the private
> `aiyo-engine` dev-logs instead.

## Folder Structure

- `development-logs/YYYY-MM-DD-<topic>.md` — Concise end-of-day record of facts, decisions, commits, verification, and open items (keep within 1 page).
- `handoff-prompts/YYYY-MM-DD-<topic>.md` — Short, paste-ready brief for the next AI session or engineer to resume immediately (keep within 30–40 lines).

## Templates

### Development Log Template (`development-logs/YYYY-MM-DD-<topic>.md`)

```markdown
# Dev Log — YYYY-MM-DD — <Topic>

## Summary
- <3-sentence overview of today's milestone>

## Key Decisions
- <Decision + rationale>

## Commits & Key Paths
- `<sha>` — <commit message>

## Verification
- Passed: <command + result>
- Skipped: <what + why>

## Open Items / Risks
- <Remaining work or blocker>
```

### Handoff Prompt Template (`handoff-prompts/YYYY-MM-DD-<topic>.md`)

```markdown
# Handoff — YYYY-MM-DD — <Topic>

## Current State
- Repo / Branch / Commit: `<branch>` @ `<sha>`
- Completed: <1–2 lines>

## Immediate Next Steps (Priority Order)
1. <Task 1>
2. <Task 2>
3. <Task 3>

## Guardrails (Do Not Break)
- <Hard constraint / contract>

## First Command to Run
```bash
<verification command>
```
```
