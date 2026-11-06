// Replays the production post-repair check() for the failed job:
// recomposes the wire, expands the repair patch, re-validates, and
// prints the defect plan that produced REPAIR_REJECTED.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { loadCorpus, modelCorpus, assessmentPassageIds } from "../src/server/corpus.ts";
import { assessmentCaseSources, assessmentDraftPrompt, assessmentReviewPrompt } from "../src/server/prompts.ts";
import { composeAssessmentDraftWire, parseAssessmentDraft, assessmentReviewSchema } from "../src/server/schemas.ts";
import {
  validateAssessmentDraft, validateSupportReview, validateArtifactReview,
  buildCheckedAssessment,
} from "../src/server/gates.ts";
import { expandRepairPatch, assessmentRepairPlan, assertRepairAccepted, assertRepairScope } from "../src/server/repair.ts";

const env = process.env as any;
const corpus = await loadCorpus({ ORIGINALS: { get: async (key: string) => {
  const path = key === "corpus/manifest.json" ? key : `corpus/originals/${key.split("/originals/")[1]}`;
  const bytes = await readFile(new URL(`../${path}`, import.meta.url));
  return { size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer, body: new Blob([bytes]).stream() };
} } } as any);

const client = new pg.Client({ connectionString: process.env.PRODUCTION_DATABASE_URL, ssl: true });
await client.connect();
const jobId = "2565ba7d-9f00-451d-935e-6892faafd0ea";
const { rows: [job] } = await client.query("SELECT request_text, corpus_sha256 FROM jobs WHERE id = $1", [jobId]);
const { rows: wires } = await client.query(
  `SELECT a.call_index, a.raw_output FROM model_attempts a JOIN phase_reservations r ON a.reservation_id = r.id
   WHERE r.job_id = $1 AND a.call_index <= 19 ORDER BY a.call_index`, [jobId]);
const { rows: [a40] } = await client.query(
  `SELECT a.raw_output FROM model_attempts a JOIN phase_reservations r ON a.reservation_id = r.id
   WHERE r.job_id = $1 AND a.call_index = 40`, [jobId]);
const { rows: [a41] } = await client.query(
  `SELECT a.result_json AS output FROM model_attempts a JOIN phase_reservations r ON a.reservation_id = r.id
   WHERE r.job_id = $1 AND a.call_index = 41`, [jobId]);
const { rows: [rep] } = await client.query("SELECT plan_json FROM job_repairs WHERE job_id = $1", [jobId]);
await client.end();

console.log("corpus match:", corpus.manifestSha256 === job.corpus_sha256);
const request = job.request_text;
const context = modelCorpus(corpus, assessmentPassageIds(corpus));
const sources = assessmentCaseSources(context);
const draftPrompt = assessmentDraftPrompt(request, corpus);
const composed = composeAssessmentDraftWire(request, sources, wires[0].raw_output,
  wires.slice(1, 9).map((w) => w.raw_output), wires[9].raw_output);
const repairedWire = expandRepairPatch(draftPrompt, composed.wire, rep.plan_json, a40.raw_output);
assertRepairScope(composed.wire, repairedWire, rep.plan_json);
const output = draftPrompt.responseSchema!.parse(repairedWire);
const draft = parseAssessmentDraft(output, corpus);
const invalidRefs = validateAssessmentDraft(draft, request, corpus);
console.log("repaired draft parsed | claims:", draft.claims.length, "invalidRefs:", invalidRefs.size);
const reviewPrompt = assessmentReviewPrompt(request, corpus, draft);
const targets = reviewPrompt.reviewTargets!;
const review = assessmentReviewSchema.parse(a41.output);
const verdicts = validateSupportReview(
  draft.claims.filter((c) => targets.claimIds.includes(c.claimId)), review);
const artifactRoles = validateArtifactReview(draft, review);
const checked = buildCheckedAssessment(draft, verdicts, invalidRefs, corpus, artifactRoles, {
  request, constraints: review.requestConstraints,
  missingEvidenceReview: review.missingEvidenceReview, requestRoles: review.requestRoles,
});
try {
  assertRepairAccepted(request, rep.plan_json, draft, review, checked);
  console.log("assertRepairAccepted: pass");
} catch (e) {
  console.log("assertRepairAccepted FAIL:", (e as Error).message.slice(0, 300));
}
const remaining = assessmentRepairPlan(request, corpus, draft, review, checked);
console.log(remaining === null ? "no remaining defects" : `remaining defects: ${JSON.stringify(remaining.defects).slice(0, 2000)}`);
