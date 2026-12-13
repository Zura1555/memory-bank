## Summary

Queues and Workflows have distinct required roles: Queues provides admission buffering and at-least-once delivery; its consumer starts or recovers a Workflow using the stable job ID; Workflows runs the durable, staged assessment.

Use a transactional Postgres outbox for job creation, quota reservation, and queue-publication recovery. The consumer must handle duplicate Queue delivery: `Workflow.create({id})` throws when that ID is still retained, so recover the existing instance rather than restart it. This prevents duplicate Workflow creation—not exactly-once model billing.

Workflow’s default five retries and ten-minute per-attempt timeout are unsafe defaults for ambiguous billable calls. Persist a per-call reservation/dispatch state before model submission; retry safe infrastructure operations separately, and do not automatically repeat or refund uncertain calls.

## Files

- `.scratch/memory-bank/research/cloudflare-stack-fit.md` — Existing architecture note reviewed for compatibility and to avoid repeating broader Cloudflare/model findings.
- `agent://NeonHyperdriveFit` — Sent the sourced Markdown section. No repository files were changed.

## Architecture

Postgres transaction writes the job, quota reservation, and outbox row. A publisher sends only the job ID to Queues and marks the outbox row published; retrying after an uncertain send is safe because the consumer uses that same ID to create or recover the Workflow. Workflow steps persist compact checkpoints and status in Postgres; large inputs/results stay in Postgres/R2. Keep job status and anonymous ownership separate from Workflow execution state: Workflow retention is temporary, and its instance ID is not authorization.

Key limits: Queue messages max 128 KB, retention defaults to 4 days Paid (max 14 days) and 24 hours Free. Workflow event payloads and non-stream step results max 1 MiB; Paid instance state max 1 GB, with completed state/log retention defaulting to 30 days. Queue and Workflow pricing, retry defaults, limits, and lifecycle behavior are cited in the section sent to the integration agent.

**Primary sources:** [Queues delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/), [Queue limits](https://developers.cloudflare.com/queues/platform/limits/), [Workflow binding API](https://developers.cloudflare.com/workflows/build/workers-api/), [Workflow retries](https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/), [Workflow limits](https://developers.cloudflare.com/workflows/reference/limits/), [Workflow pricing](https://developers.cloudflare.com/workflows/reference/pricing/).