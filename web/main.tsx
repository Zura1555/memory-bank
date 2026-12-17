import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Select } from "@base-ui/react/select";
import { Button } from "@base-ui/react/button";
import { Field } from "@base-ui/react/field";
import { Input } from "@base-ui/react/input";
import { Collapsible } from "@base-ui/react/collapsible";
import { Popover } from "@base-ui/react/popover";
import { Tabs } from "@base-ui/react/tabs";
import { WorkflowDrawer } from "./workflow-drawer";
import { AppShell } from "./shell";
import { SopDemo } from "./sop-demo";
import { requestSpans } from "../src/server/request-constraints";
import type {
  ArtifactAssessment,
  ArtifactReview,
  ArtifactRole,
  AssessmentResult,
  AssessmentConclusion,
  ComparisonRow,
  BriefDisposition,
  BriefItem,
  BriefResult,
  CaseAssessment,
  CaseAvailability,
  Claim,
  ClaimKind,
  CreateJobRequest,
  CreateJobResponse,
  JobStage,
  JobView,
  Lead,
  KnowledgeCard,
  OutcomeStatus,
  PassageSearchRequest,
  PassageSearchResponse,
  PassageView,
  PhaseState,
  RequestConstraintDisagreement,
  RequestConstraints,
  Selection,
  SourceRef,
  SourceCatalogEntry,
  StartBriefRequest,
  StartBriefResponse,
} from "../src/shared/protocol";
import { dispositionChanges } from "../src/ui/lineage";
import { readLocalJobs, writeLocalJobs, reopenedJobMode, type LocalJob } from "../src/ui/local-jobs";
import { checkedArtifactRefs } from "../src/ui/checked-sources";
import { isPassage } from "../src/ui/passage";
import { attachedFiles, quoteFile, refinedRequest, requestWithoutFiles } from "../src/ui/request-thread";
import { PrivateUploadsProvider, RequestAttachments, usePrivateUploads } from "./uploads";
import { SourceLibrary } from "./source-library";
import { useSourceLookup } from "./source-lookup";
import { QuotedText, isStructuralPassage, loadPassage, usePassage } from "./passage-text";
import type { SourceIndexStatus } from "../src/shared/uploads";
import "./styles.css";

const phaseStates: PhaseState[] = ["not_started", "queued", "running", "ready", "failed", "reconciliation_required"];
const jobStages: JobStage[] = ["queued", "assembling", "drafting", "reference_check", "support_review", "ready", "failed", "reconciliation_required"];
const claimKinds: ClaimKind[] = ["source_fact", "interpretation", "recommendation"];
const availabilities: CaseAvailability[] = ["available", "partial", "unavailable", "failed"];
const outcomes: OutcomeStatus[] = ["observed_success", "partial", "failed", "unknown"];
const dispositions: BriefDisposition[] = ["reuse", "adapt", "verify"];
const assessmentConclusions: Record<AssessmentConclusion, string> = {
  precedent_found: "Relevant checked precedent was found.",
  no_useful_precedent: "No useful precedent was found among the eight cases with complete usable evidence.",
  cannot_be_established: "Some past files are missing, so we can’t say whether past work matches. The closest example is below. Treat it as a lead, not an answer.",
};
function isAssessmentConclusion(value: unknown): value is AssessmentConclusion {
  return typeof value === "string" && Object.hasOwn(assessmentConclusions, value);
}


function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function admissionFailure(response: Response, subject: string): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const reasons: Record<string, string> = {
    AUTHORIZED_CREDIT_EXHAUSTED: "This server has used its checking budget.",
    WORKFLOW_BUSY: "The service is busy with other checks.",
    UPLOAD_NOT_FOUND: "An attached file is missing, expired, or belongs to another browser. Review the selected files.",
    UPLOAD_TEXT_NOT_READY: "An attached file has no usable extracted text yet. Review its Sources status.",
    ATTACHED_REQUEST_TOO_LARGE: "The request and complete attached text exceed 16 KiB. Remove an attachment or shorten the request; nothing was truncated.",
  };
  const code = isRecord(body) && isRecord(body.error) && typeof body.error.code === "string" ? body.error.code : "";
  if (code === "ADMISSION_NOT_ENABLED") return "Asking is turned off right now, so nothing was sent. Your text is still here.";
  return Object.hasOwn(reasons, code)
    ? `We couldn't start this ${subject.toLowerCase()}. ${reasons[code]} Nothing was sent, and your text is kept. Try again later.`
    : `We couldn't start this ${subject.toLowerCase()} (error ${response.status}). Nothing was sent, and your text is kept. Try again later.`;
}

async function briefFailure(response: Response): Promise<string> {
  const body: unknown = await response.clone().json().catch(() => null);
  const code = isRecord(body) && isRecord(body.error) && typeof body.error.code === "string" ? body.error.code : "";
  if (code === "INVALID_SELECTION_COUNT") return "Choose at least one file for the brief, then check again.";
  if (code === "UNAVAILABLE_OR_UNCHECKED_SELECTION") return "One chosen file can no longer be used in a brief. Go back to the answer and run the check again.";
  if (code === "INVALID_SELECTION_PASSAGE" || code === "DUPLICATE_SELECTION") return "One chosen passage doesn't belong to this file version. Choose the passages again, then check again.";
  if (response.status === 422) return "The brief couldn't be checked with these passages. Include the passages marked “Cited in answer”, then check again.";
  return admissionFailure(response, "Brief");
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isText);
}

function isSourceRef(value: unknown): value is SourceRef {
  return isRecord(value) && isText(value.caseId) && isText(value.artifactId) && isText(value.versionId) && isText(value.passageId);
}

function isSourceRefs(value: unknown): value is SourceRef[] {
  return Array.isArray(value) && value.every(isSourceRef);
}

function isKnowledgeCard(value: unknown): value is KnowledgeCard {
  if (!isRecord(value) || !isText(value.recordId) || !isText(value.caseId)
    || !["source_fact", "curator_interpretation"].includes(value.basis as string)
    || !isText(value.applicability) || !isSourceRefs(value.evidence) || value.evidence.length === 0
    || value.reviewStatus !== "reviewed" || !isText(value.reviewer) || !isText(value.reviewedAt)
    || (value.supersedesId !== undefined && !isText(value.supersedesId))
    || (value.supersededById !== undefined && !isText(value.supersededById))) return false;
  return value.kind === "decision"
    ? isText(value.context) && isText(value.choice)
      && (value.recordedRationale === undefined || isText(value.recordedRationale))
      && (value.recordedRejectedAlternatives === undefined || isTextList(value.recordedRejectedAlternatives))
    : value.kind === "lesson" && isText(value.observation) && isText(value.recommendedFutureAction) && isText(value.outcomeLimitations);
}

function isClaim(value: unknown): value is Claim {
  return isRecord(value)
    && isText(value.claimId)
    && isText(value.text)
    && claimKinds.includes(value.kind as ClaimKind)
    && isSourceRefs(value.sourceRefs)
    && isTextList(value.requestQuotes)
    && isTextList(value.dependsOnClaimIds);
}
function isAssessmentGoalLink(value: unknown): value is { requestQuote: string; claimId: string } {
  return isRecord(value) && isText(value.requestQuote) && isText(value.claimId);
}

function isArtifact(value: unknown): value is ArtifactAssessment {
  return isRecord(value)
    && isText(value.artifactId)
    && ["available", "partial", "unavailable"].includes(value.availability as string)
    && isTextList(value.exclusionReasons)
    && isTextList(value.claimIds)
    && (value.disposition === null || dispositions.includes(value.disposition as BriefDisposition))
    && ((value.disposition === null && value.dispositionClaimId === null)
      || (isText(value.dispositionClaimId) && value.claimIds.includes(value.dispositionClaimId)))
    && isTextList(value.blockerClaimIds)
    && isTextList(value.verificationClaimIds);
}

function isCaseAssessment(value: unknown): value is CaseAssessment {
  return isRecord(value)
    && isText(value.caseId)
    && availabilities.includes(value.availability as CaseAvailability)
    && outcomes.includes(value.outcome as OutcomeStatus)
    && isTextList(value.outcomeClaimIds)
    && isTextList(value.claimIds)
    && Array.isArray(value.artifactWork) && value.artifactWork.every(isArtifact);
}

function isLead(value: unknown): value is Lead {
  return isRecord(value)
    && isText(value.caseId)
    && ["useful", "conditional", "partial"].includes(value.state as string)
    && isTextList(value.usefulArtifactIds)
    && isTextList(value.reasonClaimIds);
}
function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}


function isComparison(value: unknown): value is ComparisonRow {
  return isRecord(value) && isText(value.caseId) && isText(value.artifactId)
    && ["checked_decision", "context_only", "missing_evidence"].includes(value.implicationEffect as string)
    && ["product_version", "environment", "scale", "identity_access", "recovery_operations"].includes(value.dimension as string)
    && !Object.hasOwn(value, "requirementClaimId")
    && (value.requirementQuote === null || isText(value.requirementQuote))
    && isText(value.evidenceClaimId) && isText(value.assessmentClaimId) && isText(value.implicationClaimId)
    && ["match", "mismatch", "unknown"].includes(value.relation as string)
    && (value.requirementQuote !== null || value.relation === "unknown");
}

function isRequestConstraints(value: unknown): value is RequestConstraints {
  return isRecord(value)
    && Object.keys(value).length === 5
    && ["product_version", "environment", "scale", "identity_access", "recovery_operations"]
      .every((dimension) => isTextList(value[dimension]) && value[dimension].length <= 64);
}
function isRequestConstraintDisagreement(value: unknown): value is RequestConstraintDisagreement {
  return isRecord(value) && Object.keys(value).length === 3
    && ["product_version", "environment", "scale", "identity_access", "recovery_operations"].includes(value.dimension as string)
    && isTextList(value.draftQuotes) && value.draftQuotes.length <= 64
    && isTextList(value.reviewQuotes) && value.reviewQuotes.length <= 64;
}
function isRequestConstraintDisagreementList(value: unknown): value is RequestConstraintDisagreement[] {
  return Array.isArray(value) && value.length <= 5 && value.every(isRequestConstraintDisagreement)
    && new Set(value.map((item) => item.dimension)).size === value.length;
}
function sameTextSet(left: string[], right: string[]): boolean {
  for (const quote of left) if (!right.includes(quote)) return false;
  for (const quote of right) if (!left.includes(quote)) return false;
  return true;
}
function isArtifactReview(value: unknown): value is ArtifactReview {
  if (!isRecord(value) || !isText(value.caseId) || !isText(value.artifactId)
    || !["starting_point", "context_only", "not_relevant", "unresolved"].includes(value.role as string)
    || !["supported", "unsupported", "uncertain"].includes(value.verdict as string)
    || !isRecord(value.decision) || !Array.isArray(value.reasons)) return false;
  const decision = value.decision;
  const condition = (item: unknown) => isRecord(item) && isText(item.text) && isSourceRefs(item.sourceRefs) && isTextList(item.requestQuotes);
  return (decision.disposition === null || dispositions.includes(decision.disposition as BriefDisposition))
    && isSourceRefs(decision.historicalEvidence) && isTextList(decision.requestQuotes)
    && Array.isArray(decision.adaptations) && decision.adaptations.every(condition)
    && Array.isArray(decision.checks) && decision.checks.every((item: unknown) => condition(item)
      && isRecord(item) && Array.isArray(item.requirements) && item.requirements.length <= 16
      && item.requirements.every((requirement: unknown) => isRecord(requirement)
        && isText(requirement.requirement) && isText(requirement.requestQuote)
        && requirement.requestQuote.includes(requirement.requirement)
        && isTextList(item.requestQuotes) && item.requestQuotes.includes(requirement.requestQuote)))
    && (value.verdict === "supported" || value.reasons.length > 0)
    && value.reasons.every((reason: unknown) => isRecord(reason)
      && ["history", "request_constraint", "adaptation", "check", "disposition"].includes(reason.target as string)
      && isText(reason.explanation) && isSourceRefs(reason.sourceRefs) && isTextList(reason.requestQuotes));
}

function isMissingEvidenceReview(value: unknown): value is AssessmentResult["missingEvidenceReview"] {
  if (!isRecord(value) || !isTextList(value.claimIds) || value.claimIds.length > 16
    || new Set(value.claimIds).size !== value.claimIds.length) return false;
  if (value.verdict === "supported") return value.reason === null;
  return ["unsupported", "uncertain"].includes(value.verdict as string) && isRecord(value.reason)
    && isText(value.reason.explanation) && isSourceRefs(value.reason.sourceRefs) && value.reason.sourceRefs.length > 0
    && isTextList(value.reason.requestQuotes);
}


function isAssessment(value: unknown, request: string): value is AssessmentResult {
  if (!isRecord(value)
    || !Array.isArray(value.cases) || !value.cases.every(isCaseAssessment)
    || !Array.isArray(value.leads) || !value.leads.every(isLead)
    || !Array.isArray(value.contrasts) || !value.contrasts.every(isLead)
    || !Array.isArray(value.claims) || !value.claims.every(isClaim)
    || !isAssessmentConclusion(value.conclusion)
    || !isTextList(value.clarifyingClaimIds)
    || !isMissingEvidenceReview(value.missingEvidenceReview)
    || !Array.isArray(value.missingEvidenceRequests) || value.missingEvidenceRequests.length > 16
    || !value.missingEvidenceRequests.every((item: unknown) => isRecord(item) && isText(item.caseId) && isText(item.artifactId) && isText(item.claimId))
    || !isRequestConstraints(value.requestConstraints)
    || !Array.isArray(value.artifactReviews) || !value.artifactReviews.every(isArtifactReview)
    || !Array.isArray(value.comparisons) || value.comparisons.length > 24 || !value.comparisons.every(isComparison)
    || !Array.isArray(value.nextActions) || value.nextActions.length > 3
    || !value.nextActions.every((item: unknown) => isRecord(item) && isText(item.caseId) && isText(item.artifactId) && isText(item.claimId))
    || (value.assessmentGoals !== undefined && (!Array.isArray(value.assessmentGoals) || !value.assessmentGoals.every(isAssessmentGoalLink)))
    || !isCount(value.withheldClaimCount)) return false;
  const rawDisagreements = value.requestConstraintDisagreements;
  if (rawDisagreements !== undefined && !isRequestConstraintDisagreementList(rawDisagreements)) return false;
  const requestConstraintDisagreements = rawDisagreements ?? [];
  const requestConstraints = value.requestConstraints;
  const missingEvidenceReview = value.missingEvidenceReview;
  if (Object.values(requestConstraints).some((quotes) => quotes.some((quote) => !request.includes(quote)))) return false;
  if (requestConstraintDisagreements.some(({ dimension, draftQuotes, reviewQuotes }) =>
    draftQuotes.some((quote) => !request.includes(quote))
    || reviewQuotes.some((quote) => !request.includes(quote))
    || !sameTextSet(reviewQuotes, requestConstraints[dimension])
    || sameTextSet(draftQuotes, reviewQuotes))) return false;
  const claims = new Map<string, Claim>(value.claims.map((claim: Claim) => [claim.claimId, claim]));
  const goals = value.assessmentGoals as { requestQuote: string; claimId: string }[] | undefined;
  if (goals?.some((goal) => !request.includes(goal.requestQuote))) return false;
  if (claims.size !== value.claims.length || value.claims.some((claim: Claim) => claim.dependsOnClaimIds.some((id) => !claims.has(id)))) return false;
  let requestQuoteSpans;
  try { requestQuoteSpans = requestSpans(request); } catch { return false; }
  const spanQuotes = new Set(requestQuoteSpans.map((span) => span.text));
  if (!value.comparisons.every((row: ComparisonRow) =>
    !requestConstraintDisagreements.some((item) => item.dimension === row.dimension) &&
    (row.requirementQuote === null ? requestConstraints[row.dimension].length === 0
      : spanQuotes.has(row.requirementQuote) && requestConstraints[row.dimension].includes(row.requirementQuote))
    && claims.get(row.evidenceClaimId)?.kind === "source_fact"
    && claims.get(row.assessmentClaimId)?.kind === "interpretation"
    && claims.get(row.implicationClaimId)?.kind === (row.implicationEffect === "checked_decision" ? "recommendation" : "interpretation")
    && claims.get(row.assessmentClaimId)?.dependsOnClaimIds.includes(row.evidenceClaimId)
    && (row.requirementQuote === null || claims.get(row.assessmentClaimId)?.requestQuotes.includes(row.requirementQuote))
    && claims.get(row.implicationClaimId)?.dependsOnClaimIds.includes(row.assessmentClaimId))) return false;
  const cases: CaseAssessment[] = value.cases;
  if (!value.missingEvidenceRequests.every((item: AssessmentResult["missingEvidenceRequests"][number]) => {
    const claim = claims.get(item.claimId);
    return claim?.kind === "interpretation" && claim.requestQuotes.length > 0 && claim.requestQuotes.every((quote) => request.includes(quote))
      && missingEvidenceReview.claimIds.includes(item.claimId)
      && claim.sourceRefs.every((ref) => ref.caseId === item.caseId && ref.artifactId === item.artifactId)
      && cases.some((candidate) => candidate.caseId === item.caseId && candidate.artifactWork.some((work) => work.artifactId === item.artifactId));
  })) return false;
  const roles = new Map<string, ArtifactRole>(value.artifactReviews.map((item: { caseId: string; artifactId: string; role: ArtifactRole }) => [`${item.caseId}/${item.artifactId}`, item.role]));
  if (roles.size !== value.artifactReviews.length
    || value.artifactReviews.some((review: { caseId: string; artifactId: string }) => !cases.some((item) => item.caseId === review.caseId && item.artifactWork.some((work) => work.artifactId === review.artifactId)))
    || cases.some((item) => item.artifactWork.some((work) => work.availability !== "unavailable" && !roles.has(`${item.caseId}/${work.artifactId}`)))
    || cases.some((item) => item.artifactWork.some((work) => (work.disposition === "reuse" || work.disposition === "adapt") && roles.get(`${item.caseId}/${work.artifactId}`) !== "starting_point"))) return false;
  if (!value.nextActions.every((action: { caseId: string; artifactId: string; claimId: string }) => {
    const work = cases.find((item) => item.caseId === action.caseId)?.artifactWork.find((item) => item.artifactId === action.artifactId);
    return work?.disposition && [...work.verificationClaimIds, ...work.blockerClaimIds].includes(action.claimId)
      && claims.get(action.claimId)?.kind === "recommendation";
  })) return false;
  if (!value.cases.every((item: CaseAssessment) => item.artifactWork.every((work) => {
    if (work.dispositionClaimId === null) return work.disposition === null;
    const review = (value.artifactReviews as ArtifactReview[]).find((review) => review.caseId === item.caseId && review.artifactId === work.artifactId);
    return claims.get(work.dispositionClaimId)?.kind === (work.disposition === null ? "interpretation" : "recommendation")
      && review?.verdict === "supported" && review.decision.disposition === work.disposition
      && (work.disposition === null || review.role === "starting_point");
  }))) return false;
  if (value.conclusion === "precedent_found") return value.leads.length > 0;
  return true;
}

function visibleConclusion(result: AssessmentResult, claims: ClaimMap): AssessmentConclusion {
  const hasSupportedLead = result.leads.some((lead) => claimsFor(lead.reasonClaimIds, claims).length > 0);
  if (result.conclusion === "no_useful_precedent"
    && (result.cases.length !== 8
      || result.cases.some((item) => item.availability !== "available")
      || result.leads.length > 0
      || result.missingEvidenceReview.verdict !== "supported"
      || result.missingEvidenceReview.claimIds.some((id) => !claims.has(id) || !result.missingEvidenceRequests.some((item) => item.claimId === id))
      || result.artifactReviews.some((item) => item.role === "starting_point" || item.role === "unresolved"))) {
    return "cannot_be_established";
  }
  if (result.conclusion === "precedent_found" && !hasSupportedLead) return "cannot_be_established";
  return result.conclusion;
}

function isBriefItem(value: unknown): value is BriefItem {
  return isRecord(value)
    && isText(value.artifactId)
    && isText(value.caseId)
    && isText(value.versionId)
    && dispositions.includes(value.disposition as BriefDisposition)
    && isText(value.dispositionClaimId)
    && isTextList(value.claimIds)
    && value.claimIds.includes(value.dispositionClaimId);
}

function isBrief(value: unknown): value is BriefResult {
  if (!isRecord(value)
    || !Array.isArray(value.reuse) || !value.reuse.every(isBriefItem)
    || !Array.isArray(value.adapt) || !value.adapt.every(isBriefItem)
    || !Array.isArray(value.verify) || !value.verify.every(isBriefItem)
    || !Array.isArray(value.claims) || !value.claims.every(isClaim)
    || !Array.isArray(value.constraintReviews) || !value.constraintReviews.every((review: unknown) =>
      isRecord(review) && isText(review.caseId) && isText(review.artifactId) && isText(review.versionId) && isTextList(review.requestQuotes))
    || !isCount(value.withheldClaimCount)) return false;
  const claims = new Map<string, Claim>(value.claims.map((claim: Claim) => [claim.claimId, claim]));
  const items = [...value.reuse, ...value.adapt, ...value.verify];
  const reviews = value.constraintReviews;
  const identity = (item: { caseId: string; artifactId: string; versionId: string }) => `${item.caseId}/${item.artifactId}/${item.versionId}`;
  if (reviews.length !== items.length
    || new Set(reviews.map(identity)).size !== items.length
    || items.some((item: BriefItem) => !reviews.some((review: BriefResult["constraintReviews"][number]) => identity(item) === identity(review)))) return false;
  return [...value.reuse, ...value.adapt, ...value.verify].every((item: BriefItem) =>
    item.claimIds.every((claimId) => claims.has(claimId))
      && claims.get(item.dispositionClaimId)?.kind === "recommendation");
}

function isPhaseState(value: unknown): value is PhaseState {
  return phaseStates.includes(value as PhaseState);
}

function isDuration(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
}

function isJobView(value: unknown): value is JobView {
  return isRecord(value)
    && isText(value.jobId)
    && isText(value.request)
    && isText(value.createdAt)
    && isText(value.expiresAt)
    && jobStages.includes(value.stage as JobStage)
    && isPhaseState(value.assessmentState)
    && isPhaseState(value.briefState)
    && isDuration(value.assessmentQueueWaitMs)
    && isDuration(value.assessmentProcessingMs)
    && isDuration(value.briefQueueWaitMs)
    && isDuration(value.briefProcessingMs)
    && (value.assessment === undefined || isAssessment(value.assessment, value.request))
    && (value.brief === undefined || isBrief(value.brief))
    && (value.error === undefined || (isRecord(value.error) && isText(value.error.code) && isText(value.error.message) && typeof value.error.retryable === "boolean"));
}
function isStartBriefResponse(value: unknown): value is StartBriefResponse {
  return isRecord(value) && isText(value.jobId) && isPhaseState(value.briefState);
}

function formatDuration(milliseconds: number): string {
  return milliseconds < 1000 ? `${Math.round(milliseconds)} ms` : `${(milliseconds / 1000).toFixed(1)} s`;
}

const avatarTones = ["blue", "sky", "amber", "coral", "navy"] as const;
type AvatarTone = (typeof avatarTones)[number];
function avatarTone(seed: string): AvatarTone {
  let hash = 7;
  for (let i = 0; i < seed.length; i++) hash = (hash * 37 + seed.charCodeAt(i)) >>> 0;
  return avatarTones[hash % avatarTones.length];
}

function AvatarCircle({ name, tone }: { name: string; tone?: AvatarTone }) {
  const initial = (name.trim()[0] ?? "M").toUpperCase();
  return <span className={`avatar-circle avatar-${tone ?? avatarTone(name)}`} aria-hidden="true">{initial}</span>;
}

function JobTimings({ job }: { job: JobView }) {
  return (
    <section className="job-timings" aria-label="Job time targets and observed timings">
      <div className="timing-phase">
        <div className="timing-header">
          <h3>Assessment</h3>
          <span className="timing-target">Target ≤ 90 s</span>
        </div>
        <dl>
          {job.assessmentQueueWaitMs !== null && <div><dt>Queue</dt><dd>{formatDuration(job.assessmentQueueWaitMs)}</dd></div>}
          {job.assessmentProcessingMs !== null && <div><dt>Processing</dt><dd>{formatDuration(job.assessmentProcessingMs)}</dd></div>}
        </dl>
        {job.assessmentState !== "not_started" && job.assessmentQueueWaitMs === null && job.assessmentProcessingMs === null && <p className="timing-target">Timing unavailable</p>}
      </div>
      <div className="timing-phase">
        <div className="timing-header">
          <h3>Brief</h3>
          <span className="timing-target">Target ≤ 30 s</span>
        </div>
        <dl>
          {job.briefQueueWaitMs !== null && <div><dt>Queue</dt><dd>{formatDuration(job.briefQueueWaitMs)}</dd></div>}
          {job.briefProcessingMs !== null && <div><dt>Processing</dt><dd>{formatDuration(job.briefProcessingMs)}</dd></div>}
        </dl>
        {job.briefState !== "not_started" && job.briefQueueWaitMs === null && job.briefProcessingMs === null && <p className="timing-target">Timing unavailable</p>}
      </div>
    </section>
  );
}


function isCreateJobResponse(value: unknown): value is CreateJobResponse {
  return isRecord(value) && isText(value.jobId) && isText(value.capability) && isText(value.expiresAt)
    && Number.isFinite(Date.parse(value.expiresAt)) && Date.parse(value.expiresAt) > Date.now();
}


const labels: Record<string, string> = {
  not_started: "Not started",
  queued: "Queued",
  running: "In progress",
  ready: "Ready",
  failed: "Failed",
  reconciliation_required: "Needs an admin",
  useful: "Useful lead",
  conditional: "Usable with changes",
  partial: "Partial outcome",
  available: "Available evidence",
  partial_evidence: "Partial evidence",
  unavailable: "Unavailable evidence",
  observed_success: "Observed success",
  precedent_found: "Precedent found",
  no_useful_precedent: "No useful precedent found",
  cannot_be_established: "Cannot be established",
  unknown: "Outcome unknown",
  source_fact: "Source fact",
  interpretation: "Interpretation",
  recommendation: "Recommendation",
  reuse: "Reuse",
  adapt: "Usable with changes",
  verify: "Verify",
  assembling: "Gathering past work",
  drafting: "Writing a draft (not checked yet)",
  reference_check: "Checking quotes against the sources",
  support_review: "Double-checking the answer",
  native: "Native text",
  ocr_transcription: "Audited OCR transcription",
  visual_observation: "Audited visual observation",
  visual_interpretation: "Audited visual interpretation",
};

function label(value: string): string {
  return labels[value] ?? value.replaceAll("_", " ");
}
function leadStateLabel(state: Lead["state"]): string {
  return state === "partial" ? "Partial lead" : label(state);
}


function Badge({ children, tone = "neutral" }: { children: string; tone?: string }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

function FailureDiagnostics({ details }: { details: NonNullable<JobView["error"]>["details"] }) {
  if (!details) return null;
  return <>
    {typeof details.callIndex === "number" && <p>Dispatch call {details.callIndex} failed{details.failurePhase ? ` during ${label(details.failurePhase)}` : ""}.</p>}
    {details.issueCount > 0 && <p>{details.issueCount} validation issue{details.issueCount === 1 ? "" : "s"}.</p>}
    {(details.issues ?? []).slice(0, 3).map((issue, index) => (
      <p key={index}>{issue.path.length > 0 ? `${issue.path.join(".")}: ` : ""}{issue.message}</p>
    ))}
  </>;
}

type ClaimMap = Map<string, Claim>;
type InspectPassage = (ref: SourceRef) => void;

function claimsFor(ids: string[], claims: ClaimMap): Claim[] {
  return Array.from(new Set(ids)).flatMap((id) => {
    const claim = claims.get(id);
    return claim ? [claim] : [];
  });
}

function StringList({ title, items, quotes = false }: { title: string; items: string[]; quotes?: boolean }) {
  if (items.length === 0) return null;
  return (
    <div className="detail-group">
      <h4>{title}</h4>
      <ul>{items.map((item, index) => <li key={`${index}-${item}`}>{item}{quotes && <QuoteFrom quotes={[item]} />}</li>)}</ul>
    </div>
  );
}

// The submitted request, including attached file text, so quotes can name the file they come from.
const RequestText = createContext("");

function FileChip({ name }: { name: string }) {
  const uploads = usePrivateUploads();
  const source = uploads.sources.find((item) => item.name === name);
  const icon = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4" /></svg>;
  return source
    ? <a className="file-chip" href="/?sources" onClick={() => uploads.setFocusedId(source.id)} title={`Open ${name} in Sources`}>{icon}<span>{name}</span></a>
    : <span className="file-chip" title="No longer saved in this browser">{icon}<span>{name}</span></span>;
}

function RequestFiles({ request }: { request: string }) {
  const files = attachedFiles(request);
  return files.length ? <ul className="request-files" aria-label="Attached files">{files.map((file) => <li key={file.start}><FileChip name={file.name} /></li>)}</ul> : null;
}

function QuoteFrom({ quotes }: { quotes: string[] }) {
  const request = useContext(RequestText);
  const names = [...new Set(quotes.map((quote) => quoteFile(request, quote)).filter((name) => name !== null))];
  return names.length ? <span className="quote-from">Your request: {names.map((name) => <FileChip key={name} name={name} />)}</span> : null;
}

function PassageCitations({ refs, sources, onOpen, selected, numbersOnly = false }: {
  refs: SourceRef[]; sources: SourceCatalogEntry[]; onOpen: InspectPassage; selected?: SourceRef | null; numbersOnly?: boolean;
}) {
  const unique = new Map(refs.map((ref) => [sourceRefKey(ref), ref]));
  if (!unique.size) return null;
  return <ul className="passage-citations" aria-label="Source passages">{[...unique].map(([key, ref], index) => {
    const source = sourceFor(ref, sources);
    const position = source?.passages.findIndex((passage) => passage.passageId === ref.passageId) ?? -1;
    const title = source?.title ?? label(ref.artifactId);
    const name = `Read ${title} · ${position >= 0 ? `passage ${position + 1}` : `excerpt ${index + 1}`}`;
    return <li key={key}><Button className="passage-citation" type="button" onClick={() => onOpen(ref)} aria-label={name} title={name}
      aria-pressed={selected === undefined ? undefined : Boolean(selected && sourceRefKey(selected) === key)}>
      {numbersOnly ? <span className="cite-title">Passage {position >= 0 ? position + 1 : index + 1}</span> : <><span className="cite-title">{title}</span><span className="cite-num">¶{position >= 0 ? position + 1 : index + 1}</span></>}
    </Button></li>;
  })}</ul>;
}

function sourceFor(ref: Pick<SourceRef, "caseId" | "artifactId" | "versionId">, sources: SourceCatalogEntry[]) {
  return sources.find((item) => item.caseId === ref.caseId && item.artifactId === ref.artifactId && item.versionId === ref.versionId);
}

// Standard checks in plain words. The checked claim text stays the contract; this only changes what people read.
const plainChecks: [RegExp, string][] = [
  [/^Before use, verify the exact client API endpoint/, "Confirm the client’s API endpoint, account, and login access are ready."],
  [/^Before use, confirm that the current client's exact tenant and endpoint accept/, "Confirm the client’s system accepts this operation and the limits in your request. Until then, treat it as unconfirmed."],
  [/^Before use, verify result, status, and duplicate-handling/, "Check how results, statuses, and duplicates are handled for this operation."],
  [/^Before use, verify the deployment environment/, "Confirm with the client which system this runs in and that nothing is written to their live data."],
  [/^Before use, verify current primary and backup owners/, "Confirm who owns this now, who backs them up, who can decide, and how escalation works."],
  [/^Before use, block recovery unless the target checkpoint/, "Don’t start recovery until the restart point and how it replays are clear and confirmed."],
  [/^Before use, verify the requested acceptance criteria/, "Agree the acceptance criteria with the client and watch a new test run. Past test results don’t count."],
  [/^Before use, verify field identity, filters, and record-identity rules/, "Check the client’s current files to see which field holds the ID and how records are matched."],
  [/^Before use, verify reconciliation rules/, "Check how mapped records are counted and what results to expect."],
  [/^Before use, validate current-client feasibility/, "Confirm the client can handle the volume or timing in your request."],
  [/^Before use, verify the exact identity, granted scope/, "Confirm exactly who gets access, to what, and who approved it."],
  [/^Before use, verify how access is revoked/, "Confirm how access is removed, and check that it actually is."],
];

// Generated verdict sentences in plain words, keeping the meaning: past work doesn't prove current fit.
function plainWords(text: string): string {
  const limit = " Past work doesn’t prove this will work for your client.";
  if (/^Conditional Adapt starting material;/.test(text)) return `Usable with changes. Make the changes and run the checks first.${limit}`;
  if (/^Reuse starting material;/.test(text)) return `Reusable as a starting point.${limit}`;
  if (/^Verify starting material;/.test(text)) return `Check everything before using this.${limit}`;
  return text;
}

// A check claim shown in the user's words: the requirement it covers and the check without the generated boilerplate.
function checkView(claim: Claim, review: ArtifactReview | undefined) {
  const requirements = review?.decision.obligations.filter((obligation) => obligation.checkClaimIds.includes(claim.claimId)).map((obligation) => obligation.requirement) ?? [];
  const suffix = ` Verify the exact requirement below for this check's responsibility before use. Current request: ${claim.requestQuotes[0]}`;
  const full = requirements.length && claim.requestQuotes.length === 1 && claim.text.endsWith(suffix) ? claim.text.slice(0, -suffix.length) : claim.text;
  const plain = plainChecks.find(([pattern]) => pattern.test(claim.text))?.[1];
  const text = plain ?? full.replace(/^Before use, (\p{Ll})/u, (_, first: string) => first.toUpperCase());
  return { requirements, text };
}

function adaptationsFor(review: ArtifactReview | undefined, claims: ClaimMap) {
  const adaptationClaims = review?.decision.obligations.flatMap((obligation) => claimsFor(obligation.adaptationClaimIds, claims)) ?? [];
  return review?.decision.adaptations.filter((item) => adaptationClaims.some((claim) => claim.kind === "recommendation"
    && claim.text === `Proposed adaptation: ${item.text}${item.requestQuotes.map((quote) => ` Current request: ${quote}`).join("")}`)) ?? [];
}

// The cited text under a check, so a reader can judge whether it supports the check.
function CitedExcerpt({ refs }: { refs: SourceRef[] }) {
  const passage = usePassage(refs[0] ?? null);
  if (!passage) return null;
  return <blockquote className="check-excerpt"><QuotedText text={passage.excerpt.length > 220 ? `${passage.excerpt.slice(0, passage.excerpt.lastIndexOf(" ", 218)).replace(/[,;:]$/, "")}…` : passage.excerpt} /></blockquote>;
}

function CheckList({ checks, reviewOf, sources, inspect, excerpts = false }: { checks: Claim[]; reviewOf: (claim: Claim) => ArtifactReview | undefined; sources: SourceCatalogEntry[]; inspect: InspectPassage; excerpts?: boolean }) {
  return <ol className="check-list">{checks.map((claim) => {
    const { requirements, text } = checkView(claim, reviewOf(claim));
    return <li key={claim.claimId}>
      <span className="check-mark" aria-hidden="true" />
      <div className="check-body">
        {requirements.length > 0 && <p className="check-title">Your request says “{requirements.join("” · “")}”.</p>}
        <p className="check-text">{text}</p>
        <div className="check-meta"><QuoteFrom quotes={requirements} /><PassageCitations refs={claim.sourceRefs} sources={sources} onOpen={inspect} numbersOnly /></div>
        {excerpts && claim.sourceRefs.length > 0 && <details className="check-more"><summary>Show the quote</summary><CitedExcerpt refs={claim.sourceRefs} /></details>}
      </div>
    </li>;
  })}</ol>;
}

type EvidenceGap = { name: string; where: string; reason: string };

type BriefAction = { make: () => void; change: () => void; summary: string; busy: boolean; ready: boolean; error: string | null };

function BriefError({ message }: { message: string | null }) {
  const element = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (message) element.current?.focus(); }, [message]);
  if (!message) return null;
  return <p ref={element} className="notice notice-error brief-error" role="alert" tabIndex={-1}>{message}</p>;
}

type DetailTab = { value: string; count: number; label: string; hint: string; panel: ReactNode };

// Evidence summary: count tiles act as tabs; nothing opens until a tile is chosen, and choosing it again closes it.
function EvidenceTiles({ tabs }: { tabs: DetailTab[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return <Tabs.Root value={open} onValueChange={(value) => setOpen(value as string)} className="evidence-panel">
    <h3 className="evidence-title">Evidence behind this answer</h3>
    <Tabs.List className="evidence-tiles" aria-label="Evidence">
      {tabs.map((tab) => <Tabs.Tab key={tab.value} value={tab.value} className="evidence-tile"
        onClick={(event) => { if (open === tab.value) { event.preventBaseUIHandler(); setOpen(null); } }}>
        <span className="evidence-count">{tab.count}</span>
        <span className="evidence-label">{tab.label}</span>
        <span className="evidence-hint">{tab.hint}</span>
      </Tabs.Tab>)}
    </Tabs.List>
    {tabs.map((tab) => <Tabs.Panel key={tab.value} value={tab.value} className="evidence-body">{tab.panel}</Tabs.Panel>)}
  </Tabs.Root>;
}

// Request dimensions in the client's words, for the parts of a request that stay the user's decision when left unstated.
const dimensionWords = { product_version: "product version", environment: "target environment", scale: "record volume", identity_access: "access rules", recovery_operations: "recovery after a failed run" };
const listWords = (words: string[]) => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;

// What the user must decide: request details past work can't settle, and the limits of the past file's own record.
function yourCall({ assessment, leads, claims, review, work, caseTitle, sources, inspect }: {
  assessment: AssessmentResult; leads: Lead[]; claims: ClaimMap; review?: ArtifactReview; work?: ArtifactAssessment;
  caseTitle?: string; sources: SourceCatalogEntry[]; inspect: InspectPassage;
}): ReactNode {
  const unstated = (Object.keys(dimensionWords) as (keyof typeof dimensionWords)[]).filter((key) => assessment.requestConstraints[key].length === 0).map((key) => dimensionWords[key]);
  // The past file's own checked record, minus passages "Why it fits" already cites: what that work actually covered.
  const reasonPassages = new Set(leads.slice(0, 3).flatMap((item) => claimsFor(item.reasonClaimIds, claims)).flatMap((claim) => claim.sourceRefs.map(sourceRefKey)));
  const covered = review && work ? claimsFor(work.claimIds, claims).filter((claim) => claim.kind === "source_fact"
    && claim.sourceRefs.length > 0
    && claim.sourceRefs.every((ref) => review.decision.historicalEvidence.some((own) => sourceRefKey(own) === sourceRefKey(ref)))
    && !claim.sourceRefs.some((ref) => reasonPassages.has(sourceRefKey(ref)))) : [];
  if (unstated.length === 0 && covered.length === 0) return null;
  return <>
    {unstated.length > 0 && <p>Your request doesn’t say the {listWords(unstated)}. Past work can’t settle {unstated.length > 1 ? "these" : "this"}; agree {unstated.length > 1 ? "them" : "it"} with the client.</p>}
    {covered.length > 0 && <div className="call-record">
      <p className="call-record-lead">{caseTitle ? `${caseTitle}’s record` : "The past record"} covers only that past work. Decide whether these limits fit your client:</p>
      {covered.map((claim) => <div key={claim.claimId}><blockquote><QuotedText text={claim.text} /></blockquote>
        <PassageCitations refs={claim.sourceRefs} sources={sources} onOpen={inspect} numbersOnly /></div>)}
    </div>}
  </>;
}

function CheckedAnswer({ assessment, conclusion, leads, startingPoint, claims, sources, caseTitles, inspect, brief, onRefine, gaps, detailTabs, expiresAt }: {
  assessment: AssessmentResult; conclusion: AssessmentConclusion; leads: Lead[];
  startingPoint?: { caseId: string; item: ArtifactAssessment };
  claims: ClaimMap; sources: SourceCatalogEntry[]; caseTitles: Map<string, string>; inspect: InspectPassage;
  brief?: BriefAction; onRefine: () => void; gaps: EvidenceGap[]; detailTabs: DetailTab[]; expiresAt?: string;
}) {
  const request = useContext(RequestText);
  const lead = leads[0];
  const review = startingPoint && assessment.artifactReviews.find((item) =>
    item.caseId === startingPoint.caseId && item.artifactId === startingPoint.item.artifactId);
  const source = startingPoint && sources.find((item) => item.caseId === startingPoint.caseId && item.artifactId === startingPoint.item.artifactId
    && review?.decision.historicalEvidence.some((ref) => ref.versionId === item.versionId));
  const adaptations = adaptationsFor(review, claims);

  const complete = conclusion === "no_useful_precedent";
  const outcome = conclusion !== "precedent_found" && <section className={`conclusion-panel conclusion-${conclusion}`} aria-label="Checked answer outcome">
    <div role="status"><p className="eyebrow">{complete ? "Review complete" : "Not confirmed"}</p>
      <h3>{complete ? "No useful past work found" : "Not enough evidence to be sure"}</h3>
      <p>{assessmentConclusions[conclusion]}</p>
      {complete && <p>Start from the current requirements, or narrow the request and check again.</p>}
    </div>
    {!complete && (gaps.length > 0
      ? <div className="outcome-gaps"><h4>Missing</h4><ul>{gaps.map((gap) => <li key={`${gap.where}/${gap.name}/${gap.reason}`}><strong>“{gap.name}”</strong> from {gap.where}: {gap.reason.replace(/^the retained original is missing$/, "its original file isn’t available")}</li>)}</ul></div>
      : <p className="outcome-gaps">The check didn’t name a missing file. Clarifying the request is the likelier fix.</p>)}
    <div className="action-row outcome-actions">
      {complete
        ? <Button className="primary-button" type="button" onClick={onRefine}>Refine request</Button>
        : gaps.length > 0
          ? <><a className="primary-button" href="/?sources&add">{gaps.length === 1 ? `Upload “${gaps[0].name}” (if you have it)` : `Upload ${gaps.length} missing files`}</a><Button className="secondary-button" type="button" onClick={onRefine}>Clarify request</Button></>
          : <><Button className="primary-button" type="button" onClick={onRefine}>Clarify request</Button><a className="secondary-button" href="/?sources&add">Add a source</a></>}
    </div>
  </section>;
  // Supporting evidence and optional choices: one disclosure, closed by default.
  const reasons = leads.slice(0, 3).reduce((total, item) => total + claimsFor(item.reasonClaimIds, claims).length, 0);
  const why = lead && <section className="answer-evidence" aria-label="Why it fits">
    <ul className="answer-leads">{leads.slice(0, 3).map((item, index) => <li key={item.caseId}>
      {index > 0 && <div className="answer-kicker"><strong>{caseTitles.get(item.caseId) ?? label(item.caseId)}</strong><Badge tone={item.state}>{leadStateLabel(item.state)}</Badge></div>}
      {claimsFor(item.reasonClaimIds, claims).map((claim) => <div className="answer-reason" key={claim.claimId}>
        {claim.kind === "source_fact" ? <blockquote><QuotedText text={claim.text} /></blockquote> : <p>{claim.text}</p>}
        <PassageCitations refs={claim.sourceRefs} sources={sources} onOpen={inspect} />
      </div>)}
    </li>)}</ul>
  </section>;
  const disclosure = <div className="answer-details"><EvidenceTiles tabs={[
    ...(why ? [{ value: "why", count: reasons, label: "Why it fits", hint: "Reasons from past work", panel: why }] : []),
    ...detailTabs,
  ]} /></div>;
  if (!lead) return outcome ? <>{outcome}{disclosure}</> : null;

  const checks = assessment.nextActions.map((action) => claims.get(action.claimId)!);
  const call = yourCall({ assessment, leads, claims, review, work: startingPoint?.item, caseTitle: source?.caseTitle, sources, inspect });
  const reviewOf = (claim: Claim) => {
    const action = assessment.nextActions.find((item) => item.claimId === claim.claimId)!;
    return assessment.artifactReviews.find((item) => item.caseId === action.caseId && item.artifactId === action.artifactId);
  };
  return <>{outcome}<section className="checked-answer answer-layout" aria-label="Recommendation and evidence">
    <div className="answer-main">
      <header className="answer-verdict">
        <div className="answer-kicker">{outcome ? <Badge tone="partial">Closest match (not confirmed)</Badge> : <Badge tone={lead.state}>{leadStateLabel(lead.state)}</Badge>}</div>
        <h3>{source?.caseTitle ?? caseTitles.get(lead.caseId) ?? label(lead.caseId)}</h3>
        <p className="answer-case">Fictional case · closest past work</p>
      </header>
      <dl className="answer-rows">
        {source && <div><dt>Reuse</dt><dd><p>Reuse the {source.title.toLowerCase()} from {source.caseTitle}.</p>
          {review && <PassageCitations refs={review.decision.historicalEvidence} sources={sources} onOpen={inspect} numbersOnly />}</dd></div>}
        {adaptations.length > 0 && <div><dt>Change</dt><dd>{adaptations.map((item, index) => <p key={index}>{item.text}</p>)}</dd></div>}
        {checks.length > 0 && <div className="answer-row-verify"><dt id="next-actions-title">Verify <span className="check-count">{checks.length}</span></dt>
          <dd><section className="answer-checks" aria-labelledby="next-actions-title"><CheckList checks={checks} reviewOf={reviewOf} sources={sources} inspect={inspect} /></section></dd></div>}
        {call && <div className="answer-row-call"><dt>Your call</dt><dd>{call}</dd></div>}
      </dl>
    </div>
    {brief && <aside className="answer-rail" aria-label="Next step">
      <dl className="rail-facts">
        <div><dt>Your brief will include</dt><dd>{brief.summary} <Button className="text-button" type="button" onClick={brief.change}>Change</Button></dd></div>
        {attachedFiles(request).length > 0 && <div><dt>Files</dt><dd><RequestFiles request={request} /></dd></div>}
        {expiresAt && <div><dt>Expires</dt><dd><time dateTime={expiresAt}>{new Date(expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time></dd></div>}
      </dl>
      <Button className={outcome ? "secondary-button" : "primary-button"} type="button" onClick={brief.make} disabled={!brief.ready || brief.busy}>{brief.busy ? "Starting brief…" : "Make a brief to share"} <span aria-hidden="true">→</span></Button>
      <p className="field-hint">A one-page summary of what to reuse, change, and check. You can download it.</p>
      <BriefError message={brief.error} />
    </aside>}
    {disclosure}
  </section></>;
}

function SourceLinks({ refs, inspect, compact = false, previews = false }: { refs: SourceRef[]; inspect: InspectPassage; compact?: boolean; previews?: boolean }) {
  const lookup = useSourceLookup();
  if (refs.length === 0) return <p className="muted">No source references are available.</p>;
  const uniqueRefs = Array.from(new Map(refs.map((ref) => [`${ref.versionId}\u0000${ref.passageId}`, ref])).values());
  if (compact) return <div className="source-links" aria-label="Checked comparison evidence">{uniqueRefs.map((ref, index) =>
    <button key={`${ref.versionId}-${ref.passageId}`} className="text-button" type="button" onClick={() => inspect(ref)}>Inspect evidence{uniqueRefs.length > 1 ? ` ${index + 1}` : ""}</button>)}</div>;
  if (previews) return <div className="passage-cards" aria-label="Source passages">{uniqueRefs.map((ref) =>
    <PassageCard key={`${ref.caseId}-${ref.artifactId}-${ref.versionId}-${ref.passageId}`} sourceRef={ref} inspect={inspect} />)}</div>;
  return <div className="source-links" aria-label="Source records">{uniqueRefs.map((ref) =>
    <div className="source-link" key={`${ref.versionId}-${ref.passageId}`}>
      <span className="token-pill" title={`${ref.caseId} / ${ref.artifactId} · ${ref.versionId} · ${ref.passageId}`}>[{lookup.refLabel(ref)}]</span>
      <button className="text-button" type="button" onClick={() => inspect(ref)}>Inspect passage</button>
      <a href={`/api/evidence/originals/${encodeURIComponent(ref.versionId)}`} title={`Download ${ref.versionId}`}>Original ({ref.versionId})</a>
    </div>)}</div>;
}

function PassageCard({ sourceRef, inspect }: { sourceRef: SourceRef; inspect: InspectPassage }) {
  const [expanded, setExpanded] = useState(false);
  const lookup = useSourceLookup();
  return <Collapsible.Root className="passage-card" open={expanded} onOpenChange={setExpanded}>
    <div className="passage-card-heading">
      <div className="passage-card-meta">
        <span className="token-pill" title={`${sourceRef.caseId} / ${sourceRef.artifactId} · ${sourceRef.versionId} · ${sourceRef.passageId}`}>[{lookup.shortRefLabel(sourceRef)}]</span>
        <span className="record-id">{sourceRef.versionId}</span>
      </div>
      <div className="passage-card-actions">
        <Collapsible.Trigger render={<Button className="text-button" />}>{expanded ? "Hide preview" : "Preview"}</Collapsible.Trigger>
        <button className="text-button" type="button" onClick={() => inspect(sourceRef)}>Inspect ›</button>
      </div>
    </div>
    <Collapsible.Panel>{expanded && <EvidencePassage sourceRef={sourceRef} preview />}</Collapsible.Panel>
  </Collapsible.Root>;
}

function ClaimCard({ claim: checked, inspect, sources, assessmentGoalQuotes }: { claim: Claim; inspect: InspectPassage; sources?: SourceCatalogEntry[]; assessmentGoalQuotes?: string[] }) {
  const claim = { ...checked, text: plainWords(checked.text) };
  if (sources) return (
    <article className={`claim-line claim-line-${claim.kind}`}>
      <Badge tone={claim.kind}>{label(claim.kind)}</Badge>
      {assessmentGoalQuotes?.length ? <StringList title="Checked assessment answer for" items={assessmentGoalQuotes} quotes /> : null}
      {claim.kind === "source_fact" ? <blockquote><QuotedText text={claim.text} /></blockquote> : <p>{claim.text}</p>}
      <PassageCitations refs={claim.sourceRefs} sources={sources} onOpen={inspect} />
    </article>
  );
  return (
    <article className="claim-card">
      <div className="card-heading"><Badge tone={claim.kind}>{label(claim.kind)}</Badge></div>
      {assessmentGoalQuotes?.length ? <StringList title="Checked assessment answer for" items={assessmentGoalQuotes} quotes /> : null}
      <p>{claim.text}</p>
      <StringList title="Client request excerpts" items={claim.requestQuotes} quotes />
      <SourceLinks refs={claim.sourceRefs} inspect={inspect} />
    </article>
  );
}

function ClaimGroup({ title, ids, claims, inspect, sources }: { title: string; ids: string[]; claims: ClaimMap; inspect: InspectPassage; sources?: SourceCatalogEntry[] }) {
  if (ids.length === 0) return null;
  const supported = claimsFor(ids, claims);
  return (
    <section className="claim-group">
      {title && <h4>{title}</h4>}
      {supported.length === 0
        ? <p className="muted small">No checked claim text is available for this section.</p>
        : <div className="claim-list">{supported.map((claim) => <ClaimCard key={claim.claimId} claim={claim} inspect={inspect} sources={sources} />)}</div>}
    </section>
  );
}

function WithheldNote({ count }: { count: number }) {
  if (count === 0) return null;
  return <p className="withheld-note" role="note">{count} claim{count === 1 ? " was" : "s were"} withheld during evidence review. Withheld text is not shown.</p>;
}

const sentenceSegmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter(undefined, { granularity: "sentence" })
  : null;





function LeadCard({ lead, contrast = false, claims, inspect }: { lead: Lead; contrast?: boolean; claims: ClaimMap; inspect: InspectPassage }) {
  const lookup = useSourceLookup();
  return (
    <article className={`lead-card${contrast ? " contrast-card" : ""}`}>
      <div className="card-heading">
        <span className="record-id" title={lead.caseId}>Case {lookup.caseTitle(lead.caseId)}</span>
        <Badge tone={contrast ? "contrast" : lead.state}>{contrast ? "Contrast — not a recommendation" : leadStateLabel(lead.state)}</Badge>
      </div>
      <StringList title="Related fictional artifacts" items={lead.usefulArtifactIds.map((id) => lookup.artifactTitle({ caseId: lead.caseId, artifactId: id }))} />
      <ClaimGroup title={contrast ? "Checked contrast claims" : "Why this lead may be relevant"} ids={lead.reasonClaimIds} claims={claims} inspect={inspect} />
    </article>
  );
}

function ComparisonTable({ rows, claims, inspect }: { rows: ComparisonRow[]; claims: ClaimMap; inspect: InspectPassage }) {
  if (!rows.length) return <p className="muted">No supported dimension comparison is established.</p>;
  return <div className="comparison-scroll" tabIndex={0} role="region" aria-label="Checked applicability comparison">
    <table className="comparison-table">
      <caption>Topical similarity is not demonstrated applicability. Unknowns prevent assuming unchanged reuse.</caption>
      <thead><tr><th scope="col">Dimension</th><th scope="col">Current requirement</th><th scope="col">Past evidence</th><th scope="col">Applicability</th><th scope="col">Reuse implication</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.assessmentClaimId}>
        <th scope="row">{label(row.dimension)}</th>
        <td>{row.requirementQuote ?? "Unknown — not stated in this request."}</td>
        <td>{claims.get(row.evidenceClaimId)?.text}<SourceLinks refs={claims.get(row.evidenceClaimId)?.sourceRefs ?? []} inspect={inspect} compact /></td>
        <td><Badge tone={row.relation === "unknown" ? "unknown" : row.relation === "mismatch" ? "failed" : "neutral"}>{row.relation === "unknown" ? "Unknown" : row.relation === "match" ? "Match" : "Mismatch"}</Badge><p>{claims.get(row.assessmentClaimId)?.text}</p></td>
        <td>{claims.get(row.implicationClaimId)?.text}<SourceLinks refs={claims.get(row.implicationClaimId)?.sourceRefs ?? []} inspect={inspect} compact /></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

type PreviousAssessment = Pick<JobView, "request" | "expiresAt" | "assessment">;

function AssessmentLineage({ previous, current, inspect }: { previous: PreviousAssessment; current?: AssessmentResult; inspect: InspectPassage }) {
  const lookup = useSourceLookup();
  if (!previous.assessment) return null;
  const changes = current ? dispositionChanges(previous.assessment, current) : [];
  const supportedChanges = changes.filter((change) => change.currentClaim !== null);
  const noLongerEstablished = changes.filter((change) => change.currentClaim === null);
  const previousClaims = new Map(previous.assessment.claims.map((claim) => [claim.claimId, claim]));
  const currentClaims = new Map((current?.claims ?? []).map((claim) => [claim.claimId, claim]));
  return <section className="content-section lineage-section" aria-label="Assessment lineage">
    <h3>What changed after your follow-up</h3>
    <p>Previous selections were cleared. Only the immediately previous checked assessment is retained in this tab, until its original expiry.</p>
    {current ? <><p>Previous conclusion: {label(visibleConclusion(previous.assessment, previousClaims))}. Current conclusion: {label(visibleConclusion(current, currentClaims))}.</p>
      <h4>Supported disposition changes</h4>
      {supportedChanges.length ? supportedChanges.map((change) => <article className="claim-card" key={`${change.caseId}/${change.artifactId}`}>
        <h4 title={`${change.caseId} / ${change.artifactId}`}>{lookup.caseTitle(change.caseId)} / {lookup.artifactTitle(change)}: {label(change.before)} → {label(change.after!)}</h4>
        <p><strong>Previous:</strong> {change.previousClaim.text}</p><SourceLinks refs={change.previousClaim.sourceRefs} inspect={inspect} />
        <p><strong>Current:</strong> {change.currentClaim!.text}</p><SourceLinks refs={change.currentClaim!.sourceRefs} inspect={inspect} />
      </article>) : <p>No disposition change is established by two checked recommendations. Missing or withheld recommendations are not a supported change.</p>}
      {noLongerEstablished.length > 0 && <div className="notice notice-warning">
        <h4>Prior lead recommendations no longer established</h4>
        <ul>{noLongerEstablished.map((change) => <li key={`${change.caseId}/${change.artifactId}`} title={`${change.caseId} / ${change.artifactId}`}>{lookup.caseTitle(change.caseId)} / {lookup.artifactTitle(change)}: previous {label(change.before)} → not established. The current recommendation is missing or withheld, not a supported replacement.</li>)}</ul>
      </div>}
      <p className="muted">These compare checked results, not a claim that clarification alone caused a change.</p>
    </> : <p>The recheck has not produced a checked result. The previous result below is historical, not the current recommendation.</p>}
    <details><summary>Previous checked assessment — read only</summary><RequestText.Provider value={previous.request}>
      <p className="field-hint">Historical only. Expires <time dateTime={previous.expiresAt}>{new Date(previous.expiresAt).toLocaleString()}</time>. Previous work and brief cannot be selected or reused here.</p>
      <div className="submitted-request"><h4>Previous request</h4><p>{requestWithoutFiles(previous.request)}</p><RequestFiles request={previous.request} /></div>
      <p>{assessmentConclusions[visibleConclusion(previous.assessment, previousClaims)]}</p>
      <WithheldNote count={previous.assessment.withheldClaimCount} />
      {previous.assessment.leads.filter((lead) => claimsFor(lead.reasonClaimIds, previousClaims).length > 0).map((lead) => <LeadCard key={lead.caseId} lead={lead} claims={previousClaims} inspect={inspect} />)}
      {previous.assessment.contrasts.filter((lead) => claimsFor(lead.reasonClaimIds, previousClaims).length > 0).map((lead) => <LeadCard key={lead.caseId} lead={lead} contrast claims={previousClaims} inspect={inspect} />)}
      <h4>Previous availability and outcomes</h4>
      <ul>{previous.assessment.cases.map((item) => <li key={item.caseId} title={item.caseId}>{lookup.caseTitle(item.caseId)}: {label(item.availability)} · Outcome: {label(claimsFor(item.outcomeClaimIds, previousClaims).length ? item.outcome : "unknown")}</li>)}</ul>
      <ComparisonTable rows={previous.assessment.comparisons} claims={previousClaims} inspect={inspect} />
      <ClaimGroup title="Previous checked claims" ids={previous.assessment.claims.map((claim) => claim.claimId)} claims={previousClaims} inspect={inspect} />
    </RequestText.Provider></details>
  </section>;
}

function KnowledgeEntry({ record, catalog, openOnLoad = false }: { record: KnowledgeCard; catalog: SourceCatalogEntry[]; openOnLoad?: boolean }) {
  const [open, setOpen] = useState(openOnLoad);
  const [selectedSource, setSelectedSource] = useState<SourceRef | null>(null);
  const decision = record.kind === "decision";
  const caseTitle = catalog.find((source) => source.caseId === record.caseId)?.caseTitle ?? label(record.caseId);
  const title = `${caseTitle}: ${decision ? (record.supersededById ? "earlier decision" : "decision") : "lesson"}`;
  const summary = decision ? record.choice : record.observation;
  const reviewedDate = new Date(`${record.reviewedAt}T00:00:00`).toLocaleDateString(undefined, {
    year: "numeric", month: "short", day: "numeric",
  });
  return <article className="knowledge-entry" data-superseded={Boolean(record.supersededById) || undefined}>
    <div className="knowledge-entry-meta">
      <span className={`knowledge-kind knowledge-kind-${record.supersededById ? "superseded" : record.kind}`}>{record.supersededById ? "Replaced" : decision ? "Current decision" : "Lesson"}</span>
      <time dateTime={record.reviewedAt}>Reviewed {reviewedDate}</time>
      <span className="knowledge-entry-basis">{record.basis === "source_fact" ? "From the case file" : "Added by a reviewer"}</span>
    </div>
    <h2>{title}</h2>
    <p className="knowledge-entry-summary">{summary}</p>
    <div className="knowledge-entry-actions">
    {record.supersededById && <a className="primary-button" href={`?knowledge=${encodeURIComponent(record.supersededById)}`}>See current decision <span aria-hidden="true">→</span></a>}
    {record.supersedesId && <p className="knowledge-revision">Replaces an earlier decision.</p>}
    <WorkflowDrawer open={open} onOpenChange={setOpen}
      trigger={<Button type="button" className="text-button knowledge-entry-trigger">{record.supersededById ? "Read historical entry" : "Read entry and evidence"} <span aria-hidden="true">→</span></Button>}
      title={decision ? "Decision details" : "Lesson details"}
      description={`Reviewed ${reviewedDate}. Past experience is a starting point, not a decision for a new request.`}>
      <div className="knowledge-detail">
        <section><h3>{decision ? "What happened" : "What we learned"}</h3><p>{decision ? record.context : record.observation}</p></section>
        <section><h3>{decision ? "The decision" : "What to do next"}</h3><p>{decision ? record.choice : record.recommendedFutureAction}</p></section>
        {decision && record.recordedRationale && <section><h3>Why</h3><p>{record.recordedRationale}</p></section>}
        {decision && record.recordedRejectedAlternatives && record.recordedRejectedAlternatives.length > 0 && <section>
          <h3>Other options considered</h3><ul>{record.recordedRejectedAlternatives.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>}
        {!decision && <section><h3>What remains unknown</h3><p>{record.outcomeLimitations}</p></section>}
        <section><h3>Where this applies</h3><p>{record.applicability}</p>
          <p className="knowledge-caution">Check the source and the needs of the current request before applying this experience.</p>
        </section>
        {record.supersededById && <p className="knowledge-update"><span>Replaced. Kept for history.</span>
          <a href={`?knowledge=${encodeURIComponent(record.supersededById)}`}>See current decision</a></p>}
        {record.supersedesId && <p className="knowledge-revision">This entry replaces an earlier decision. <a href={`?knowledge=${encodeURIComponent(record.supersedesId)}`}>Read the earlier entry</a></p>}
        <section><h3>Supporting passages</h3>
          <PassageCitations refs={record.evidence} sources={catalog} onOpen={setSelectedSource} selected={selectedSource} />
          {selectedSource && <div className="knowledge-source-excerpt">
            <h4>Source excerpt</h4>
            <EvidencePassage key={sourceRefKey(selectedSource)} sourceRef={selectedSource} />
          </div>}
        </section>
        <div className="action-row"><a className="primary-button" href="/">Ask about a similar request</a><a href={`?knowledge=${encodeURIComponent(record.recordId)}`}>Link to this entry</a></div>
      </div>
    </WorkflowDrawer>
    </div>
  </article>;
}

function CuratedKnowledge({ recordId }: { recordId?: string }) {
  const [records, setRecords] = useState<KnowledgeCard[] | null>(null);
  const [catalog, setCatalog] = useState<SourceCatalogEntry[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setRecords(null);
    setError(false);
    const path = recordId ? `/api/knowledge/${encodeURIComponent(recordId)}` : "/api/knowledge";
    void fetch("/api/sources", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) return;
      const body: unknown = await response.json();
      if (!controller.signal.aborted && isRecord(body) && Array.isArray(body.sources) && body.sources.every(isSourceCatalogEntry)) setCatalog(body.sources);
    }).catch(() => {});
    void (async () => {
      try {
        const response = await fetch(path, { signal: controller.signal });
        if (!response.ok) throw new Error("Knowledge unavailable");
        const body: unknown = await response.json();
        const items: unknown = recordId ? [body] : isRecord(body) ? body.records : null;
        if (!Array.isArray(items) || !items.every(isKnowledgeCard)) throw new Error("Invalid knowledge response");
        if (!controller.signal.aborted) setRecords(items);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, [recordId]);
  if (error) return <p className="notice notice-error" role="alert">We couldn’t load these entries. Reload the page to try again.</p>;
  if (records === null) return <div className="knowledge-loading" role="status"><span className="knowledge-loading-indicator" aria-hidden="true" /><span>Gathering past decisions and lessons…</span></div>;
  if (records.length === 0) return <p className="knowledge-empty">No entries to explore yet.</p>;
  if (recordId) return <div className="knowledge-entry-list"><KnowledgeEntry key={records[0].recordId} record={records[0]} catalog={catalog} openOnLoad={!records[0].supersededById} /></div>;
  const ordered = [...records].sort((a, b) => Number(Boolean(a.supersededById)) - Number(Boolean(b.supersededById)));
  const corrections = ordered.filter((record) => record.supersededById || record.supersedesId);
  const groups = [
    { value: "all", label: "All entries", entries: ordered },
    { value: "decisions", label: "Decisions", entries: ordered.filter((record) => record.kind === "decision") },
    { value: "lessons", label: "Lessons", entries: ordered.filter((record) => record.kind === "lesson") },
    { value: "corrections", label: "Changed decisions", entries: corrections },
  ];
  return <section className="knowledge-library" aria-label="Reviewed decisions and lessons">
    <Tabs.Root defaultValue="all" className="knowledge-tabs-root">
      <Tabs.List className="workflow-tabs knowledge-tabs" aria-label="Filter past experience">
        {groups.map((group) => <Tabs.Tab value={group.value} key={group.value}>{group.label}</Tabs.Tab>)}
      </Tabs.List>
      {groups.map((group) => <Tabs.Panel value={group.value} key={group.value} className="knowledge-tab-panel">
        {group.entries.length === 0 ? <p className="knowledge-empty">Nothing in this group yet.</p> :
          <div className="knowledge-entry-list">{group.entries.map((record) =>
            <KnowledgeEntry key={record.recordId} record={record} catalog={catalog} />)}</div>}
      </Tabs.Panel>)}
    </Tabs.Root>
  </section>;
}

function KnowledgePage({ recordId }: { recordId?: string }) {
  return <section className="workflow knowledge-page" aria-labelledby="knowledge-title">
    {recordId && <a href="/?knowledge" className="back-link">← All decisions and lessons</a>}
    <div className="intro-toolbar"><div className="intro"><h1 id="knowledge-title">{recordId ? "Memory entry" : "Knowledge"}</h1>
      {!recordId && <p>Decisions and lessons from fictional past work. Open an entry to see where it applies and the sources behind it.</p>}</div></div>
    <CuratedKnowledge recordId={recordId} />
  </section>;
}

function isSourceCatalogEntry(value: unknown): value is SourceCatalogEntry {
  return isRecord(value) && isText(value.caseId) && isText(value.caseTitle)
    && isText(value.artifactId) && isText(value.title) && isText(value.versionId)
    && isText(value.mimeType) && (value.statedDate === null || isText(value.statedDate))
    && value.fictional === true && ["available", "incomplete", "unavailable"].includes(value.availability as string)
    && Array.isArray(value.exclusionReasons) && value.exclusionReasons.every(isText)
    && Array.isArray(value.passages) && value.passages.every((ref: unknown) =>
      isSourceRef(ref) && isRecord(ref) && ref.caseId === value.caseId
      && ref.artifactId === value.artifactId && ref.versionId === value.versionId
      && ["native", "ocr_transcription", "visual_observation", "visual_interpretation"].includes(ref.sourceKind as string))
    && (value.availability === "available" || value.passages.length === 0);
}

function sourceRefKey(ref: SourceRef): string {
  return JSON.stringify([ref.caseId, ref.artifactId, ref.versionId, ref.passageId]);
}

function isPassageSearchResponse(
  value: unknown,
  passagesById: Map<string, { source: SourceCatalogEntry; sourceKind: PassageView["sourceKind"] }>,
  caseId: string,
  mimeType: string,
): value is PassageSearchResponse {
  return isRecord(value) && Array.isArray(value.results) && value.results.every((result) => {
    if (!isSourceRef(result) || !isPassage(result, result)) return false;
    const catalogPassage = passagesById.get(sourceRefKey(result));
    return catalogPassage !== undefined && result.sourceKind === catalogPassage.sourceKind
      && (!caseId || catalogPassage.source.caseId === caseId)
      && (!mimeType || catalogPassage.source.mimeType === mimeType);
  });
}

function SourceFilter({ title, value, options, onChange }: {
  title: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void;
}) {
  return <Select.Root items={options} value={value} onValueChange={(next) => { if (next !== null) onChange(next); }}>
    <div className="source-filter"><Select.Label className="field-label">{title}</Select.Label>
      <Select.Trigger className="version-select-trigger"><Select.Value /><Select.Icon aria-hidden="true">⌄</Select.Icon></Select.Trigger>
    </div>
    <Select.Portal><Select.Positioner className="version-select-positioner" sideOffset={6} collisionPadding={12}>
      <Select.Popup className="version-select-popup"><Select.List className="version-select-list">
        {options.map((option) => <Select.Item key={option.value} value={option.value} className="version-select-item">
          <Select.ItemText>{option.label}</Select.ItemText><Select.ItemIndicator aria-hidden="true">✓</Select.ItemIndicator>
        </Select.Item>)}
      </Select.List></Select.Popup>
    </Select.Positioner></Select.Portal>
  </Select.Root>;
}

function SourcesPage() {
  const lookup = useSourceLookup();
  const [sources, setSources] = useState<SourceCatalogEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [indexStatus, setIndexStatus] = useState<Record<string, SourceIndexStatus> | null>(null);
  const [caseId, setCaseId] = useState("");
  const [mimeType, setMimeType] = useState("");
  const [passageRef, setPassageRef] = useState<SourceRef | null>(null);
  const [semanticQuery, setSemanticQuery] = useState("");
  const [semanticSubmittedQuery, setSemanticSubmittedQuery] = useState("");
  const [semanticResults, setSemanticResults] = useState<PassageView[] | null>(null);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const semanticSearchController = useRef<AbortController | null>(null);
  useEffect(() => () => semanticSearchController.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/sources/index-status", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) return;
      const body: unknown = await response.json();
      if (isRecord(body) && isRecord(body.status) && Object.values(body.status).every((status) => ["indexed", "partial", "pending", "unavailable"].includes(status as string)) && !controller.signal.aborted) setIndexStatus(body.status as Record<string, SourceIndexStatus>);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/sources", { signal: controller.signal });
        if (!response.ok) throw new Error("Sources unavailable");
        const body: unknown = await response.json();
        if (!isRecord(body) || !Array.isArray(body.sources) || !body.sources.every(isSourceCatalogEntry)) throw new Error("Invalid source inventory");
        if (!controller.signal.aborted) setSources(body.sources);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, []);
  const passagesById = useMemo(() => {
    const map = new Map<string, { source: SourceCatalogEntry; sourceKind: PassageView["sourceKind"] }>();
    for (const source of sources ?? []) {
      if (source.availability !== "available") continue;
      for (const ref of source.passages) map.set(sourceRefKey(ref), { source, sourceKind: ref.sourceKind });
    }
    return map;
  }, [sources]);
  const caseOptions = [...new Map((sources ?? []).map((source) => [source.caseId, { value: source.caseId, label: source.caseTitle }])).values()];
  const typeOptions = [...new Set((sources ?? []).map((source) => source.mimeType))].map((type) => ({ value: type, label: type }));
  const cancelSemanticSearch = () => {
    semanticSearchController.current?.abort();
    semanticSearchController.current = null;
    setSemanticResults(null);
    setSemanticSubmittedQuery("");
    setSemanticError(null);
    setSemanticLoading(false);
  };
  const [semanticOpen, setSemanticOpen] = useState(false);
  const searchByMeaning = (text: string) => {
    setSemanticQuery(text);
    setSemanticOpen(true);
    void runSemanticSearch(text);
    requestAnimationFrame(() => document.getElementById("semantic-search-title")?.scrollIntoView({ block: "start" }));
  };
  const submitSemanticSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runSemanticSearch(semanticQuery);
  };
  const runSemanticSearch = async (text: string) => {
    const searchQuery = text.trim();
    if (!searchQuery) return;
    semanticSearchController.current?.abort();
    const controller = new AbortController();
    semanticSearchController.current = controller;
    setSemanticSubmittedQuery(searchQuery);
    setSemanticResults(null);
    setSemanticError(null);
    setSemanticLoading(true);
    const request: PassageSearchRequest = {
      query: searchQuery,
      ...(caseId ? { caseId } : {}),
      ...(mimeType ? { mimeType } : {}),
    };
    let failure: string | null = null;
    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
      if (!response.ok) {
        failure = `Semantic passage search failed (HTTP ${response.status}). Your source browsing is still available.`;
      } else {
        const body: unknown = await response.json();
        if (!controller.signal.aborted) {
          if (!isPassageSearchResponse(body, passagesById, caseId, mimeType)) {
            failure = "Semantic passage search returned unverified results. No results were shown.";
          } else {
            setSemanticResults(body.results);
          }
        }
      }
    } catch {
      failure = "Semantic passage search could not be completed. Your source browsing is still available.";
    } finally {
      if (!controller.signal.aborted) {
        setSemanticError(failure);
        setSemanticLoading(false);
        if (semanticSearchController.current === controller) semanticSearchController.current = null;
      }
    }
  };
  return <EvidenceWorkspace sourceRef={passageRef} onInspect={setPassageRef}><section className="workflow sources-page" aria-labelledby="sources-title">
    <SourceLibrary sources={sources ?? []} indexStatus={indexStatus} loading={sources === null && !error} error={error} onSearchMeaning={searchByMeaning} />
    {sources !== null && !error && !import.meta.env.VITE_SOP_DEMO && <details className="sources-search-disclosure" open={semanticOpen} onToggle={(event) => setSemanticOpen(event.currentTarget.open)}>
      <summary>Search inside case files by topic</summary>
        <form className="screen source-semantic-search" role="search" aria-labelledby="semantic-search-title" aria-busy={semanticLoading} onSubmit={submitSemanticSearch}>
          <div>
            <h2 id="semantic-search-title">Semantic passage search</h2>
            <p id="semantic-search-privacy" className="field-hint">Only on submit, your query is sent to Cloudflare Workers AI for embedding. The app does not persist submitted queries; semantic search is separate from the checked assessment workflow.</p>
            <p id="semantic-search-note" className="field-hint">Semantic similarity is not applicability and is not a checked recommendation.</p>
          </div>
          <div className="source-controls">
            <SourceFilter title="Search case" value={caseId} onChange={(next) => { cancelSemanticSearch(); setCaseId(next); }} options={[{ value: "", label: "All cases" }, ...caseOptions]} />
            <SourceFilter title="Search file type" value={mimeType} onChange={(next) => { cancelSemanticSearch(); setMimeType(next); }} options={[{ value: "", label: "All file types" }, ...typeOptions]} />
          </div>
          <div className="source-semantic-controls">
            <Field.Root name="semantic-search"><Field.Label>Search passage meaning</Field.Label>
              <Input value={semanticQuery} onValueChange={setSemanticQuery} placeholder="Describe the passage you need…" className="source-search" type="search" aria-describedby="semantic-search-privacy semantic-search-note" />
            </Field.Root>
            <Button className="primary-button" type="submit" disabled={!semanticQuery.trim()}>{semanticLoading ? "Search again" : "Search passages"}</Button>
          </div>
        </form>
        {semanticError && <p className="notice notice-error" role="alert">{semanticError}</p>}
        {semanticLoading && <p className="source-count muted" role="status">Searching passages by semantic similarity…</p>}
        {!semanticLoading && semanticResults !== null && semanticResults.length === 0
          && <p className="screen empty-state">No passages matched this semantic search. Try another phrase or change the case or file type filters.</p>}
        {!semanticLoading && semanticResults && semanticResults.length > 0 && <section className="semantic-search-results" aria-labelledby="semantic-results-title">
          <div className="section-heading"><h3 id="semantic-results-title">Passage matches</h3><p className="muted">Results for “{semanticSubmittedQuery}”</p></div>
          <ol className="semantic-results-list">{semanticResults.map((passage) => {
            const catalogPassage = passagesById.get(sourceRefKey(passage));
            if (!catalogPassage) return null;
            const source = catalogPassage.source;
            return <li key={sourceRefKey(passage)}>
              <article className="screen semantic-result">
                <div className="card-heading">
                  <div><p className="eyebrow">{source.caseTitle}</p><h3>{passage.title}</h3></div>
                  <Badge>{label(passage.sourceKind)}</Badge>
                </div>
                <p className="record-id" title={`${source.caseId} / ${source.artifactId} · ${passage.versionId} · ${passage.passageId}`}>Case {source.caseTitle} · {source.title} · Version {passage.versionId} · {lookup.passageLabel(passage)}</p>
                <blockquote className="semantic-result-excerpt">{passage.excerpt}</blockquote>
                <div className="action-row"><button className="secondary-button" type="button" onClick={() => setPassageRef(passage)}>Inspect exact passage</button></div>
              </article>
            </li>;
          })}</ol>
        </section>}
    </details>}
  </section></EvidenceWorkspace>;
}

// Fictional-source banners and per-file exclusion notices repeat for every file; they are not support for the answer.
function isRoutineClaim(claim: Claim): boolean {
  return /^FICTIONAL SOURCE\b/.test(claim.text) || claim.text.startsWith("This artifact is excluded");
}

// Drop the request echo the generator appends to recommendations.
function plainClaimText(claim: Claim): string {
  return claim.requestQuotes.reduce((text, quote) => text.replace(` Current request: ${quote}`, ""), claim.text)
    .replace(/ Verify the exact requirement below for this check's responsibility before use\.$/, "");
}

function CoverageTable({ assessment, claims, caseTitles, sources, inspect }: {
  assessment: AssessmentResult; claims: ClaimMap; caseTitles: Map<string, string>; sources: SourceCatalogEntry[]; inspect: InspectPassage;
}) {
  const used = new Set(assessment.leads.map((lead) => lead.caseId));
  const contrasts = new Set(assessment.contrasts.map((lead) => lead.caseId));
  return <div className="coverage-scroll" role="region" aria-label="Evidence coverage" tabIndex={0}>
    <table className="coverage-table">
      <caption className="field-hint">Every past case the check read, and whether the answer used it.</caption>
      <thead><tr><th scope="col">Case</th><th scope="col">Evidence</th><th scope="col">Used?</th><th scope="col">Why not</th></tr></thead>
      <tbody>{assessment.cases.map((item) => {
        const reviews = assessment.artifactReviews.filter((review) => review.caseId === item.caseId);
        const isUsed = used.has(item.caseId);
        const reason = isUsed ? "—" : contrasts.has(item.caseId) ? "Shown as a contrast, not a match"
          : item.availability !== "available" ? "Files missing or unreadable"
          : reviews.length && reviews.every((review) => review.role === "context_only" || review.role === "not_relevant") ? "Different kind of work"
          : "No file passed the checks";
        const detail = claimsFor([...item.claimIds, ...item.outcomeClaimIds], claims).filter((claim) => !isRoutineClaim(claim));
        return <tr key={item.caseId} data-used={isUsed || undefined}>
          <th scope="row">{caseTitles.get(item.caseId) ?? label(item.caseId)}
            {detail.length > 0 && <details className="coverage-detail"><summary>{detail.length} claim{detail.length === 1 ? "" : "s"}</summary>
              <div className="claim-list">{detail.map((claim) => <ClaimCard key={claim.claimId} claim={{ ...claim, text: plainClaimText(claim) }} inspect={inspect} sources={sources} />)}</div></details>}
          </th>
          <td><Badge tone={item.availability === "available" ? "available" : item.availability === "partial" ? "partial" : "unavailable"}>{item.availability === "available" ? "Complete" : item.availability === "partial" ? "Partial" : "Missing"}</Badge></td>
          <td>{isUsed ? <Badge tone="useful">Used</Badge> : <span className="muted">No</span>}</td>
          <td>{reason}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function WorkCard({
  item,
  caseId,
  availability,
  review,
  selectionRefs,
  claims,
  draft,
  onChange,
  inspect,
  sources,
  caseTitle,
}: {
  item: ArtifactAssessment;
  caseId: string;
  availability: CaseAvailability;
  review: ArtifactReview | undefined;
  selectionRefs: SourceRef[];
  claims: ClaimMap;
  draft: WorkDraft;
  onChange: (next: WorkDraft) => void;
  inspect: InspectPassage;
  sources: SourceCatalogEntry[];
  caseTitle?: string;
}) {
  const lookup = useSourceLookup();
  const reviewRole = review?.role;
  const otherClaimIds = item.claimIds.filter((id) => id !== item.dispositionClaimId);
  const hasSupportedWorkClaim = claimsFor(item.claimIds, claims).length > 0;
  const refs = checkedArtifactRefs(caseId, availability, item, claims);
  const versions = Array.from(new Set(selectionRefs.map((ref) => ref.versionId)));
  const selectedVersion = versions.includes(draft.versionId) ? draft.versionId : (versions[0] ?? "");
  const source = sourceFor({ caseId, artifactId: item.artifactId, versionId: selectedVersion }, sources);
  const cited = new Set(refs.map((ref) => ref.passageId));
  const position = (id: string) => source?.passages.findIndex((passage) => passage.passageId === id) ?? -1;
  const [showAll, setShowAll] = useState(false);
  const [structural, setStructural] = useState<Set<string>>(new Set());
  const versionRefs = selectionRefs.filter((ref) => ref.versionId === selectedVersion);
  useEffect(() => {
    let active = true;
    void Promise.all(versionRefs.map((ref) => loadPassage(ref))).then((items) => {
      if (active) setStructural(new Set(items.flatMap((item) => item && isStructuralPassage(item.excerpt) ? [item.passageId] : [])));
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVersion, versionRefs.length]);
  const hiddenCount = showAll ? 0 : versionRefs.filter((ref) => structural.has(ref.passageId) && !cited.has(ref.passageId) && !draft.passageIds.includes(ref.passageId)).length;
  const passageRefs = Array.from(new Map(
    selectionRefs.filter((ref) => ref.versionId === selectedVersion).map((ref) => [ref.passageId, ref]),
  ).values()).sort((a, b) => Number(cited.has(b.passageId)) - Number(cited.has(a.passageId)) || position(a.passageId) - position(b.passageId));
  const canSelect = review?.verdict === "supported" && review.decision.disposition === item.disposition && reviewRole === "starting_point" && item.disposition !== null && item.availability !== "unavailable" && (availability === "available" || availability === "partial") && hasSupportedWorkClaim && versions.length > 0;
  const blocked = item.availability === "unavailable" || availability === "failed" || availability === "unavailable";
  const secondaryCount = otherClaimIds.length + item.blockerClaimIds.length + item.verificationClaimIds.length;
  return (
    <article className={`work-card${draft.selected ? " work-card-selected" : ""}`}>
      <div className="card-heading">
        <div className="avatar-title-row">
          <AvatarCircle name={caseId} />
          <div>
            <p className="eyebrow">{caseTitle ?? `Case ${caseId}`}</p>
            <h3>{source?.title ?? `Artifact ${item.artifactId}`}</h3>
          </div>
        </div>
        <div className="badge-row">
          {item.availability !== "available" && <Badge tone={item.availability}>{item.availability === "unavailable" ? "File missing" : "File partly readable"}</Badge>}
          {item.availability === "unavailable"
            ? <Badge tone="unavailable">Not assessed</Badge>
            : hasSupportedWorkClaim && item.disposition
              ? <Badge tone={item.disposition}>{label(item.disposition)}</Badge>
              : reviewRole === "context_only" || reviewRole === "not_relevant"
                ? <Badge tone="neutral">{reviewRole === "context_only" ? "Context only" : "Not applicable"}</Badge>
              : <Badge tone="unknown">No recommendation</Badge>}
        </div>
      </div>
      <ClaimGroup title="" ids={item.dispositionClaimId ? [item.dispositionClaimId] : []} claims={claims} inspect={inspect} sources={source && sources} />
      {review && review.reasons.length > 0 && <section className="inline-blocker" aria-label="Decision rejection reasons">
        <p><strong>No recommendation</strong>: being relevant is not enough to reuse this file.</p>
        {review.reasons.map((reason, index) => <div key={index}>
          <p>{label(reason.target)}: {reason.explanation}</p>
          {reason.requestQuotes.map((quote) => <blockquote key={quote}>{quote}<QuoteFrom quotes={[quote]} /></blockquote>)}
          <SourceLinks refs={reason.sourceRefs} inspect={inspect} />
        </div>)}
      </section>}
      {secondaryCount > 0 && (
        <details className="claims-disclosure">
          <summary>Evidence and checks ({secondaryCount})</summary>
          <ClaimGroup title="Checked work claims" ids={otherClaimIds} claims={claims} inspect={inspect} sources={source && sources} />
          <ClaimGroup title="Blockers" ids={item.blockerClaimIds} claims={claims} inspect={inspect} sources={source && sources} />
          <ClaimGroup title="Verification claims" ids={item.verificationClaimIds} claims={claims} inspect={inspect} sources={source && sources} />
        </details>
      )}
      {item.exclusionReasons.length > 0 && (
        <ul className="inline-blocker" aria-label="Excluded source versions">
          {item.exclusionReasons.map((reason, index) => <li key={`${index}-${reason}`}>{reason}</li>)}
        </ul>
      )}
      {!source && <SourceLinks refs={refs} inspect={inspect} previews />}
      {blocked && <p className="inline-blocker">{item.availability === "unavailable" ? "No usable source version is available; this artifact was not assessed and cannot be selected." : `This case is ${label(availability).toLowerCase()}; this work cannot be selected.`}</p>}
      {!canSelect && !blocked && <p className="inline-blocker">{reviewRole !== "starting_point" || item.disposition === null ? "No checked starting-work decision is available; this artifact cannot be selected." : hasSupportedWorkClaim ? "No complete verified passage inventory is available for this checked starting-work decision." : "No supported work claim is available; this artifact cannot be selected."}</p>}
      <label className="select-work">
        <input
          type="checkbox"
          checked={draft.selected}
          disabled={!canSelect}
          onChange={(event) => onChange({ ...draft, selected: event.currentTarget.checked, versionId: selectedVersion })}
        />
        <span>Include this file in the brief</span>
      </label>
      {draft.selected && canSelect && (
        <div className="passage-picker-connector">
          <span className="connector-node" aria-hidden="true" />
          <div className="passage-picker">
            {versions.length > 1 && (
              <div>
                <Select.Root value={selectedVersion} onValueChange={(versionId) => {
                  if (versionId !== null) onChange({ ...draft, versionId, passageIds: [] });
                }}>
                  <Select.Label className="field-label">Version <span className="required-star" aria-hidden="true">*</span></Select.Label>
                  <Select.Trigger className="version-select-trigger">
                    <Select.Value />
                    <Select.Icon aria-hidden="true">▾</Select.Icon>
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner className="version-select-positioner" sideOffset={4} alignItemWithTrigger={false}>
                      <Select.Popup className="version-select-popup">
                        <Select.List className="version-select-list">
                          {versions.map((versionId) => (
                            <Select.Item className="version-select-item" key={versionId} value={versionId} title={versionId}>
                              <Select.ItemIndicator className="version-select-indicator" aria-hidden="true">✓</Select.ItemIndicator>
                              <Select.ItemText>{lookup.entry(versionId)?.title ?? versionId}</Select.ItemText>
                            </Select.Item>
                          ))}
                        </Select.List>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </div>
            )}
            <fieldset>
              <legend>Which passages should the brief use? <span className="required-star" aria-hidden="true">*</span></legend>
              <p className="field-hint">{cited.size > 0 ? "Passages cited in the checked answer are listed first. " : ""}From the version {lookup.entry(selectedVersion)?.statedDate ? `dated ${new Date(lookup.entry(selectedVersion)!.statedDate!).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : selectedVersion}.</p>
              {passageRefs.length === 0 ? <p className="muted">No passages are available for this retained version.</p> : <ul className="passage-options">{passageRefs.filter((ref) => showAll || cited.has(ref.passageId) || draft.passageIds.includes(ref.passageId) || !structural.has(ref.passageId)).map((ref) => {
                const index = position(ref.passageId);
                const name = index >= 0 ? `Passage ${index + 1}` : `Passage [${ref.passageId}]`;
                return <PassageOption key={ref.passageId} sourceRef={ref} name={name} cited={cited.has(ref.passageId)}
                  checked={draft.passageIds.includes(ref.passageId)} inspect={inspect}
                  onCheckedChange={(checked) => onChange({ ...draft, versionId: selectedVersion, passageIds: checked
                    ? [...new Set([...draft.passageIds, ref.passageId])]
                    : draft.passageIds.filter((id) => id !== ref.passageId) })} />;
              })}</ul>}
              {hiddenCount > 0 && <Button className="text-button" type="button" onClick={() => setShowAll(true)}>Show {hiddenCount} more short line{hiddenCount === 1 ? "" : "s"}</Button>}
            </fieldset>
          </div>
        </div>
      )}
    </article>
  );
}

function PassageOption({ sourceRef, name, cited, checked, onCheckedChange, inspect }: {
  sourceRef: SourceRef; name: string; cited: boolean; checked: boolean;
  onCheckedChange: (checked: boolean) => void; inspect: InspectPassage;
}) {
  const excerpt = usePassage(sourceRef)?.excerpt ?? null;
  const excerptId = `excerpt-${sourceRef.passageId}`;
  return <li className={`passage-option${checked ? " passage-option-checked" : ""}`}>
    <label>
      <input type="checkbox" checked={checked} aria-describedby={excerpt ? excerptId : undefined}
        onChange={(event) => onCheckedChange(event.currentTarget.checked)} />
      <span className="passage-option-text">
        <span className="passage-option-name">{name}{cited && <Badge tone="available">Cited in answer</Badge>}</span>
        {excerpt && <span className="passage-option-excerpt" id={excerptId}><QuotedText text={excerpt} /></span>}
      </span>
    </label>
    <Button className="text-button" type="button" onClick={() => inspect(sourceRef)} aria-label={`Read ${name.toLowerCase()} in full`}>Read</Button>
  </li>;
}

function BriefCard({ item, claims, inspect, sources, assessment, assessmentClaims }: {
  item: BriefItem; claims: ClaimMap; inspect: InspectPassage; sources: SourceCatalogEntry[];
  assessment?: AssessmentResult; assessmentClaims: ClaimMap;
}) {
  const source = sourceFor(item, sources);
  const recommendation = claims.get(item.dispositionClaimId);
  const review = assessment?.artifactReviews.find((entry) => entry.caseId === item.caseId && entry.artifactId === item.artifactId);
  const work = assessment?.cases.find((entry) => entry.caseId === item.caseId)?.artifactWork.find((entry) => entry.artifactId === item.artifactId);
  // The same checks the export carries as blocking checks for this file.
  const checks = claimsFor([...(work?.blockerClaimIds ?? []), ...(work?.verificationClaimIds ?? [])], assessmentClaims)
    .filter((claim) => claim.sourceRefs.some((ref) => ref.versionId === item.versionId));
  const adaptations = adaptationsFor(review, assessmentClaims);
  const call = assessment && yourCall({ assessment, leads: assessment.leads, claims: assessmentClaims, review, work, caseTitle: source?.caseTitle, sources, inspect });
  return (
    <article className="brief-card">
      <header className="brief-card-heading">
        <div>
          <p className="eyebrow">{source ? `${source.caseTitle} · version ${item.versionId}` : <>Case {item.caseId} · <span className="token-pill">[{item.versionId}]</span></>}</p>
          <h4>{source?.title ?? `Artifact ${item.artifactId}`}</h4>
        </div>
        <div className="brief-card-heading-actions">
          <a className="text-button brief-download" href={`/api/evidence/originals/${encodeURIComponent(item.versionId)}`}>Download this version</a>
        </div>
      </header>
      <ol className="brief-sections">
        <li className="brief-section">
          <h5>Reuse</h5>
          {recommendation ? <><p className="brief-lead">{plainWords(recommendation.text)}</p><PassageCitations refs={recommendation.sourceRefs} sources={sources} onOpen={inspect} numbersOnly /></>
            : <p className="muted">No checked recommendation text is available.</p>}
        </li>
        {adaptations.length > 0 && <li className="brief-section">
          <h5>Change</h5>
          {adaptations.map((adaptation, index) => <p key={index}>{adaptation.text}</p>)}
        </li>}
        <li className="brief-section brief-section-checks">
          <h5>Verify {checks.length > 0 && <span className="check-count">{checks.length}</span>}</h5>
          {checks.length ? <CheckList checks={checks} reviewOf={() => review} sources={sources} inspect={inspect} excerpts />
            : <p className="muted">No checks were recorded. That is not a guarantee the work is safe to reuse.</p>}
        </li>
        {call && <li className="brief-section brief-section-call">
          <h5>Your call</h5>
          {call}
        </li>}
      </ol>
    </article>
  );
}

function PackExport({ session, expiresAt }: { session: Session; expiresAt: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(Date.parse(expiresAt) <= Date.now());
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, Date.parse(expiresAt) - Date.now()));
    return () => { window.clearTimeout(timer); controller.current?.abort(); };
  }, [expiresAt]);
  async function download(format: "markdown" | "json") {
    if (busy || expired) return;
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(session.jobId)}/pack/${format}`, {
        headers: { Authorization: `Bearer ${session.capability}` }, signal: request.signal,
      });
      if (!response.ok) {
        if (response.status === 410) setExpired(true);
        throw new Error(response.status === 503 ? "We couldn't export: a source file this brief cites can't be read right now. Nothing was swapped in. Try again later."
          : response.status === 410 ? "This brief has expired, so it can't be exported. Packs you already downloaded still work."
          : response.status === 404 || response.status === 401 ? "We couldn't find this brief for this browser. Reopen it from History & Saved, then export again."
          : `We couldn't export this brief (error ${response.status}). Try again in a moment.`);
      }
      const blob = await response.blob();
      if (request.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `starter-pack-${session.jobId}.${format === "json" ? "json" : "md"}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Export could not be downloaded.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return <section className="pack-export-card" aria-labelledby="pack-title">
    <div className="pack-export-info">
      <div className="card-icon-title">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
        <h3 id="pack-title">Export this brief</h3>
      </div>

    </div>
    <div className="action-row">
      <button className="primary-button" type="button" disabled={busy || expired} onClick={() => void download("markdown")}>Download Markdown</button>
    </div>
    <details className="pack-more">
      <summary>Other formats</summary>
      <button className="text-button" type="button" disabled={busy || expired} onClick={() => void download("json")}>Download JSON manifest</button>
    </details>
    {busy && <p role="status">Preparing the download…</p>}
    {expired && <p role="alert">Job expired. No new export is available; already downloaded packs remain readable offline.</p>}
    {error && <p className="notice notice-error" role="alert">{error}</p>}
  </section>;
}

interface WorkDraft {
  selected: boolean;
  versionId: string;
  passageIds: string[];
}

type Session = CreateJobResponse;

type PollMode = "assessment" | "brief" | "restore" | null;

function readBrowserJobs() {
  try { return readLocalJobs(window.localStorage); }
  catch { return { entries: [] as LocalJob[], error: "Local History/Saved persistence failed. Browser storage may be unavailable or full; use browser settings to clear retained data. The main workflow still works in this tab." }; }
}

function EvidencePassage({ sourceRef, preview = false }: { sourceRef: SourceRef; preview?: boolean }) {
  const [passage, setPassage] = useState<PassageView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { caseId, artifactId, versionId, passageId } = sourceRef;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setPassage(null);
    setError(null);
    setLoading(true);
    fetch(`/api/evidence/passages/${encodeURIComponent(passageId)}`, { signal: controller.signal })
      .then(async (response) => {
        if (response.status !== 200) throw new Error("passage unavailable");
        return response.json() as Promise<unknown>;
      })
      .then((body) => {
        if (!active) return;
        if (!isPassage(body, { caseId, artifactId, versionId, passageId })) {
          setError("This passage could not be verified as the requested fictional source.");
          return;
        }
        setPassage(body);
      })
      .catch(() => {
        if (active && !controller.signal.aborted) setError("The source passage could not be retrieved. Try again later.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [caseId, artifactId, versionId, passageId]);

  return (
    <>
      {loading && <p role="status" className="muted">Loading source passage…</p>}
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      {passage && (
        <div className={`passage-content${preview ? " passage-preview" : ""}`}>
          <h3>{passage.title}</h3>
          <p className="passage-provenance">Fictional source{passage.statedDate ? ` · ${passage.statedDate}` : ""}{passage.sourceKind !== "native" ? ` · ${label(passage.sourceKind)}` : ""}</p>
          <blockquote><QuotedText text={passage.excerpt} /></blockquote>
          <details className="passage-record">
            <summary>File details</summary>
            <dl className="location-list">
              <div><dt>Version</dt><dd>{passage.versionId}</dd></div>
              <div><dt>Passage</dt><dd>{passage.passageId}</dd></div>
              {Object.entries(passage.location).map(([key, value]) => <div key={key}><dt>{key.replace(/([a-z])([A-Z])/g, "$1 $2")}</dt><dd>{Array.isArray(value) ? value.join(", ") : value === null ? "Not stated" : String(value)}</dd></div>)}
            </dl>
          </details>
          <div className="source-links"><a href={`/api/evidence/originals/${encodeURIComponent(passage.versionId)}`}>Download original file</a></div>
        </div>
      )}
    </>
  );
}


// Passages open in a right-hand slide-over at every width, so the reader keeps their place in the answer.
function EvidenceWorkspace({ sourceRef, onInspect, children }: {
  sourceRef: SourceRef | null;
  onInspect: (ref: SourceRef | null) => void;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(sourceRef);
  if (sourceRef && sourceRef !== shown) setShown(sourceRef);
  return <div className="evidence-workspace">
    {children}
    <WorkflowDrawer open={sourceRef !== null} onOpenChange={(next) => { if (!next) onInspect(null); }} title="Source passage">
      {shown && <EvidencePassage key={sourceRefKey(shown)} sourceRef={shown} />}
    </WorkflowDrawer>
  </div>;
}

// Choosing passages (screen 3) is an optional part of the answer step, not a step of its own.
const stepNames = ["Request", "Answer", "Brief"];
const stepIndex = (step: number) => step <= 1 ? 0 : step <= 3 ? 1 : 2;

const assessmentSteps = [
  ["assembling", "Gathering past work"],
  ["drafting", "Writing a draft (not checked yet)"],
  ["reference_check", "Checking quotes against the sources"],
  ["support_review", "Double-checking the answer"],
] as const;

function AssessmentProgress({ stage }: { stage?: JobStage }) {
  const current = assessmentSteps.findIndex(([key]) => key === stage);
  return <ol className="assessment-progress" aria-label="Evidence check stages">{assessmentSteps.map(([key, title], index) => (
    <li key={key} aria-current={current === index ? "step" : undefined} data-complete={index < current || undefined}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        {index < current ? <path d="m5 12 4 4 10-10" /> : <circle cx="12" cy="12" r={current === index ? 6 : 8} fill={current === index ? "currentColor" : "none"} />}
      </svg>{title}
    </li>
  ))}</ol>;
}

// Authored from public fictional corpus requests, never held-out evaluation requests.
// The demo's starting example: a short, self-contained request with a known checked answer.
const featuredRequest = { title: "Adapt a supplier CSV field map", basis: "Cedar Supply", focus: "CSV mapping & reconciliation", tone: "blue" as AvatarTone, request: "Adapt an existing CSV field map for a sandbox import that preserves the exact supplier ID." };
const suggestedRequests: { title: string; basis: string; focus: string; tone: AvatarTone; request: string }[] = [
  { title: "Load extracted investor records", basis: "Digitization team", focus: "Field map & reconciliation", tone: "blue", request: "Our digitization team needs to load about 1,200 investor records extracted from signed subscription documents into a sandboxed review workspace via a UTF-8 CSV export. Load only records marked active; preserve each source key for reconciliation and report accepted, rejected, and duplicate counts so the client can review the rejection list. What past field-mapping and reconciliation work could help, and what must we verify for this workspace? No production writes are authorized." },
  { title: "Scope QA reviewer access", basis: "Digitization team", focus: "Read-only access, MFA & expiry", tone: "sky", request: "Two external QA reviewers need temporary read-only access to rejected document-extraction rows in a test workspace. Require named accounts, multifactor authentication, an expiry date, and an access log; exclude full investor documents and configuration changes. Find prior scoped-access work and identify unverified lifecycle or audit controls." },
  { title: "Hand over the extraction queue", basis: "Digitization ops", focus: "Runbook & recovery drill", tone: "amber", request: "Prepare a test-environment handover of our nightly document-extraction queue to a primary and a backup operator. We need an operator runbook, an escalation contact, a documented recovery procedure, and a witnessed recovery exercise. Which past handover work applies, and which acceptance gaps remain? Production scheduling is out of scope." },
  { title: "Estimate a large archive digitization", basis: "Data migration", focus: "Volume, dedupe & restart", tone: "coral", request: "Plan loading roughly 84,000 investor contact records from a legacy CRM export into the new platform. Source exports arrive as monthly CSV files; one contact may have several email addresses and duplicate-identity rules are undocumented. We must preserve the primary identifier, track rejected rows, and restart safely after a failed transfer without creating duplicates. Which past high-volume import work applies, and what is still unresolved?" },
  { title: "Sync holdings from a legacy API", basis: "Platform integration", focus: "API version & polling limits", tone: "navy", request: "Build a one-way sync of holding-status updates from a legacy fund-administration API into our ledger — at most 40 updates per day, status polling every 15 minutes, and a daily exception report, in a test tenant only. The source API's generation and support status are unconfirmed. Which past connector work applies, and what version limits must we verify?" },
  { title: "Plan a sandbox CSV import", basis: "Cedar Supply", focus: "CSV mapping & reconciliation", tone: "blue", request: "Plan a sandbox import of active supplier records from a UTF-8 CSV. Preserve source keys and reconcile accepted, rejected, and duplicate rows. What past mapping and reconciliation work could help, and what must we verify for a new target? No production writes are authorized." },
  { title: "Scope temporary support access", basis: "Grove Clinic", focus: "Read-only access & MFA log", tone: "sky", request: "Two external support engineers need temporary read-only access to import errors in a test workspace. Require named accounts, MFA, expiry, and an access log; exclude patient charts and configuration changes. Find useful prior access work and identify unverified lifecycle or audit controls." },
  { title: "Prepare an operator handover", basis: "Ibis Foods", focus: "Runbook & recovery drill", tone: "amber", request: "Prepare a test-environment handover of a nightly inventory import to a primary and backup operator. We need a runbook, escalation contact, recovery procedure, and witnessed recovery exercise. Which past work is useful, and which acceptance gaps remain? Production scheduling is out of scope." },
];

function SuggestionList({ suggestions, onChoose }: { suggestions: typeof suggestedRequests; onChoose: (request: string) => void }) {
  return <div className="suggestion-list">{suggestions.map((suggestion) => <Button key={suggestion.title} type="button" className="suggestion-row" onClick={() => onChoose(suggestion.request)}>
    <AvatarCircle name={suggestion.basis} tone={suggestion.tone} />
    <span className="suggestion-copy"><strong>{suggestion.title}</strong><span>{suggestion.basis}</span><span>{suggestion.focus}</span></span>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
  </Button>)}</div>;
}

function App({ active }: { active: boolean }) {
  const lookup = useSourceLookup();
  const [step, setStep] = useState(1);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [request, setRequest] = useState("");
  const uploads = usePrivateUploads();
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  useEffect(() => {
    const attach = (event: Event) => {
      const id: unknown = (event as CustomEvent<unknown>).detail;
      if (typeof id !== "string") return;
      startNewRequest();
      setAttachmentIds((ids) => ids.includes(id) ? ids : [...ids.slice(0, 4), id]);
      window.setTimeout(() => document.getElementById("client-request")?.focus(), 0);
    };
    window.addEventListener("memory-bank:attach-source", attach);
    return () => window.removeEventListener("memory-bank:attach-source", attach);
  }, []);
  const [modelInfo, setModelInfo] = useState<{ provider: string; model: string; endpoint: string } | null>(null);
  const [modelInfoError, setModelInfoError] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [job, setJob] = useState<JobView | null>(null);
  const [previousJob, setPreviousJob] = useState<PreviousAssessment | null>(null);
  const [pollMode, setPollMode] = useState<PollMode>(null);
  const [workDrafts, setWorkDrafts] = useState<Record<string, WorkDraft>>({});
  const [selectionSources, setSelectionSources] = useState<SourceCatalogEntry[] | null>(null);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [passageRef, setPassageRef] = useState<SourceRef | null>(null);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [questionAnswers, setQuestionAnswers] = useState("");
  const [requestMessages, setRequestMessages] = useState<{ id: string; text: string }[]>([]);
  const [submittingBrief, setSubmittingBrief] = useState(false);
  const [localData, setLocalData] = useState(readBrowserJobs);
  const [library, setLibrary] = useState<"History" | "Saved">("History");
  const [historyOpen, setHistoryOpen] = useState(false);
  const sessionGeneration = useRef(0);
  const requestSubmissionId = useRef(0);
  const requestController = useRef<AbortController | null>(null);
  const briefController = useRef<AbortController | null>(null);
  const pollController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/model-info", { signal: controller.signal });
        const body: unknown = await response.json();
        if (!response.ok || !isRecord(body) || !isText(body.model) || !isText(body.endpoint)
          || !["openrouter", "openai", "anthropic", "opencode-go"].includes(body.provider as string)) throw new Error("Invalid model configuration");
        const endpoint = new URL(body.endpoint);
        if (!["https:", "http:"].includes(endpoint.protocol)) throw new Error("Invalid model endpoint");
        if (!controller.signal.aborted) setModelInfo({ provider: body.provider as string, model: body.model, endpoint: endpoint.origin });
      } catch {
        if (!controller.signal.aborted) setModelInfoError(true);
      }
    })();
    return () => controller.abort();
  }, []);

  function changeLocalJobs(change: (entries: LocalJob[]) => LocalJob[]) {
    try {
      const current = readLocalJobs(window.localStorage);
      const entries = writeLocalJobs(window.localStorage, change(current.entries));
      setLocalData({ entries, error: current.error });
    } catch {
      setLocalData((current) => ({
        entries: current.entries.filter((entry) => Date.parse(entry.expiresAt) > Date.now()),
        error: "Local History/Saved persistence failed. The change was not saved; browser storage may be unavailable or full. The main workflow still works in this tab.",
      }));
    }
  }

  useEffect(() => {
    const refresh = () => setLocalData(readBrowserJobs());
    const deadlines = localData.entries.map((entry) => Date.parse(entry.expiresAt));
    const timer = deadlines.length ? window.setTimeout(refresh, Math.max(0, Math.min(...deadlines) - Date.now())) : undefined;
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [localData.entries]);

  useEffect(() => {
    if (!session) return;
    let timer: number;
    const expire = () => {
      const remaining = Date.parse(session.expiresAt) - Date.now();
      if (remaining > 0) {
        window.clearTimeout(timer);
        timer = window.setTimeout(expire, remaining);
        return;
      }
      startNewRequest();
      setRequest("");
      setLocalData(readBrowserJobs());
      setServiceError("This job reached its original expiry. Its request, results, and access capability are no longer available in this tab.");
    };
    timer = window.setTimeout(expire, Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    window.addEventListener("focus", expire);
    document.addEventListener("visibilitychange", expire);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", expire);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [session]);
  if (!active && (passageRef !== null || historyOpen)) {
    setPassageRef(null);
    setHistoryOpen(false);
  }

  useEffect(() => {
    if (!previousJob) return;
    let timer: number;
    const expire = () => {
      const remaining = Date.parse(previousJob.expiresAt) - Date.now();
      if (Number.isFinite(remaining) && remaining > 0) {
        window.clearTimeout(timer);
        timer = window.setTimeout(expire, remaining);
        return;
      }
      setPreviousJob(null);
      setPassageRef(null);
    };
    expire();
    window.addEventListener("focus", expire);
    document.addEventListener("visibilitychange", expire);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", expire);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [previousJob]);

  useEffect(() => {
    if (!session || !pollMode) return;
    const generation = sessionGeneration.current;
    const controller = new AbortController();
    pollController.current = controller;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const response = await fetch(`/api/jobs/${encodeURIComponent(session.jobId)}`, {
          headers: { Authorization: `Bearer ${session.capability}` },
          signal: controller.signal,
        });
        if (controller.signal.aborted || generation !== sessionGeneration.current) return;
        if (response.status === 404 || response.status === 410) {
          changeLocalJobs((entries) => entries.filter((entry) => entry.jobId !== session.jobId));
          startNewRequest();
          setRequest("");
          setServiceError(`This job is missing or expired (HTTP ${response.status}). No cached result is available.`);
          return;
        }
        if (response.status !== 200) {
          setServiceError(`Status check failed (HTTP ${response.status}). Retrying the real status check.`);
          timer = window.setTimeout(poll, 2500);
          return;
        }
        const body: unknown = await response.json();
        if (controller.signal.aborted || generation !== sessionGeneration.current) return;
        if (!isJobView(body) || body.jobId !== session.jobId) {
          setServiceError("The service returned an unsupported job response. No unchecked result is shown.");
          setPollMode(null);
          return;
        }
        let mode: "assessment" | "brief";
        try { mode = reopenedJobMode(session, body); }
        catch {
          startNewRequest();
          setRequest("");
          changeLocalJobs((entries) => entries.filter((entry) => entry.jobId !== session.jobId));
          setServiceError("The original live job or expiry could not be validated. No cached result is available.");
          return;
        }
        setJob(body);
        setRequest(body.request);
        setAttachmentIds([]);
        setServiceError(null);
        if (pollMode === "restore") setStep(mode === "brief" ? 4 : 2);
        const currentState = (pollMode === "restore" ? mode : pollMode) === "assessment" ? body.assessmentState : body.briefState;
        if (["ready", "failed", "reconciliation_required"].includes(currentState)) {
          setPollMode(null);
          return;
        }
        timer = window.setTimeout(poll, 2500);
      } catch {
        if (!controller.signal.aborted && generation === sessionGeneration.current) {
          setServiceError("The service could not be reached. Retrying the real status check.");
          timer = window.setTimeout(poll, 2500);
        }
      }
    };
    void poll();
    return () => {
      controller.abort();
      if (pollController.current === controller) pollController.current = null;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [session, pollMode]);

  const assessment = job?.assessmentState === "ready" ? job.assessment : undefined;
  const incompleteEvidenceRequests = assessment !== undefined && (assessment.missingEvidenceReview.verdict !== "supported"
    || assessment.missingEvidenceReview.claimIds.some((id) => !assessment.missingEvidenceRequests.some((item) => item.claimId === id)));
  useEffect(() => {
    const controller = new AbortController();
    setSelectionSources(null);
    if (!assessment || !active) return () => controller.abort();
    void (async () => {
      try {
        const response = await fetch("/api/sources", { signal: controller.signal });
        const body: unknown = await response.json();
        if (!response.ok || !isRecord(body) || !Array.isArray(body.sources) || !body.sources.every(isSourceCatalogEntry)) return;
        if (!controller.signal.aborted) setSelectionSources(body.sources);
      } catch {
        // Selection stays disabled without the verified original inventory.
      }
    })();
    return () => controller.abort();
  }, [assessment, active]);
  const assessmentClaims = useMemo(() => new Map((assessment?.claims ?? []).map((claim) => [claim.claimId, claim] as const)), [assessment]);
  const assessmentGoalQuotes = useMemo(() => {
    const quotes = new Map<string, string[]>();
    for (const goal of assessment?.assessmentGoals ?? []) {
      if (!assessmentClaims.has(goal.claimId)) continue;
      const existing = quotes.get(goal.claimId);
      if (existing) existing.push(goal.requestQuote);
      else quotes.set(goal.claimId, [goal.requestQuote]);
    }
    return quotes;
  }, [assessment, assessmentClaims]);
  const requestConstraintDisagreements = assessment?.requestConstraintDisagreements ?? [];
  const briefClaims = useMemo(() => new Map((job?.brief?.claims ?? []).map((claim) => [claim.claimId, claim] as const)), [job?.brief]);
  const checkedLeads = (assessment?.leads ?? []).filter((lead) => claimsFor(lead.reasonClaimIds, assessmentClaims).length > 0);
  const checkedContrasts = (assessment?.contrasts ?? []).filter((lead) => claimsFor(lead.reasonClaimIds, assessmentClaims).length > 0);
  const unrankedComparisons = useMemo(() => {
    const ranked = new Set([...(assessment?.leads ?? []), ...(assessment?.contrasts ?? [])].map((item) => item.caseId));
    const groups = new Map<string, ComparisonRow[]>();
    for (const row of assessment?.comparisons ?? []) {
      if (ranked.has(row.caseId)) continue;
      const rows = groups.get(row.caseId);
      if (rows) rows.push(row); else groups.set(row.caseId, [row]);
    }
    return [...groups];
  }, [assessment]);
  const workChoices = useMemo(() => (assessment?.cases ?? []).flatMap((caseItem) => caseItem.artifactWork.map((item) => {
    const sourceRefs = checkedArtifactRefs(caseItem.caseId, caseItem.availability, item, assessmentClaims);
    return {
      caseId: caseItem.caseId,
      availability: caseItem.availability,
      item,
      sourceRefs,
      selectionRefs: (selectionSources ?? []).filter((source) => source.caseId === caseItem.caseId
        && source.artifactId === item.artifactId && source.availability === "available"
        && sourceRefs.some((ref) => ref.versionId === source.versionId)).flatMap((source) => source.passages),
      key: `${caseItem.caseId}\u0000${item.artifactId}`,
    };
  })), [assessment, assessmentClaims, selectionSources]);
  const selectableWorkChoices = useMemo(() => workChoices.filter(({ caseId, availability, item, selectionRefs }) =>
    item.disposition !== null && item.availability !== "unavailable" && (availability === "available" || availability === "partial")
    && assessment?.artifactReviews.some((review) => review.caseId === caseId && review.artifactId === item.artifactId && review.role === "starting_point" && review.verdict === "supported" && review.decision.disposition === item.disposition)
    && claimsFor(item.claimIds, assessmentClaims).length > 0 && selectionRefs.length > 0), [workChoices, assessmentClaims, assessment]);
  const startingPoint = selectableWorkChoices.find(({ caseId, item }) => caseId === checkedLeads[0]?.caseId
    && checkedLeads[0].usefulArtifactIds.includes(item.artifactId));
  // The brief starts from the answer's starting point and the passages the answer cites; changing it is optional.
  const draftFor = ({ key, selectionRefs, sourceRefs }: { key: string; selectionRefs: SourceRef[]; sourceRefs: SourceRef[] }): WorkDraft => {
    const saved = workDrafts[key];
    if (saved) return saved;
    const versionId = selectionRefs[0]?.versionId ?? "";
    if (key !== startingPoint?.key) return { selected: false, versionId, passageIds: [] };
    const cited = new Set(sourceRefs.filter((ref) => ref.versionId === versionId).map((ref) => ref.passageId));
    return { selected: true, versionId, passageIds: selectionRefs.filter((ref) => ref.versionId === versionId && cited.has(ref.passageId)).map((ref) => ref.passageId) };
  };
  const selectedCount = workChoices.filter((choice) => draftFor(choice).selected).length;
  const selections: Selection[] = workChoices.flatMap((choice) => {
    const { caseId, item, selectionRefs } = choice;
    const draft = draftFor(choice);
    if (!draft.selected) return [];
    const passages = Array.from(new Set(selectionRefs
      .filter((ref) => ref.versionId === draft.versionId && draft.passageIds.includes(ref.passageId))
      .map((ref) => ref.passageId)));
    return [{ caseId, artifactId: item.artifactId, versionId: draft.versionId, passageIds: passages }];
  });
  const selectionsValid = selectedCount > 0 && selections.length === selectedCount && selections.every((selection) => selection.passageIds.length > 0);

  async function createAssessment(requestText: string, clarification = false) {
    const attached = attachmentIds;
    let trimmed: string;
    try {
      trimmed = refinedRequest(requestText.trim() || (attached.length ? "Use the attached files as the new client's request." : ""));
    } catch (error) {
      setServiceError((error as Error).message);
      return;
    }
    if (!trimmed || submittingRequest || !modelInfo) return;
    if (clarification && job?.assessment && job.assessmentState === "ready" && Date.parse(job.expiresAt) > Date.now()) {
      setPreviousJob({ request: job.request, expiresAt: job.expiresAt, assessment: job.assessment });
    } else if (!clarification) {
      setPreviousJob(null);
      setRequestMessages([{ id: "initial", text: trimmed }]);
    }
    sessionGeneration.current += 1;
    pollController.current?.abort();
    briefController.current?.abort();
    setWorkDrafts({});
    setBriefError(null);
    setPassageRef(null);
    setSubmittingBrief(false);
    setJob(null);
    setSession(null);
    setPollMode(null);
    setStep(2);
    setRequest(trimmed);
    setQuestionAnswers("");
    setServiceError(null);
    const submissionId = ++requestSubmissionId.current;
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setSubmittingRequest(true);
    setServiceError(null);
    try {
      const body: CreateJobRequest = { request: trimmed, ...(attached.length ? { attachmentIds: attached } : {}) };
      const response = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(attached.length && uploads.token ? { Authorization: `Bearer ${uploads.token}` } : {}) },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (submissionId !== requestSubmissionId.current || controller.signal.aborted) return;
      if (response.status !== 202) {
        const message = await admissionFailure(response, "Request");
        if (submissionId === requestSubmissionId.current && !controller.signal.aborted) requestFailed(message, clarification);
        return;
      }
      const result: unknown = await response.json();
      if (submissionId !== requestSubmissionId.current || controller.signal.aborted) return;
      if (!isCreateJobResponse(result)) {
        setServiceError("The service returned an unsupported job receipt. No capability was saved.");
        return;
      }
      sessionGeneration.current += 1;
      pollController.current?.abort();
      briefController.current?.abort();
      setRequest(trimmed);
      setQuestionAnswers("");
      setSubmittingBrief(false);
      setSession(result);
      changeLocalJobs((entries) => [
        { ...result, label: trimmed.slice(0, 100), saved: entries.find((entry) => entry.jobId === result.jobId)?.saved ?? false },
        ...entries.filter((entry) => entry.jobId !== result.jobId),
      ]);
      setJob(null);
      setWorkDrafts({});
    setBriefError(null);
      setPollMode("assessment");
      setStep(2);
    } catch {
      if (submissionId === requestSubmissionId.current && !controller.signal.aborted) {
        requestFailed("We couldn't reach the service. Nothing was sent, and your text is kept. Check your connection and try again.", clarification);
      }
    } finally {
      if (submissionId === requestSubmissionId.current) setSubmittingRequest(false);
      if (requestController.current === controller) requestController.current = null;
    }
  }

  function requestFailed(message: string, clarification: boolean) {
    setServiceError(message);
    if (!clarification) setStep(1);
    requestAnimationFrame(() => document.getElementById("service-error")?.focus());
  }

  function chooseExample(value: string) {
    setRequest(value);
    document.getElementById("client-request")?.focus();
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await createAssessment(request);
  }

  async function submitClarifications(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const answers = questionAnswers.trim();
    if (!answers || rechecking || !modelInfo) return;
    let updated: string;
    try {
      updated = refinedRequest(request, answers);
    } catch (error) {
      setServiceError((error as Error).message);
      return;
    }
    const message = { id: crypto.randomUUID(), text: answers };
    setRequestMessages((messages) => [...(messages.length ? messages : [{ id: "initial", text: request }]), message]);
    await createAssessment(updated, true);
  }

  function startNewRequest() {
    sessionGeneration.current += 1;
    requestSubmissionId.current += 1;
    requestController.current?.abort();
    briefController.current?.abort();
    pollController.current?.abort();
    requestController.current = null;
    briefController.current = null;
    pollController.current = null;
    setStep(1);
    setRequest("");
    setAttachmentIds([]);
    setSession(null);
    setJob(null);
    setPreviousJob(null);
    setPassageRef(null);
    setPollMode(null);
    setWorkDrafts({});
    setBriefError(null);
    setQuestionAnswers("");
    setRequestMessages([]);
    setSubmittingRequest(false);
    setSubmittingBrief(false);
    setServiceError(null);
  }

  function reopen(entry: LocalJob) {
    startNewRequest();
    setRequest("");
    if (Date.parse(entry.expiresAt) <= Date.now()) {
      setLocalData(readBrowserJobs());
      setServiceError("This bookmark has expired. Saved never extends the original job access.");
      return;
    }
    setSession({ jobId: entry.jobId, capability: entry.capability, expiresAt: entry.expiresAt });
    setPollMode("restore");
    setStep(2);
  }

  function toggleSaved() {
    if (!session || !job || (!job.assessment && !job.brief)) return;
    const saved = localData.entries.find((entry) => entry.jobId === session.jobId)?.saved ?? false;
    changeLocalJobs((entries) => [
      { ...session, label: job.request.slice(0, 100), saved: !saved },
      ...entries.filter((entry) => entry.jobId !== session.jobId),
    ]);
  }

  function showBriefError(message: string) {
    setBriefError(message);
  }

  async function submitBrief() {
    if (!session || !selectionsValid || submittingBrief) return;
    const generation = sessionGeneration.current;
    briefController.current?.abort();
    const controller = new AbortController();
    briefController.current = controller;
    setSubmittingBrief(true);
    setBriefError(null);
    try {
      const body: StartBriefRequest = { selections };
      const response = await fetch(`/api/jobs/${encodeURIComponent(session.jobId)}/brief`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.capability}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (generation !== sessionGeneration.current || controller.signal.aborted) return;
      if (response.status !== 202) {
        const message = await briefFailure(response);
        if (generation === sessionGeneration.current && !controller.signal.aborted) showBriefError(message);
        return;
      }
      const receipt: unknown = await response.json();
      if (generation !== sessionGeneration.current || controller.signal.aborted) return;
      if (!isStartBriefResponse(receipt) || receipt.jobId !== session.jobId) {
        showBriefError("The service sent back a reply we couldn't read, so no brief is shown. Try again.");
        return;
      }
      setJob((current) => current ? { ...current, brief: undefined, briefState: receipt.briefState } : current);
      setPollMode("brief");
      setStep(4);
    } catch {
      if (generation === sessionGeneration.current && !controller.signal.aborted) {
        showBriefError("We couldn't reach the service. The brief wasn't started. Check your connection and try again.");
      }
    } finally {
      if (generation === sessionGeneration.current && briefController.current === controller) setSubmittingBrief(false);
      if (briefController.current === controller) briefController.current = null;
    }
  }

  function updateDraft(key: string, next: WorkDraft) {
    setBriefError(null);
    setWorkDrafts((current) => ({ ...current, [key]: next }));
  }

  const assessmentState = job?.assessmentState ?? "not_started";
  const briefState = job?.briefState ?? "not_started";
  const assessmentAvailable = assessmentState === "ready" && !!assessment;
  const rechecking = submittingRequest || pollMode === "assessment" || pollMode === "restore";
  const nonSelectableWorkChoices = useMemo(() => {
    const eligibleKeys = new Set(selectableWorkChoices.map((w) => w.key));
    return workChoices.filter((w) => !eligibleKeys.has(w.key));
  }, [workChoices, selectableWorkChoices]);
  const conclusion = assessment && visibleConclusion(assessment, assessmentClaims);
  const hasReviewDetails = Boolean(assessment && (assessment.withheldClaimCount || assessment.missingEvidenceRequests.length
    || incompleteEvidenceRequests || checkedLeads.length || checkedContrasts.length || unrankedComparisons.length));
  const caseTitles = new Map((selectionSources ?? []).map((source) => [source.caseId, source.caseTitle]));
  const usefulClaims = (assessment?.claims ?? []).filter((claim) => !isRoutineClaim(claim));
  const briefSummary = selections.length === 0 ? "No passages chosen yet" : selections.map((selection) => {
    const source = sourceFor(selection, selectionSources ?? []);
    const numbers = selection.passageIds.map((id) => (source?.passages.findIndex((passage) => passage.passageId === id) ?? -1) + 1).filter((n) => n > 0).sort((a, b) => a - b);
    const list = numbers.length > 1 ? `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}` : `${numbers[0] ?? selection.passageIds.length}`;
    return `${source?.title ?? label(selection.artifactId)} · passage${numbers.length === 1 ? "" : "s"} ${list}`;
  }).join("; ");
  const evidenceGaps: EvidenceGap[] = (assessment?.cases ?? []).flatMap((item) => {
    const where = caseTitles.get(item.caseId) ?? lookup.caseTitle(item.caseId);
    const missing = item.artifactWork.filter((work) => work.availability === "unavailable")
      .map((work) => ({ name: lookup.artifactTitle({ caseId: item.caseId, artifactId: work.artifactId }), where, reason: work.exclusionReasons[0] ?? "not retained" }));
    if (missing.length) return missing;
    return item.availability === "available" ? [] : [{ name: `${where} files`, where, reason: item.availability === "partial" ? "some couldn’t be read" : "couldn’t be read" }];
  }).concat((assessment?.missingEvidenceRequests ?? []).flatMap((item) => claimsFor([item.claimId], assessmentClaims).map((claim) => ({
    name: lookup.artifactTitle(item), where: caseTitles.get(item.caseId) ?? lookup.caseTitle(item.caseId), reason: claim.text }))));
  function refineRequest() {
    const thread = document.querySelector<HTMLDetailsElement>("details.request-thread");
    if (thread) thread.open = true;
    requestAnimationFrame(() => { const box = document.getElementById("follow-up-message"); box?.scrollIntoView({ block: "center" }); box?.focus(); });
  }

  return (
    <EvidenceWorkspace sourceRef={passageRef} onInspect={setPassageRef}><RequestText.Provider value={job?.request ?? request}>
      <section className="workflow" aria-labelledby="workflow-title">
        <div className="intro-toolbar">
          <div className="intro">
            <h1 id="workflow-title">{step > 1 ? "Answer for your request" : "Ask about past work"}</h1>
            {step === 1 && <p>Describe a client request to find relevant examples and see what you can reuse or still need to verify.</p>}
          </div>
          <div className="workflow-actions">
            <WorkflowDrawer open={historyOpen && active} onOpenChange={setHistoryOpen}
              trigger={<Button className="secondary-button" type="button">History &amp; Saved <Badge>{`${localData.entries.length}`}</Badge></Button>}
              title="History and Saved" description="Saved on this device only. Items disappear after 7 days. Opening one shows its latest result without running it again.">
              <div className="local-library">
          <div className="local-library-header">
            <div className="action-row" role="group" aria-label="Local job lists">
              <button className="secondary-button" type="button" aria-pressed={library === "History"} onClick={() => setLibrary("History")}>History</button>
              <button className="secondary-button" type="button" aria-pressed={library === "Saved"} onClick={() => setLibrary("Saved")}>Saved</button>
              <button className="text-button" type="button" onClick={() => changeLocalJobs((entries) => library === "History" ? [] : entries.map((entry) => ({ ...entry, saved: false })))}>Clear {library === "History" ? "History and Saved" : "Saved"}</button>
            </div>
          </div>
          {localData.error && <p role="alert" className="notice notice-error">{localData.error}</p>}
          <ul className="local-job-list" aria-label={library}>
            {localData.entries.filter((entry) => library === "History" || entry.saved).map((entry) => (
              <li key={entry.jobId} className="local-job-row">
                <div className="avatar-title-row">
                  <AvatarCircle name={entry.label} />
                  <div className="local-job-meta">
                    <p className="local-job-label">{entry.label} {entry.saved && <Badge tone="useful">Saved</Badge>}</p>
                    <p className="field-hint">Expires <time dateTime={entry.expiresAt}>{new Date(entry.expiresAt).toLocaleString()}</time></p>
                  </div>
                </div>
                <div className="action-row">
                  <button className="secondary-button" type="button" onClick={() => { setHistoryOpen(false); reopen(entry); }} aria-label={`Reopen ${entry.label}`}>Reopen ›</button>
                  {entry.saved && <button className="text-button" type="button" onClick={() => changeLocalJobs((entries) => entries.map((item) => item.jobId === entry.jobId ? { ...item, saved: false } : item))} aria-label={`Unsave ${entry.label}`}>Unsave</button>}
                  <button className="text-button" type="button" onClick={() => changeLocalJobs((entries) => entries.filter((item) => item.jobId !== entry.jobId))} aria-label={`Remove ${entry.label}`}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
          {!localData.entries.some((entry) => library === "History" || entry.saved) && <p className="empty-state">No local {library.toLowerCase()} entries.</p>}
              </div>
            </WorkflowDrawer>
            {(session || previousJob || step > 1) && <Button className="secondary-button new-request-button" type="button" onClick={startNewRequest}>New request</Button>}
          </div>
        </div>
        {step > 1 && <nav className="step-nav" aria-label="Workflow steps">
          <ol>{stepNames.map((name, index) => (
            <li key={name} className={stepIndex(step) === index ? "step-current" : stepIndex(step) > index ? "step-complete" : ""} aria-current={stepIndex(step) === index ? "step" : undefined}>
              <span className="step-number">{index + 1}</span><span>{name}</span>
            </li>
          ))}</ol>
        </nav>}

        {serviceError && <p role="alert" id="service-error" tabIndex={-1} className="notice notice-error">{serviceError}{serviceError === "Asking is turned off right now, so nothing was sent. Your text is still here." && <> Meanwhile, you can <a href="/?sources">browse case files</a> or <a href="/?knowledge">read decisions and lessons</a>.</>}</p>}
        {step > 1 && request.trim() && <details className="submitted-request request-thread" open={!assessmentAvailable}>
          <summary>Request and follow-ups{attachedFiles(job?.request ?? request).length > 0 && <span className="summary-files"> · {attachedFiles(job?.request ?? request).map((file) => file.name).join(", ")}</span>}</summary>
          <div className="submitted-request-top">
            <div>
              <h2 id="conversation-title">Your conversation</h2>
              <p className="field-hint">Follow-ups refine this request. Only the latest checked findings can be selected.</p>
            </div>
            {session && job && (assessmentAvailable || (job.briefState === "ready" && job.brief)) && (
              <button className="secondary-button" type="button" aria-pressed={localData.entries.some((entry) => entry.jobId === session.jobId && entry.saved)} onClick={toggleSaved}>
                {localData.entries.some((entry) => entry.jobId === session.jobId && entry.saved) ? "Unsave checked job" : "Save checked job"}
              </button>
            )}
          </div>
          <ol className="request-messages" aria-label="Request messages">
            {(requestMessages.length ? requestMessages : [{ id: "initial", text: requestWithoutFiles(request) }]).map((message, index) => <li className="request-message" key={message.id}>
              <span className="eyebrow">{index === 0 ? "You · initial request" : `You · follow-up ${index}`}</span>
              <p>{message.text}</p>
              {index === 0 && <RequestFiles request={job?.request ?? request} />}
            </li>)}
          </ol>
          {requestMessages.length > 1 && <p className="thread-recheck-note" role="status">Earlier findings are superseded. Previous selections and brief were cleared.</p>}
          {step === 2 && <div className="thread-response" aria-labelledby="follow-up-title">
            <p className="eyebrow">Memory Bank · evidence-backed review</p>
            <h3 id="follow-up-title">{rechecking ? "Checking your request against past work" : assessmentAvailable ? "Checked findings are ready below" : "No current checked findings"}</h3>
            {assessmentAvailable && <ClaimGroup title="Before you reuse this work" ids={assessment.clarifyingClaimIds} claims={assessmentClaims} inspect={setPassageRef} />}
            <form className="request-form follow-up-form" onSubmit={submitClarifications}>
              <label htmlFor="follow-up-message">Follow-up or updated requirements</label>
              <textarea id="follow-up-message" value={questionAnswers} onChange={(event) => setQuestionAnswers(event.currentTarget.value)} rows={3} maxLength={4000} required disabled={rechecking} aria-describedby="follow-up-hint" placeholder="Answer a question, add a constraint, or correct the scope…" />
              <p id="follow-up-hint" className="field-hint">Sends the full request and attached text through a fresh evidence check. Earlier results, selections, and brief are superseded. No work is executed.</p>
              <div className="action-row">
                <Button className="primary-button" type="submit" disabled={rechecking || !questionAnswers.trim() || !modelInfo}>{rechecking ? "Checking evidence…" : "Send follow-up"}</Button>
              </div>
            </form>
          </div>}
          {step > 2 && <Button className="secondary-button" type="button" onClick={() => setStep(2)}>Continue conversation</Button>}
          {job && <p className="field-hint job-expiry-line">Expires <time dateTime={job.expiresAt}>{new Date(job.expiresAt).toLocaleString()}</time> (7-day job window · downloaded packs stay on your device).</p>}
          {job && <JobTimings job={job} />}
        </details>}

        {step === 1 && active && (
          <div className="step-one-grid">
            <section className="screen request-composer" aria-labelledby="request-title">
              <form onSubmit={submitRequest} className="request-form">
                <Field.Root name="request">
                  <Field.Label htmlFor="client-request" id="request-title">Client request</Field.Label>
                  <Field.Description id="request-hint" className="field-hint">What do you need to deliver? Include any constraints. Leave out sensitive personal data.</Field.Description>
                  <Field.Control render={<textarea id="client-request" aria-describedby="request-hint request-privacy-summary" rows={5} maxLength={6000} required={!attachmentIds.length} placeholder={attachmentIds.length ? "Say what you need, e.g. “Use the attached file as the client’s request.”" : "Describe your request or pick an example…"} />} value={request} onValueChange={setRequest} />
                  <span className="request-character-count">{request.length.toLocaleString()} / 6,000</span>
                </Field.Root>
                <RequestAttachments selected={attachmentIds} onChange={setAttachmentIds} />
                <p id="request-privacy-summary" className="field-hint">Your request goes to an AI model to find matching past work. Memory Bank deletes it after 7 days.</p>
                <Popover.Root>
                  <Popover.Trigger render={<Button className="privacy-trigger" type="button" />}>How your data is used <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></Popover.Trigger>
                  <Popover.Portal><Popover.Positioner side="bottom" align="start" sideOffset={8} className="privacy-positioner"><Popover.Popup className="privacy-popover">
                    <div className="workflow-drawer-header"><Popover.Title>Data processing &amp; retention</Popover.Title><Popover.Close className="icon-button" aria-label="Close data policy">Close</Popover.Close></div>
                    <p id="request-processing" className="field-hint">
                      {modelInfo ? <>Requests, fictional evidence, and generated drafts/reviews are sent to <a href={modelInfo.endpoint}>{modelInfo.endpoint}</a> using the {modelInfo.provider} API and model <code>{modelInfo.model}</code>.{" "}
                        {modelInfo.endpoint === "https://openrouter.ai" ? <><a href="https://openrouter.ai/privacy">OpenRouter</a> routes requests to <a href="https://developers.openai.com/api/docs/guides/your-data">OpenAI</a>.{" "}</>
                          : modelInfo.endpoint === "https://api.openai.com" ? <><a href="https://developers.openai.com/api/docs/guides/your-data">OpenAI data policy</a>.{" "}</>
                          : modelInfo.endpoint === "https://api.anthropic.com" ? <><a href="https://privacy.anthropic.com/">Anthropic privacy policy</a>.{" "}</>
                          : modelInfo.provider === "opencode-go" && modelInfo.endpoint === "https://opencode.ai" ? <><a href="https://opencode.ai/docs/go/#privacy">OpenCode Go model-specific data policies</a>.{" "}</>
                          : <>Ask the operator about this custom endpoint's upstream processors and retention policy.{" "}</>}
                      </> : modelInfoError ? <>Model processing configuration is unavailable. Reload before submitting.{" "}</> : <>Loading model processing configuration.{" "}</>}
                      The deployed app uses <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a> for processing/storage and <a href="https://neon.com/privacy-policy">Neon</a> for job storage; development uses local platform/database equivalents.
                    </p>
                    <p id="request-retention" className="field-hint">Application request/results and job access expire seven days after creation; minimal billing and replay-prevention records remain. Provider/platform copies follow the linked policies, not this seven-day expiry; backup retention is separate. Downloaded packs remain on your device.</p>
                  </Popover.Popup></Popover.Positioner></Popover.Portal>
                </Popover.Root>
                {modelInfoError && <p className="notice notice-error" role="alert">Model processing configuration is unavailable. Reload before submitting.</p>}
                <div className="form-submit-row">
                  <Button className="primary-button" type="submit" disabled={submittingRequest || (!request.trim() && !attachmentIds.length) || attachmentIds.some((id) => !uploads.sources.some((source) => source.id === id && source.hasText)) || !modelInfo}>{submittingRequest ? "Sending request…" : "Find past examples"}</Button>
                </div>
              </form>
            </section>
            <section className="screen request-suggestions" aria-labelledby="suggestions-title">
              <div className="suggestions-header">
                <h2 id="suggestions-title">Try an example</h2>
                <p className="field-hint">Fills the form with a fictional request. You can edit it before sending.</p>
              </div>
              <SuggestionList suggestions={[featuredRequest]} onChoose={chooseExample} />
              <details className="more-examples">
                <summary>More examples ({suggestedRequests.length})</summary>
                <SuggestionList suggestions={suggestedRequests} onChoose={chooseExample} />
              </details>
              <div className="suggestions-footnote">Just looking? <a href="/?sources">Browse case files</a> or <a href="/?knowledge">read decisions and lessons</a>.</div>
            </section>
          </div>
        )}

        {assessmentAvailable && step >= 2 && requestConstraintDisagreements.length > 0 && <section className="content-section" aria-labelledby="constraint-disagreements-title">
          <div className="notice notice-warning">
            <h3 id="constraint-disagreements-title">Request constraints not agreed</h3>
            <p>Each disputed category is Unknown. Comparisons and work that depend on it are withheld. Unknown is not evidence that permission exists or that access is approved.</p>
            <ul>{requestConstraintDisagreements.map(({ dimension, draftQuotes, reviewQuotes }) => <li key={dimension}>
              <strong>{label(dimension)} — Unknown</strong>
              <h4>Draft request quotations</h4>
              {draftQuotes.length > 0 ? <ul>{draftQuotes.map((quote) => <li key={quote}><q>{quote}</q></li>)}</ul> : <p className="field-hint">No request quotation was assigned.</p>}
              <h4>Independent-review request quotations</h4>
              {reviewQuotes.length > 0 ? <ul>{reviewQuotes.map((quote) => <li key={quote}><q>{quote}</q></li>)}</ul> : <p className="field-hint">No request quotation was assigned.</p>}
            </li>)}</ul>
          </div>
        </section>}
        {step === 2 && (
          <section className="screen" aria-labelledby="examples-title">
            <h2 id="examples-title" className="sr-heading">Checked answer</h2>
            <div className="assessment-layout">
            <section className="current-assessment" aria-labelledby="current-assessment-title">
            <h3 id="current-assessment-title" className="sr-heading">Current assessment</h3>
            {(session || submittingRequest) && (assessmentState === "queued" || assessmentState === "running" || assessmentState === "not_started") && (
              <div className="status-panel" role="status" aria-live="polite">
                <span className="status-indicator" aria-hidden="true" />
                <div><strong>{submittingRequest ? "Submitting request for admission" : !job ? "Retrieving job status" : assessmentState === "queued" ? "Waiting in the service queue" : assessmentState === "not_started" ? "Assessment is not started" : label(job.stage)}</strong><p>Results appear after reference checks and independent support review complete.</p><AssessmentProgress stage={job?.stage} /></div>
              </div>
            )}
            {assessmentState === "failed" && <div className="notice notice-error" role="alert"><strong>Assessment failed.</strong> {job?.error?.message ?? "No checked past-example result is available."}<FailureDiagnostics details={job?.error?.details} /></div>}
            {assessmentState === "reconciliation_required" && <div className="notice notice-warning" role="alert"><strong>Something went wrong.</strong> {job?.error?.message ?? "We can’t tell whether your request ran. Ask your Memory Bank admin to check it before you try again."}</div>}
            {assessmentState === "ready" && !assessment && <div className="notice notice-error" role="alert">The service did not return a supported checked assessment. No result is shown.</div>}
            {!session && !submittingRequest && <p className="notice notice-warning" role="status">No current checked answer is available. No selections or dependent brief remain.{previousJob ? " Previous content is historical only." : ""}</p>}
            {assessmentAvailable && conclusion && <>
              <CheckedAnswer assessment={assessment} conclusion={conclusion} leads={checkedLeads}
                startingPoint={startingPoint}
                claims={assessmentClaims} sources={selectionSources ?? []} caseTitles={caseTitles} inspect={setPassageRef}
                gaps={evidenceGaps} onRefine={refineRequest} expiresAt={job?.expiresAt}
                brief={selectableWorkChoices.length ? {
                  make: () => void submitBrief(), busy: submittingBrief, ready: selectionsValid && Boolean(session), error: step === 2 ? briefError : null,
                  summary: briefSummary,
                  change: () => { setBriefError(null); setStep(3); requestAnimationFrame(() => document.getElementById("work-title")?.focus()); },
                } : undefined}
                detailTabs={[
                  ...(hasReviewDetails ? [{ value: "overview", count: checkedLeads.slice(0, 3).length + checkedContrasts.length + unrankedComparisons.length, label: "Comparisons", hint: "Source files and contrasts", panel: <>
                <WithheldNote count={assessment.withheldClaimCount} />

                {(assessment.missingEvidenceRequests.length > 0 || incompleteEvidenceRequests) && <section className="content-section" aria-labelledby="missing-evidence-title">
                  <div className="section-heading"><div><p className="eyebrow">Evidence required</p><h3 id="missing-evidence-title">Missing evidence to request</h3></div></div>
                  <p className="field-hint">These requests do not offer implementation work.</p>
                  {incompleteEvidenceRequests && <p className="field-hint" role="status">The complete missing-evidence answer could not be established.</p>}
                  <div className="card-grid">{assessment.missingEvidenceRequests.map((item) =>
                    <ClaimCard key={item.claimId} claim={assessmentClaims.get(item.claimId)!} inspect={setPassageRef} />,
                  )}</div>
                </section>}
                {checkedLeads.length > 0 && <details className="section-disclosure content-section">
                  <summary>Source files and comparisons</summary>
                  <div className="disclosure-body">{checkedLeads.slice(0, 3).map((lead) => <div className="lead-bundle" key={lead.caseId}>
                    <h4>{caseTitles.get(lead.caseId) ?? lead.caseId}</h4>
                    <ComparisonTable rows={assessment.comparisons.filter((row) => row.caseId === lead.caseId)} claims={assessmentClaims} inspect={setPassageRef} />
                    <section className="checked-source-cards" aria-label={`Checked source artifacts for ${lookup.caseTitle(lead.caseId)}`}>
                      <h4>Checked source artifacts</h4>
                      <div className="card-grid">{workChoices.filter((work) => work.caseId === lead.caseId && lead.usefulArtifactIds.includes(work.item.artifactId) && work.sourceRefs.length > 0).map(({ caseId, item, sourceRefs, key }) => <article className="checked-source-card" key={key}>
                        <div className="card-heading">
                          <div className="avatar-title-row"><AvatarCircle name={item.artifactId} /><h4 title={item.artifactId}>{lookup.artifactTitle({ caseId, artifactId: item.artifactId })}</h4></div>
                          <div className="badge-row">
                            <Badge tone="fictional">Fictional source</Badge>
                            {item.disposition && <Badge tone={item.disposition}>{label(item.disposition)}</Badge>}
                          </div>
                        </div>
                        <ClaimGroup title="Checked reuse recommendation" ids={item.dispositionClaimId ? [item.dispositionClaimId] : []} claims={assessmentClaims} inspect={setPassageRef} />
                        <ClaimGroup title="Blockers" ids={item.blockerClaimIds} claims={assessmentClaims} inspect={setPassageRef} />
                        <ClaimGroup title="Required verification" ids={item.verificationClaimIds} claims={assessmentClaims} inspect={setPassageRef} />
                        <SourceLinks refs={sourceRefs} inspect={setPassageRef} previews />
                      </article>)}</div>
                      {!workChoices.some((work) => work.caseId === lead.caseId && lead.usefulArtifactIds.includes(work.item.artifactId) && work.sourceRefs.length > 0) && <p className="empty-state">No eligible checked source artifacts for this lead.</p>}
                    </section>
                  </div>)}</div>
                </details>}
                {checkedContrasts.length > 0 && <details className="section-disclosure content-section">
                  <summary><span id="contrast-title">Contrasts — comparisons, not recommendations</span><Badge>{`${checkedContrasts.length}`}</Badge></summary>
                  <div className="disclosure-body">
                    {checkedContrasts.map((lead) => <div key={lead.caseId}>
                      <LeadCard lead={lead} contrast claims={assessmentClaims} inspect={setPassageRef} />
                      <ComparisonTable rows={assessment.comparisons.filter((row) => row.caseId === lead.caseId)} claims={assessmentClaims} inspect={setPassageRef} />
                    </div>)}
                  </div>
                </details>}
                {unrankedComparisons.length > 0 && <details className="section-disclosure content-section">
                  <summary><span>Applicability not established</span><Badge>{`${unrankedComparisons.length}`}</Badge></summary>
                  <div className="disclosure-body">
                    <p className="field-hint">Checked conflicts or unknowns explaining why a case is not a recommended starting lead.</p>
                    {unrankedComparisons.map(([caseId, rows]) => <div key={caseId}><h4 title={caseId}>{lookup.caseTitle(caseId)}</h4><ComparisonTable rows={rows} claims={assessmentClaims} inspect={setPassageRef} /></div>)}
                  </div>
                </details>}
                </> }] : []),
                  { value: "claims", count: usefulClaims.length, label: "Supporting claims", hint: "Facts and interpretations", panel: <>
                  <p className="field-hint">Claims that support or limit the answer. {assessment.claims.length - usefulClaims.length} routine notes are listed under Cases checked.</p>
                  {usefulClaims.length === 0 ? <p className="empty-state">No supporting claims were returned.</p> : (["source_fact", "interpretation", "recommendation"] as const).map((kind) => {
                    const group = usefulClaims.filter((claim) => claim.kind === kind);
                    return group.length > 0 && <section className="claim-group claim-kind-group" key={kind}><h4>{label(kind)}s ({group.length})</h4>
                      <div className="claim-list">{group.map((claim) => <ClaimCard key={claim.claimId} claim={{ ...claim, text: plainClaimText(claim) }} inspect={setPassageRef} sources={selectionSources ?? []} assessmentGoalQuotes={assessmentGoalQuotes.get(claim.claimId)} />)}</div></section>;
                  })}
                </> },
                  { value: "coverage", count: assessment.cases.length, label: "Cases checked", hint: "What each past case covers", panel:
                  assessment.cases.length === 0 ? <p className="empty-state">No checked case records were returned.</p> : <CoverageTable assessment={assessment} claims={assessmentClaims} caseTitles={caseTitles} sources={selectionSources ?? []} inspect={setPassageRef} /> },
                ]} />
            </>}
            </section>
            </div>
            {previousJob && <AssessmentLineage previous={previousJob} current={assessmentAvailable ? assessment : undefined} inspect={setPassageRef} />}
          </section>
        )}

        {step === 3 && (
          <section className="screen" aria-labelledby="work-title">
            <div className="screen-heading">
              <span className="step-kicker">Optional</span>
              <h2 id="work-title" tabIndex={-1}>Change what the brief uses</h2>
              <span className="title-accent-bar" aria-hidden="true" />
              <p>The brief already uses the passages the answer cites. Change them here if you need to.</p>
            </div>
            {!assessmentAvailable && <div className="notice notice-warning" role="alert">A ready, supported assessment is required before work can be selected.</div>}
            {assessmentAvailable && workChoices.length === 0 && <div className="empty-state">No checked work artifacts are available for selection.</div>}
            {assessmentAvailable && workChoices.length > 0 && (
              <>
                {selectableWorkChoices.length > 0 && (
                  <div className="work-list">
                    {selectableWorkChoices.map(({ caseId, availability, item, selectionRefs, sourceRefs, key }) => (
                      <WorkCard key={key} caseId={caseId} availability={availability} item={item} selectionRefs={selectionRefs} review={assessment.artifactReviews.find((review) => review.caseId === caseId && review.artifactId === item.artifactId)} claims={assessmentClaims} draft={draftFor({ key, selectionRefs, sourceRefs })} onChange={(next) => updateDraft(key, next)} inspect={setPassageRef} sources={selectionSources ?? []} caseTitle={caseTitles.get(caseId)} />
                    ))}
                  </div>
                )}
                {nonSelectableWorkChoices.length > 0 && (
                  <details className="section-disclosure content-section" open={selectableWorkChoices.length === 0}>
                    <summary><span>Other files we looked at (not usable in a brief)</span><Badge>{`${nonSelectableWorkChoices.length}`}</Badge></summary>
                    <div className="disclosure-body work-list">
                      {nonSelectableWorkChoices.map(({ caseId, availability, item, selectionRefs, sourceRefs, key }) => (
                        <WorkCard key={key} caseId={caseId} availability={availability} item={item} selectionRefs={selectionRefs} review={assessment.artifactReviews.find((review) => review.caseId === caseId && review.artifactId === item.artifactId)} claims={assessmentClaims} draft={draftFor({ key, selectionRefs, sourceRefs })} onChange={(next) => updateDraft(key, next)} inspect={setPassageRef} sources={selectionSources ?? []} caseTitle={caseTitles.get(caseId)} />
                      ))}
                    </div>
                  </details>
                )}
              </>
            )}
            <div className="action-row action-row-split">
              <button className="secondary-button" type="button" onClick={() => setStep(2)}>Back to the answer</button>
              <div className="submit-with-reason">
                {!selectionsValid && assessmentAvailable && <p className="field-hint" id="brief-disabled-reason">{selectedCount === 0 ? "Choose at least one file for the brief." : "Pick at least one passage for each chosen file."}</p>}
                <button className="primary-button" type="button" onClick={() => void submitBrief()} disabled={!selectionsValid || submittingBrief || !session} aria-describedby={selectionsValid ? undefined : "brief-disabled-reason"}>{submittingBrief ? "Starting brief…" : "Make a brief to share"}</button>
              </div>
            </div>
            <BriefError message={step === 3 ? briefError : null} />
          </section>
        )}

        {step === 4 && (
          <section className="screen" aria-labelledby="brief-title">
            <div className="screen-heading">
              <h2 id="brief-title" className="visually-hidden">Checked brief</h2>
            </div>
            {(briefState === "queued" || briefState === "running" || briefState === "not_started") && (
              <div className="status-panel" role="status" aria-live="polite">
                <span className="status-indicator" aria-hidden="true" />
                <div><strong>{briefState === "queued" ? "Waiting in the brief queue" : briefState === "not_started" ? "Brief has not started" : job?.stage === "ready" ? "Retrieving brief status" : label(job?.stage ?? "running")}</strong><p>Results appear after reference checks and separate support review complete.</p></div>
              </div>
            )}
            {briefState === "ready" && !job?.brief && pollMode === "brief" && <div className="status-panel" role="status" aria-live="polite"><span className="status-indicator" aria-hidden="true" /><div><strong>Retrieving the checked brief</strong><p>The service reported readiness; the checked result is still being fetched.</p></div></div>}
            {briefState === "failed" && <div className="notice notice-error" role="alert"><strong>Brief check failed.</strong> {job?.error?.message ?? "No checked brief is available."}<FailureDiagnostics details={job?.error?.details} /></div>}
            {briefState === "reconciliation_required" && <div className="notice notice-warning" role="alert"><strong>Something went wrong.</strong> {job?.error?.message ?? "We can’t tell whether your brief was made. Ask your Memory Bank admin to check it before you try again."}</div>}
            {briefState === "ready" && !job?.brief && pollMode !== "brief" && <div className="notice notice-error" role="alert">The service did not return a supported checked brief. No result is shown.</div>}
            {briefState === "ready" && job?.brief && (
              <div className="answer-layout brief-layout"><div className="answer-main">
                <WithheldNote count={job.brief.withheldClaimCount} />
                {(() => {
                  const groups = (["reuse", "adapt", "verify"] as const).map((kind) => ({ kind, items: (job.brief?.[kind] ?? []).filter((item) => claimsFor(item.claimIds, briefClaims).length > 0) }));
                  const hints = { reuse: "Checked starting points. Not approval to go live.", adapt: "Make the changes below before you use this.", verify: "Unresolved checks. Don’t reuse as is or go live." };
                  return <>
                    {groups.reduce((total, { items }) => total + items.length, 0) > 1 && <ul className="brief-tally" aria-label="Brief outcome">{groups.map(({ kind, items }) =>
                      <li key={kind} className={`brief-tally-${kind}`} data-empty={items.length === 0 || undefined}><strong>{items.length}</strong> {label(kind)}</li>)}</ul>}
                    {groups.every(({ items }) => items.length === 0) && <p className="empty-state">No supported reuse, adapt, or verify items are available.</p>}
                    {groups.filter(({ items }) => items.length > 0).map(({ kind, items }) => <section className={`content-section brief-group brief-group-${kind}`} aria-labelledby={`brief-${kind}`} key={kind}>
                      <div className="brief-group-heading"><Badge tone={kind}>{label(kind)}</Badge><h3 id={`brief-${kind}`}>{hints[kind]}</h3></div>
                      <div className="brief-items">{items.map((item) => <BriefCard key={`${item.caseId}/${item.artifactId}/${item.versionId}`} item={item} claims={briefClaims} inspect={setPassageRef} sources={selectionSources ?? []} assessment={assessment} assessmentClaims={assessmentClaims} />)}</div>
                    </section>)}
                  </>;
                })()}
                <details className="section-disclosure content-section">
                  <summary><span id="brief-claims-title">Evidence</span><Badge>{`${job.brief.claims.length}`}</Badge></summary>
                  <div className="disclosure-body">
                    {job.brief.claims.length === 0 ? <p className="empty-state">No checked claims were returned.</p> : <div className="claim-list">{job.brief.claims.map((claim) => <ClaimCard key={claim.claimId} claim={claim} inspect={setPassageRef} />)}</div>}
                  </div>
                </details>
              </div><aside className="answer-rail" aria-label="Export">
                {session && job.stage === "ready" && <PackExport key={session.jobId} session={session} expiresAt={job.expiresAt} />}
                <div className="fictional-reminder"><Badge tone="fictional">Fictional examples only</Badge><p>Before you use this, confirm the Verify items with the client.</p></div>
              </aside></div>
            )}
            <div className="action-row"><button className="secondary-button" type="button" onClick={() => setStep(2)}>Back to the answer</button></div>
          </section>
        )}
      </section>
    </RequestText.Provider></EvidenceWorkspace>
  );
}

const shell = <AppShell
  ask={(active) => <App active={active} />}
  sources={<SourcesPage />}
  knowledge={(recordId) => <KnowledgePage key={recordId ?? "all"} recordId={recordId} />}
  sop={<SopDemo />}
/>;
createRoot(document.getElementById("root")!).render(<PrivateUploadsProvider>{shell}</PrivateUploadsProvider>);
