import type { Pool } from "pg";
import type { AssessmentResult, BriefResult, JobView, PhaseState, JobStage, Selection } from "../shared/protocol.ts";
import type { Env, WorkflowParams } from "./env.ts";
import { database, transaction } from "./db.ts";
import { capabilityHash } from "./auth.ts";
import { HttpFailure } from "./errors.ts";
import { EvidenceUnavailable, loadCorpus } from "./corpus.ts";
import { revalidateAssessment, revalidateBrief, withAssessmentConstraintFloor } from "./gates.ts";
import { reviewDraftView, type AskMethod, type ReviewDraftView, type StoredReviewDraft } from "./simple.ts";

export interface JobRecord {
  id: string;
  request_text: string;
  corpus_version: string;
  corpus_sha256: string;
  stage: JobStage;
  assessment_state: PhaseState;
  brief_state: PhaseState;
  assessment_result: AssessmentResult | null;
  brief_result: BriefResult | null;
  brief_selections: Selection[] | null;
  error_code: string | null;
  created_at: Date;
  expires_at: Date;
  assessment_queued_at: Date;
  assessment_processing_started_at: Date | null;
  assessment_finished_at: Date | null;
  brief_queued_at: Date | null;
  brief_processing_started_at: Date | null;
  brief_finished_at: Date | null;
  method: AskMethod;
  review_draft: StoredReviewDraft | null;
}

export async function failActivePhase(env: Env, params: WorkflowParams, code: string, uncertain = false): Promise<void> {
  await transaction(database(env), async (client) => {
    const control = await client.query<{ active_attempt_id: string | null }>(
      "SELECT active_attempt_id FROM workflow_control WHERE singleton FOR UPDATE",
    );
    if (control.rows[0]?.active_attempt_id !== params.attemptId) return;
    if (!uncertain) {
      const result = await client.query<{ unresolved: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM model_attempts WHERE reservation_id = $1
           AND state IN ('prepared', 'dispatching', 'uncertain')) AS unresolved`,
        [params.attemptId],
      );
      uncertain = result.rows[0].unresolved;
      if (uncertain) code = "MODEL_DISPATCH_UNCERTAIN";
    }
    const state = uncertain ? "reconciliation_required" : "failed";
    const updated = await client.query(
      params.phase === "assessment"
        ? `UPDATE jobs SET assessment_state = $2, assessment_finished_at = now(), error_code = $3, stage = $2
           WHERE id = $1 AND assessment_state IN ('queued', 'running')`
        : `UPDATE jobs SET brief_state = $2, brief_finished_at = now(), error_code = $3, stage = $2
           WHERE id = $1 AND brief_state IN ('queued', 'running')`,
      [params.jobId, state, code],
    );
    if (updated.rowCount && !uncertain) {
      await client.query("UPDATE workflow_control SET active_attempt_id = NULL, updated_at = now() WHERE singleton");
    }
  });
}

export async function ownedJob(pool: Pool, jobId: string, hash: Buffer): Promise<JobRecord> {
  const result = await pool.query<JobRecord>(
    `SELECT id, request_text, corpus_version, corpus_sha256, stage, assessment_state, brief_state, assessment_result, brief_result,
       brief_selections, error_code, created_at, expires_at, assessment_queued_at,
       assessment_processing_started_at, assessment_finished_at, brief_queued_at,
       brief_processing_started_at, brief_finished_at, method, review_draft
     FROM jobs WHERE id = $1 AND capability_hash = $2`,
    [jobId, hash],
  );
  const job = result.rows[0];
  if (!job) throw new HttpFailure(404, "JOB_NOT_FOUND");
  if (job.expires_at.getTime() <= Date.now()) throw new HttpFailure(410, "JOB_EXPIRED");
  return job;
}

function phaseTimes(queuedAt: Date | null, startedAt: Date | null, finishedAt: Date | null, now: number): { queueWaitMs: number | null; processingMs: number | null } {
  if (!queuedAt) return { queueWaitMs: null, processingMs: null };
  const queued = queuedAt.getTime();
  const started = startedAt?.getTime() ?? null;
  if (started === null && finishedAt) return { queueWaitMs: null, processingMs: null };
  const end = finishedAt?.getTime() ?? now;
  if ((started !== null && started < queued) || end < (started ?? queued)) return { queueWaitMs: null, processingMs: null };
  const queueWaitMs = (started ?? (finishedAt ? queued : now)) - queued;
  const processingMs = started === null ? null : end - started;
  return { queueWaitMs, processingMs };
}

export function jobView(job: JobRecord, now = Date.now()): JobView {
  const assessment = phaseTimes(job.assessment_queued_at, job.assessment_processing_started_at, job.assessment_finished_at, now);
  const brief = phaseTimes(job.brief_queued_at, job.brief_processing_started_at, job.brief_finished_at, now);
  const errorMessage = job.error_code ? ({
    EVIDENCE_UNAVAILABLE: "Required source evidence is unavailable or incomplete.",
    MODEL_PROVIDER_REJECTED: "The model provider rejected this attempt. No automatic retry was made.",
    MODEL_OUTPUT_SCHEMA_INVALID: "The generated response failed its required checks. No unchecked output is shown.",
    MODEL_OUTPUT_INVALID_JSON: "The generated response could not be validated. No unchecked output is shown.",
    MODEL_OUTPUT_INCOMPLETE_OR_REFUSED: "The model did not complete the required review. No unchecked output is shown.",
    MODEL_OUTPUT_CHOICE_MISSING: "The model returned no completion. No unchecked output is shown.",
    MODEL_OUTPUT_TOKEN_LIMIT: "The model reached its output token limit. No incomplete output is shown.",
    MODEL_OUTPUT_REFUSED: "The model refused this response. No unchecked output is shown.",
    MODEL_OUTPUT_CONTENT_FILTERED: "The provider filtered this response. No unchecked output is shown.",
    MODEL_OUTPUT_NOT_STOPPED: "The model did not finish normally. No unchecked output is shown.",
    MODEL_OUTPUT_CONTENT_MISSING: "The model returned no text response. No unchecked output is shown.",
    STRUCTURAL_CHECK_FAILED: "The generated response failed reference or evidence checks. No unchecked output is shown.",
    REPAIR_REJECTED: "The single targeted repair failed required validation. No repaired output is shown.",
    REPAIR_EXHAUSTED: "This job has already used its single targeted repair. No unchecked output is shown.",
    REPAIR_CREDIT_EXHAUSTED: "Available authorized credit cannot cover the targeted repair and fresh review. No additional model call was made.",
    PHASE_SPEND_EXHAUSTED: "The reserved spend for this phase is exhausted. No additional model call was made.",
    MODEL_DISPATCH_UNCERTAIN: "The model dispatch outcome is uncertain. Operator reconciliation is required; no automatic retry was made.",
    MODEL_USAGE_UNAVAILABLE: "Reported model cost is unavailable. Operator reconciliation is required; no additional repair call was made.",
    WORKFLOW_INTERRUPTED: "The workflow stopped before it saved a checked result. No automatic model retry was made.",
    INTERNAL_FAILURE: "The requested stage failed. No unchecked output is shown.",
  } as Record<string, string>)[job.error_code] ?? "The requested stage failed. No unchecked output is shown." : undefined;
  return {
    jobId: job.id,
    request: job.request_text,
    createdAt: job.created_at.toISOString(),
    expiresAt: job.expires_at.toISOString(),
    stage: job.stage,
    assessmentState: job.assessment_state,
    briefState: job.brief_state,
    assessmentQueueWaitMs: assessment.queueWaitMs,
    assessmentProcessingMs: assessment.processingMs,
    briefQueueWaitMs: brief.queueWaitMs,
    briefProcessingMs: brief.processingMs,
    ...(job.assessment_state === "ready" && job.assessment_result ? { assessment: job.assessment_result } : {}),
    ...(job.brief_state === "ready" && job.brief_result ? { brief: job.brief_result } : {}),
    ...(errorMessage ? { error: { code: job.error_code ?? "INTERNAL_FAILURE", message: errorMessage, retryable: false } } : {}),
  };
}

interface AttemptIssue {
  path: (string | number)[];
  message: string;
}

function sanitizedStoredIssues(value: unknown): { issueCount: number; issues: AttemptIssue[] } {
  const stored = Array.isArray(value) ? value : [];
  const issues = stored.slice(0, 10).map((item) => {
    const raw = typeof item === "object" && item !== null ? item as { path?: unknown; message?: unknown } : {};
    const path = (Array.isArray(raw.path) ? raw.path : []).slice(0, 32)
      .filter((part): part is string | number => typeof part === "string" || typeof part === "number")
      .map((part) => typeof part === "string" ? part.slice(0, 200) : part);
    return { path, message: (typeof raw.message === "string" ? raw.message : "").slice(0, 500) };
  });
  return { issueCount: stored.length, issues };
}

export async function getOwnedJob(env: Env, jobId: string, authorization: string | null): Promise<JobView> {
  const hash = await capabilityHash(authorization);
  const pool = database(env);
  const job = await ownedJob(pool, jobId, hash);
  if ((job.assessment_state === "ready" && job.assessment_result) || (job.brief_state === "ready" && job.brief_result)) {
    const corpus = await loadCorpus(env);
    if (corpus.manifest.corpusVersion !== job.corpus_version || corpus.manifestSha256 !== job.corpus_sha256) {
      throw new EvidenceUnavailable("The job's pinned corpus revision is unavailable.");
    }
    if (job.assessment_result) job.assessment_result = revalidateAssessment(job.assessment_result, job.request_text, corpus);
    if (job.brief_result) {
      const floored = job.assessment_result && job.brief_result.constraintReviews
        ? { ...job.brief_result, constraintReviews: withAssessmentConstraintFloor(job.brief_result.constraintReviews, job.assessment_result, job.request_text) }
        : job.brief_result;
      job.brief_result = revalidateBrief(floored, job.request_text, corpus, job.assessment_result ?? undefined);
    }
  }
  const view = jobView(job);
  if (job.method === "simple") {
    view.method = "simple";
    if (job.assessment_state === "ready" && job.review_draft) view.reviewDraft = await pinnedReviewDraft(env, job);
  }
  if (view.error) {
    const closed = new Set(["failed", "reconciliation_required"]);
    const assessmentFailed = closed.has(job.assessment_state);
    const briefFailed = closed.has(job.brief_state);
    const phase = assessmentFailed && briefFailed
      ? (job.brief_finished_at?.getTime() ?? 0) > (job.assessment_finished_at?.getTime() ?? 0) ? "brief" : "assessment"
      : briefFailed ? "brief" : assessmentFailed ? "assessment" : null;
    if (phase) {
      const attempts = await pool.query<{
        call_index: number;
        failure_phase: string | null;
        validation_issues: unknown;
      }>(
        `SELECT call_index, failure_phase, validation_issues FROM model_attempts
         WHERE job_id = $1 AND phase = $2 AND state IN ('failed', 'uncertain', 'invalid')
         ORDER BY call_index DESC, created_at DESC LIMIT 1`,
        [job.id, phase],
      );
      const attempt = attempts.rows[0];
      if (attempt) {
        const { issueCount, issues } = sanitizedStoredIssues(attempt.validation_issues);
        view.error.details = {
          callIndex: attempt.call_index,
          failurePhase: attempt.failure_phase,
          issueCount,
          ...(issues.length ? { issues } : {}),
        };
      }
    }
  }
  return view;
}

// The simple prototype's draft is re-derived from the pinned corpus on every read, so its
// citations and coverage are rechecked rather than trusted from storage.
async function pinnedReviewDraft(env: Env, job: JobRecord): Promise<ReviewDraftView> {
  const corpus = await loadCorpus(env);
  if (corpus.manifest.corpusVersion !== job.corpus_version || corpus.manifestSha256 !== job.corpus_sha256) {
    throw new EvidenceUnavailable("The job's pinned corpus revision is unavailable.");
  }
  return reviewDraftView(job.review_draft!, job.request_text, corpus);
}

export async function ownedReviewDraft(env: Env, jobId: string, authorization: string | null): Promise<{ request: string; view: ReviewDraftView }> {
  const job = await ownedJob(database(env), jobId, await capabilityHash(authorization));
  if (job.method !== "simple" || job.assessment_state !== "ready" || !job.review_draft) throw new HttpFailure(409, "REVIEW_DRAFT_NOT_READY");
  return { request: job.request_text, view: await pinnedReviewDraft(env, job) };
}
