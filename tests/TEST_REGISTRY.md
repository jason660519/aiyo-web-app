# aiyo-web-app test registry

All tests live under `tests/` in the 42 protected categories (`tests/TEST_CATEGORIES.json`). This registry records applicability, runner, last result and the reason for exclusions, as required by `GOV-003`. Empty categories are never passes.

Last updated: 2027-01-01

## Summary

- Implemented and runnable in this pass: `01_UNIT_TESTS`, `21_SMOKE_TESTS` (`npm test`, PASS).
- Implemented, requires local Supabase pilot stack: `03_INTEGRATION_TESTS` (`npm run test:integration`, PASS).
- Applicable but not yet implemented: `02`, `07`, `08`, `14`, `15`, `17`, `22`.
- Excluded with reason: all remaining categories (see table).

## Registry

| Category | Applicability | Runner | Last result | Reason / evidence |
|---|---|---|---|---|
| `01_UNIT_TESTS` | Applicable (implemented) | npm test | PASS (2027-01-01) | tests/01_UNIT_TESTS/services.test.mjs: catalogue, prices and selection rules only; other src modules not covered. |
| `02_COMPONENT_TESTS` | Planned | — | Not a pass | React components not yet tested; no DOM test harness installed. |
| `03_INTEGRATION_TESTS` | Applicable (implemented) | npm run test:integration | PASS (2027-01-01) | tests/03_INTEGRATION_TESTS/local_verify.py requires the local Supabase pilot stack and an `aiyo-database` checkout. |
| `04_FUNCTIONAL_TESTS` | N/A (excluded) | — | Excluded | No browser E2E framework; smoke only proves build and page load. |
| `05_CONTRACT_TESTS` | N/A (excluded) | — | Excluded | No external API contract; Supabase RPC checks live in 03 local_verify.py. |
| `06_ACCEPTANCE_TESTS` | N/A (excluded) | — | Excluded | No approved user-acceptance criteria for the pilot. |
| `07_REGRESSION_TESTS` | Planned | — | Not a pass | No regression suite; smoke is a release gate only. |
| `08_UI_UX_TESTS` | Planned | — | Not a pass | Assistant tab, model picker and upload flows are currently manual. |
| `09_USABILITY_TESTS` | N/A (excluded) | — | Excluded | Manual usability study; not a code test. |
| `10_PERFORMANCE_TESTS` | N/A (excluded) | — | Excluded | No performance budget or benchmark target defined. |
| `11_BENCHMARK_TESTS` | N/A (excluded) | — | Excluded | No benchmark target defined. |
| `12_PENETRATION_TESTS` | N/A (excluded) | — | Excluded | No security test harness; Supabase RLS review is manual. |
| `13_THREAT_MODELING` | N/A (excluded) | — | Excluded | No threat model document yet. |
| `14_STATIC_ANALYSIS` | Planned | — | Not a pass | No eslint/TypeScript static-analysis step configured. |
| `15_LINT_TESTS` | Planned | — | Not a pass | No linter installed; tests/15_LINT_TESTS is empty. |
| `16_FORMAL_VERIFICATION` | N/A (excluded) | — | Excluded | Formal verification is not used for this UI client. |
| `17_COVERAGE_TESTS` | Planned | — | Not a pass | No coverage tooling installed. |
| `18_MUTATION_TESTS` | N/A (excluded) | — | Excluded | No mutation testing tool. |
| `19_FUZZ_TESTS` | N/A (excluded) | — | Excluded | No fuzz targets or tooling. |
| `20_PROPERTY_BASED_TESTS` | N/A (excluded) | — | Excluded | No property-based test tooling. |
| `21_SMOKE_TESTS` | Applicable (implemented) | npm test | PASS (2027-01-01) | tests/21_SMOKE_TESTS/smoke.mjs: vite build + served page/asset load; SMOKE PASS. |
| `22_CONFIG_TESTS` | Planned | — | Not a pass | Env wiring (.env.local, VITE_* URLs) is not automated. |
| `23_TAP_COMPARE` | N/A (excluded) | — | Excluded | No traffic replay or capture. |
| `24_SHADOWING` | N/A (excluded) | — | Excluded | No production traffic shadow. |
| `25_LOAD_TESTS` | N/A (excluded) | — | Excluded | Local pilot only; no load target. |
| `26_SOAK_TESTS` | N/A (excluded) | — | Excluded | Local pilot only; no soak target. |
| `27_CANARYING` | N/A (excluded) | — | Excluded | No production deployment canary. |
| `28_TRAFFIC_SHAPING` | N/A (excluded) | — | Excluded | No traffic shaping layer. |
| `29_FEATURE_FLAGGING` | N/A (excluded) | — | Excluded | No feature-flag system. |
| `30_RELEASE_MONITORING` | N/A (excluded) | — | Excluded | No release monitoring or SLO. |
| `31_EXCEPTION_TRACKING` | N/A (excluded) | — | Excluded | No exception-tracking service configured. |
| `32_TEEING` | N/A (excluded) | — | Excluded | No trusted execution environment. |
| `33_A_B_TESTS` | N/A (excluded) | — | Excluded | No A/B experimentation. |
| `34_CHAOS_TESTING` | N/A (excluded) | — | Excluded | No chaos tooling. |
| `35_DYNAMIC_EXPLORATION` | N/A (excluded) | — | Excluded | Exploratory testing is manual. |
| `36_PROFILING` | N/A (excluded) | — | Excluded | No profiling harness. |
| `37_TRACING` | N/A (excluded) | — | Excluded | No distributed tracing. |
| `38_LOGS_EVENTS` | N/A (excluded) | — | Excluded | No log/event assertion tests. |
| `39_SLO_MONITORING` | N/A (excluded) | — | Excluded | No SLO defined. |
| `40_REAL_USER_MONITORING` | N/A (excluded) | — | Excluded | No RUM tool. |
| `41_AUDITING` | N/A (excluded) | — | Excluded | No client-side audit log. |
| `42_ONCALL_EXPERIENCE` | N/A (excluded) | — | Excluded | No on-call process for the local pilot. |

## Runner entry points

```bash
npm test                    # 21_SMOKE_TESTS/smoke.mjs (vite build + served page check)
npm run test:integration    # 03_INTEGRATION_TESTS/local_verify.py (needs local Supabase pilot stack)
RUN_LOCAL_VERIFY=1 git push # pre-push hook: npm test, plus integration when set
```
