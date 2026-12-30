# aiyo-web-app test suite

All web-app test files live here, filed under one of the 42 categories in
TEST_CATEGORIES.json (mirrored from company-governance/tests).

Keep the 42 category markers unchanged. Use synthetic data. Reference the
source revision and the command used. Empty categories are not passes.
Evidence with customer data stays in private storage.

Quick map for this repo:

- 21_SMOKE_TESTS — build and page-load smoke (smoke.mjs, wired to npm test)
- 03_INTEGRATION_TESTS — assistant proxy, Supabase RPC and storage flows
  (local_verify.py)
- 08_UI_UX_TESTS — Assistant tab, model picker, upload and folder flows
- 22_CONFIG_TESTS — env wiring (.env.local, function secrets, VITE_* URLs)

Run the local stack check with:

  npm run test:integration -- --live

Track applicability, runner, last result and exclusion reason for every category in
`tests/TEST_REGISTRY.md`.
