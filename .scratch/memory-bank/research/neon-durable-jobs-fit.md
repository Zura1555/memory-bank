# Neon, Hyperdrive and durable jobs fit for Memory Bank

**Keep Queues and Workflows; choose Postgres only for a concrete transaction/operational benefit.** Neon + cache-disabled Hyperdrive + `pg` is a documented-compatible candidate for durable quota/job state. It offers ordinary short interactive SQL transactions and row locking, but neither Postgres nor D1 makes queue publication or model billing exactly once. Required durable jobs alone do **not** force a D1 replacement. This is a conditional architectural recommendation, not observed application correctness, latency or cost.

**Access date: 2026-10-14. Research only:** unauthenticated primary documentation/source reads. No installs, credentials/account inspection, authenticated/model/database calls, provisioning, deployments, application/architecture/issue/map edits, builds, tests, lint or formatters. Published plan availability does not establish this user's entitlement. This note incorporates DurableJobsFit's sourced Queues/Workflows findings.

## 1. Scope and decision boundaries

The accepted host remains React/TypeScript/Vite + Hono Worker/Static Assets, private R2 canonical immutable originals and versioned audited case/passage JSON, application-owned evidence IDs/locations, all-eight-case assessment with complete relevant corrections/conflicts/failures/unknowns, deterministic reference checks and **separate claim-support review before display**. AI Search/reranking remains optional navigation, not coverage or verification. OpenRouter preference and explicitly pinned routing remain; Workers AI generation, Neon/Postgres and expanded PDF/PPTX/DOCX/XLSX/image parsing in the latest diagram are reopened candidates, not accepted replacements. No pgvector, duplicate search index, Neon Functions/Auth/Object Storage/AI Gateway, live graph or new parser adoption follows from selecting a database.

See [cloudflare-stack-fit.md](cloudflare-stack-fit.md) for shared hosting/R2/model/cost constraints and [rag-framework-fit.md](rag-framework-fit.md) for parser/provenance research. Their older statements that Queues/Workflows could be skipped or that only one was necessary are **superseded by the user's explicit requirement for both**. Their historical acceptance wording is not the latest decision record; this note changes no architecture/issue/map.

## 2. Hyperdrive → Neon: the actual connection contract

|Decision|Primary evidence and consequence|
|---|---|
|Driver and lifecycle|Cloudflare recommends native `node-postgres` (`pg`), minimum **8.16.3**, `nodejs_compat`, and a new `Client` inside each handler/invocation. Do not use a global client/driver pool or the Neon HTTP/WebSocket serverless driver with Hyperdrive. Workflow/Queue client cleanup is automatic when invocation completes; do not retain a client across sleep/replay boundaries. [H1][H2][N1]|
|Origin endpoint|Use Neon's **direct, non-`-pooler`** hostname with Hyperdrive. Cloudflare explicitly says uncheck Neon pooling, current Neon Workers guidance agrees, and Neon's first-party FAQ advises against double pooling. Neon's general recommendation to pool serverless connections applies when Hyperdrive is not already doing that job. Double pooling adds another transaction-pool boundary; it is not the recommended path. [H3][N1][N2][N3]|
|Freshness|Hyperdrive query caching is enabled by default: **60s `max_age` + 15s stale-while-revalidate**. Writes do not invalidate matching cached reads. Use **one cache-disabled configuration** for this small application's auth/permissions/quota/reservations/attempts/job status/reconciliation. Pooling still works with caching disabled; lower TTL, SQL comments and incidental uncacheable functions are not a guaranteed freshness policy. A second cached configuration is unnecessary unless a measured stale-tolerant read use justifies it; it also consumes origin connection budget. [H4]|
|Credentials/TLS|Configure the exact Neon project/branch/compute/database/role and dedicated server-side password in Hyperdrive; binding configuration ID is not the password. Hyperdrive uses TLS to origin (default `require`, documented WebPKI certificate validation), supports `verify-ca`/`verify-full` with supplied CA and password/MD5/SCRAM authentication. Its internal Worker URL can show `.hyperdrive.local` / `sslmode=disable`; that does **not** disable upstream TLS. Never expose the origin URL/binding connection string/password in Vite/client assets or logs. Least-privilege role grants and selected TLS/channel-binding compatibility require account-owner validation; the docs do not prove this user's credentials work. [H3][H5][H6][N4]|
|Rotation|Updating credentials on an existing configuration does **not** purge cache or immediately drain existing origin connections; new connections use the new information. A deliberate pool restart forces reconnection but drops active connections and can fail in-flight queries. Resolve ambiguous database outcomes by durable identity, not blind debit/replay. [H7][H8]|

### Supported transactions, session limits and timeouts

Hyperdrive operates in **transaction pooling mode**: the origin connection is pinned during explicit `BEGIN`…`COMMIT`/`ROLLBACK`, then returned/reset. `SET` is supported for the current query or transaction, not durable session state; supported driver protocol-level named prepared statements are distinct from SQL `PREPARE`. `pg` requires the **same Client for every transaction statement**. [H8][P1]

Hyperdrive explicitly does **not** support advisory locks (including a design relying on transaction advisory locks), `LISTEN`/`NOTIFY`, SQL prepared-statement management (`PREPARE`, `EXECUTE`, `DEALLOCATE`, `DISCARD`) or unspecified per-session state. Use durable rows/constraints and ordinary row-level locking, not connection-held advisory locks or database notifications as the queue. Offline migration/admin tooling is a separate authorized direct-connection concern, not an excuse to add a second live client now. [H5][P2]

Published Hyperdrive limits on both plans: **15s initial origin connect**, **10-minute idle origin connection timeout**, **60s maximum statement duration**; oversized cached responses (>50MB) bypass caching but still return. The 60s number is a **statement** limit, not a documented whole-transaction duration guarantee. PostgreSQL separately exposes `statement_timeout`, `lock_timeout` and `idle_in_transaction_session_timeout`; defaults/effective Neon settings must be inspected later, not inferred from PostgreSQL's defaults. Apply transaction-local settings where supported, keep locks consistently ordered and short, and handle aborts/ambiguous commit explicitly. Never keep a transaction open over a model/API call, evidence loading, user interaction or Workflow sleep. [H2][H9][P2][P3]

### Connection budget and scale-to-zero are real operational choices

Hyperdrive pool configurations have a minimum connection setting of **5**; approximate maximum origin connections are **20 Free / 100 Paid per configuration**. Limits are **soft**: network failures may create additional pools/connections. Sum all configurations/roles/tools/other applications, and reserve headroom; Workers→Hyperdrive client concurrency is not the origin budget. [H8][H9][H10]

Neon documents **104 `max_connections` at 0.25 CU**, of which seven are reserved (97 application slots); limits increase with compute size. Therefore a nominal Paid Hyperdrive maximum of 100 already exceeds the smallest compute's application slots before admin/other connections or soft-limit overshoot. Choose a conservative configured pool below the actual selected compute limit; do not set 100 merely because Cloudflare permits it. Neon's PgBouncer **10,000 client connections** is irrelevant to the recommended direct-origin path and does not mean 10,000 active SQL transactions. [N3]

Neon's default suspension is **5 minutes with no active queries**; truly inactive connections are closed on suspension, while **idle-in-transaction counts as active**. Thus a maintained but genuinely idle Hyperdrive origin pool is **not by itself proof that Neon can never suspend**. Conversely, health queries, repeated reconnects, job-status polling or open transactions can create activity; Hyperdrive's 10-minute idle timeout/minimum pool setting does not establish the real combined suspend/wake schedule. Hyperdrive manages reconnection/failover, but this combination's actual cold-wake errors/latency and billed active time remain untested. [N5][H8][H9]

Free always suspends after 5 minutes; Launch can disable suspension; Scale can configure 1 minute through always-on (guide maximum configurable delay: one week). Neon says normal activation takes a few hundred milliseconds, longer after extended inactivity, and cold buffers slow initial queries; these are vendor descriptions, **not a Memory Bank benchmark or SLO**. Always-on increases billed CU-hours and requires compute restart planning for updates. Do not disable suspension or add keepalive traffic without an explicit latency/cost decision. [N5][N6][N7]

## 3. Minimum safe quota/job transaction design

**[INFERENCE / design candidate, not implemented]** Postgres makes this shape conventional, not automatically correct:

1. **Admit once.** In a short cache-disabled SQL transaction, check/create a stable job/request identity bound to immutable request digest + corpus revision; serialize the relevant quota/active-slot row using row locking or atomic conditional update; check the complete approved workflow's worst-case reservation; insert the durable job, reservation and publication/outbox intent together. A duplicate request reads the existing job and must not reserve again. A reused key with different input must not silently refer to a different job.
2. **Commit before external work.** Check successful admission/affected rows and commit; never enqueue or call a model while holding SQL locks. A no-row conditional update/`ON CONFLICT DO NOTHING` is not ownership or an error by itself. If commit acknowledgement is lost, query by the stable identity via the fresh binding to establish outcome before allowing spending.
3. **Dispatch each approved operation once.** Persist a distinct durable job + stage/logical-call + attempt identity, model/provider/settings, reservation and dispatch state before every billable POST. Duplicates/replay inspect this record first. Once dispatch could have happened, unresolved attempts retain reservation and block automatic resubmission; state transitions must be conditional on the current owner/generation.
4. **Settle separately.** Persist known response/usage/provider identifiers and result pointer in another short transaction, release only proven unused budget, and record uncertain charges for reconciliation. A lost model response or failed persistence cannot prove nonbilling. Database transaction rollback does not reverse a provider call or queue send.
5. **Retain ownership conservatively.** Keep the agreed single-live-workflow policy in durable state if still required. Lease expiry/Workflow cancellation alone does not prove a prior upstream call stopped; stale owners cannot dispatch/release another owner's reservation. Keep unresolved operations blocked until known-safe reconciliation or an explicitly approved recovery policy.

PostgreSQL documents ordinary `SELECT … FOR UPDATE` row locking through transaction end and atomic `ON CONFLICT` behavior; these are useful primitives, not evidence this application has handled every race. Admission must use a coherent locked/conditional invariant, not read a balance then unconditionally subtract. Native integer/fixed-precision accounting avoids floating-point quota errors; the monetary unit and complete-call reservation/counting policy remain project choices. [P1][P2][P4]

## 4. Queues + Workflows: distinct mandatory roles

**[INFERENCE / recommended topology]** `HTTP admission → Postgres job/reservation/outbox → Queues(job ID) → idempotent Workflow creation → durable all-eight-case stages → checked result pointer/status`. R2 holds immutable canonical context/results; Postgres owns application status/admission/attempt accounting; Queues owns buffered delivery; Workflows owns durable stage execution. Send only compact IDs/revisions, not secrets or full prompts/evidence, through Queue messages and Workflow params. Inputs must remain available for the supported recovery window.

### Publication, duplicates and recovery

Queues guarantees **at-least-once**, not order or exactly-once delivery. Successful send should not lose a message, but rare redelivery is documented. Queue consumers should create with stable `id=job_id` and ack only after successful creation or resolving the same-ID conflict to the **existing** instance with `get`/status. `create({id})` throws while that ID still belongs to a retained instance; it does not return that instance. Restarting a retained Workflow is a deliberate recovery action, **not** normal duplicate handling. Per-message ack/retry avoids replaying successful members of a failed batch. [Q1][Q2][Q3][W1][W2]

**No cross-service atomic commit exists between SQL and Queue send.** The minimal recovery candidate is a transactional outbox: admission commits job + reservation + outbox row; a publisher sends the ID and marks sent. If send succeeds but marking fails, republish safely; if SQL commits but send never occurs, retry unsent rows. Include an explicit durable publisher/reconciliation path (for example, authorized scheduled Worker processing of pending rows), not only the original HTTP invocation or `waitUntil`. Send errors/backlog limits must leave publication retryable. Postgres cannot atomically roll back a successful Queue send; queue ordering is not an admission lock. A queue-expired/DLQ job needs visible status and a deliberate recovery/terminal decision rather than disappearing or retaining unexplained quota forever. [Q1][Q2][Q3][Q4]

Retention eventually removes Workflow ID deduplication. Therefore the consumer must consult the durable job record before creating a Workflow, and retain job identity/idempotency tombstones through the replay/recovery horizon; an expired instance ID must not turn an old completed/uncertain job into a new billable job. Status lookup resolves interrupted HTTP acceptance responses. [W1][W3]

### Stage replay and paid calls

`step.do` persists serializable returned state. Defaults are **5 retries (6 attempts)**, exponential backoff from 10s, and **10-minute timeout per attempt**. Workflow rules explicitly warn that steps can rerun after network/infrastructure failures and require idempotency/granular checkpoints; volatile top-level memory is not durable state. Configure retry policy per stage: safe reads/idempotent SQL transitions can retry deliberately; a timed-out billable model POST must not be automatically repeated. Persist durable dispatch/reservation before submission, response/usage before step completion, and check operation state first on replay. Disabling a step's explicit retries is not an exactly-once external-side-effect guarantee. [W4][W5]

All eight assessments precede shortlisting, with full relevant source context; reference validation and separate model support review are distinct persisted stages. Results are not displayable before required checks pass. Queue acknowledgement, Workflow completion and R2 upload success are not proof of claim support. Workflow `terminate` cannot resume; restart cancels active steps and clears intermediate state; deleting a running instance stops it without rollback. None proves an already-dispatched model call was cancelled or unbilled. R2↔SQL result publication is also not one atomic transaction: use immutable result keys and conditional authoritative final pointers so an orphan upload never becomes an unreviewed visible result. [W2][W5]

### Limits and retention shape

|Surface|Published limits relevant to this design|
|---|---|
|Queues|Message **128KB** (internal metadata counts); batch ≤100 messages / 256KB; backlog **25GB**; throughput **5,000 messages/s**. Paid retention default **4d**, max **14d**; Free fixed **24h**. Default delivery retries three, then delete unless DLQ configured. Push-consumer wall time max **15 minutes**; do not run the entire assessment in the queue consumer. [Q3][Q4][Q5]|
|Workflow inputs/checkpoints|Params **1MiB JSON**, ordinary step result **1MiB**; JS streaming output can exceed this but consumes instance storage. State max **1GB Paid / 100MB Free**. Store IDs/small checkpoints here, large evidence/results in R2/Postgres. [W6][W7]|
|Workflow lifecycle|Paid default max **10,000 steps**, configurable 25,000; **50,000 concurrent running**; creates **100/s per Workflow / 300/s account**, over-limit 429. Per-step wall time unlimited; CPU default 30s/configurable 5m. Sleep/wait up to 365d; waiting does not occupy running concurrency. These upper bounds do not prove this app fits. [W6]|
|Completed state|Workflow retention default **30d Paid / 3d Free**, configurable shorter; instance override beats binding, which beats account. Workflow state/logs are short-lived execution diagnostics, not the authoritative customer job/history store. [W1][W3][W6]|

**[INFERENCE / privacy recommendation]** Define the temporary job/status/result retrieval window explicitly, longer than configured Queue/recovery horizon (14d if using maximum Queue retention), with minimal billing/idempotency tombstones retained for safe reconciliation. This is job lifecycle, not a new history feature. Expire request/result content under that policy; include Workflow retained params/checkpoints/logs, Queue/DLQ payloads, Postgres branches/restore history/snapshots, R2 result objects and provider metadata in deletion/retention decisions. A deleted live SQL row is not proof all backup copies disappeared. Cloudflare/Neon technical retention defaults do not set a lawful/product privacy policy. Neon pricing lists restore/history windows and snapshot storage separately. [N8][Q5][W3]

For anonymous jobs, return an unguessable capability, retain only its verifier/hash bound to the job, and require it for status/results. A Workflow/job ID is identity, **not authorization**; prevent ID enumeration and keep raw credentials/capabilities out of logs. This security pattern is application design, not a vendor-provided anonymous ownership feature.

## 5. Postgres versus D1: genuine benefit, not a durable-jobs prerequisite

|Question|Conditional judgment|
|---|---|
|What Postgres genuinely adds|Ordinary same-client interactive transactions with branching/rollback and row-level locking can make coupled reservation/job/outbox transitions easier to express/review. Standard Postgres tooling, Neon restore/branching and future relational concurrency are potential operational benefits if actually needed. Hyperdrive pooling reduces connection setup work by documented interface; no app speedup is measured. [P1][P2][H2][N8]|
|What D1 already has|Native Worker binding, constraints/conditional writes and transactional sequential `batch()` with rollback on statement error can implement compact durable admission/job/outbox state. D1 is auto-commit and does not provide this documented connection-held transaction interface; a zero-row predicate miss is not batch failure, so dependent writes need explicit admission conditioning. D1's limits/pricing/primary freshness caveats are in `cloudflare-stack-fit.md`. [D1]|
|What neither database solves|Atomic Queue publication, exactly-once Workflow/model effects, complete-context capacity, provider entitlement/schema quality, support-review correctness, permanent evidence immutability or total account-dollar capping. Both need the durable identity/reservation/reconciliation design above. Required Queues/Workflows work with either store.|
|Smallest choice|Retain D1 for eight-case metadata + a small ledger unless short interactive transactions, existing Postgres expertise or a concrete operational/concurrency requirement justify the extra database account, origin credentials, connection budget, regional network dependency and compute/suspend bill. If the human selects Postgres, Neon is a viable **candidate provider**, not a final provider decision. Do not retain D1 as a second authoritative ledger or add pgvector to justify the migration.|

## 6. Current billing categories and account-owner gates

The older Neon Hyperdrive guide still says **Workers Paid is required**. Current Cloudflare-owned pricing says Hyperdrive is included in **Free (100,000 statements/day)** and **Paid (unlimited statements)**, with no extra pooling/cache/Hyperdrive egress charge; current Neon Workers guidance also says all plans. Treat the older prerequisite as stale, not an entitlement proof or reason to provision. Workers execution and the origin Neon bill remain separate. [N4][N1][H11]

|Category|Published pricing/allowances; not this user's bill|
|---|---|
|Workers + Hyperdrive|Workers Paid minimum **$5/account-month**, included request/CPU usage and overages remain as described in `cloudflare-stack-fit.md`; Hyperdrive adds no separate Paid usage charge. Free statements include reads, writes and schema changes; cached reads also count. [H11]|
|Neon compute/storage|Free: **100 CU-hours/project**, **1GB Postgres/project / 20GB account total**, **5GB public transfer/project**. Launch **$0.106/CU-hour**, Scale **$0.222/CU-hour**; paid Postgres storage **$0.35/GB-month**. Paid organization plans are pay-as-you-go with **no monthly minimum**. Suspended compute does not accrue CU-hours, but storage/history remain metered. Exhausted Free compute/egress suspends compute; storage limit blocks writes. [N8]|
|Neon recovery/extra/network|Instant restore/history **$0.20/GB-month** (root branch); snapshot storage **$0.09/GB-month**; included branch counts 10 Launch / 25 Scale, extra **$1.50/branch-month** prorated; paid public transfer **500GB/project included then $0.10/GB**. Scale private network **$0.01/GB both directions**. Replicas/other branch computes also use CU-hours. Optional Neon backend services are not required/budgeted here. [N8]|
|Queues|Free **10,000 ops/day**; Paid **1M ops/month included then $0.40/M**. Each 64KB chunk is charged for write/read/delete (normally three ops for a tiny delivered message), retries/DLQ add operations; no Queue egress charge. Consumer Worker execution remains separate. [Q5]|
|Workflows|Workers request/CPU pricing plus Paid **1GB-month state + 500K steps/month** included, then **$0.20/GB-month + $0.80/100K steps**. Step/storage billing started **August 10, 2026**. Retained running/failed/sleeping/completed state counts toward storage; retries do not add billed step count but may add CPU/provider/other usage. Free: 3,000 steps/day, 1GB-month, shared 100K Workers requests/day and restrictive CPU. [W3]|

Cloud account-only prerequisites remain unobserved: owner-authorized Neon organization/plan/payment/project/region/branch/compute limits/role grants/password; Cloudflare account/service permissions/payment plan, cache-disabled Hyperdrive configuration and Worker/Queue/Workflow/R2 bindings; queue retry/DLQ/retention and Workflow retry/retention configuration. Hyperdrive creation itself authenticates to the origin; it was **not run**. Neon console credentials and funded OpenRouter endpoint access are owner actions, not reachable through public docs. If network allowlisting/private connectivity is required, Neon pricing places IP allow rules/private networking on Scale; inspect the actual allowed path rather than assuming a Free/Launch security entitlement. [H3][N8]

Published allowances/prices are categories, not a quoted application total. Confirm account settings and refresh rates before authorization; no cold/warm performance, origin suspend cost, corpus/model token cost, complete workflow call count or billed retry total was measured. Existing OpenRouter funding/counting/provider/privacy decisions stay open; selecting Neon does not replace them.

## 7. Unproven prerequisites before a cutover can be approved

1. **Database decision:** accept/reject D1 replacement, select Postgres provider/region/plan and exact branch/role/TLS path; account owner confirms permissions, billing liability and actual compute connection headroom. Default cache-disabled binding, no double pooling.
2. **Admission/replay proof:** exercise concurrent reservations, duplicate mismatched request IDs, zero-row misses, ambiguous commit, outbox publish/mark gaps, Queue redelivery/expiry/DLQ, Workflow create conflict/retention expiry, stale-owner fencing and provider timeout/persist-failure reconciliation. No automatic paid-call replay/refund on uncertain dispatch.
3. **Lifecycle/privacy decision:** pick job/result retrieval expiry, minimal accounting/idempotency tombstone lifetime, Workflow/Queue/DLQ retention, anonymous capability ownership, backup/branch/log cleanup and cancellation meaning. There is no accepted history product or implied infinite prompt retention.
4. **Runtime/product proof:** establish conservative full-workflow budget and complete-context fit; all eight cases plus relevant corrections/conflicts/failures/unknowns; immutable provenance resolution; deterministic references + independent support review before display. Measure cold/warm runtime, SQL abort/reconnect behavior and actual provider costs only after separate authorization.
5. **Scope decisions remain separate:** expanded PPTX/XLSX/images/OCR and Workers AI generation are not approved by database feasibility. Reuse earlier parser/OpenRouter findings; do not silently change formats, provider, endpoint, fallback/compression policy or call-count design.

## Primary sources

- [H1] [Cloudflare node-postgres driver/minimum/compatibility](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/)
- [H2] [Hyperdrive connection lifecycle and short transactions](https://developers.cloudflare.com/hyperdrive/concepts/connection-lifecycle/)
- [H3] [Cloudflare Neon direct-origin integration](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/)
- [H4] [Query caching, read-after-write and disabling](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/)
- [H5] [Supported databases, TLS/authentication and unsupported features](https://developers.cloudflare.com/hyperdrive/reference/supported-databases-and-features/)
- [H6] [Hyperdrive TLS/certificate configuration](https://developers.cloudflare.com/hyperdrive/configuration/tls-ssl-certificates-for-hyperdrive/)
- [H7] [Credential rotation and non-drained pools](https://developers.cloudflare.com/hyperdrive/configuration/rotate-credentials/)
- [H8] [Transaction pooling, SET, pool restart](https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/)
- [H9] [Connection/statement limits](https://developers.cloudflare.com/hyperdrive/platform/limits/)
- [H10] [Pool sizing/soft-limit headroom](https://developers.cloudflare.com/hyperdrive/configuration/tune-connection-pool/)
- [H11] [Current Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/)
- [N1] [Current Neon Workers integration](https://neon.com/docs/guides/cloudflare-workers)
- [N2] [Neon first-party Hyperdrive/double-pooling FAQ](https://neon.com/blog/hyperdrive-neon-faq)
- [N3] [Neon connection budgets and PgBouncer limitations](https://neon.com/docs/connect/connection-pooling)
- [N4] [Neon Hyperdrive guide, stale paid prerequisite, internal TLS explanation](https://neon.com/docs/guides/cloudflare-hyperdrive)
- [N5] [Neon compute lifecycle: inactive connections versus idle-in-transaction](https://neon.com/docs/introduction/compute-lifecycle)
- [N6] [Neon suspension plan/configuration limits](https://neon.com/docs/guides/scale-to-zero-guide)
- [N7] [Connection latency/timeouts/restarts](https://neon.com/docs/connect/connection-latency)
- [N8] [Current Neon plans/pricing/recovery/entitlements](https://neon.com/pricing.md)
- [P1] [node-postgres same-client transactions](https://node-postgres.com/features/transactions)
- [P2] [PostgreSQL row locking/deadlocks](https://www.postgresql.org/docs/current/explicit-locking.html)
- [P3] [PostgreSQL statement/lock/idle transaction timeouts](https://www.postgresql.org/docs/current/runtime-config-client.html)
- [P4] [PostgreSQL INSERT/ON CONFLICT/RETURNING](https://www.postgresql.org/docs/current/sql-insert.html)
- [D1] [D1 binding auto-commit and transactional batch](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- [Q1] [Queues delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
- [Q2] [Queues lifecycle](https://developers.cloudflare.com/queues/reference/how-queues-works/)
- [Q3] [Queues retries/batching/ack/DLQ](https://developers.cloudflare.com/queues/configuration/batching-retries/)
- [Q4] [Queues payload/backlog/throughput/runtime limits](https://developers.cloudflare.com/queues/platform/limits/)
- [Q5] [Queues pricing/retention](https://developers.cloudflare.com/queues/platform/pricing/)
- [W1] [Workflow binding API/ID conflicts/retention](https://developers.cloudflare.com/workflows/build/workers-api/)
- [W2] [Workflow trigger/status/termination/restart](https://developers.cloudflare.com/workflows/build/trigger-workflows/)
- [W3] [Workflow pricing/state retention](https://developers.cloudflare.com/workflows/reference/pricing/)
- [W4] [Workflow sleeping/retry defaults](https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/)
- [W5] [Workflow rules/replay/idempotency](https://developers.cloudflare.com/workflows/build/rules-of-workflows/)
- [W6] [Workflow limits](https://developers.cloudflare.com/workflows/reference/limits/)
- [W7] [Workflow events/parameters](https://developers.cloudflare.com/workflows/build/events-and-parameters/)


