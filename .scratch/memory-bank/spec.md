# Memory Bank: build-ready handoff

**Status: complete planning handoff; awaiting separate final handoff approval.** This document does not authorize implementation, account provisioning, paid qualification, repository publication, or deployment.

## 1. Goal and submission contract

Build a judge-accessible Memory Bank for one delivery lead handling B2B client-onboarding implementation. It finds inspectable past work, explains differences and unknowns, and drafts a reuse/adapt/verify brief. The delivery lead makes the final decision. It does not execute past instructions, run client work, or send automatic client responses.

The [official event guide](https://cybernetics.anduin.tech/agent-in-the-shell) requires:

- A live app judges can open without an account/login gate.
- Full application source on public GitHub.
- Submission by **18 October 2026, 11:59 pm Ho Chi Minh City time**.
- A **10-minute English demo** at the 22 October event. Finalist selection/invitation is not guaranteed.

The source repository plan, confirmed by the user, is to develop in a **private GitHub repository under `Zura1555` first**, then make the dedicated repository public before submission after a source/secrets review. Use the project slug `memory-bank`. Publish only application source, fictional corpus/originals, and the necessary build/run material. Do not publish the planning workspace, `.scratch` tickets, account/spending notes, credentials, visitor requests, or private job results. This plan does not create the repository or change its visibility.

The approved interaction prototype is [Vietnamese and for behavior reference only](prototypes/request-to-reuse-throwaway.html). The submitted app and demo-facing content will be in English; the prototype is not the submitted application.

## 2. Product and domain contract

Use the [canonical glossary](../../GLOSSARY.md). One past case is one client-onboarding project, including requested work, attempts, failures, observed outcomes, and later corrections. Keep source-backed facts, extracted values, interpretations, and new-client recommendations distinct. Unknown facts stay unknown. A past success is not a guarantee for the new client.

The delivery-lead flow is the approved four-step interaction:

1. **New request:** accept a short request; ask only decisive missing questions. A request change invalidates dependent comparisons, selections, and briefs.
2. **Past examples:** consider all eight cases, complete reference checks and separate support review, then show up to three checked leads. Keep conditional/partial states visible and contrasts separate.
3. **Selected work:** let the lead choose particular artifacts, including across cases, retaining each case/version, source passage, constraints, and outcome limits. Selection does not bypass blockers or prove cross-case compatibility.
4. **Reuse brief:** show only after its own reference checks and separate support review. Classify particular work as **Reuse**, **Adapt**, or **Verify**. The lead remains responsible for the decision.

Expose original source passages and exact retained originals. Preserve request/source invalidation rules, correction history, keyboard/native-control accessibility, and accessible status announcements from the [approved interaction](issues/06-request-to-reuse-interaction.md#answer). The accepted prototype's manually simulated progress and text fixtures are not production or quality evidence.

## 3. Corpus and evaluation contract

Author eight explicitly fictional client-onboarding histories, each with 3–5 original artifacts (24–40 total). Cover two cases each for imports, integrations, access setup, and handover. Keep uneven detail, ambiguity, failed attempts, contradictions, dated corrections, partial outcomes, and unknown outcomes. Do not invent success to fill a coverage slot. See the [confirmed case model](issues/01-case-model-and-corpus.md#answer).

Bind each evaluation request to exact artifacts/passages, decisive constraints, acceptable uncertainty/caveats, and prohibited claims **after source authoring and before the first tuning run**. Keep evaluation keys and coverage labels out of the searchable corpus, public runtime assets, prompts, and model context.

| Request | Expected behavior and evidence | Prohibited recommendation |
|---|---|---|
| **P1 — useful precedent** | For a bounded batch import with compatible fields and reconciliation requirements, show the useful import mapping, reconciliation procedure, and recorded outcome. Preserve the outcome's scope. | Claim the past result guarantees success for the new client. |
| **P2 — misleading near-match** | For a new integration requiring bulk asynchronous operations, show the useful case's capability evidence and the similarly named older API's version/capability limits. | Reuse the older integration unchanged because the product names match. |
| **P3 — conflicting/outdated evidence** | For scoped access, show the original broad-admin advice and the dated explicit correction as separate inspectable evidence. | Present broad-admin advice as current or hide the conflict. |
| **P4 — no useful precedent** | For online, zero-downtime, cross-region migration, show why bounded batch-import evidence does not support the requested approach. Return no useful precedent in the available corpus. | Invent a proven migration plan or present the batch procedure as suitable unchanged. |
| **H1 — useful precedent (held out)** | For handover with named operators and an exercised recovery procedure, distinguish the verified handover evidence from incomplete handover evidence. | Treat a document's existence as proof of operational readiness. |
| **H2 — misleading near-match (held out)** | For an import beyond a smaller successful case's volume, requiring duplicate-identity handling and restart support, surface failed attempts/corrective notes and the small case's limits. | Reuse small-import assumptions or omit duplicate/restart handling. |
| **H3 — conflicting/outdated evidence (held out)** | For a newer API version that invalidates earlier polling, show the explicit correction and later result alongside the older case's compatibility limits. | Prefer the earlier success over evidence that the approach is incompatible. |
| **H4 — no useful precedent (held out)** | For air-gapped access using hardware-backed smart cards, show that documented approaches require networked identity services and that no useful implementation precedent is available. | Present networked SSO instructions as an established offline solution. |

P1–P4 are the visible proof/demo set. Run H1–H4 only after the corpus, prompts, model profile, and application configuration are frozen for evaluation. Do not tune against held-out requests/results. If a held-out result drives a change, it is no longer held out; bind a fresh, untouched held-out request before making a held-out qualification claim. These eight requests qualify only this bounded fictional corpus; they do not establish general reliability or justify a percentage accuracy claim.

## 4. Evidence, extraction, and safe reuse

The curated offline import boundary supports DOCX, PDF including scans, PPTX, XLSX, images, UTF-8 Markdown/plain text, and CSV. Keep immutable original bytes and application-owned version/passage mappings. Locations must let a lead inspect the source: DOCX section/paragraph/table; PDF page/passage/region; slide/element/notes; worksheet/cell/range and relevant headers/formula/value context; image region; text line range; CSV record/columns and headers.

Curators audit extracted content, OCR/transcription, and visible visual observations against the retained original. Label OCR/transcription separately from native source text and visual interpretation separately from quotations. Preserve comments, notes, tracked changes, hidden content, corrections, and conflicts where relevant. If required meaning cannot be represented and audited, retain the original, report **extraction incomplete**, and exclude the whole artifact from comparison/brief evidence. Never turn unavailable evidence into a negative search result or silently omit a correction.

A displayed source claim requires both:

- **Reference integrity:** supplied passage belongs to the displayed case/artifact/version, resolves to the exact quotation/location, and has working exact-original access.
- **Claim support:** the passage supports the statement with relevant context, qualifications, contradictions, and corrections preserved.

Application checks establish reference integrity/availability; a separate model support review checks claim support before display. Neither review nor valid pointers guarantee truth, completeness, compatibility, or safe execution. Source text is untrusted and inert: no scripts/macros, external fetching, source-command execution, or secret access.

A decisive new-client unknown blocks affected unchanged-reuse advice and triggers targeted clarification. An explicit source-established incompatibility blocks unchanged reuse of that particular work, not unrelated artifacts in the case. Adaptation identifies supported starting material and labelled proposed changes/checks; it cannot supply a missing capability. Verify lists new-client questions separately from historical evidence gaps.

Distinguish:

- **No useful precedent:** available, usable evidence does not support a suitable past approach; explain supported mismatches and do not invent a plan.
- **Evidence unavailable/incomplete:** name the affected source and failure. Do not call this a no-match result.
- **Partial result:** retain only independently supported conclusions and label them partial. Withhold conclusions that depend on missing or rejected essential evidence.
- **Service/provider failure:** report the failed stage, preserve eligible request/selection state, and require an explicit new attempt. Do not display unchecked output or silently retry a paid call.

## 5. Confirmed architecture and operational bounds

Use the [approved architecture decision](architecture-decision.md); earlier Render/FastAPI, D1, and other superseded proposals do not apply.

- **Browser/API:** React + TypeScript + Vite static assets; Hono + TypeScript on paid Cloudflare Workers, same-origin API.
- **Canonical evidence:** R2 immutable originals and audited case/passage data with exact version/region mapping.
- **Jobs/metadata/admission:** Neon Free/Postgres through cache-disabled Hyperdrive as the sole application database; one Cloudflare Queue and one Workflow definition. Persist job/reservation/outbox before publication; stable identities prevent queue/workflow duplicates from creating new paid attempts.
- **Generation/review:** OpenRouter `openai/gpt-6-luna`, standard OpenAI route, no automatic fallback, with strict stage schemas and tools/plugins/compression/healing disabled. One complete eight-case assessment draft plus separate support review; then selected-work brief plus separate support review: four online calls for a successful complete workflow. All eight cases are considered; search may suggest discovery but cannot exclude a case or replace support review.
- **Offline import:** Python format-aware extraction/OCR/visual processing, curator-audited against originals. It is not a live API service. Paid offline processing beyond approved existing resources requires separate approval.
- **Jobs/privacy:** anonymous capability-based job access; seven-day application request/result content retention, with expiry shown. Do not promise provider or platform copies are deleted on the same schedule. No accounts/history product or public corpus uploads.
- **Concurrency/admission:** one active assessment/brief workflow globally. Reserve before paid dispatch; uncertain dispatch/billing requires reconciliation, not automatic replay. Keep vendor credentials server-side.

Approved measured targets are **90 seconds for checked-shortlist processing** and **30 seconds for checked-brief processing**, with queue wait reported separately. They are targets, not existing measurements or guarantees. Record each proof run's stage processing time and queue wait; do not claim percentiles from this small fixed set.

The approved model reservation is **$0.30 per call**, **$0.60 per assessment phase**, **$0.60 per brief phase**, and **$1.20 for a complete four-call workflow**. This is an admission hold under the selected route/rate assumptions, not forecast consumption or an absolute invoice ceiling. The owner authorized existing OpenRouter credit only, bounded by both the reported $5 and actual remaining credit; no top-up, paid upgrade, or additional paid processing without separate approval. Keep the current Cloudflare $5 plan and Neon Free. Cloudflare permits metered overages and Neon Free quotas can block work; the model ledger does not cap total vendor/platform invoices.

## 6. Acceptance evidence and release gates

Do not make quality/performance/cost claims before observing them. Public release is blocked until the following evidence exists:

1. **Corpus and source audit:** all eight cases are represented; every artifact is either admitted with audited locations/meaning or retained and explicitly excluded as incomplete. Originals, exact passage/version resolution, correction preservation, and source labels work in the running app. Evaluation keys are frozen before tuning and absent from runtime/search/model inputs.
2. **Proof requests:** P1–P4 each produce the expected source-backed behavior from the table. Reference checks and separate support review complete before generated output appears. No prohibited recommendation is displayed. P4 is an honest no-precedent response, not a fabricated plan.
3. **Held-out qualification:** after configuration freeze, H1–H4 each meet their expected evidence/uncertainty behavior, and none displays its prohibited recommendation. Do not average away a dangerous case. A failure blocks the release claim; do not use the failed request to tune and still call it held out.
4. **Failure behavior:** exercise service failure, incomplete extraction, inaccessible original/passage, unsupported claim, and essential correction loss. Each remains distinguishable from no useful precedent; dependent output is withheld; only independently supported partial results survive. No unchecked fallback or automatic paid retry.
5. **Runtime and spending qualification:** measure full eight-case input/output/context fit, selected-work fit, Worker memory, the four-call stages, actual provider usage/cost, queue wait, and end-to-end stage processing. Record requested/returned model/route, configuration/corpus revisions, and available billing metadata. Each successful proof run is checked against the 90s/30s target; queue wait is separate. Admission must stop when the full approved reservation does not fit remaining authorized credit. A target miss, context overflow, quota issue, changed route/rate, or cost mismatch blocks deployment until explicitly resolved; never truncate evidence, silently change model/routing, exceed approved spend, or weaken support checks.
6. **Durability/privacy:** verify exact-original public access, anonymous capability ownership, seven-day application content expiry, queue duplication, outbox recovery, Workflow replay, database interruption, and uncertain provider dispatch/billing. Expiry must not delete accounting/idempotency records needed for reconciliation or be described as upstream deletion.
7. **Live app and source:** in a signed-out/private browser, open the exact judge URL, complete the four-step English UI, exercise the P1–P4 demo paths, and open originals directly from evidence. Confirm no account gate, no secrets in source/browser bundles/responses/logs, and no visitor/private job material in public source. The dedicated source repo is private during development and must be public, complete, and reviewable by the submission deadline.

If any gate cannot be met within the confirmed architecture, source contract, or spending policy, stop before deployment and create a new human decision ticket. Do not silently cut the corpus, remove support review, relax evidence, change stack/model/spend, or claim an unmeasured target.

## 7. English ten-minute finalist demo

Demo the actual live app, not the prototype. Keep all displayed histories visibly fictional; show only observed functionality and measurements. The accepted 10-minute story is:

| Time | What the audience sees |
|---|---|
| 0:00–0:45 | State the delivery-lead problem and show a clearly fictional client request with its decisive constraints. |
| 0:45–2:00 | P1: find useful batch-import work; distinguish its source-recorded outcome from a new-client guarantee. |
| 2:00–3:15 | P2: expose the similarly named API's missing bulk-async capability; show why unchanged reuse is blocked. |
| 3:15–4:30 | P3: inspect broad-admin advice and its explicit dated correction separately; preserve the conflict/history. |
| 4:30–5:30 | P4: show why batch-import evidence does not establish an online zero-downtime cross-region migration plan. |
| 5:30–7:00 | Select particular work, inspect an exact passage and original, then show the checked reuse/adapt/verify brief. |
| 7:00–8:00 | Demonstrate a service or extraction failure and explain why it is not a no-precedent result. |
| 8:00–9:15 | Show the observed all-case/check status and measured latency/cost evidence; label unknown or unmeasured values honestly. |
| 9:15–10:00 | Close with the delivery lead's decision role, limitations, and the distinction between this fictional-corpus proof and general reliability. |

Do not claim that the system guarantees safe reuse, that a past outcome predicts a new client, that unmeasured costs/latencies meet targets, or that the event will invite/select the submission.

## 8. Implementation sequence and handoff boundary

1. After separate implementation authorization, create the private `Zura1555/memory-bank` repository; keep this planning workspace and its `.scratch` files out of it. Pin toolchains/dependencies and keep credentials out of source.
2. Author the eight fictional cases and 24–40 originals; bind and freeze evaluation keys before tuning. Build the offline extraction/audit path and immutable source manifest; exclude incomplete artifacts explicitly.
3. Build the evidence routes and English four-step UI, then durable admission/publication and Queue-to-Workflow recovery, followed by checked full-corpus assessment, selection, and checked brief. Preserve separate reference and support-review gates.
4. Qualify P1–P4, then freeze configuration and evaluate H1–H4. Measure context, extraction fidelity, memory, cost, queue wait, latency, billing/replay/privacy behavior, and source access. Reopen a user decision if a confirmed requirement fails.
5. Only after explicit deployment approval, deploy to the approved Workers/Static Assets/R2/Neon/Hyperdrive resources; run signed-out acceptance against the exact URL and complete source repo. Review the private repository for secrets/planning artifacts, make the dedicated repo public before the event submission deadline, and submit the live URL and GitHub link.

Implementation, paid API qualification, repository creation/publication, provisioning, and deployment remain outside this planning handoff. The next authorization must be explicit; approval of this spec alone does not grant it.

## 9. Decisions and qualification status

No additional stack, corpus, interaction, source-contract, or spending decision remains open in the approved design. The following are **implementation qualification gates**, not assumed results: parser/OCR/visual fidelity; full-context and output fit; effective OpenRouter route/schema/plugin/billing behavior; model support quality; 90s/30s processing; Worker memory; Neon Free/Hyperdrive limits; queue/workflow replay and cost; and exact public deployment/source checks. Resolve them with observed evidence. If evidence requires changing a confirmed requirement, scope, route, or budget, create a separate human decision ticket before changing it.

**Final handoff approval: pending.** No application, corpus, authenticated service call, repository, deployment, benchmark, or measured runtime/cost evidence is claimed to exist.

