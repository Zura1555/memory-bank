import type { Pool } from "pg";
import type { Env, QueueMessage } from "./env.ts";
import { database } from "./db.ts";
import { failActivePhase } from "./jobs.ts";

interface PendingOutbox {
  id: string;
  job_id: string;
  phase: QueueMessage["phase"];
  workflow_id: string;
  attempt_id: string;
}

export async function publishPendingOutbox(env: Env): Promise<void> {
  await publishPending(database(env), (message) => env.JOB_QUEUE.send(message));
}

export async function publishPending(pool: Pick<Pool, "query">, send: (message: QueueMessage) => Promise<unknown>): Promise<void> {
  const pending = await pool.query<PendingOutbox>(
    `SELECT o.id, o.job_id, o.phase, o.workflow_id, r.id AS attempt_id
     FROM job_outbox o JOIN phase_reservations r
       ON r.job_id = o.job_id AND r.phase = o.phase AND r.attempt_no = o.attempt_no
     WHERE o.published_at IS NULL
     ORDER BY o.created_at
     LIMIT 25`,
  );
  for (const row of pending.rows) {
    const claimed = await pool.query(
      "UPDATE workflow_control SET active_attempt_id = $1, updated_at = now() WHERE singleton AND active_attempt_id IS NULL",
      [row.attempt_id],
    );
    if (!claimed.rowCount) return;
    try {
      await send({
        jobId: row.job_id,
        phase: row.phase,
        attemptId: row.attempt_id,
        workflowId: row.workflow_id,
      });
    } catch (error) {
      await pool.query(
        "UPDATE workflow_control SET active_attempt_id = NULL WHERE singleton AND active_attempt_id = $1",
        [row.attempt_id],
      ).catch(() => undefined);
      throw error;
    }
    await pool.query("UPDATE job_outbox SET published_at = now() WHERE id = $1 AND published_at IS NULL", [row.id]);
  }
}

async function ensureWorkflow(env: Env, params: QueueMessage): Promise<WorkflowInstance> {
  try {
    return await env.WORKFLOW.create({
      id: params.workflowId,
      params,
      retention: { successRetention: "7 days", errorRetention: "7 days" },
    });
  } catch {
    // A duplicate or an ambiguous create must resolve to the same instance.
    return env.WORKFLOW.get(params.workflowId);
  }
}

export async function recoverActiveWorkflow(env: Env): Promise<void> {
  const pool = database(env);
  const result = await pool.query<PendingOutbox & { phase_state: string; expired: boolean }>(
    `SELECT o.id, r.job_id, r.phase, o.workflow_id, r.id AS attempt_id,
       CASE r.phase WHEN 'assessment' THEN j.assessment_state ELSE j.brief_state END AS phase_state,
       j.expires_at <= clock_timestamp() AS expired
     FROM workflow_control c JOIN phase_reservations r ON r.id = c.active_attempt_id
     JOIN jobs j ON j.id = r.job_id
     JOIN job_outbox o ON o.job_id = r.job_id AND o.phase = r.phase AND o.attempt_no = r.attempt_no
     WHERE c.singleton AND c.updated_at <= clock_timestamp() - interval '5 minutes'`,
  );
  const row = result.rows[0];
  if (!row || (row.phase_state !== "queued" && row.phase_state !== "running")) return;
  const params: QueueMessage = { jobId: row.job_id, phase: row.phase, attemptId: row.attempt_id, workflowId: row.workflow_id };
  if (row.expired) {
    await failActivePhase(env, params, "JOB_EXPIRED");
    return;
  }
  // Redrive a lost handoff using the same ID. Never recreate an instance after it started.
  const instance = row.phase_state === "queued"
    ? await ensureWorkflow(env, params)
    : await env.WORKFLOW.get(params.workflowId);
  const { status } = await instance.status();
  if (status === "complete" || status === "errored" || status === "terminated") {
    await failActivePhase(env, params, "WORKFLOW_INTERRUPTED");
  }
}

export async function consumeQueue(batch: MessageBatch<QueueMessage>, env: Env): Promise<void> {
  for (const message of batch.messages) {
    try {
      await ensureWorkflow(env, message.body);
      message.ack();
    } catch {
      message.retry();
    }
  }
}
