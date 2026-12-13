# Handoff: false “requirement unknown” in checked comparisons

## Start here

Implement the shared semantic-contract fix, not a sandbox-specific rule. No fix has been implemented. First run the offline replay below: it currently fails because an authentic false-absence claim survives the real parser, review validation, gates, and owned-job revalidation.

The latest user asked to verify the remaining defect with production AI enabled. Verification is complete: **one fresh production generation handles sandbox correctly, but the original bad generation still passes current repository gates.** A fresh success is not a fix or a reliability qualification.

## Evidence and current state

### Fresh production check — 2026-10-16

- Live app: https://memory-bank.zura-tran.workers.dev. Submitted the original P1 request once through actual Chromium. Job `5be10ca3-e6a2-44a9-a654-2e742e68402e` reached `ready`; both assessment model stages completed. No brief was submitted.
- Processing: 86.556 seconds; queue wait: 10.905 seconds. Eight cases, 66 accepted claims, 39 withheld. These counts do not establish overall semantic quality.
- Draft comparison index 1 quoted `bounded sandbox batch import`, used `relation: match`, and said: “The past sandbox boundary matches the requested sandbox environment; production applicability is not requested or established.” Independent review supported its requirement, evidence, assessment, and implication. The accepted API result and real rendered table retained it. DOM assertions passed; screenshot visually inspected.
- Genuine unknown preserved: product/version was not stated and remained Unknown. New-client key/field compatibility still required confirmation; recognizing a request was not treated as proof of a provisioned capability.
- Active Worker deployment: `f1a15a89-1dda-4af0-abb3-e2e34fc2d6b0`, version `085a8541-5e70-4392-afac-9c7bfb04e9e4` at 100%. Its deployed Git SHA was not established. Admission was already enabled and was not changed. No billing monitoring, reconciliation, deployment, or held-out evaluation was performed.

Private evidence directory, outside Git:

```text
/home/tuantran01/.local/state/memory-bank/production-requirement-check-2026-10-16T15-15-05-208Z/
```

Read `verification.json` for the bounded findings; `captured-model-outputs.json` for original production draft/review; `assessment-result.json` for the checked result; `browser-comparison-rows.json` and `comparison.webp` for the actual UI. `private-admission.json` contains the visitor capability: never print or publish it.

### Original captured failure and deterministic replay

Exact request:

> A client needs a bounded sandbox batch import of about 1,200 active supplier rows, with compatible CSV fields, source-key reconciliation, duplicate-email visibility, and accepted/rejected counts. What prior work is relevant, and what limits must remain explicit?

Original job: `e0f3666c-6c37-4610-87a5-f43699e63d25`. Cedar environment comparison index 3 had `requirementQuote: null`, `relation: unknown`, and empty request quotations. Its assessment said:

> The current request does not state whether the new run is sandbox or production, so environment compatibility is unknown.

The original independent review marked `comparison-3-evidence`, `comparison-3-assessment`, and `comparison-3-implication` supported. The UI showed “Unknown — not stated in this request.” This contradicts the explicit request. Original outputs remain unmodified.

Run the existing private replay; no provider, database, or Worker is required:

```bash
node --experimental-transform-types \
  /home/tuantran01/.local/state/memory-bank/production-requirement-check-2026-10-16T15-15-05-208Z/replay-requirement-defect.mjs \
  /home/tuantran01/anduin/memory-bank \
  /home/tuantran01/.local/state/memory-bank/memory-bank-qualification-20261016141053-ea0ab901/p1-captured-model-outputs.json
```

Observed result: exit 1, `FALSE_UNKNOWN_REQUIREMENT_ACCEPTED`, `falseUnknownAccepted: true`. The replay verifies all 24 local original hashes through `loadCorpus`, binds the unchanged manifest SHA, and uses the authentic draft and supported review verdicts. It yields the original 96 accepted / 25 withheld claims across eight cases. This is not a manually supplied rejection test.

Pinned corpus: `fictional-onboarding-v2`; SHA-256 `fbc1d4ae92275efafb23b660446ac78a4b6c624e4ce603d67d2d320e142b63ca`.

## Implementation seams

Paths below are relative to the application checkout.

| Seam | Current behavior |
| --- | --- |
| `src/server/prompts.ts:29-31` | Draft supplies an exact requirement quotation, or null when unstated. |
| `src/server/prompts.ts:38-62` | Review already receives the unchanged full request, complete draft, and every claim target. This is not a missing-request forwarding bug. |
| `src/server/schemas.ts:76-79,164-179` | Null requirement only permits Unknown and generates no requirement claim. The assessment then depends only on historical evidence, not a reviewed requirement assertion. |
| `src/server/gates.ts:116-160,342-343` | Supplied quotations are exact-substring checked; empty arrays have nothing to check. Structure/dependency checks accept null + Unknown, then retain the row if its claims pass support review. They do not independently establish that absence is true. |
| `web/main.tsx:415-425` | Renders null as “Unknown — not stated in this request.” Display is faithful to the accepted semantic error; changing wording alone is not a fix. |

Use `src/server/gates.test.ts` for existing complete eight-case corpus/draft patterns. Trace shared callers before changing exported contracts. No design/schema/prompt change has been selected yet.

## Acceptance criteria

1. A stated requirement cannot be accepted and displayed as unstated. Cover the omission path, not merely a manually injected unsupported verdict that exercises existing withholding.
2. Genuinely absent requirements remain honest Unknowns. Explicitly unconfirmed requirements remain stated-but-unconfirmed; neither becomes a proven capability or authorization.
3. Preserve exact source/version/passage and request-quotation checks, dependent withholding, independent outcome/disposition review, all-eight-case assessment, and the four-call assessment/brief workflow.
4. Fix the shared request/review contract, not P1: no sandbox substring guard, benchmark answer hardcoding, captured-output repair, label substitution, comparison removal to hide the defect, or weakened evidence checks. Keep held-out content closed.
5. Prove the changed parser/review/gate path and actual rendered comparison. Retain a minimized consumer-visible regression; raw private captures stay outside source/PR artifacts. A new prompt/schema is a new candidate, not qualified by either historical run.

## Checkout and publication

- Ordinary checkout: `/home/tuantran01/anduin/memory-bank`, `main` at `45db088a073267f57a587d95e216c45497ef0bc6`; clean when checked for this handoff. Earlier user edits to README/production smoke are now reflected in this evolved checkout; do not overwrite them with the older worktree.
- Existing diagnostics/disclosure worktree: `/home/tuantran01/.omp/wt/memory-bank-diagnostics-disclosure`, branch `fix/dispatch-diagnostics-disclosure`, published head `86f0dc50dcc47201ee4398c70d5bda61b7433cb0`. PR #23 remains OPEN, unmerged: https://github.com/Zura1555/memory-bank/pull/23. Do not assume it is deployed.
- Start semantic implementation from current main in a task worktree, or deliberately integrate/rebase after inspecting branch relationships. Follow Poteto worktree/publication instructions before code edits. No application source, tracked docs, commit, or PR was changed during this verification.
- Production deployment secrets are private `.dev.vars.production`; direct database connection is private `.env.production`. Never print, commit, or copy credentials into a handoff. Pushes to main auto-deploy: do not merge/push main as part of verification.
- Existing `npm run smoke:production` requires admission CLOSED and includes a POST intended to be rejected. It is not the enabled-AI reproduction command; do not run it blindly against enabled production.

Keep the existing durable local campaign volume and immutable captures. Billing tracking remains stopped. P1 brief, P2–P4, held-out evaluation, and full memory/quality qualification are still incomplete. Further verification is not authorization for purchases, a full campaign, merging, or deployment.


