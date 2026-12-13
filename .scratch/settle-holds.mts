// Replicates reconcileReservation (operator.ts) for the stuck held
// reservations: settles actual spend, releases holds, marks dead
// job phases failed where the reservation owned the phase.
// Run: node --experimental-strip-types --env-file=.dev.vars .scratch/settle-holds.mts
import pg from "pg";

const SETTLE: { reservationId: string; actualMicroUsd: number }[] = [
  { reservationId: "2cb53f6c-bdcf-4464-ba1c-68a0927edab0", actualMicroUsd: 38307 },
  { reservationId: "e307b959-c51f-48e2-a14e-221e3e7e1281", actualMicroUsd: 35474 },
  { reservationId: "096288c5-8062-4aa8-ae9c-7f35552a89d1", actualMicroUsd: 0 },
  { reservationId: "e2423b44-59e1-4f81-92ff-356246d2102d", actualMicroUsd: 0 },
];
const NOTE = "Settle dead job hold before demo; actual from recorded usage.";

const client = new pg.Client({ connectionString: process.env.PRODUCTION_DATABASE_URL, ssl: true });
await client.connect();
await client.query("BEGIN");
try {
  const control = await client.query<{ active_attempt_id: string | null }>(
    "SELECT active_attempt_id FROM workflow_control WHERE singleton FOR UPDATE");
  for (const input of SETTLE) {
    const r = await client.query<{ id: string; job_id: string; phase: string; state: string; amount_micro_usd: string }>(
      `SELECT id, job_id, phase, state, amount_micro_usd FROM phase_reservations WHERE id = $1 FOR UPDATE`,
      [input.reservationId]);
    const res = r.rows[0];
    if (!res) throw new Error(`reservation ${input.reservationId} not found`);
    if (res.state !== "held") { console.log(`${input.reservationId}: already ${res.state}, skip`); continue; }
    const attempts = await client.query<{ id: string; state: string; old: boolean | null }>(
      `SELECT id, state, dispatched_at <= clock_timestamp() - interval '2 minutes' AS old
       FROM model_attempts WHERE reservation_id = $1 FOR UPDATE`, [input.reservationId]);
    if (attempts.rows.some((a) => a.state === "prepared" || (a.state === "dispatching" && a.old !== true)))
      throw new Error(`${input.reservationId}: still has in-flight attempts`);
    const job = await client.query<{ state: string }>(
      `SELECT ${res.phase === "assessment" ? "assessment_state" : "brief_state"} AS state FROM jobs WHERE id = $1 FOR UPDATE`,
      [res.job_id]);
    const latest = await client.query<{ id: string }>(
      `SELECT id FROM phase_reservations WHERE job_id = $1 AND phase = $2 ORDER BY attempt_no DESC LIMIT 1`,
      [res.job_id, res.phase]);
    const currentPhase = ["queued", "running", "reconciliation_required"].includes(job.rows[0]?.state ?? "");
    const ownsPhase = control.rows[0]?.active_attempt_id === input.reservationId
      || (!control.rows[0]?.active_attempt_id && currentPhase && latest.rows[0]?.id === input.reservationId);
    const held = await client.query(
      `UPDATE campaign_budget SET held_micro_usd = held_micro_usd - $1,
         reconciled_spend_micro_usd = reconciled_spend_micro_usd + $2, updated_at = now()
       WHERE singleton AND held_micro_usd >= $1`,
      [res.amount_micro_usd, input.actualMicroUsd]);
    if (!held.rowCount) throw new Error("LEDGER_HOLD_MISSING");
    await client.query(
      `UPDATE phase_reservations SET state = 'reconciled', actual_micro_usd = $2,
         reconciliation_note = $3, reconciled_at = now() WHERE id = $1`,
      [input.reservationId, input.actualMicroUsd, NOTE]);
    await client.query(
      `UPDATE model_attempts SET state = 'reconciled', result_json = NULL, error_code = 'OWNER_RECONCILED', completed_at = now()
       WHERE reservation_id = $1 AND state IN ('dispatching', 'uncertain')`, [input.reservationId]);
    await client.query(
      `INSERT INTO operator_reconciliations (id, reservation_id, actual_micro_usd, note, operator_subject, confirmed_abandoned_dispatch)
       VALUES (gen_random_uuid(), $1, $2, $3, 'authenticated-owner', false)`,
      [input.reservationId, input.actualMicroUsd, NOTE]);
    if (ownsPhase) {
      await client.query(
        res.phase === "assessment"
          ? `UPDATE jobs SET assessment_state = 'failed', assessment_finished_at = now(), error_code = 'OWNER_RECONCILED', stage = 'failed'
             WHERE id = $1 AND assessment_state IN ('queued', 'running', 'reconciliation_required')`
          : `UPDATE jobs SET brief_state = 'failed', brief_finished_at = now(), error_code = 'OWNER_RECONCILED', stage = 'failed'
             WHERE id = $1 AND brief_state IN ('queued', 'running', 'reconciliation_required')`,
        [res.job_id]);
      console.log(`${input.reservationId}: job ${res.job_id} ${res.phase} marked failed (owned phase)`);
    }
    console.log(`${input.reservationId}: reconciled hold=${res.amount_micro_usd} actual=${input.actualMicroUsd}`);
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
}
const { rows: [b] } = await client.query(
  `SELECT campaign_limit_micro_usd, available_credit_micro_usd, held_micro_usd, reconciled_spend_micro_usd, admission_enabled
   FROM campaign_budget WHERE singleton`);
const headroom = Math.min(Number(b.campaign_limit_micro_usd), Number(b.available_credit_micro_usd))
  - Number(b.held_micro_usd) - Number(b.reconciled_spend_micro_usd);
console.log("budget:", { ...b, headroom });
await client.end();
