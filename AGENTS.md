# aiyo-web-app

Apply workspace root [AGENTS.md](../AGENTS.md) (`GOV-001`–`GOV-004` and AIYO product decisions) and the single naming standard [company-folder-and-files-naming-standards.md](../company-governance/standards/company-folder-and-files-naming-standards.md). Follow [git-workflow-standard.md](../company-governance/standards/git-workflow-standard.md): use scoped feature branches, Conventional Commits, and reviewed PRs. Work within this repository. Preserve user changes. Use English files and npm. Verify changes with the smallest relevant suite plus release gates. Never publish private data. Do not change protected test category identifiers. Report checks and pending approvals. Agents may git commit, push, and merge to this repository without prior owner authorization (avoid deleting branches unless explicitly requested); require explicit permission for external publication.

## Local Testing (`tests/` & `.githooks/pre-push`)

Keep all tests inside the 42 protected categories under `tests/` (`GOV-003`). Enable the local hook once per clone:

```bash
git config core.hooksPath .githooks
```

- **Always run before push**: `npm test` (production build + `tests/21_SMOKE_TESTS/smoke.mjs`).
- **When local Supabase pilot stack is running**: `RUN_LOCAL_VERIFY=1` runs the pre-push hook's integration step, `npm run test:integration` (`tests/03_INTEGRATION_TESTS/local_verify.py`).
- **Category status**: `tests/TEST_REGISTRY.md` records applicability, runner, last result and exclusion reason for all 42 categories. An empty category is not a pass; update the registry when adding or removing tests.
