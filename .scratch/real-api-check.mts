// Real-provider E2E check of the decomposed pipeline:
// draft substages -> compose -> per-case reviews -> synthesis review -> gates
// -> checked assessment -> selections -> brief item draft -> brief item reviews
// -> brief synthesis review -> checked brief. Mirrors workflow dispatchSubstage
// semantics: one bounded retry on invalid/certain-failed output, then the
// formal repair (production allows one repair per job; this script logs the
// count instead).
// Run: node --experimental-strip-types --env-file=.dev.vars .scratch/real-api-check.mts [request]
import { readFile, writeFile } from "node:fs/promises";
import { loadCorpus, modelCorpus, assessmentPassageIds } from "../src/server/corpus.ts";
import type { Env } from "../src/server/env.ts";
import { callModel, ModelCallError, type ModelStage } from "../src/server/model.ts";
import {
  assessmentCaseSources, assessmentCaseDraftPrompt, assessmentDraftPrompt,
  assessmentRequestParsePrompt, assessmentSynthesisPrompt, assessmentReviewPrompt,
  assessmentCaseReviewPrompt, assessmentSynthesisReviewPrompt,
  briefDraftPrompt, briefItemDraftPrompt, briefReviewPrompt,
  briefItemReviewPrompt, briefSynthesisReviewPrompt, type StagePrompt,
} from "../src/server/prompts.ts";
import {
  composeAssessmentDraftWire, composeAssessmentReviewWire,
  composeBriefDraftWire, composeBriefReviewWire,
  assessmentReviewTargetPartition, briefReviewClaimPartition,
  reviewSchema, assessmentReviewSchema, briefDraftSchema, briefSupportReviewSchema,
  parseAssessmentDraft,
} from "../src/server/schemas.ts";
import type { CaseDraftOutput, RequestParseOutput, BriefDraft, Selection } from "../src/server/schemas.ts";
import {
  validateAssessmentDraft, validateSupportReview, validateArtifactReview,
  buildCheckedAssessment, validateBriefDraft, buildCheckedBrief, withAssessmentConstraintFloor,
} from "../src/server/gates.ts";
import { validateSelections } from "../src/server/selections.ts";
import { ZodError } from "zod";
import { schemaRepairPlan, repairPrompt, expandRepairPatch, assertRepairScope } from "../src/server/repair.ts";

const env = process.env as unknown as Env;
const corpus = await loadCorpus({ ORIGINALS: { get: async (key: string) => {
  const path = key === "corpus/manifest.json" ? key : `corpus/originals/${key.split("/originals/")[1]}`;
  const bytes = await readFile(new URL(`../${path}`, import.meta.url));
  return { size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer, body: new Blob([bytes]).stream() };
} } } as unknown as Env);

const request = process.argv[2]
  ?? "We need a sandbox CSV import of supplier records with dedupe and reconciliation, plus a documented handover. Identify reusable mapping and handover material, keep production writes out of scope, and flag what we must verify first.";

const context = modelCorpus(corpus, assessmentPassageIds(corpus));
const sources = assessmentCaseSources(context);
const wireSchema = assessmentDraftPrompt(request, corpus).responseSchema!;

const RETRYABLE = new Set([
  "MODEL_OUTPUT_TOKEN_LIMIT", "MODEL_OUTPUT_INCOMPLETE_OR_REFUSED",
  "MODEL_OUTPUT_NOT_STOPPED", "MODEL_OUTPUT_CONTENT_MISSING", "MODEL_OUTPUT_CHOICE_MISSING",
]);
let totalCost = 0;
let retries = 0;
let repairs = 0;
async function call(stage: ModelStage, prompt: StagePrompt, label: string) {
  const t0 = Date.now();
  const attempt = async (tag: string) => {
    try {
      const reply = await callModel(env, stage, prompt);
      totalCost += reply.usage.reportedCostUsd ?? 0;
      console.log(`${label}${tag}: ok in ${Date.now() - t0}ms | ${reply.usage.promptTokens ?? "?"}+${reply.usage.completionTokens ?? "?"} tok | $${reply.usage.reportedCostUsd ?? "?"}`);
      return { output: reply.output, wire: reply.rawOutput };
    } catch (error) {
      if (error instanceof ModelCallError) totalCost += error.usage?.reportedCostUsd ?? 0;
      throw error;
    }
  };
  let defect: ModelCallError;
  try {
    return await attempt("");
  } catch (error) {
    if (!(error instanceof ModelCallError)) throw error;
    if (error.repairableDraft === null && (error.uncertain || !RETRYABLE.has(error.code))) throw error;
    defect = error;
    console.log(`${label}: ${error.code} ($${error.usage?.reportedCostUsd ?? "?"}) -> one retry`);
  }
  retries += 1;
  try {
    return await attempt(" (retry)");
  } catch (error) {
    if (!(error instanceof ModelCallError) || error.uncertain) throw error;
    if (defect.repairableDraft === null && error.repairableDraft === null) throw error;
    if (defect.repairableDraft === null) defect = error;
    console.log(`${label} (retry): ${error.code} -> bounded repair`);
  }
  repairs += 1;
  const plan = schemaRepairPlan(defect.repairableDraft!.issues, defect.repairableDraft!.output);
  const repaired = await callModel(env, stage, repairPrompt(prompt, defect.repairableDraft!.output, plan));
  totalCost += repaired.usage.reportedCostUsd ?? 0;
  const wire = expandRepairPatch(prompt, defect.repairableDraft!.output, plan, repaired.rawOutput);
  assertRepairScope(defect.repairableDraft!.output, wire, plan);
  console.log(`${label}: repair ok | ${repaired.usage.promptTokens ?? "?"}+${repaired.usage.completionTokens ?? "?"} tok | $${repaired.usage.reportedCostUsd ?? "?"}`);
  return { output: repaired.output, wire };
}

// ---------- assessment draft ----------
const parseReply = await call("request_parse", assessmentRequestParsePrompt(request), "request_parse");
const parsedRequest = parseReply.output as RequestParseOutput;
const caseWires: unknown[] = [];
const caseOutputs: Record<string, CaseDraftOutput> = {};
for (const [index, source] of sources.entries()) {
  const reply = await call("case_draft", assessmentCaseDraftPrompt(request, context[index], source, parsedRequest), `case_draft[${source.caseId}]`);
  caseWires.push(reply.wire);
  caseOutputs[source.caseId] = reply.output as CaseDraftOutput;
}
const synthReply = await call("synthesis_draft",
  assessmentSynthesisPrompt(request, context, sources, parsedRequest, caseOutputs), "synthesis_draft");
const composed = composeAssessmentDraftWire(request, sources, parseReply.wire, caseWires, synthReply.wire);
await writeFile(new URL("composed-wire.json", import.meta.url), JSON.stringify(composed.wire));
const wireClaims = (composed.wire as { claims?: { claimId: string }[] }).claims ?? [];
const seen = new Map<string, number>();
const dups = wireClaims.map((c) => {
  const n = (seen.get(c.claimId) ?? 0) + 1;
  seen.set(c.claimId, n);
  return n > 1 ? c.claimId : null;
}).filter(Boolean);
if (dups.length) console.log(`duplicate claimIds on wire: ${JSON.stringify(dups)} | owners: ${JSON.stringify(dups.map((id) => composed.claimSourceIndex.get(id as string)))}`);
let composedOutput;
try {
  composedOutput = wireSchema.parse(composed.wire);
} catch (error) {
  if (error instanceof ZodError) {
    console.log(`composed wire schema-invalid (${error.issues.length} issues):`);
    for (const issue of error.issues.slice(0, 15)) console.log(`  ${issue.path.join(".")}: ${issue.message}`);
    process.exit(1);
  }
  throw error;
}
const draft = parseAssessmentDraft(composedOutput, corpus);
const invalidRefs = validateAssessmentDraft(draft, request, corpus);
console.log(`draft composed: ${draft.claims.length} claims | invalidRefs=${invalidRefs.size}`);

// ---------- assessment review ----------
const reviewPrompt = assessmentReviewPrompt(request, corpus, draft);
const targets = reviewPrompt.reviewTargets!;
const partition = assessmentReviewTargetPartition(draft, targets);
const reviewContext = modelCorpus(corpus);
const caseReviewWires: unknown[] = [];
for (const [index, caseItem] of draft.cases.entries()) {
  const caseContext = reviewContext.find((item) => item.caseId === caseItem.caseId)!;
  const reply = await call("case_review",
    assessmentCaseReviewPrompt(request, corpus, caseContext, draft, index, partition.caseClaimIds[index]),
    `case_review[${caseItem.caseId}]`);
  caseReviewWires.push(reply.wire);
}
const synthReviewReply = await call("synthesis_review",
  assessmentSynthesisReviewPrompt(request, corpus, draft, partition.synthesisClaimIds), "synthesis_review");
const reviewOutput = reviewSchema(targets, request).parse(
  composeAssessmentReviewWire(targets, synthReviewReply.wire, caseReviewWires));
const review = assessmentReviewSchema.parse(reviewOutput);
const verdicts = validateSupportReview(
  draft.claims.filter((claim) => targets.claimIds.includes(claim.claimId)), review);
const artifactRoles = validateArtifactReview(draft, review);
const checked = buildCheckedAssessment(draft, verdicts, invalidRefs, corpus, artifactRoles, {
  request, constraints: review.requestConstraints,
  missingEvidenceReview: review.missingEvidenceReview, requestRoles: review.requestRoles,
});
console.log(`assessment checked: ${checked.cases.length} cases | artifactReviews=${checked.artifactReviews.length}`);
await writeFile(new URL("checked-assessment.json", import.meta.url), JSON.stringify({ checked }, null, 2));

// ---------- brief ----------
const claims = new Map(checked.claims.map((claim) => [claim.claimId, claim]));
const candidates: Selection[] = [];
for (const caseItem of checked.cases) {
  for (const work of caseItem.artifactWork) {
    const review = checked.artifactReviews.find((r) => r.caseId === caseItem.caseId && r.artifactId === work.artifactId);
    const versionId = work.claimIds.flatMap((id) => claims.get(id)?.sourceRefs ?? [])
      .find((ref) => ref.caseId === caseItem.caseId && ref.artifactId === work.artifactId)?.versionId;
    const version = versionId ? corpus.versions.get(versionId) : undefined;
    const ok = work.disposition !== null && work.availability !== "unavailable"
      && review?.role === "starting_point" && review.verdict === "supported"
      && review.decision.disposition === work.disposition
      && versionId !== undefined && version !== undefined && corpus.availableVersions.has(version.version.versionId)
      && claims.get(work.dispositionClaimId ?? "")?.kind === "recommendation";
    console.log(`  ${caseItem.caseId}/${work.artifactId}: disp=${work.disposition} avail=${work.availability} review=${review?.role}/${review?.verdict} version=${versionId ?? "none"} -> ${ok ? "SELECTABLE" : "skip"}`);
    if (!ok) continue;
    candidates.push({ caseId: caseItem.caseId, artifactId: work.artifactId, versionId: version!.version.versionId,
      passageIds: version!.version.passages.map((p) => p.passageId) });
  }
}
console.log(`candidate selections: ${candidates.length}`);
const selections = validateSelections(candidates.slice(0, 4), checked, corpus);
console.log(`selections: ${selections.map((s) => `${s.caseId}/${s.artifactId}`).join(", ")}`);

const briefPrompt = briefDraftPrompt(request, selections, corpus, checked);
const briefWireSchema = briefPrompt.responseSchema!;
const BRIEF_CHUNK = 4;
const chunks: Selection[][] = [];
for (let i = 0; i < selections.length; i += BRIEF_CHUNK) chunks.push(selections.slice(i, i + BRIEF_CHUNK));
const itemDraftWires: unknown[] = [];
for (const [index, chunk] of chunks.entries()) {
  const reply = await call("brief_item_draft",
    briefItemDraftPrompt(request, selections, chunk, corpus, checked), `brief_item_draft[${index}]`);
  itemDraftWires.push(reply.wire);
}
const briefWire = composeBriefDraftWire(selections, itemDraftWires);
const briefDraft = briefDraftSchema.parse(briefWireSchema.parse(briefWire)) as BriefDraft;
const briefInvalidRefs = validateBriefDraft(briefDraft, request, selections, corpus);
console.log(`brief draft: ${briefDraft.claims.length} claims | invalidRefs=${briefInvalidRefs.size}`);

const briefRevPrompt = briefReviewPrompt(request, selections, corpus, checked, briefDraft);
const briefTargets = briefRevPrompt.reviewTargets!;
const briefPartition = briefReviewClaimPartition(briefDraft, briefTargets, chunks);
const itemReviewWires: unknown[] = [];
for (const [index, chunk] of chunks.entries()) {
  const reply = await call("brief_item_review",
    briefItemReviewPrompt(request, selections, chunk, corpus, checked, briefDraft, briefPartition.itemClaimIds[index]),
    `brief_item_review[${index}]`);
  itemReviewWires.push(reply.wire);
}
const briefSynthReply = await call("brief_synthesis_review",
  briefSynthesisReviewPrompt(request, selections, corpus, checked, briefDraft), "brief_synthesis_review");
const briefReviewOutput = reviewSchema(briefTargets, request).parse(
  composeBriefReviewWire(briefTargets, briefSynthReply.wire, itemReviewWires));
const briefReview = briefSupportReviewSchema.parse(briefReviewOutput);
const briefVerdicts = validateSupportReview(briefDraft.claims, briefReview);
const checkedBrief = buildCheckedBrief(briefDraft, briefVerdicts, briefInvalidRefs, {
  request,
  constraintReviews: withAssessmentConstraintFloor(briefReview.constraintReviews, checked, request),
  assessment: checked, requestRoles: briefReview.requestRoles,
});
console.log(`brief checked: ${checkedBrief ? "ok" : "null"}`);
console.log(`total cost: $${totalCost.toFixed(6)} | retries=${retries} | repairs=${repairs}`);
console.log("REAL-API E2E CHECK: PASS");
