import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import type { QueueMessage } from "./env.ts";
import { publishPending } from "./outbox.ts";

function fakeOutboxDb(rows: { id: string; job_id: string; phase: "assessment" | "brief"; workflow_id: string; attempt_id: string }[]) {
  const state = {
    lock: null as string | null,
    published: new Set<string>(),
    sent: [] as QueueMessage[],
    failSend: false,
  };
  const pool = {
    query: async (text: string, params: unknown[] = []) => {
      if (text.includes("FROM job_outbox")) {
        return { rows: rows.filter((row) => !state.published.has(row.id)), rowCount: 0 };
      }
      if (text.includes("SET active_attempt_id = $1") && text.includes("IS NULL")) {
        if (state.lock !== null) return { rows: [], rowCount: 0 };
        state.lock = params[0] as string;
        return { rows: [{}], rowCount: 1 };
      }
      if (text.includes("SET active_attempt_id = NULL")) {
        if (state.lock === params[0]) state.lock = null;
        return { rows: [], rowCount: 1 };
      }
      if (text.includes("SET published_at")) {
        state.published.add(params[0] as string);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`unexpected query: ${text}`);
    },
  } as unknown as Pick<Pool, "query">;
  const send = async (message: QueueMessage) => {
    if (state.failSend) throw new Error("QUEUE_UNAVAILABLE");
    state.sent.push(message);
  };
  return { pool, send, state };
}

const row = (id: string, jobId: string, attemptId: string) => ({
  id, job_id: jobId, phase: "assessment" as const, workflow_id: `w-${id}`, attempt_id: attemptId,
});

test("publishPending claims the workflow lock per pending row and never skips ahead", async () => {
  const db = fakeOutboxDb([row("o1", "job-1", "r1"), row("o2", "job-2", "r2")]);
  await publishPending(db.pool, db.send);
  assert.equal(db.state.lock, "r1");
  assert.deepEqual(db.state.sent, [{ jobId: "job-1", phase: "assessment", attemptId: "r1", workflowId: "w-o1" }]);
  assert.ok(db.state.published.has("o1"));
  assert.ok(!db.state.published.has("o2"), "The held lock stops the next queued phase instead of skipping ahead.");
  db.state.lock = null; // The running workflow releases the lock on completion.
  await publishPending(db.pool, db.send);
  assert.equal(db.state.lock, "r2");
  assert.deepEqual(db.state.sent[1], { jobId: "job-2", phase: "assessment", attemptId: "r2", workflowId: "w-o2" });
  assert.ok(db.state.published.has("o2"));
});

test("publishPending sends nothing while another reservation holds the lock", async () => {
  const db = fakeOutboxDb([row("o1", "job-1", "r1")]);
  db.state.lock = "other-reservation";
  await publishPending(db.pool, db.send);
  assert.equal(db.state.sent.length, 0);
  assert.equal(db.state.lock, "other-reservation");
  assert.equal(db.state.published.size, 0);
});

test("a failed send releases the claimed lock so a later tick retries the same row", async () => {
  const db = fakeOutboxDb([row("o1", "job-1", "r1")]);
  db.state.failSend = true;
  await assert.rejects(publishPending(db.pool, db.send), /QUEUE_UNAVAILABLE/);
  assert.equal(db.state.lock, null, "The lock must be released when the queue send fails.");
  assert.equal(db.state.published.size, 0);
  db.state.failSend = false;
  await publishPending(db.pool, db.send);
  assert.equal(db.state.lock, "r1");
  assert.equal(db.state.sent.length, 1);
  assert.ok(db.state.published.has("o1"));
});
