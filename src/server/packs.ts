import type { AssessmentResult, BriefDisposition, BriefItem, BriefResult, Claim, KnowledgeCard, PassageView, RequestConstraintDisagreement, Selection, SourceRef } from "../shared/protocol.ts";
import { capabilityHash } from "./auth.ts";
import { EvidenceUnavailable, knowledgeCards, loadCorpus, sourceVersion, type CorpusSnapshot } from "./corpus.ts";
import { database } from "./db.ts";
import type { Env } from "./env.ts";
import { HttpFailure } from "./errors.ts";
import { revalidateAssessment, revalidateBrief, withAssessmentConstraintFloor } from "./gates.ts";
import { ownedJob, type JobRecord } from "./jobs.ts";
import { validateSelections } from "./selections.ts";
import { isSourceHistoryQualification } from "./source-history.ts";
import { checkedAdaptations, checkRequirements, dispositionLabels, plainCheck, plainWords, recordLimits, recordLimitsLead, unstatedSentence } from "../shared/plain-words.ts";

const identity = (ref: { caseId: string; artifactId: string; versionId: string }) => `${ref.caseId}/${ref.artifactId}/${ref.versionId}`;
const sectionTitles = { reuse: "Reuse — checked starting point, not approval to go live", adapt: "Usable with changes — make the changes before use", verify: "Verify — BLOCKED until its checks are resolved; don’t reuse as is" } as const;
const boundaries = [
  "Fictional demonstration data only. This pack is not production approval or an autonomous implementation plan.",
  "Job requests, checked results, and capabilities expire after seven days. New exports require an unexpired owned ready job.",
  "Evidence excerpts below are preserved offline; original bytes are not bundled or modified. Exact-original links are live references, may become unavailable, and are not promised indefinitely. Download and retain originals separately if needed.",
  "Verify items are BLOCKED until their checks are resolved; make the changes in Usable with changes items before use. Observed outcomes do not promise a repeat.",
  "Reviewed decision/lesson records are source context, not a new request-specific recommendation. Superseded advice is historical only.",
  "Evidence routes are public within the demo app. Source-level authorization is a separate release gate before confidential real data is used.",
];

export interface PackArtifact extends Selection {
  title: string;
  sha256: string;
  mimeType: string;
  statedDate: string | null;
  originalUrl: string;
  disposition: BriefDisposition | "withheld";
  status: string;
  checklistClaimIds: string[];
  blockingClaimIds: string[];
  // The same Reuse / Change / Verify / Your call wording the brief screen shows. Checked claims below remain the record.
  plain: {
    reuse: string | null;
    change: string[];
    verify: { claimId: string; text: string; requestSays: string[]; passageIds: string[] }[];
    yourCall: { unstated: string | null; recordLead: string; record: { claimId: string; text: string; passageIds: string[] }[] };
  };
}

export interface StarterPack {
  schemaVersion: 1;
  fictional: true;
  jobId: string;
  createdAt: string;
  expiresAt: string;
  request: string;
  corpus: { version: string; sha256: string };
  boundaries: string[];
  brief: BriefResult;
  inventory: PackArtifact[];
  assessmentGoals: { requestQuote: string; claimId: string }[];
  assessmentGoalClaims: Claim[];
  requestConstraintDisagreements?: RequestConstraintDisagreement[];
  blockingQuestions: Claim[];
  assessmentHistory: Claim[];
  records: KnowledgeCard[];
  evidence: PassageView[];
}
// Keep only selected-source claims with their entire checked dependency chain.
function selectedClaims(claims: Claim[], selected: Set<string>, corpus: CorpusSnapshot): Claim[] {
  const accepted = new Set(claims.filter((claim) => claim.sourceRefs.every((ref) => selected.has(identity(ref)))).map((claim) => claim.claimId));
  // Required historical qualifications may cite another original in the same
  // case. Preserve those exact dependency facts, never additional starting work.
  const byId = new Map(claims.map((claim) => [claim.claimId, claim]));
  for (const id of accepted) for (const dependency of byId.get(id)!.dependsOnClaimIds) {
    const claim = byId.get(dependency);
    if (claim && isSourceHistoryQualification(corpus, claim)) accepted.add(dependency);
  }
  let changed = true;
  while (changed) {
    changed = false;

    for (const claim of claims) if (accepted.has(claim.claimId) && claim.dependsOnClaimIds.some((id) => !accepted.has(id))) {
      accepted.delete(claim.claimId);
      changed = true;
    }
  }
  return claims.filter((claim) => accepted.has(claim.claimId));
}

function assessmentHistoryClaims(assessment: AssessmentResult, selections: Selection[], briefClaims: Claim[], corpus: CorpusSnapshot): Claim[] {
  const selectedCases = new Set(selections.map((selection) => selection.caseId));
  const linksByCase = new Map(assessment.cases.filter((item) => selectedCases.has(item.caseId))
    .map((item) => [item.caseId, new Set(item.claimIds)]));
  const included = new Set(briefClaims.map((claim) => claim.claimId));
  return assessment.claims.filter((claim) => {
    const caseId = claim.sourceRefs[0]?.caseId;
    return caseId !== undefined && linksByCase.get(caseId)?.has(claim.claimId) && !included.has(claim.claimId)
      && isSourceHistoryQualification(corpus, claim);
  });
}
export function buildStarterPack(job: JobRecord, corpus: CorpusSnapshot, origin: string): StarterPack {
  if (job.expires_at.getTime() <= Date.now()) throw new HttpFailure(410, "JOB_EXPIRED");
  if (job.stage !== "ready" || job.assessment_state !== "ready" || job.brief_state !== "ready" || !job.assessment_result || !job.brief_result || !job.brief_selections) {
    throw new HttpFailure(409, "CHECKED_BRIEF_REQUIRED");
  }
  if (corpus.manifest.corpusVersion !== job.corpus_version || corpus.manifestSha256 !== job.corpus_sha256) {
    throw new EvidenceUnavailable("The job's pinned corpus revision is unavailable.");
  }
  // Fail explicitly for a lost/corrupt selected original, rather than exporting a silently reduced pack.
  for (const selection of job.brief_selections) sourceVersion(corpus, selection.versionId);
  const assessment = revalidateAssessment(job.assessment_result, job.request_text, corpus);
  const selections = validateSelections(job.brief_selections, assessment, corpus);
  const selected = new Set(selections.map(identity));
  const floored = job.brief_result.constraintReviews
    ? { ...job.brief_result, constraintReviews: withAssessmentConstraintFloor(job.brief_result.constraintReviews, assessment, job.request_text) }
    : job.brief_result;
  const rechecked = revalidateBrief(floored, job.request_text, corpus, assessment);
  const claims = selectedClaims(rechecked.claims, selected, corpus);
  const claimIds = new Set(claims.map((claim) => claim.claimId));
  const keep = (items: BriefItem[]) => items.filter((item) => selected.has(identity(item)) && claimIds.has(item.dispositionClaimId) && item.claimIds.every((id) => claimIds.has(id)));
  const reuse = keep(rechecked.reuse), adapt = keep(rechecked.adapt), verify = keep(rechecked.verify);
  const items = [...reuse, ...adapt, ...verify];
  const brief = {
    reuse, adapt, verify, claims,
    constraintReviews: rechecked.constraintReviews.filter((review) => items.some((item) => identity(item) === identity(review))),
    withheldClaimCount: rechecked.withheldClaimCount + rechecked.claims.length - claims.length,
  };
  // Keep explicitly case-linked historical qualifications separate from item claims.
  const assessmentHistory = assessmentHistoryClaims(assessment, selections, claims, corpus);
  const assessmentClaims = selectedClaims(assessment.claims, selected, corpus);
  const allAssessmentClaims = new Map(assessment.claims.map((claim) => [claim.claimId, claim]));
  const hasGoalDependencyClosure = (claimId: string, visiting = new Set<string>()): boolean => {
    if (visiting.has(claimId)) return false;
    const claim = allAssessmentClaims.get(claimId);
    if (!claim) return false;
    visiting.add(claimId);
    const valid = claim.dependsOnClaimIds.every((dependency) => hasGoalDependencyClosure(dependency, visiting));
    visiting.delete(claimId);
    return valid;
  };
  const assessmentGoals = (assessment.assessmentGoals ?? []).filter((goal) => hasGoalDependencyClosure(goal.claimId));
  const assessmentGoalClaimIds = new Set<string>();
  const includeGoalDependencies = (claimId: string): void => {
    if (assessmentGoalClaimIds.has(claimId)) return;
    const claim = allAssessmentClaims.get(claimId);
    if (!claim) return;
    assessmentGoalClaimIds.add(claimId);
    for (const dependency of claim.dependsOnClaimIds) includeGoalDependencies(dependency);
  };
  for (const goal of assessmentGoals) includeGoalDependencies(goal.claimId);
  const assessmentGoalClaims = assessment.claims.filter((claim) => assessmentGoalClaimIds.has(claim.claimId));
  const assessmentIds = new Set(assessmentClaims.map((claim) => claim.claimId));
  const assessmentById = new Map(assessment.claims.map((claim) => [claim.claimId, claim]));
  const briefById = new Map(claims.map((claim) => [claim.claimId, claim]));
  const unstated = unstatedSentence(assessment);
  const recordRefs: SourceRef[] = [];
  const inventory: PackArtifact[] = selections.map((selection) => {
    const { version, artifact } = sourceVersion(corpus, selection.versionId);
    const item = items.find((candidate) => identity(candidate) === identity(selection));
    const work = assessment.cases.find((candidate) => candidate.caseId === selection.caseId)?.artifactWork.find((candidate) => candidate.artifactId === selection.artifactId);
    const blockingClaimIds = [...new Set([...(work?.blockerClaimIds ?? []), ...(work?.verificationClaimIds ?? []), ...assessment.clarifyingClaimIds,
      ...assessment.missingEvidenceRequests.filter((item) => item.caseId === selection.caseId && item.artifactId === selection.artifactId).map((item) => item.claimId)])]
      .filter((id) => assessmentIds.has(id) && assessmentClaims.find((claim) => claim.claimId === id)?.sourceRefs.some((ref) => identity(ref) === identity(selection)));
    return {
      ...selection, title: artifact.title, sha256: version.sha256, mimeType: version.mimeType, statedDate: version.statedDate,
      originalUrl: new URL(`/api/evidence/originals/${encodeURIComponent(version.versionId)}`, origin).href,
      disposition: item?.disposition ?? "withheld",
      status: !item ? "BLOCKED: no complete checked recommendation" : item.disposition === "verify" ? "BLOCKED: unresolved verification" : item.disposition === "adapt" ? "Adaptation required before use" : "Checked reusable starting point; not production approval",
      checklistClaimIds: item?.claimIds.filter((id) => claims.find((claim) => claim.claimId === id)?.kind === "recommendation") ?? [],
      blockingClaimIds,
      plain: plainSummary(),
    };
    function plainSummary(): PackArtifact["plain"] {
      const review = assessment.artifactReviews.find((candidate) => candidate.caseId === selection.caseId && candidate.artifactId === selection.artifactId);
      const recommendation = item && briefById.get(item.dispositionClaimId);
      const record = item ? recordLimits(assessment.leads, assessmentById, review, work) : [];
      recordRefs.push(...record.flatMap((claim) => claim.sourceRefs));
      return {
        reuse: recommendation ? plainWords(recommendation.text) : null,
        change: item ? checkedAdaptations(review, assessmentById).map((adaptation) => adaptation.text) : [],
        verify: blockingClaimIds.flatMap((id) => assessmentById.get(id) ?? []).map((claim) => ({
          claimId: claim.claimId, text: plainCheck(claim.text) ?? claim.text,
          requestSays: checkRequirements(claim.claimId, review), passageIds: claim.sourceRefs.map((ref) => ref.passageId),
        })),
        yourCall: {
          unstated: item ? unstated : null,
          recordLead: recordLimitsLead(corpus.manifest.cases.find((pastCase) => pastCase.caseId === selection.caseId)?.title),
          record: record.map((claim) => ({ claimId: claim.claimId, text: claim.text, passageIds: claim.sourceRefs.map((ref) => ref.passageId) })),
        },
      };
    }
  });
  const blockingIds = new Set(inventory.flatMap((item) => item.blockingClaimIds));
  // Retain dependencies of blocking checks, but not unrelated assessment prose.
  const addDependencies = (id: string): void => {
    for (const dependency of assessmentClaims.find((claim) => claim.claimId === id)?.dependsOnClaimIds ?? []) {
      if (!blockingIds.has(dependency)) { blockingIds.add(dependency); addDependencies(dependency); }
    }
  };
  for (const id of [...blockingIds]) addDependencies(id);
  const blockingQuestions = assessmentClaims.filter((claim) => blockingIds.has(claim.claimId));
  const records = knowledgeCards(corpus).filter((record) => record.evidence.length > 0 && record.evidence.every((ref) => selected.has(identity(ref))));
  const refs = new Map<string, SourceRef>();
  for (const ref of [...claims.flatMap((claim) => claim.sourceRefs), ...assessmentGoalClaims.flatMap((claim) => claim.sourceRefs), ...blockingQuestions.flatMap((claim) => claim.sourceRefs), ...assessmentHistory.flatMap((claim) => claim.sourceRefs), ...records.flatMap((record) => record.evidence), ...recordRefs]) refs.set(ref.passageId, ref);
  // Selected passages stay available offline even if their recommendation was withheld.
  for (const selection of selections) for (const passageId of selection.passageIds) refs.set(passageId, { ...selection, passageId });
  const evidence = [...refs.values()].map((ref) => {
    const passage = corpus.passages.get(ref.passageId);
    if (!passage || identity(passage) !== identity(ref)) throw new EvidenceUnavailable("A cited passage is unavailable.");
    return passage;
  });
  return {
    schemaVersion: 1 as const, fictional: true as const, jobId: job.id,
    createdAt: job.created_at.toISOString(), expiresAt: job.expires_at.toISOString(), request: job.request_text,
    corpus: { version: job.corpus_version, sha256: job.corpus_sha256 },
    boundaries,
    ...(assessment.requestConstraintDisagreements?.length ? { requestConstraintDisagreements: assessment.requestConstraintDisagreements } : {}),
    inventory, brief, assessmentGoals, assessmentGoalClaims, blockingQuestions, assessmentHistory, records, evidence,
  };
}


// Encode source-controlled text as text, never active Markdown/HTML.
const text = (value: string) => value.replace(/[\\`*_{}\[\]()<>#+.!|~\-]/gu, "\\$&").replace(/\r?\n/gu, "\n\n");
export function starterPackMarkdown(pack: StarterPack): string {
  const lines = ["# Evidence-linked starter pack", "", ...pack.boundaries.map((value) => `> ${text(value)}`), "",
    `Job: ${text(pack.jobId)} · Created: ${pack.createdAt} · Expires: ${pack.expiresAt}`,
    `Pinned corpus: ${text(pack.corpus.version)} · SHA-256: ${text(pack.corpus.sha256)}`, "", "## Client request", text(pack.request)];
  if (pack.requestConstraintDisagreements?.length) {
    lines.push("", "## Request constraint disagreements — disputed dimensions are Unknown",
      "Comparisons and implication claims in disputed dimensions, plus any work depending on them, are withheld as Unknown, never as a proven match or approved permission. If whole-request quotation coverage differs, all implementation offerings are withheld; with equal coverage, independently supported artifact decisions may remain.");
    for (const disagreement of pack.requestConstraintDisagreements) {
      lines.push("", `### ${text(disagreement.dimension)} — Unknown`,
        `Draft quotations: ${disagreement.draftQuotes.map(text).join(", ") || "none recorded"}`,
        `Independent review quotations: ${disagreement.reviewQuotes.map(text).join(", ") || "none recorded"}`);
    }
  }
  // Readable summary first, in the brief screen's words; the checked claims below remain the record.
  const passages = (ids: string[]) => ids.map(text).join(", ") || "request only";
  lines.push("", "## What to do with each file — Reuse, Change, Verify, Your call");
  for (const item of pack.inventory) {
    const { plain } = item;
    lines.push("", `### ${text(item.title)} (${text(identity(item))}) — ${item.disposition === "withheld" ? "Withheld" : dispositionLabels[item.disposition]}`);
    lines.push("", "#### Reuse", plain.reuse ? text(plain.reuse) : "No checked recommendation. Don’t reuse this file.");
    if (plain.change.length) lines.push("", "#### Change", ...plain.change.map((change) => `- ${text(change)}`));
    lines.push("", "#### Verify — not resolved by export");
    if (!plain.verify.length) lines.push("No checks were recorded for this item. That is not a safety guarantee.");
    plain.verify.forEach((check, index) => lines.push(`${index + 1}. ${check.requestSays.length ? `Your request says “${check.requestSays.map(text).join("” · “")}”. ` : ""}${text(check.text)} (${text(check.claimId)}; evidence: ${passages(check.passageIds)})`));
    if (plain.yourCall.unstated || plain.yourCall.record.length) {
      lines.push("", "#### Your call");
      if (plain.yourCall.unstated) lines.push(text(plain.yourCall.unstated));
      if (plain.yourCall.record.length) lines.push(text(plain.yourCall.recordLead), ...plain.yourCall.record.map((fact) => `> ${text(fact.text.replace(/\s*\n\s*/gu, " "))} (${text(fact.claimId)}; evidence: ${passages(fact.passageIds)})`));
    }
  }
  lines.push("", "## Selected artifact/version inventory");
  for (const item of pack.inventory) lines.push("", `### ${text(identity(item))}`, text(item.title), text(item.status),
    `SHA-256: ${item.sha256}`, `Media type: ${text(item.mimeType)} · Stated date: ${item.statedDate ?? "unknown"}`,
    `[Live exact-original link — not bundled](<${item.originalUrl}>)`,
    `Selected passages: ${item.passageIds.map(text).join(", ")}`,
    `Recommendation/checklist claim IDs (checked brief): ${item.checklistClaimIds.map(text).join(", ") || "none — no approval inferred"}`,
    `Blocking question/check IDs (assessment): ${item.blockingClaimIds.map(text).join(", ") || "none recorded — not a safety guarantee"}`);
  for (const kind of ["reuse", "adapt", "verify"] as const) {
    lines.push("", `## ${sectionTitles[kind]}`);
    for (const item of pack.brief[kind]) lines.push(`- ${text(identity(item))}: recommendation ${text(item.dispositionClaimId)}; checked claims ${item.claimIds.map(text).join(", ")}`);
    if (!pack.brief[kind].length) lines.push("No complete checked items in this section.");
  }
  const renderClaims = (title: string, claims: Claim[]) => {
    lines.push("", `## ${title}`);
    for (const claim of claims) lines.push("", `### ${text(claim.claimId)} — ${claim.kind}`, text(claim.text),
      `Evidence: ${claim.sourceRefs.map((ref) => text(`${identity(ref)}/${ref.passageId}`)).join(", ") || "request only"}`,
      `Checked dependencies: ${claim.dependsOnClaimIds.map(text).join(", ") || "none"}`,
      ...claim.requestQuotes.map((quote) => `Request quote: ${text(quote)}`));
  };
  lines.push("", `Withheld brief claims: ${pack.brief.withheldClaimCount}. Withheld content is not exported.`);
  lines.push("", "## Checked assessment answers — cited responses, not selected brief instructions");
  for (const goal of pack.assessmentGoals) lines.push(`- Request: ${text(goal.requestQuote)}; checked answer claim: ${text(goal.claimId)}`);
  if (!pack.assessmentGoals.length) lines.push("No linked checked assessment answers were retained; legacy assessments may not include this linkage.");
  renderClaims("Checked claims supporting assessment answers", pack.assessmentGoalClaims);
  renderClaims("Checked brief claims / adaptation and verification checklist", pack.brief.claims);
  renderClaims("Blocking questions and checks — assessment evidence, not resolved by export", pack.blockingQuestions);
  if (pack.assessmentHistory.length) renderClaims("Checked assessment historical context — case-level only, not selected-procedure history", pack.assessmentHistory);
  lines.push("", "## Reviewed decisions and lessons — context, not automatic applicability");
  for (const record of pack.records) {
    lines.push("", `### ${text(record.recordId)} — ${record.kind}`, `Basis: ${record.basis} · Case: ${text(record.caseId)}`,
      `Reviewed by ${text(record.reviewer)} at ${record.reviewedAt}`, `Applicability: ${text(record.applicability)}`);
    if (record.supersededById) lines.push(`HISTORICAL ONLY — superseded by ${text(record.supersededById)}`);
    if (record.supersedesId) lines.push(`Supersedes: ${text(record.supersedesId)}`);
    if (record.kind === "decision") lines.push(text(record.context), text(record.choice), ...(record.recordedRationale ? [text(record.recordedRationale)] : []), ...(record.recordedRejectedAlternatives ?? []).map((alternative) => `Recorded rejected alternative: ${text(alternative)}`));
    else lines.push(text(record.observation), text(record.recommendedFutureAction), text(record.outcomeLimitations));
    lines.push(`Evidence: ${record.evidence.map((ref) => text(`${identity(ref)}/${ref.passageId}`)).join(", ")}`);
  }
  lines.push("", "## Preserved evidence excerpts — readable offline, not original bytes");
  for (const passage of pack.evidence) lines.push("", `### ${text(`${identity(passage)}/${passage.passageId}`)}`, text(passage.title),
    `Source kind: ${passage.sourceKind} · Stated date: ${passage.statedDate ?? "unknown"}`, `Location: ${text(JSON.stringify(passage.location))}`, text(passage.excerpt));
  return lines.join("\n\n") + "\n";
}

export async function exportStarterPack(env: Env, jobId: string, authorization: string | null, origin: string): Promise<StarterPack> {
  const hash = await capabilityHash(authorization);
  const job = await ownedJob(database(env), jobId, hash);
  if (job.brief_state !== "ready" || !job.brief_result) throw new HttpFailure(409, "CHECKED_BRIEF_REQUIRED");
  const corpus = await loadCorpus(env);
  return buildStarterPack(job, corpus, origin);
}
