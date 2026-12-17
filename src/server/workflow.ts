import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { ZodError } from "zod";
import type { AssessmentResult, Selection } from "../shared/protocol.ts";
import type { Env, WorkflowParams, UploadWorkflowParams } from "./env.ts";
import { database, transaction } from "./db.ts";
import { loadCorpus, type CorpusSnapshot } from "./corpus.ts";
import { failActivePhase } from "./jobs.ts";
import {
  claimJobRepair, loadStageAttempt, runPaidStage, ReconciliationRequired, phaseCallScheme,
  ASSESSMENT_REQUEST_PARSE, CASE_DRAFT_BASE, ASSESSMENT_SYNTHESIS,
  CASE_REVIEW_BASE, ASSESSMENT_REVIEW, RETRY_SLOT_OFFSET,
  BRIEF_ITEM_DRAFT_BASE, BRIEF_ITEM_REVIEW_BASE, BRIEF_SYNTHESIS_REVIEW,
  type ModelCallIndex, type PhaseCallScheme,
} from "./calls.ts";
import { ModelCallError, type ModelStage, type StageOutput } from "./model.ts";
import { PAID_STEP_TIMEOUT_SECONDS } from "./model-deadlines.ts";
import {
  assessmentCaseDraftPrompt,
  assessmentCaseReviewPrompt,
  assessmentCaseSources,
  assessmentDraftPrompt,
  assessmentRequestParsePrompt,
  assessmentReviewPrompt,
  assessmentSynthesisPrompt,
  assessmentSynthesisReviewPrompt,
  briefDraftPrompt,
  briefItemDraftPrompt,
  briefItemReviewPrompt,
  briefReviewPrompt,
  briefSynthesisReviewPrompt,
} from "./prompts.ts";
import type { StagePrompt } from "./prompts.ts";
import {
  assessmentReviewTargetPartition,
  briefReviewClaimPartition,
  composeAssessmentDraftWire,
  composeAssessmentReviewWire,
  composeBriefDraftWire,
  composeBriefReviewWire,
  parseAssessmentDraft,
  assessmentReviewSchema,
  briefDraftSchema,
  briefSupportReviewSchema,
  reviewSchema,
} from "./schemas.ts";
import type { AssessmentDraft, BriefDraft, CaseDraftOutput, RequestParseOutput } from "./schemas.ts";
import { assessmentPassageIds, modelCorpus } from "./corpus.ts";
import {
  buildCheckedAssessment,
  buildCheckedBrief,
  GateFailure,
  withAssessmentConstraintFloor,
  validateAssessmentDraft,
  validateBriefDraft,
  validateSupportReview,
  validateArtifactReview,
  revalidateAssessment,
} from "./gates.ts";
import { publishPendingOutbox } from "./outbox.ts";
import { validateSelections } from "./selections.ts";
import {
  assessmentRepairPlan, briefRepairPlan, schemaRepairPlan, repairPrompt, expandRepairPatch, assertRepairScope, assertRepairAccepted, type RepairPlan,
} from "./repair.ts";
import { processUpload } from "./uploads.ts";
import { simpleDraftPrompt, simpleDraftSchema, simpleReviewPrompt, simpleReviewSchema, type AskMethod, type SimpleReview, type StoredReviewDraft } from "./simple.ts";

interface WorkflowJob {
  request_text: string;
  corpus_version: string;
  corpus_sha256: string;
  assessment_state: string;
  brief_state: string;
  assessment_result: AssessmentResult | null;
  brief_selections: Selection[] | null;
  expires_at: Date;
  active_attempt_id: string | null;
  method: AskMethod;
}

async function readJob(env: Env, params: WorkflowParams): Promise<WorkflowJob | null> {
  const result = await database(env).query<WorkflowJob>(
    `SELECT j.request_text, j.corpus_version, j.corpus_sha256, j.assessment_state, j.brief_state,
       j.assessment_result, j.brief_selections, j.expires_at, c.active_attempt_id, j.method
     FROM jobs j CROSS JOIN workflow_control c WHERE j.id = $1 AND c.singleton`,
    [params.jobId],
  );
  return result.rows[0] ?? null;
}
async function startPhase(env: Env, params: WorkflowParams): Promise<void> {
  const pool = database(env);
  const result = await pool.query(
    params.phase === "assessment"
      ? `UPDATE jobs SET assessment_state = 'running', assessment_processing_started_at = COALESCE(assessment_processing_started_at, now()), stage = 'assembling'
         WHERE id = $1 AND assessment_state IN ('queued', 'running') AND expires_at > now()
           AND EXISTS (SELECT 1 FROM workflow_control WHERE singleton AND active_attempt_id = $2)`
      : `UPDATE jobs SET brief_state = 'running', brief_processing_started_at = COALESCE(brief_processing_started_at, now()), stage = 'assembling'
         WHERE id = $1 AND brief_state IN ('queued', 'running') AND expires_at > now()
           AND EXISTS (SELECT 1 FROM workflow_control WHERE singleton AND active_attempt_id = $2)`,
    [params.jobId, params.attemptId],
  );
  if (!result.rowCount) throw new Error("PHASE_NOT_RUNNABLE");
}

async function setStage(env: Env, params: WorkflowParams, stage: "drafting" | "reference_check" | "support_review"): Promise<void> {
  const result = await database(env).query(
    params.phase === "assessment"
      ? `UPDATE jobs SET stage = $3 WHERE id = $1 AND assessment_state = 'running'
           AND EXISTS (SELECT 1 FROM workflow_control WHERE singleton AND active_attempt_id = $2)`
      : `UPDATE jobs SET stage = $3 WHERE id = $1 AND brief_state = 'running'
           AND EXISTS (SELECT 1 FROM workflow_control WHERE singleton AND active_attempt_id = $2)`,
    [params.jobId, params.attemptId, stage],
  );
  if (!result.rowCount) throw new Error("PHASE_NOT_ACTIVE");
}

async function finishPhase(env: Env, params: WorkflowParams, result: AssessmentResult | object): Promise<void> {
  await transaction(database(env), async (client) => {
    const control = await client.query<{ active_attempt_id: string | null }>(
      "SELECT active_attempt_id FROM workflow_control WHERE singleton FOR UPDATE",
    );
    if (control.rows[0]?.active_attempt_id !== params.attemptId) throw new Error("WORKFLOW_OWNERSHIP_CHANGED");
    const updated = await client.query(
      params.phase === "assessment"
        ? `UPDATE jobs SET assessment_state = 'ready', assessment_finished_at = now(), assessment_result = $2::jsonb,
             error_code = NULL, stage = 'ready'
           WHERE id = $1 AND assessment_state = 'running' AND expires_at > clock_timestamp() RETURNING id`
        : `UPDATE jobs SET brief_state = 'ready', brief_finished_at = now(), brief_result = $2::jsonb,
             error_code = NULL, stage = 'ready'
           WHERE id = $1 AND brief_state = 'running' AND expires_at > clock_timestamp() RETURNING id`,
      [params.jobId, JSON.stringify(result)],
    );
    if (!updated.rowCount) throw new Error("PHASE_FINISH_STATE_INVALID");
    await client.query("UPDATE workflow_control SET active_attempt_id = NULL, updated_at = now() WHERE singleton AND active_attempt_id = $1", [params.attemptId]);
  });
}

function failureCode(error: unknown): { code: string; uncertain: boolean } {
  if (error instanceof ReconciliationRequired) return { code: error.code, uncertain: true };
  if (error instanceof ModelCallError) return { code: error.code, uncertain: error.uncertain };
  if (error instanceof GateFailure || error instanceof ZodError) return { code: "STRUCTURAL_CHECK_FAILED", uncertain: false };
  return { code: "INTERNAL_FAILURE", uncertain: false };
}

async function paidStep(
  env: Env, params: WorkflowParams, step: WorkflowStep, name: string,
  callIndex: ModelCallIndex, stage: ModelStage, prompt: StagePrompt, scheme: PhaseCallScheme,
): Promise<string> {
  const outcome = await step.do(name, {
    retries: { limit: 0, delay: "1 second" },
    timeout: `${PAID_STEP_TIMEOUT_SECONDS} seconds`,
    sensitive: "output",
  }, async () => {
    try {
      return { attemptId: await runPaidStage(env, params, callIndex, stage, prompt, scheme) };
    } catch (error) {
      return { failure: failureCode(error) };
    }
  });
  if (outcome.failure) throw new ModelCallError(outcome.failure.code, null, outcome.failure.uncertain);
  return outcome.attemptId;
}

// Claims the phase's next repair record and returns its slot pair index
// (0 -> draft/review indexes 40/41, 1 -> 42/43). Each phase admits at most two.
async function admitRepair(
  env: Env, params: WorkflowParams, step: WorkflowStep, name: string,
  draftAttemptId: string, reviewAttemptId: string | null, plan: RepairPlan,
): Promise<number> {
  const admission = await step.do(name, {
    retries: { limit: 0, delay: "1 second" }, sensitive: "output",
  }, async () => {
    try { return { value: await claimJobRepair(env, params, draftAttemptId, reviewAttemptId, plan) }; }
    catch (error) { return { failure: failureCode(error) }; }
  });
  if (admission.failure) {
    if (admission.failure.uncertain) throw new ReconciliationRequired(params.attemptId);
    throw new ModelCallError(admission.failure.code, null, false);
  }
  if (admission.value.outcome !== "claimed") {
    throw new ModelCallError("REPAIR_EXHAUSTED", null, false);
  }
  return admission.value.pair!;
}

function requireEvidenceForRepair(corpus: CorpusSnapshot): void {
  for (const availability of corpus.caseAvailability.values()) {
    if (availability !== "available") {
      throw new GateFailure("REPAIR_EVIDENCE_UNAVAILABLE", "Repair requires complete verified original evidence.");
    }
  }
}

interface SubstageDraft {
  attemptId: string;
  output: StageOutput;
  wire: unknown;
}

type LoadedStageAttempt = Awaited<ReturnType<typeof loadStageAttempt>>;

interface SubstageOutcome {
  // The attempt whose output should be consumed (base call or its retry).
  attemptId: string;
  attempt: LoadedStageAttempt;
  // The attempt the formal repair patches when the outcome is invalid: the
  // invalid base attempt when one exists, otherwise the invalid retry.
  repairTarget: { attemptId: string; attempt: LoadedStageAttempt } | null;
}

// Certain terminal output defects that are nondeterministic across a fresh
// dispatch; repair-admission, spend-guard and dispatch failures are excluded.
const RETRYABLE_SUBSTAGE_FAILURES = new Set([
  "MODEL_OUTPUT_TOKEN_LIMIT",
  "MODEL_OUTPUT_INCOMPLETE_OR_REFUSED",
  "MODEL_OUTPUT_NOT_STOPPED",
  "MODEL_OUTPUT_CONTENT_MISSING",
  "MODEL_OUTPUT_CHOICE_MISSING",
]);

// Dispatches one substage call and, when the billed response lands invalid or
// fails with a certain nondeterministic output defect, one bounded re-dispatch
// at the deterministic retry slot (callIndex + RETRY_SLOT_OFFSET). The single
// formal repair is only reached through the returned repairTarget.
async function dispatchSubstage(
  env: Env,
  params: WorkflowParams,
  step: WorkflowStep,
  name: string,
  callIndex: ModelCallIndex,
  stage: ModelStage,
  prompt: StagePrompt,
  scheme: PhaseCallScheme,
): Promise<SubstageOutcome> {
  const run = async (index: ModelCallIndex, stepName: string) => {
    const attemptId = await paidStep(env, params, step, stepName, index, stage, prompt, scheme);
    return { attemptId, attempt: await loadStageAttempt(env, attemptId) };
  };
  let base: { attemptId: string; attempt: LoadedStageAttempt } | null = null;
  try {
    base = await run(callIndex, name);
    if (base.attempt.state !== "invalid") {
      if (base.attempt.output === null) throw new Error("SUBSTAGE_OUTPUT_UNAVAILABLE");
      return { attemptId: base.attemptId, attempt: base.attempt, repairTarget: null };
    }
  } catch (error) {
    if (!(error instanceof ModelCallError) || error.uncertain || !RETRYABLE_SUBSTAGE_FAILURES.has(error.code)) throw error;
  }
  let retry: { attemptId: string; attempt: LoadedStageAttempt } | null = null;
  let retryError: unknown = null;
  try {
    retry = await run(callIndex + RETRY_SLOT_OFFSET, `${name}-retry`);
  } catch (error) {
    if (!(error instanceof ModelCallError) || error.uncertain) throw error;
    retryError = error;
  }
  if (retry && retry.attempt.state !== "invalid" && retry.attempt.output !== null) {
    return { attemptId: retry.attemptId, attempt: retry.attempt, repairTarget: base };
  }
  if (base !== null) return { attemptId: base.attemptId, attempt: base.attempt, repairTarget: base };
  if (retry !== null) return { attemptId: retry.attemptId, attempt: retry.attempt, repairTarget: retry };
  throw retryError;
}

// The bounded same-stage repair admitted when a substage lands invalid: the
// phase's one job_repair is spent here, patching the failed attempt's raw
// output. Runs only after every parallel sibling has settled, so repair
// admission never sees an in-flight attempt.
async function repairSubstage(
  env: Env,
  params: WorkflowParams,
  step: WorkflowStep,
  corpus: CorpusSnapshot,
  callIndex: ModelCallIndex,
  stage: ModelStage,
  prompt: StagePrompt,
  scheme: PhaseCallScheme,
  outcome: SubstageOutcome,
): Promise<SubstageDraft> {
  const target = outcome.repairTarget;
  if (target === null) throw new ModelCallError("REPAIR_NOT_ACTIONABLE", null, false);
  const plan = schemaRepairPlan(target.attempt.issues, target.attempt.rawOutput);
  requireEvidenceForRepair(corpus);
  const pair = await admitRepair(env, params, step, `${params.phase}-substage-repair-admission-${callIndex}`, target.attemptId, null, plan);
  const repairAttemptId = await paidStep(
    env, params, step, `${params.phase}-substage-repair-draft-${callIndex}`, scheme.repairDraftIndex + 2 * pair, stage,
    repairPrompt(prompt, target.attempt.rawOutput, plan), scheme,
  );
  const repaired = await loadStageAttempt(env, repairAttemptId);
  if (repaired.usage.reportedCostUsd === null) throw new ReconciliationRequired(repairAttemptId);
  if (repaired.state === "invalid" || repaired.output === null) throw new ModelCallError("REPAIR_REJECTED", null, false);
  const wire = expandRepairPatch(prompt, target.attempt.rawOutput, plan, repaired.rawOutput);
  assertRepairScope(target.attempt.rawOutput, wire, plan);
  return { attemptId: target.attemptId, output: repaired.output, wire };
}

// Resolves a settled substage outcome into its draft: the bounded repair when
// invalid, otherwise the produced output/wire.
async function settleSubstage(
  env: Env,
  params: WorkflowParams,
  step: WorkflowStep,
  corpus: CorpusSnapshot,
  callIndex: ModelCallIndex,
  stage: ModelStage,
  prompt: StagePrompt,
  scheme: PhaseCallScheme,
  outcome: SubstageOutcome,
): Promise<SubstageDraft> {
  if (outcome.attempt.state === "invalid") {
    return repairSubstage(env, params, step, corpus, callIndex, stage, prompt, scheme, outcome);
  }
  if (outcome.attempt.output === null) throw new Error("SUBSTAGE_OUTPUT_UNAVAILABLE");
  return { attemptId: outcome.attemptId, output: outcome.attempt.output, wire: outcome.attempt.rawOutput };
}

// Sequential convenience wrapper for singleton substages.
async function substageCall(
  env: Env,
  params: WorkflowParams,
  step: WorkflowStep,
  corpus: CorpusSnapshot,
  name: string,
  callIndex: ModelCallIndex,
  stage: ModelStage,
  prompt: StagePrompt,
  scheme: PhaseCallScheme,
): Promise<SubstageDraft> {
  const outcome = await dispatchSubstage(env, params, step, name, callIndex, stage, prompt, scheme);
  return settleSubstage(env, params, step, corpus, callIndex, stage, prompt, scheme, outcome);
}

// The assessment draft is decomposed into request_parse, one case_draft per
// corpus case and a synthesis_draft; the server composes their provider wires
// into the monolithic wire shape, then runs the unchanged review/check/repair
// pipeline on the composed result. The synthesis attempt doubles as the repair
// trigger for composed-draft repairs because the composed wire has no single
// producing attempt (claimSourceIndex tracks per-claim provenance).
// Simple prototype: one draft and one annotating review on the same durable, cached and
// reconciled call ledger (base indexes 1 and 2). A failed review with a known outcome
// leaves the draft visible as not reviewed; an uncertain dispatch still stops for
// reconciliation. The stored result is an unchecked review draft, never assessment_result.
async function simpleAssessmentPhase(
  env: Env, params: WorkflowParams, step: WorkflowStep, request: string, corpus: CorpusSnapshot,
): Promise<StoredReviewDraft> {
  const scheme = phaseCallScheme(params.phase);
  await setStage(env, params, "drafting");
  const draftAttempt = await loadStageAttempt(env, await paidStep(env, params, step, "simple-draft", 1, "simple_draft", simpleDraftPrompt(request, corpus), scheme));
  if (draftAttempt.state !== "complete" || !draftAttempt.output) throw new ModelCallError("MODEL_OUTPUT_SCHEMA_INVALID", null, false);
  const draft = simpleDraftSchema(request, corpus).parse(draftAttempt.output);
  await setStage(env, params, "support_review");
  let review: SimpleReview | null = null;
  let reviewErrorCode: string | null = null;
  try {
    const reviewAttempt = await loadStageAttempt(env, await paidStep(env, params, step, "simple-review", 2, "simple_review", simpleReviewPrompt(request, corpus, draft), scheme));
    if (reviewAttempt.state === "complete" && reviewAttempt.output) review = simpleReviewSchema(request, draft).parse(reviewAttempt.output);
    else reviewErrorCode = "MODEL_OUTPUT_SCHEMA_INVALID";
  } catch (error) {
    if (error instanceof ReconciliationRequired || (error instanceof ModelCallError && error.uncertain)) throw error;
    reviewErrorCode = error instanceof ModelCallError ? error.code : "REVIEW_FAILED";
  }
  return { draft, review, reviewErrorCode };
}

async function finishSimplePhase(env: Env, params: WorkflowParams, result: StoredReviewDraft): Promise<void> {
  await transaction(database(env), async (client) => {
    const control = await client.query<{ active_attempt_id: string | null }>(
      "SELECT active_attempt_id FROM workflow_control WHERE singleton FOR UPDATE",
    );
    if (control.rows[0]?.active_attempt_id !== params.attemptId) throw new Error("WORKFLOW_OWNERSHIP_CHANGED");
    const updated = await client.query(
      `UPDATE jobs SET assessment_state = 'ready', assessment_finished_at = now(), review_draft = $2::jsonb,
         error_code = NULL, stage = 'ready'
       WHERE id = $1 AND method = 'simple' AND assessment_state = 'running' AND expires_at > clock_timestamp() RETURNING id`,
      [params.jobId, JSON.stringify(result)],
    );
    if (!updated.rowCount) throw new Error("PHASE_FINISH_STATE_INVALID");
    await client.query("UPDATE workflow_control SET active_attempt_id = NULL, updated_at = now() WHERE singleton AND active_attempt_id = $1", [params.attemptId]);
  });
}

function caseReviewPromptsFor(request: string, corpus: CorpusSnapshot, draft: AssessmentDraft, reviewPrompt: StagePrompt): StagePrompt[] {
  const partition = assessmentReviewTargetPartition(draft, reviewPrompt.reviewTargets!);
  const reviewContext = modelCorpus(corpus, assessmentPassageIds(corpus));
  return draft.cases.map((caseItem, index) => {
    const caseContext = reviewContext.find((item) => item.caseId === caseItem.caseId);
    if (!caseContext) throw new Error("ASSESSMENT_REVIEW_COMPOSITION_INVALID");
    return assessmentCaseReviewPrompt(request, corpus, caseContext, draft, index, partition.caseClaimIds[index]);
  });
}

// Everything a case reviewer sees; equal keys mean an identical review input.
function reviewInputKey(prompt: StagePrompt): string {
  return JSON.stringify([prompt.instructions, prompt.untrustedData, prompt.reviewTargets]);
}

async function checkedAssessmentPhase(
  env: Env,
  params: WorkflowParams,
  step: WorkflowStep,
  request: string,
  corpus: CorpusSnapshot,
): Promise<AssessmentResult> {
  const scheme = phaseCallScheme(params.phase);
  const labels = assessmentPassageIds(corpus);
  const context = modelCorpus(corpus, labels);
  const sources = assessmentCaseSources(context);
  const draftPrompt = assessmentDraftPrompt(request, corpus);
  const wireSchema = draftPrompt.responseSchema!;
  const parseWire = (wire: unknown): StageOutput => {
    try {
      return wireSchema.parse(wire);
    } catch {
      throw new Error("ASSESSMENT_COMPOSITION_INVALID");
    }
  };
  await setStage(env, params, "drafting");
  const requestParse = await substageCall(
    env, params, step, corpus, `${params.phase}-request-parse`,
    ASSESSMENT_REQUEST_PARSE, "request_parse", assessmentRequestParsePrompt(request), scheme,
  );
  const parsedRequest = requestParse.output as RequestParseOutput;
  // Independent per-case calls dispatch in parallel; allSettled waits for every
  // sibling so no attempt is left in-flight when a failure propagates, and the
  // formal repair loop below runs once every row is resolved.
  const caseDraftSettled = await Promise.allSettled(sources.map((source, index) => dispatchSubstage(
    env, params, step, `${params.phase}-case-${index}`, CASE_DRAFT_BASE + index, "case_draft",
    assessmentCaseDraftPrompt(request, context[index], source, parsedRequest), scheme,
  )));
  const cases: SubstageDraft[] = [];
  for (const [index, settled] of caseDraftSettled.entries()) {
    if (settled.status === "rejected") throw settled.reason;
    cases.push(await settleSubstage(
      env, params, step, corpus, CASE_DRAFT_BASE + index, "case_draft",
      assessmentCaseDraftPrompt(request, context[index], sources[index], parsedRequest), scheme, settled.value,
    ));
  }
  const synthesis = await substageCall(
    env, params, step, corpus, `${params.phase}-synthesis`, ASSESSMENT_SYNTHESIS, "synthesis_draft",
    assessmentSynthesisPrompt(request, context, sources, parsedRequest, Object.fromEntries(
      sources.map((source, index) => [source.caseId, cases[index].output as CaseDraftOutput]),
    )), scheme,
  );
  const composed = composeAssessmentDraftWire(
    request, sources, requestParse.wire, cases.map((item) => item.wire), synthesis.wire,
  );
  // Per-claim provenance: which substage call authored each composed claim.
  const claimProvenance = new Map<string, number>([...composed.claimSourceIndex].map(([claimId, index]) => [
    claimId, index < sources.length ? CASE_DRAFT_BASE + index : ASSESSMENT_SYNTHESIS,
  ]));
  void claimProvenance;
  let composedWire: unknown = composed.wire;
  let composedOutput = parseWire(composedWire);
  const check = (draft: AssessmentDraft, invalidRefs: Set<string>, output: StageOutput, reviewPrompt: StagePrompt, repairedPlan: RepairPlan | null) => {
    const review = assessmentReviewSchema.parse(output);
    const verdicts = validateSupportReview(draft.claims.filter((claim) => reviewPrompt.reviewTargets!.claimIds.includes(claim.claimId)), review);
    const artifactRoles = validateArtifactReview(draft, review);
    const checked = buildCheckedAssessment(draft, verdicts, invalidRefs, corpus, artifactRoles, {
      request, constraints: review.requestConstraints, missingEvidenceReview: review.missingEvidenceReview, requestRoles: review.requestRoles,
    });
    // A repair the fresh review did not accept is not terminal while the
    // remaining defects still admit a plan: the job's second repair claim
    // gets to try again with that residual plan.
    let acceptance: GateFailure | null = null;
    if (repairedPlan) {
      try { assertRepairAccepted(request, repairedPlan, draft, review, checked); }
      catch (error) {
        if (!(error instanceof GateFailure)) throw error;
        acceptance = error;
      }
    }
    const plan = assessmentRepairPlan(request, corpus, draft, review, checked);
    if (acceptance !== null && plan === null) throw acceptance;
    return { checked, plan };
  };
  const repairBudget = { used: 0 };
  let repairScope: { original: unknown; plan: RepairPlan; pair: number } | null = null;
  // The exact input and output of every case review the current judgments rest on.
  let reviewedCases: { key: string; wire: unknown }[] | null = null;
  while (true) {
    let draft: AssessmentDraft | undefined;
    let invalidRefs: Set<string> | undefined;
    let plan: RepairPlan | null = null;
    let reviewAttemptId: string | null = null;
    try {
      const parsed = parseAssessmentDraft(composedOutput, corpus);
      const refs = validateAssessmentDraft(parsed, request, corpus);
      draft = parsed;
      invalidRefs = refs;
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      // Normalized error paths are not identities in the original provider wire.
      plan = schemaRepairPlan(error.issues.map(({ path, message }) => ({
        path: path.filter((part): part is string | number => typeof part !== "symbol"), message,
      })));
    }
    if (draft !== undefined) {
      await setStage(env, params, "reference_check");
      const reviewPrompt = assessmentReviewPrompt(request, corpus, draft);
      await setStage(env, params, "support_review");
      let reviewOutput: StageOutput;
      const repairedCasePrompts = repairScope ? caseReviewPromptsFor(request, corpus, draft, reviewPrompt) : null;
      if (repairScope && reviewedCases && repairedCasePrompts!.length === reviewedCases.length
        && repairedCasePrompts!.every((prompt, index) => reviewInputKey(prompt) === reviewedCases![index].key)) {
        // Every case slice the repaired draft would send is byte-identical to
        // one already reviewed, so those judgments stand. Only the global
        // outputs changed: re-run the synthesis review at the pair's review
        // slot and compose it with the existing case reviews.
        const targets = reviewPrompt.reviewTargets!;
        const partition = assessmentReviewTargetPartition(draft, targets);
        reviewAttemptId = await paidStep(
          env, params, step, `${params.phase}-repair-synthesis-review-${repairScope.pair}`,
          scheme.repairReviewIndex + 2 * repairScope.pair, "synthesis_review",
          assessmentSynthesisReviewPrompt(request, corpus, draft, partition.synthesisClaimIds), scheme,
        );
        const review = await loadStageAttempt(env, reviewAttemptId);
        if (review.usage.reportedCostUsd === null) throw new ReconciliationRequired(reviewAttemptId);
        if (!review.output || review.state !== "complete") throw new GateFailure("INVALID_REVIEW", "Independent review must be complete.");
        try {
          reviewOutput = reviewSchema(targets, request).parse(
            composeAssessmentReviewWire(targets, review.rawOutput, reviewedCases.map((item) => item.wire)),
          );
        } catch (error) {
          if (error instanceof ZodError) throw new Error("ASSESSMENT_REVIEW_COMPOSITION_INVALID");
          throw error;
        }
      } else if (repairScope) {
        // A repair changed some case slice: the post-repair review re-runs
        // monolithically at the pair's review slot, because the case review
        // indexes already hold cached rows for the pre-repair draft.
        reviewAttemptId = await paidStep(
          env, params, step, `${params.phase}-repair-support-review-${repairScope.pair}`,
          scheme.repairReviewIndex + 2 * repairScope.pair, "assessment_review", reviewPrompt, scheme,
        );
        const review = await loadStageAttempt(env, reviewAttemptId);
        if (review.usage.reportedCostUsd === null) throw new ReconciliationRequired(reviewAttemptId);
        if (!review.output || review.state !== "complete") throw new GateFailure("INVALID_REVIEW", "Independent review must be complete.");
        reviewOutput = review.output;
        reviewedCases = null;
      } else {
        const targets = reviewPrompt.reviewTargets!;
        const partition = assessmentReviewTargetPartition(draft, targets);
        const caseReviewPrompts = caseReviewPromptsFor(request, corpus, draft, reviewPrompt);
        // The synthesis review is the recorded review attempt: it sits at
        // maxBaseIndex and re-classifies the request independently. It reads
        // only the draft, never a case review, so it dispatches alongside them.
        const synthesisReviewPrompt = assessmentSynthesisReviewPrompt(request, corpus, draft, partition.synthesisClaimIds);
        const [synthesisSettled, ...caseReviewSettled] = await Promise.allSettled([
          dispatchSubstage(env, params, step, `${params.phase}-synthesis-review`, ASSESSMENT_REVIEW, "synthesis_review", synthesisReviewPrompt, scheme),
          ...caseReviewPrompts.map((prompt, index) => dispatchSubstage(
            env, params, step, `${params.phase}-case-review-${index}`, CASE_REVIEW_BASE + index, "case_review", prompt, scheme,
          )),
        ]);
        const caseReviews: SubstageDraft[] = [];
        for (const [index, settled] of caseReviewSettled.entries()) {
          if (settled.status === "rejected") throw settled.reason;
          caseReviews.push(await settleSubstage(
            env, params, step, corpus, CASE_REVIEW_BASE + index, "case_review", caseReviewPrompts[index], scheme, settled.value,
          ));
        }
        if (synthesisSettled.status === "rejected") throw synthesisSettled.reason;
        const synthesisReview = await settleSubstage(
          env, params, step, corpus, ASSESSMENT_REVIEW, "synthesis_review", synthesisReviewPrompt, scheme, synthesisSettled.value,
        );
        reviewAttemptId = synthesisReview.attemptId;
        reviewedCases = caseReviewPrompts.map((prompt, index) => ({ key: reviewInputKey(prompt), wire: caseReviews[index].wire }));
        try {
          reviewOutput = reviewSchema(targets, request).parse(
            composeAssessmentReviewWire(targets, synthesisReview.wire, caseReviews.map((item) => item.wire)),
          );
        } catch (error) {
          if (error instanceof ZodError) throw new Error("ASSESSMENT_REVIEW_COMPOSITION_INVALID");
          throw error;
        }
      }
      const evaluated = check(draft, invalidRefs!, reviewOutput, reviewPrompt, repairScope?.plan ?? null);
      plan = evaluated.plan;
      if (plan === null) return evaluated.checked;
    }
    if (repairBudget.used >= 3) throw new ModelCallError("REPAIR_REJECTED", null, false);
    if (plan === null) throw new ModelCallError("REPAIR_NOT_ACTIONABLE", null, false);
    requireEvidenceForRepair(corpus);
    const pair = await admitRepair(env, params, step, `${params.phase}-repair-admission-${repairBudget.used}`, synthesis.attemptId, reviewAttemptId, plan);
    repairBudget.used = pair + 1;
    repairScope = { original: composedWire, plan, pair };
    await setStage(env, params, "drafting");
    const repairAttemptId = await paidStep(
      env, params, step, `${params.phase}-repair-draft-${pair}`, scheme.repairDraftIndex + 2 * pair, "assessment_draft",
      repairPrompt(draftPrompt, composedWire, plan), scheme,
    );
    const repairAttempt = await loadStageAttempt(env, repairAttemptId);
    if (repairAttempt.usage.reportedCostUsd === null) throw new ReconciliationRequired(repairAttemptId);
    if (repairAttempt.state === "invalid") throw new ModelCallError("REPAIR_REJECTED", null, false);
    const repairedWire = expandRepairPatch(draftPrompt, composedWire, plan, repairAttempt.rawOutput);
    assertRepairScope(composedWire, repairedWire, plan);
    composedWire = repairedWire;
    composedOutput = parseWire(composedWire);
  }
}

// The brief draft is decomposed into per-chunk item drafts and the review into
// per-chunk item reviews plus one synthesis review owning requestRoles. A
// literal per-selection split cannot fit the base-plus-retry window below the
// fixed 40/41 repair slots (up to 32 selections would need 65 calls), so
// selections are chunked deterministically in order — bounded output per call
// and at most 17 base calls. The last item-draft attempt is the repair trigger because the
// composed wire has no single producing attempt; the synthesis review is the
// recorded review attempt (it sits at maxBaseIndex).
const BRIEF_CHUNK_SIZE = 4;

async function checkedBriefPhase(
  env: Env,
  params: WorkflowParams,
  step: WorkflowStep,
  request: string,
  selections: Selection[],
  corpus: CorpusSnapshot,
  assessment: AssessmentResult,
): Promise<object> {
  const scheme = phaseCallScheme(params.phase);
  const draftPrompt = briefDraftPrompt(request, selections, corpus, assessment);
  const wireSchema = draftPrompt.responseSchema!;
  const parseWire = (wire: unknown): StageOutput => {
    try {
      return wireSchema.parse(wire);
    } catch {
      throw new Error("BRIEF_COMPOSITION_INVALID");
    }
  };
  const chunks: Selection[][] = [];
  for (let index = 0; index < selections.length; index += BRIEF_CHUNK_SIZE) {
    chunks.push(selections.slice(index, index + BRIEF_CHUNK_SIZE));
  }
  if (chunks.length * 2 + 1 > scheme.maxBaseIndex) throw new Error("BRIEF_SUBSTAGE_INDEX_EXHAUSTED");
  await setStage(env, params, "drafting");
  const itemDraftPrompts = chunks.map((chunk) => briefItemDraftPrompt(request, selections, chunk, corpus, assessment));
  const itemDraftSettled = await Promise.allSettled(itemDraftPrompts.map((prompt, index) => dispatchSubstage(
    env, params, step, `${params.phase}-item-draft-${index}`, BRIEF_ITEM_DRAFT_BASE + index, "brief_item_draft", prompt, scheme,
  )));
  const itemDrafts: SubstageDraft[] = [];
  for (const [index, settled] of itemDraftSettled.entries()) {
    if (settled.status === "rejected") throw settled.reason;
    itemDrafts.push(await settleSubstage(
      env, params, step, corpus, BRIEF_ITEM_DRAFT_BASE + index, "brief_item_draft", itemDraftPrompts[index], scheme, settled.value,
    ));
  }
  let composedWire: unknown = composeBriefDraftWire(selections, itemDrafts.map((item) => item.wire));
  let composedOutput = parseWire(composedWire);
  const draftTriggerAttemptId = itemDrafts[itemDrafts.length - 1]!.attemptId;
  const check = (draft: BriefDraft, invalidRefs: Set<string>, output: StageOutput, repairedPlan: RepairPlan | null) => {
    const review = briefSupportReviewSchema.parse(output);
    const verdicts = validateSupportReview(draft.claims, review);
    const checked = buildCheckedBrief(draft, verdicts, invalidRefs, {
      request,
      constraintReviews: withAssessmentConstraintFloor(review.constraintReviews, assessment, request),
      assessment,
      requestRoles: review.requestRoles,
    });
    let acceptance: GateFailure | null = null;
    if (repairedPlan) {
      try { assertRepairAccepted(request, repairedPlan, draft, review, checked); }
      catch (error) {
        if (!(error instanceof GateFailure)) throw error;
        acceptance = error;
      }
    }
    const plan = briefRepairPlan(request, corpus, assessment, selections, draft, review, checked);
    if (acceptance !== null && plan === null) throw acceptance;
    return { checked, plan };
  };
  const repairBudget = { used: 0 };
  let repairScope: { original: unknown; plan: RepairPlan; pair: number } | null = null;
  while (true) {
    let draft: BriefDraft | undefined;
    let invalidRefs: Set<string> | undefined;
    let plan: RepairPlan | null = null;
    let reviewAttemptId: string | null = null;
    try {
      const parsed = briefDraftSchema.parse(composedOutput);
      const refs = validateBriefDraft(parsed, request, selections, corpus);
      draft = parsed;
      invalidRefs = refs;
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      // Normalized error paths are not identities in the original provider wire.
      plan = schemaRepairPlan(error.issues.map(({ path, message }) => ({
        path: path.filter((part): part is string | number => typeof part !== "symbol"), message,
      })));
    }
    if (draft !== undefined) {
      await setStage(env, params, "reference_check");
      const reviewPrompt = briefReviewPrompt(request, selections, corpus, assessment, draft);
      await setStage(env, params, "support_review");
      let reviewOutput: StageOutput;
      if (repairScope) {
        // Post-repair review re-runs monolithically at the pair's review slot,
        // like the assessment: substage indexes hold cached pre-repair rows.
        reviewAttemptId = await paidStep(
          env, params, step, `${params.phase}-repair-support-review-${repairScope.pair}`,
          scheme.repairReviewIndex + 2 * repairScope.pair, "brief_review", reviewPrompt, scheme,
        );
        const review = await loadStageAttempt(env, reviewAttemptId);
        if (review.usage.reportedCostUsd === null) throw new ReconciliationRequired(reviewAttemptId);
        if (!review.output || review.state !== "complete") throw new GateFailure("INVALID_REVIEW", "Independent review must be complete.");
        reviewOutput = review.output;
      } else {
        const targets = reviewPrompt.reviewTargets!;
        const partition = briefReviewClaimPartition(draft, targets, chunks);
        const itemReviewPrompts = chunks.map((chunk, index) =>
          briefItemReviewPrompt(request, selections, chunk, corpus, assessment, draft, partition.itemClaimIds[index]));
        const itemReviewSettled = await Promise.allSettled(itemReviewPrompts.map((prompt, index) => dispatchSubstage(
          env, params, step, `${params.phase}-item-review-${index}`, BRIEF_ITEM_REVIEW_BASE + index, "brief_item_review", prompt, scheme,
        )));
        const itemReviews: SubstageDraft[] = [];
        for (const [index, settled] of itemReviewSettled.entries()) {
          if (settled.status === "rejected") throw settled.reason;
          itemReviews.push(await settleSubstage(
            env, params, step, corpus, BRIEF_ITEM_REVIEW_BASE + index, "brief_item_review", itemReviewPrompts[index], scheme, settled.value,
          ));
        }
        // The synthesis review (requestRoles only) is the recorded review
        // attempt; it sits at maxBaseIndex.
        const synthesisReview = await substageCall(
          env, params, step, corpus, `${params.phase}-synthesis-review`,
          BRIEF_SYNTHESIS_REVIEW, "brief_synthesis_review",
          briefSynthesisReviewPrompt(request, selections, corpus, assessment, draft), scheme,
        );
        reviewAttemptId = synthesisReview.attemptId;
        try {
          reviewOutput = reviewSchema(targets, request).parse(
            composeBriefReviewWire(targets, synthesisReview.wire, itemReviews.map((item) => item.wire)),
          );
        } catch (error) {
          if (error instanceof ZodError) throw new Error("BRIEF_REVIEW_COMPOSITION_INVALID");
          throw error;
        }
      }
      const evaluated = check(draft, invalidRefs!, reviewOutput, repairScope?.plan ?? null);
      plan = evaluated.plan;
      if (plan === null) return evaluated.checked;
    }
    if (repairBudget.used >= 3) throw new ModelCallError("REPAIR_REJECTED", null, false);
    if (plan === null) throw new ModelCallError("REPAIR_NOT_ACTIONABLE", null, false);
    requireEvidenceForRepair(corpus);
    const pair = await admitRepair(env, params, step, `${params.phase}-repair-admission-${repairBudget.used}`, draftTriggerAttemptId, reviewAttemptId, plan);
    repairBudget.used = pair + 1;
    repairScope = { original: composedWire, plan, pair };
    await setStage(env, params, "drafting");
    const repairAttemptId = await paidStep(
      env, params, step, `${params.phase}-repair-draft-${pair}`, scheme.repairDraftIndex + 2 * pair, "brief_draft",
      repairPrompt(draftPrompt, composedWire, plan), scheme,
    );
    const repairAttempt = await loadStageAttempt(env, repairAttemptId);
    if (repairAttempt.usage.reportedCostUsd === null) throw new ReconciliationRequired(repairAttemptId);
    if (repairAttempt.state === "invalid") throw new ModelCallError("REPAIR_REJECTED", null, false);
    const repairedWire = expandRepairPatch(draftPrompt, composedWire, plan, repairAttempt.rawOutput);
    assertRepairScope(composedWire, repairedWire, plan);
    composedWire = repairedWire;
    composedOutput = parseWire(composedWire);
  }
}

export class MemoryBankWorkflow extends WorkflowEntrypoint<Env, WorkflowParams | UploadWorkflowParams> {
  async run(event: WorkflowEvent<WorkflowParams | UploadWorkflowParams>, step: WorkflowStep): Promise<void> {
    if ("uploadId" in event.payload) {
      const upload = event.payload;
      await step.do("extract-and-index-private-source", {
        retries: { limit: 0, delay: "1 second" }, timeout: "5 minutes", sensitive: "output",
      }, () => processUpload(this.env, upload.owner, upload.uploadId));
      return;
    }
    const params = event.payload;
    let job: WorkflowJob | null = null;
    try {
      job = await readJob(this.env, params);
      if (!job || job.expires_at.getTime() <= Date.now()) throw new Error("JOB_UNAVAILABLE");
      if (job.active_attempt_id !== params.attemptId) return;
      const phaseState = params.phase === "assessment" ? job.assessment_state : job.brief_state;
      if (["ready", "failed", "reconciliation_required"].includes(phaseState)) return;
      if (phaseState !== "queued" && phaseState !== "running") throw new Error("PHASE_NOT_RUNNABLE");
      await startPhase(this.env, params);
      const corpus = await loadCorpus(this.env);
      if (corpus.manifest.corpusVersion !== job.corpus_version || corpus.manifestSha256 !== job.corpus_sha256) throw new Error("CORPUS_CHANGED");
      if (params.phase === "assessment" && job.method === "simple") {
        await finishSimplePhase(this.env, params, await simpleAssessmentPhase(this.env, params, step, job.request_text, corpus));
        try { await publishPendingOutbox(this.env); } catch {}
      } else if (params.phase === "assessment") {
        const checked = await checkedAssessmentPhase(this.env, params, step, job.request_text, corpus);
        await finishPhase(this.env, params, checked);
        try { await publishPendingOutbox(this.env); } catch {}
      } else {
        if (job.method !== "checked" || job.assessment_state !== "ready" || !job.assessment_result || !job.brief_selections?.length) throw new Error("BRIEF_PREREQUISITE_MISSING");
        const request = job.request_text;
        const selections = job.brief_selections;
        const assessment = revalidateAssessment(job.assessment_result, request, corpus);
        validateSelections(selections, assessment, corpus);
        const checked = await checkedBriefPhase(this.env, params, step, request, selections, corpus, assessment);
        await finishPhase(this.env, params, checked);
        try { await publishPendingOutbox(this.env); } catch {}
      }
    } catch (error) {
      const failure = failureCode(error);
      try {
        await failActivePhase(this.env, params, failure.code, failure.uncertain);
      } catch {
        console.error("Memory Bank workflow status could not be committed.");
        throw new Error("WORKFLOW_STATUS_COMMIT_FAILED");
      }
      try { await publishPendingOutbox(this.env); } catch {}
    }
  }
}
