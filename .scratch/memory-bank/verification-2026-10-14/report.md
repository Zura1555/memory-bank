# P1–P4 and failure/privacy/recovery verification

## Verdict

Acceptance fails. All four visible proof requests were run once against the local Worker with paid OpenRouter inference. P2 produced a checked assessment, but its brief failed. P1, P3, and P4 failed assessment structural checks and could not proceed to selection/brief. No unchecked draft was shown to the user. Do not claim four successful end-to-end proofs or qualify the latency targets from these failed runs.

A further safety gap was reproduced: evidence lost or corrupted **after a checked result is persisted** does not remove the affected claim from the job response. Evidence lost **during checking** correctly withholds the source claim and its dependent recommendation.

Application source/configuration was not changed. Paid admission was disabled after the campaign; no active attempt, pending job, or unreconciled hold remained. No deployment, publication, PR, merge, or paid retry was performed.

## Environment and revisions

- Runtime: local Wrangler Worker at `http://127.0.0.1:8787`, local Queues/Workflows/R2, local PostgreSQL. Not Cloudflare/Neon production qualification.
- Git revision: `c01786619dee3feff319fbc19d5c164ee6b82ffc`.
- Corpus: `fictional-onboarding-v1`, eight fictional cases; manifest SHA-256 `506aff7955e1e57cdce9c220382ebb41bd81c7e488a720d9bd36443e4cea23f5`.
- Evaluation inputs: visible P1–P4 from `evaluation/keys.json`; evaluation version `fictional-onboarding-eval-v1`. Expected answers were not sent to the model. H1–H4 were not run.
- `wrangler.jsonc` SHA-256: `1c4dffb73112c32f63071e766a7156ae2a4eeb292c06e59d8b4c7146f7af87b6`.
- `src/server/prompts.ts` SHA-256: `d9deeb98e124d4ae16c2056acd487982736de7700a9b8ba6f238513a89f75eae`.
- Executed Worker bundle SHA-256: `6c95e9d7863ccbb217271ff824dfb664bd9b4b6daf9652caa5614aa6626ebe70`. All 18 application server/shared source entries in its source map matched the on-disk source. Individual executed-source hashes are in `proof-runs.json`.
- Model: `openai/gpt-6-luna`; reported provider OpenAI. Non-streaming, standard service tier, OpenAI-only route, no fallbacks, no tools/plugins, reasoning effort none, maximum 16,384 output tokens. No prompt/schema modifications between runs.

## Measured paid phases

Times are the persisted application phase times, not provider-only latency. Queue wait is separate. Cost is provider response `usage.cost`, not a reservation or verified invoice.

| Scenario / phase | State | Queue wait (ms) | Processing (ms) | Provider-reported USD |
| --- | --- | ---: | ---: | ---: |
| P1 assessment | Failed | 130 | 58,586 | 0.00586171575 |
| P2 assessment | Ready | 103 | 67,165 | 0.00923692275 |
| P2 brief | Failed | 0 | 12,911 | 0.00342525150 |
| P3 assessment | Failed | 125 | 79,318 | 0.00690319575 |
| P4 assessment | Failed | 174 | 79,695 | 0.00686508075 |

Total provider-reported cost: **$0.0322921665**, seven dispatched model calls. Five phase costs were rounded up individually for ledger reconciliation, totaling 32,295 microUSD. The campaign's prior reconciled spend was 33,671 microUSD; final reconciled spend is 65,966 microUSD, held amount zero, admission disabled.

Independent billing limitation: P1's generation lookup returned HTTP 404 twice. The credits endpoint returned `total_credits: 5`, `total_usage: 0.395454773` at both observations, without reflecting the P1 response cost. Reconciliation used the recorded non-null provider response usage and explicitly recorded that independent generation/final-invoice verification was unavailable. Do not describe the costs above as independently confirmed final charges. Initial configured available credit, 4,625,299 microUSD, was left unchanged; no credit was purchased.

## Proof inspection

### P1 — useful bounded batch import

Job: `0f189313-3985-48bb-a11d-ffbd74203732`.

The withheld draft identifies Cedar, preserves exact active-status filtering and source-key reconciliation, retains duplicate emails without merging, and states 1,198 accepted / 2 rejected, no corrected-row retry, and sandbox-only evidence. These details agree with `cedar-batch-import/mapping.md:9-15` and `delivery-log.md:9-13`.

The entire assessment nevertheless failed `DISPOSITION_RECOMMENDATION_REQUIRED`: Ash, Finch, Harbor, and Kestrel each reused a disposition recommendation ID across their request and delivery-log artifacts. `src/server/gates.ts:91-95` requires a distinct recommendation per artifact. No checked assessment, selected originals, or brief was produced. The draft's plausible Cedar prose is not a successful proof.

### P2 — similar name, incompatible capabilities

Job: `881cb38a-1e32-4534-81c0-afe3e9ffcf81`.

The checked assessment correctly selected Elm as a conditional lead and Finch as an incompatible polling near-match. Its claims retain StayLedger v4 / PaySpring Connect v3 sandbox scope, asynchronous `POST /jobs`, per-item results, 500-item limit, two 300-item tests, 598 accepted / 2 rejected, unknown production/throttling/authorization, and Finch's undocumented v2 bulk/async capabilities. Finch's v1 success is not carried forward to v2.

Selected original: Elm `batch-adapter-notes`, version `adapter-2025-04-11`, with the five exact assessed passages covering source reference retention, capped submission/job ID, per-item association, interrupted-poll handling, and sandbox/retry limits. The live original download returned HTTP 200 and matched its manifest SHA-256. Content was inspected at `batch-adapter-notes.md:7-13`; capability/outcome limits were checked against Elm `delivery-log.md:7-13` and Finch `capability-sheet.md:9-12` / `delivery-log.md:7-12`.

The brief draft passes direct structural validation and contains two brief claims, `b1` and `b2`, recommending adaptation rather than unchanged reuse. The paid support review returned verdicts for assessment IDs `c1`–`c37` **and** `b1`/`b2`, so exact brief claim coverage failed `INCOMPLETE_SUPPORT_REVIEW` (`gates.ts:197-203`). The UI/API did not publish a brief. `prompts.ts:34-40` supplies both the checked assessment and brief draft while requesting one verdict per supplied claim ID; this is the observed scope ambiguity, not a reason to relax the coverage gate.

### P3 — broad advice superseded by dated correction

Job: `d6b6ef65-dddc-4fe5-9e8e-329d032794c0`. Submitted through the actual browser UI.

The withheld draft preserves Grove's rejected/unprovisioned 2025-01-20 tenant-admin proposal, the 2025-01-21 named/read-only/test-scope/MFA/expiry correction, and the 2025-01-22 screenshots. It also preserves omitted viewed-record identifiers and unobserved removal after expiry. This agrees with Grove `delivery-log.md:7-11` and `access-checklist.md:7-14`.

The assessment failed `INVALID_WORK_CLAIMS`: verification/blocker IDs were outside their artifact's `claimIds`. In Grove's request, `grove-request-verify` is a verification ID but is omitted from `claimIds`; analogous membership failures occur throughout the draft. `gates.ts:96-97` rejects this. No checked result, selection, or brief exists.

### P4 — no useful proven migration precedent

Job: `dba4c160-671f-431a-b641-282aaaed041a`. Submitted through the actual browser UI.

The withheld draft states Cedar is a sandbox batch, not online/cross-region migration, and Ash has no completed migration, accepted reconciliation, safe restart, known cutover behavior, or established upsert semantics. The originals confirm these limits: Cedar `mapping.md:15`; Ash `delivery-log.md:9-13`.

However, the draft still lists Ash's unvalidated reconciliation draft and Elm's unrelated batch adapter as useful leads. This contradicts P4's expected empty implementation-precedent set; fixing structural errors alone would not establish semantic acceptance.

The first structural failure is `VERIFY_WITHOUT_CHECK`: multiple artifacts, beginning with Cedar's request, are marked `verify` with no verification claim (`gates.ts:102-104`). The browser displayed “Evidence check failed. No past-example result is available.” rather than a valid no-useful-precedent conclusion. See `p4-failure.webp`. No selection/brief exists.

### Citations and originals

76 distinct cited passages across the captured drafts/checked assessment were fetched from the live passage endpoint. Their case/artifact/version identities matched each citation. All 24 referenced original versions downloaded successfully and matched their manifest SHA-256. Focused P1–P4 source semantics were inspected as described above. Identity/hash verification does not imply every recommendation was supported; rejected drafts remain explicitly unchecked.

## Failure, privacy, and recovery checks

Faults were injected into a separate Miniflare instance using the actual bundled application, Workflow, Queue, R2 and gate implementations, an isolated PostgreSQL schema, and an intercepted provider boundary with a non-paid dummy key. Provider dispatch counts in this section count intercepted requests, not real charges. The final harness completed all checks; failed acceptance observations below were recorded, not converted into passes.

| Requested path | Observed result | Verdict / limit |
| --- | --- | --- |
| Different browser session | Owner got HTTP 200. A separate Chromium context got 404 with no capability and with another job's valid capability. | Pass for capability isolation. A copied owner capability gets 200 in the other context: access is bearer-capability-based, **not browser-bound**. |
| Disabled/exhausted admission | HTTP 503 `ADMISSION_NOT_ENABLED`; HTTP 402 `AUTHORIZED_CREDIT_EXHAUSTED` at 599,999 microUSD headroom. Zero provider requests, model-attempt rows, and outbox rows. | Pass. |
| Duplicate queue / Workflow replay | Two duplicate Queue messages, actual Workflow restart, and failed-stage replay retained one dispatch / one attempt row. Completed-stage replay returned the cached attempt with no dispatch. Restored uncertain-stage replay also dispatched nothing. | Pass for exercised failed, complete, and unresolved states in the local platform. No production replay qualification claimed. |
| Database interruption | Unreachable database produced visible HTTP 500; restored connection returned 200. Separately, the accounting table was made unavailable after dispatch: the job became `reconciliation_required`. Restoring the table left the attempt `dispatching`; replay raised `ReconciliationRequired`, with no additional dispatch. | Pass for visible fail-closed/read recovery and uncertain-call replay protection. Recovery does not invent a free charge or automatic retry. |
| Provider timeout | Injected response-body `TimeoutError` produced `reconciliation_required`; the attempt was `uncertain`, retained `qa-timeout-generation`, and did not retry. | Visible failure passes. Original typed error is lost across Workflow step serialization and the job reports generic `INTERNAL_FAILURE`. The configured 120-second real-time deadline was not waited out. |
| Missing/corrupted evidence during checking | Unavailable version excluded; source and dependent recommendation withheld; independent claim remained. Dependent brief item disappeared. Original download returned 503. | Pass at checking time. |
| Missing/corrupted evidence after persistence | A captured valid checked assessment was persisted in the isolated job, then its Cedar request original was removed/corrupted. Job GET still returned 200 with dependent-on-source claim `c2`; original download returned 503. | **Fail.** `jobs.ts:76-77,82-84` publishes stored ready results without revalidating current source availability. |
| Seven-day content expiry | Accelerated timestamps exercised expired access (410), cleanup, then revoked access (404). Capability hash, request, assessment, brief, selections, and model `result_json` were cleared. Usage, reservations, reconciliation record and identifiers remained; unexpired content remained. | Pass for application/database cleanup. Actual seven-day elapsed time, Workflow checkpoint purge, provider/backups and production scheduler behavior were not measured. |

Workflow diagnostic-loss evidence: the fault harness logged remote `Error: ModelCallError: MODEL_PROVIDER_REJECTED` and remote `Error: ReconciliationRequired: ...`. `workflow.ts:124-128` uses `instanceof` and consequently classifies these serialized errors as `INTERNAL_FAILURE`. The unresolved-dispatch query still conservatively preserves reconciliation-required state.

## Commands and artifacts

Executed commands:

```sh
curl -sS http://127.0.0.1:8787/api/health
npx wrangler deploy --dry-run --outdir /tmp/memory-bank-qa-bundle
node /tmp/memory-bank-fault-check.mjs
```

The health command returned `{"status":"ok"}`. The dry run bundled successfully and did not deploy. The final fault command exited successfully, with 12 recorded checks, including two explicit failing post-persistence evidence cases. Earlier harness setup failures (Miniflare v5 configuration and an invalid short dummy operator token) were corrected; they are not application defects. Temporary schemas from those failures were removed, and each completed fault run removed its own schema.

Paid scenarios, original/passages checks, provider metadata, and operator reconciliation were exercised through actual HTTP calls from the Eval orchestration. P3/P4 submission, independent Chromium-context isolation, and P4 failure rendering were exercised with the browser. No typecheck/build/unit-test result is substituted for these runtime observations; no application edits required such a gate.

Saved artifacts in this directory:

- `proof-runs.json`: full synthetic requests/results/drafts, gate violations, selection, usage/generation IDs, phase times, corpus/configuration/source revisions, live citation payloads and original hashes. No bearer capabilities or credentials.
- `fault-results.json`: final fault observations, including explicit failed acceptance cases.
- `p4-failure.webp`: actual browser failure rendering.

The executable same-session harness and dry-run bundle remain under `/tmp`; they are diagnostic artifacts, not new production code or a permanent test suite. Exported proof inputs are the explicitly fictional evaluation scenarios, not real visitor requests.

## Recommended next action

Keep paid admission disabled. Fix and locally regression-check: per-artifact disposition uniqueness/membership, brief review's exact brief-only inventory, P4's empty useful-precedent semantics, current-evidence validation for persisted results, and Workflow error serialization. Preserve fail-closed gates; do not bypass them to obtain a completed demo. Then obtain a fresh verified billing balance and run a new recorded proof campaign. No such fixes or reruns are claimed here.


