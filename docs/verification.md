# Verification record

**The offline suite passes on the current staging candidate.** The end-to-end Cedar agent demo passed on the earlier `50c8009` main revision, with real local infrastructure and four synthetic model responses; it has not been rerun on staging, which decomposes each phase into more calls. Live inference and paid qualification were not tested.

## Current checkout check: 2026-12-13

| Check | Observed result | Scope |
| --- | --- | --- |
| `npm run typecheck` | Passed | TypeScript contracts compile. |
| `npm test` | 159 Node and 3 Python tests passed | Deterministic checks include HTTP source identity and bytes, exact-selection gates, export content and missing-capability rejection, and bounded repair. Provider responses in these checks are synthetic or loopback fixtures. |
| `npm run build` | Passed; Vite warned about the 613.28 kB client chunk | Worker and browser assets built locally. No deployment. |
| Cedar agent smoke on `50c8009` ([runtime thread](https://ampcode.com/threads/T-01a26f70-b843-756a-a84a-406dbd837742)) | Passed on that revision only: receipt and owned polling, exact passage inspection, explicit version/passage selection, one checked Adapt item, and valid JSON and Markdown packs. The downloaded original matched its SHA-256. | Real local Worker HTTP, PostgreSQL 17, and Miniflare R2/Queue/Workflow. Four intercepted synthetic responses; zero paid calls. No route or API contract changes. |
| Production read-only probe (runtime thread) | Health, model metadata, source inventory, and one Cedar original hash verified | Also verified `404 JOB_NOT_FOUND`. No job submission, production write, or deployment. Does not establish live admission or current model behavior. |
| `src/server/ledger.smoke.ts` (disposable PostgreSQL) | Reconciliation and terminal workflow recovery sections passed; the run then fails at the incomplete-output (`MODEL_OUTPUT_TOKEN_LIMIT`) fixture | Unchanged staging fails at the same fixture, so later ledger sections are unverified on this candidate. |
| Fresh paid inference or qualification | Not run | No upstream model calls. |

On `50c8009` the Cedar smoke also verified disabled admission (`503 ADMISSION_NOT_ENABLED`), missing capability (`404`), pre-ready pack denial (`409`), and rejection of a wrong passage (`422 INVALID_SELECTION_PASSAGE`). Reposting the identical brief selection returned `ready` with no extra model call. This confirms same-selection reuse on that job, not a fresh rerun on the same ledger.

For reproducible offline checks, install with `npm ci` and run the first three commands. See the [server runbook](../src/server/README.md#single-bounded-targeted-repair) for disposable PostgreSQL and fixture-backed Worker smokes. Use the [agent guide](agent-workflow.md) for the demo path. Keep candidate identity, fixture/replay/live mode, and skipped checks with each result.

## Historical evidence, scoped to its candidate

- [Earlier Cedar smoke attempts](https://ampcode.com/threads/T-01a26f70-b843-756a-a84a-406dbd837742) did not complete: an intercepted assessment draft reached `reconciliation_required`, a harness assertion expected `400` instead of the correct `422`, and a reused scratch ledger denied credit (that `402` credit gate has since been removed; recorded credit is accounting only). The completed run used a fresh disposable ledger; it does not establish repeat-run behavior on the previous ledger.
- [PR #57 integration](qualification-2026-10-15.md#pr-57-main-integration--2026-10-19-offline-verification-only) recorded real Worker/Queue/Workflow/R2/PostgreSQL tests with intercepted provider responses, including bounded repair and exact exports. It did not qualify the model.
- [Issue #32 untouched evaluation](qualification-2026-10-15.md#fresh-untouched-evaluation-on-merged-main--failed-no-post-result-tuning-issue-32) failed on `daa3046`. A later source candidate and passing offline tests do not change that verdict. No fresh untouched pass is recorded.
- [Issue #36 timing result](qualification-2026-10-15.md#fifth-qualification-on-candidate-af0f95d--all-targets-met-with-valid-checked-briefs-issue-36-closable) met the targets on its recorded cases and candidate. That result is not a latency guarantee for other requests or revisions.
- [Workbench UI runs](workbench-2026-10-15.md) and [palette checks](anduin-palette-2026-10-15.md) record dated browser evidence. Replay or browser fixture results do not prove fresh inference or a deployed build.

For a new paid qualification claim, freeze the candidate, profile, corpus, requests, and criteria before execution; preserve unchanged captures and independent grades. Use new untouched requests for a fresh held-out claim, obtain separate approval for the exact paid run, and record failures or uncertainty alongside passes. Follow the [campaign runbook](../src/server/README.md#offline-issue-32-exposed-campaign) for the issue #32-specific exposed gate.
