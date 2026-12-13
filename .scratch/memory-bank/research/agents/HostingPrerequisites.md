**Keep the $7.25/month proposal conditional; public documentation supports the configuration, not account approval or runtime fit.**

## Established facts

| Concern | Verified documentation |
|---|---|
| **Minimum paid compute** | Render’s lowest published paid Web Service is **`0.5c-512mb`: 0.5 CPU, 512 MB RAM, $7/month**. Hobby workspace is **$0/month + compute**, with **one team seat**. Paid compute does not idle-spin-down; upgrading the workspace alone does not remove Free-compute limitations. [Compute plans](https://render.com/docs/compute-plans), [pricing](https://render.com/pricing), [FAQ](https://render.com/docs/faq), [Free restrictions](https://render.com/docs/free) |
| **Python/FastAPI deployment** | Render documents a Python Web Service using `pip install -r requirements.txt` and **`uvicorn main:app --host 0.0.0.0 --port $PORT`**. A Web Service receives a public `onrender.com` URL; Render terminates TLS and redirects HTTP to HTTPS. This establishes a supported deployment path, not successful deployment of this application. [FastAPI guide](https://render.com/docs/deploy-fastapi), [Web Services](https://render.com/docs/web-services) |
| **Disk minimum and price** | Render’s **service persistent-disk schema** defines `sizeGB` as an integer with **minimum 1**. It is distinct from Postgres’s `diskSizeGB`. Published disk price is **$0.25/GB/month**, so **$7 + $0.25 = $7.25/month** is supported base-rate arithmetic. Blueprint disk size defaults to **10 GB if omitted**, not 1 GB. [Official schema](https://render.com/schema/render.yaml.json), [disk configuration](https://render.com/docs/blueprint-spec#disks), [pricing](https://render.com/pricing) |
| **Disk/deploy constraints** | Disks require paid compute. Only writes beneath the mount path persist; `/var/data` is explicitly suggested. A disk is accessible to **one service instance, at runtime only**—not other services, builds, pre-deploy commands or one-off jobs. Attached disks prohibit multi-instance scaling and **disable zero-downtime deployments**: Render stops the old instance before starting the new one, with documented unavailability of a few seconds. Size can increase, not decrease. Snapshot restoration loses subsequent changes. [Persistent disks](https://render.com/docs/disks) |
| **Submission access** | The event requires **“A live app — A link judges can open. Any host”** and **“Full source, public on GitHub.”** It also says **“If it doesn’t run, it doesn’t count.”** The published wording does **not explicitly require anonymous use, unlimited calls, or unrestricted paid API access**. Anonymous access is a stronger acceptance condition in the local hosting research, not an explicit quotation from the event. [Official submission page](https://cybernetics.anduin.tech/agent-in-the-shell) |

## Billing and overage controls

- **Render hosting:** Hobby includes **5 GB outbound bandwidth** and **500 Starter pipeline minutes/month**. Overages are **$0.15/GB** and **$5/1,000 pipeline minutes**. Compute and storage billing are prorated to the second. These allowances are workspace-wide, not dedicated to this application. [Pricing](https://render.com/pricing), [billing FAQ](https://render.com/docs/faq)
- **Build spending:** Render documents a configurable **monthly pipeline-minute spend limit**. Exhausting included minutes otherwise triggers automatic supplementary purchases; reaching the spending limit prevents further pipeline tasks/builds. This is **not an overall hosting-bill cap**. [Build pipeline](https://render.com/docs/build-pipeline#setting-a-spend-limit)
- **Bandwidth exposure:** App responses, original downloads and service-initiated external API traffic count as outbound bandwidth. With a payment method, excess usage is billed; without one, services spin down until the next month. **No bandwidth spending cap is documented in the reviewed pricing, bandwidth, pipeline or FAQ pages.** Disabling AI generations does not stop public-source download egress. [Outbound bandwidth](https://render.com/docs/outbound-bandwidth)
- **OpenAI backstops:** Current primary documentation supports section 6’s claim that organization/project **hard spend limits** exist, require settings permissions and return `429` when reached. Enforcement is **not instantaneous** and recorded spend can exceed the configured amount. Alerts are not caps. [Spend limits](https://developers.openai.com/api/docs/guides/spend-limits)
- **Prepaid controls:** Prepaid cutoff can be delayed and produce a negative balance. Auto-reload is documented as **enabled by default during setup**; recharge limits restrict purchases, not API usage. Neither prepaid credit nor provider hard limits establish a zero-overshoot guarantee. [Prepaid billing](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing)

## Contradictions and limits

**No material contradiction found** between the targeted Render proposal and current primary documentation.

Important qualifications:

1. **“Paid means always available” would be false:** idle sleep is removed, but the selected disk explicitly creates deployment downtime.
2. **“$7.25 is the maximum bill” would be false:** it excludes AI, bandwidth/build overages and other charges.
3. The hosting research’s earlier **“no stack selected / no disk needed for fixed sources”** is not a technical conflict: the architecture subsequently selects Render and introduces durable admission bookkeeping. The originals still require no runtime-write storage.
4. The event page contains both “Applications open” and “Sign-ups closed” text. Neither establishes the participant’s actual registration or submission access.

**Restriction ruling:** No reviewed published rule forbids restricting paid live calls while keeping the application and full source public. **[INFERENCE]** Rate limits, approved-budget admission and an owner-controlled live switch are compatible with the literal access requirements. This does **not** establish organizer acceptance of an app whose core workflow is disabled when judges review it; “live” and “working” still apply.

## Account-owner-only gates and unproven implementation evidence

- **Hosting authority:** actual Render workspace/plan, payment method, credits, remaining shared quotas, permission to deploy and attach the disk, approved hosting allowance, and effective pipeline spend limit.
- **Publication/deploy authority:** GitHub ownership and permission to publish full source/artifacts; authorized Render Git connection/app installation covering the repository; continuing repository access. Public-repository deployment without credentials is documented for repositories the deployer **does not belong to**, not as the preferred bypass for their own submission. [Git provider permissions](https://render.com/docs/git-provider), [service creation](https://render.com/docs/web-services#deploy-your-own-code)
- **Provider authority:** usable authorized project/key, effective model/access/pricing/quotas, approved API allowance, permissions to enforce spending limits, and actual auto-reload settings.
- **Not owner testimony substitutes:** 512 MB fit, API success, latency, cost, ledger durability and anonymous access to the exact app/source URLs require later exercised implementation evidence. None was measured here.

## Local anchors / architecture

- `.scratch/memory-bank/architecture-decision.md:7-22` — one FastAPI process serves UI, originals and API; $7.25 base configuration.
- `.scratch/memory-bank/architecture-decision.md:134-160` — SQLite disk-backed reservations, provider backstops and explicit billing limitations.
- `.scratch/memory-bank/research/public-demo-hosting.md:23-42` — Render access, storage, permissions and published rates.

The disk persists **admission bookkeeping**, not the immutable corpus. Provider spending controls remain separate from Render compute, build and transfer charges. No files, accounts or services were changed.