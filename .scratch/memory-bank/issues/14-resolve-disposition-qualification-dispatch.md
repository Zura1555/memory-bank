# Resolve the uncertain disposition-qualification dispatch before further paid admission

Type: task
Status: ready-for-human
Assignee: owner
Parent: ../map.md

## Context

The requested independent artifact-disposition classification change is implemented and locally verified on `fix/independent-artifact-dispositions`, based on pulled Memory Bank main `50303f3`. Tests, direct runtime/Worker/UI withholding, recovery, and retention checks passed. The visible qualification campaign stopped on its first P1 draft dispatch; P2–P4 and exact-cost qualification remain blocked. Deployment remains separately gated.

## Evidence

- Job: `2a5f2f67-627a-4ec6-a83b-e11888a820a0`.
- Reservation: `791dbc69-ce9d-4a93-8a23-31df1b5c43af`.
- Model attempt: `de6faa33-2327-402e-b541-93a41439c8ae`.
- Provider generation header: `gen-1792078484-aIZPi2qwmCiY90vXXm6Q`.
- Queued `2026-10-15T15:34:43.679Z`; processing started `15:34:43.802Z`; terminal application state at `15:36:32.934Z`: `reconciliation_required`, `MODEL_DISPATCH_UNCERTAIN`.
- Queue wait 0.123537 s; processing 109.131730 s. No accepted draft, support review, assessment, or brief.
- Repeated authenticated, read-only provider generation lookups returned 404. Credit total usage remained USD 0.674417648 before/after, but that is not evidence of terminality or a zero charge.
- Admission disabled; 600,000 microUSD held; zero reconciled campaign spend; active-reservation lock retained. No reconciliation, retry, purchase, or fallback.
- Duplicate outbox delivery and an actual local Workflow restart created no new model attempt. Original task-local R2 corruption was restored exactly. Synthetic smoke content was expired and cleared.
- Task-owned Worker/browser stopped; PostgreSQL ledger retained. Private local backups: `/tmp/memory-bank-dispositions-before.sql`, `/tmp/memory-bank-dispositions-after.sql`; private runtime evidence: `/tmp/memory-bank-dispositions-runtime.json`. Do not commit these files or capabilities.
- Full candidate hashes and check evidence: `/home/tuantran01/.omp/wt/memory-bank-independent-dispositions/docs/qualification-2026-10-15.md`, final section.

## Required owner/provider evidence

Obtain a terminal provider record for this exact dispatch, including exact actual charge (or explicit authoritative terminal/no-charge evidence). The missing generation response and unchanged balance must not be converted into an assumed zero-dollar reconciliation. If provider support supplies a different generation identity, verify its timestamp, model, and request association before assigning it to this reservation.

Once evidence is available, reconcile this reservation using the existing authenticated operator endpoint and record the provider proof. Verify no hold/active work remains before a separately controlled next admission. Complete the visible P1–P4 campaign and exact-cost checks on the frozen candidate; any prompt/configuration change requires a new candidate and visible qualification before held-out evaluation. Do not bypass support review or silently relabel work to obtain readiness.

## Acceptance

- Exact terminal dispatch/billing evidence is recorded and the reservation is safely reconciled; no guessed zero cost.
- All visible P1–P4 and assessment-to-brief qualification gates are exercised on the recorded configuration, with actual charges and latency, or a new human-approved architecture decision explicitly changes the failing requirement.
- Held-out evaluation stays closed until its prerequisites pass; no tuning against held-out results.
- PR publication, deployment, and public release are not claimed from the current blocked run.


