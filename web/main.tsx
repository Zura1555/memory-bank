import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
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
import { refinedRequest } from "../src/ui/request-thread";
import { PrivateUploadsProvider, RequestAttachments, usePrivateUploads } from "./uploads";
import { SourceLibrary } from "./source-library";
import { useSourceLookup } from "./source-lookup";
import { locationEntries } from "../src/ui/source-labels";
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
  cannot_be_established: "The checked evidence does not establish a reliable match or no-match conclusion. Incomplete or unavailable records are not proof of no match.",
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
    ADMISSION_NOT_ENABLED: "Paid admission is disabled.",
    AUTHORIZED_CREDIT_EXHAUSTED: "Authorized credit is exhausted.",
    WORKFLOW_BUSY: "The service cannot admit another workflow yet.",
    UPLOAD_NOT_FOUND: "An attached file is missing, expired, or belongs to another browser. Review the selected files.",
    UPLOAD_TEXT_NOT_READY: "An attached file has no usable extracted text yet. Review its Sources status.",
    ATTACHED_REQUEST_TOO_LARGE: "The request and complete attached text exceed 16 KiB. Remove an attachment or shorten the request; nothing was truncated.",
  };
  const code = isRecord(body) && isRecord(body.error) && typeof body.error.code === "string" ? body.error.code : "";
  return Object.hasOwn(reasons, code)
    ? `${subject} not admitted (HTTP ${response.status}). ${reasons[code]} No automatic retry was made.`
    : `The service could not accept the ${subject.toLowerCase()} (HTTP ${response.status}). No admission was confirmed.`;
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
  reconciliation_required: "Needs reconciliation",
  useful: "Useful lead",
  conditional: "Conditional lead",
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
  adapt: "Adapt",
  verify: "Verify",
  assembling: "Assembling examples",
  drafting: "Drafting results — not yet checked",
  reference_check: "Checking references",
  support_review: "Reviewing support",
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

function StringList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="detail-group">
      <h4>{title}</h4>
      <ul>{items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
    </div>
  );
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

function ClaimCard({ claim, inspect, assessmentGoalQuotes }: { claim: Claim; inspect: InspectPassage; assessmentGoalQuotes?: string[] }) {
  return (
    <article className="claim-card">
      <div className="card-heading"><Badge tone={claim.kind}>{label(claim.kind)}</Badge></div>
      {assessmentGoalQuotes?.length ? <StringList title="Checked assessment answer for" items={assessmentGoalQuotes} /> : null}
      <p>{claim.text}</p>
      {claim.requestQuotes.length > 0 && <StringList title="Client request excerpts" items={claim.requestQuotes} />}
      <SourceLinks refs={claim.sourceRefs} inspect={inspect} />
    </article>
  );
}

function ClaimGroup({ title, ids, claims, inspect }: { title: string; ids: string[]; claims: ClaimMap; inspect: InspectPassage }) {
  if (ids.length === 0) return null;
  const supported = claimsFor(ids, claims);
  return (
    <section className="claim-group">
      <h4>{title}</h4>
      {supported.length === 0
        ? <p className="muted small">No checked claim text is available for this section.</p>
        : <div className="claim-list">{supported.map((claim) => <ClaimCard key={claim.claimId} claim={claim} inspect={inspect} />)}</div>}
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

function verifySentences(text: string): string[] {
  if (!sentenceSegmenter) return [text];
  const parts = Array.from(sentenceSegmenter.segment(text), (part) => part.segment.trim()).filter((part) => part.length > 0);
  return parts.length > 1 ? parts : [text];
}

function VerifyCheck() {
  return <svg className="verify-check" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>;
}

function SourceChips({ refs, inspect }: { refs: SourceRef[]; inspect: InspectPassage }) {
  const lookup = useSourceLookup();
  if (refs.length === 0) return null;
  const uniqueRefs = Array.from(new Map(refs.map((ref) => [`${ref.versionId} ${ref.passageId}`, ref])).values());
  const versions = Array.from(new Set(uniqueRefs.map((ref) => ref.versionId)));
  return <div className="verify-sources" aria-label="Checked source records">
    <span className="verify-request-label">Evidence</span>
    {uniqueRefs.map((ref) => <button key={`${ref.versionId}-${ref.passageId}`} className="verify-chip" type="button" title={lookup.refLabel(ref)} onClick={() => inspect(ref)}>{lookup.passageLabel(ref)}</button>)}
    {versions.map((versionId) => <a key={versionId} className="verify-original" href={`/api/evidence/originals/${encodeURIComponent(versionId)}`} title={`Download ${versionId}`}>Original · {versionId}</a>)}
  </div>;
}

function VerifyItem({ claim, inspect }: { claim: Claim; inspect: InspectPassage }) {
  const requestQuotes = claim.requestQuotes.filter((quote) => !claim.text.includes(quote));
  const [lead, ...rest] = verifySentences(claim.text);
  const detail = <>
    {rest.length > 0 && <ul className="verify-sentences">{rest.map((sentence, index) => <li key={index}><VerifyCheck /><span>{sentence}</span></li>)}</ul>}
    {requestQuotes.length > 0 && <div className="verify-request">
      <span className="verify-request-label">Client request excerpt{requestQuotes.length > 1 ? "s" : ""}</span>
      {requestQuotes.map((quote) => <q className="verify-quote" key={quote}>{quote}</q>)}
    </div>}
    <SourceChips refs={claim.sourceRefs} inspect={inspect} />
  </>;
  const collapsible = rest.length > 0 || requestQuotes.length > 0 || claim.sourceRefs.length > 0;
  return <li className="verify-item">
    {!collapsible ? <p className="verify-lead"><VerifyCheck /><span>{claim.text}</span></p>
      : <details className="verify-detail">
        <summary><VerifyCheck /><span className="verify-lead-text">{lead}</span><svg className="verify-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
        <div className="verify-detail-body">{detail}</div>
      </details>}
  </li>;
}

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
    <details><summary>Previous checked assessment — read only</summary>
      <p className="field-hint">Historical only. Expires <time dateTime={previous.expiresAt}>{new Date(previous.expiresAt).toLocaleString()}</time>. Previous work and brief cannot be selected or reused here.</p>
      <div className="submitted-request"><h4>Previous request</h4><p>{previous.request}</p></div>
      <p>{assessmentConclusions[visibleConclusion(previous.assessment, previousClaims)]}</p>
      <WithheldNote count={previous.assessment.withheldClaimCount} />
      {previous.assessment.leads.filter((lead) => claimsFor(lead.reasonClaimIds, previousClaims).length > 0).map((lead) => <LeadCard key={lead.caseId} lead={lead} claims={previousClaims} inspect={inspect} />)}
      {previous.assessment.contrasts.filter((lead) => claimsFor(lead.reasonClaimIds, previousClaims).length > 0).map((lead) => <LeadCard key={lead.caseId} lead={lead} contrast claims={previousClaims} inspect={inspect} />)}
      <h4>Previous availability and outcomes</h4>
      <ul>{previous.assessment.cases.map((item) => <li key={item.caseId} title={item.caseId}>{lookup.caseTitle(item.caseId)}: {label(item.availability)} · Outcome: {label(claimsFor(item.outcomeClaimIds, previousClaims).length ? item.outcome : "unknown")}</li>)}</ul>
      <ComparisonTable rows={previous.assessment.comparisons} claims={previousClaims} inspect={inspect} />
      <ClaimGroup title="Previous checked claims" ids={previous.assessment.claims.map((claim) => claim.claimId)} claims={previousClaims} inspect={inspect} />
    </details>
  </section>;
}

function CuratedCard({ record, inspect }: { record: KnowledgeCard; inspect: InspectPassage }) {
  const lookup = useSourceLookup();
  return <article className="claim-card" id={record.recordId}>
    <div className="card-heading">
      <h3>{record.kind === "decision" ? "Decision" : "Lesson"}: {record.recordId}</h3>
      <Badge tone={record.basis}>{record.basis === "source_fact" ? "Recorded source facts" : "Curator interpretation"}</Badge>
    </div>
    <p className="record-id" title={record.caseId}>Fictional case {lookup.caseTitle(record.caseId)} · Human reviewed by {record.reviewer} on {record.reviewedAt}</p>
    {record.supersededById && <p className="notice notice-warning"><strong>Historical — superseded; not current advice.</strong>{" "}
      <a href={`?knowledge=${encodeURIComponent(record.supersededById)}`}>Inspect correction: {record.supersededById}</a></p>}
    {record.supersedesId && <p>Corrects <a href={`?knowledge=${encodeURIComponent(record.supersedesId)}`}>{record.supersedesId}</a>; the earlier record remains inspectable.</p>}
    {record.kind === "decision" ? <>
      <h4>Context</h4><p>{record.context}</p>
      <h4>Recorded choice</h4><p>{record.choice}</p>
      <h4>Recorded rationale</h4><p>{record.recordedRationale ?? "Not recorded."}</p>
      <h4>Recorded rejected alternatives</h4>
      {record.recordedRejectedAlternatives ? <ul>{record.recordedRejectedAlternatives.map((item) => <li key={item}>{item}</li>)}</ul> : <p>Not recorded.</p>}
    </> : <>
      <h4>Observation</h4><p>{record.observation}</p>
      <h4>Recommended future action — requires a checked application</h4><p>{record.recommendedFutureAction}</p>
      <h4>Outcome and limitations</h4><p>{record.outcomeLimitations}</p>
    </>}
    <h4>Applicability</h4><p>{record.applicability}</p>
    <p className="field-hint">Historical evidence is not approval for a new request. Applying this record requires a checked recommendation against relevant passages and the client's constraints.</p>
    <SourceLinks refs={record.evidence} inspect={inspect} previews />
    <a href={`?knowledge=${encodeURIComponent(record.recordId)}`}>Permanent record link</a>
  </article>;
}

function KnowledgeEntry({ record }: { record: KnowledgeCard }) {
  const [open, setOpen] = useState(false);
  const [selectedSource, setSelectedSource] = useState<SourceRef | null>(null);
  const decision = record.kind === "decision";
  const title = decision ? record.choice : record.observation;
  const summary = decision ? record.context : record.recommendedFutureAction;
  const sources = Array.from(new Map(record.evidence.map((ref) => [
    `${ref.versionId}\u0000${ref.passageId}`, ref,
  ])).values());
  const selectedSourceKey = selectedSource && `${selectedSource.versionId}\u0000${selectedSource.passageId}`;
  const sourceKey = (source: SourceRef) => `${source.versionId}\u0000${source.passageId}`;
  const reviewedDate = new Date(`${record.reviewedAt}T00:00:00`).toLocaleDateString(undefined, {
    year: "numeric", month: "short", day: "numeric",
  });
  return <article className="knowledge-entry">
    <div className="knowledge-entry-meta">
      <span className={`knowledge-kind knowledge-kind-${record.kind}`}>{decision ? "Decision" : "Lesson"}</span>
      <time dateTime={record.reviewedAt}>Reviewed {reviewedDate}</time>
      <span className="knowledge-entry-basis">{record.basis === "source_fact" ? "From the source" : "Reviewed takeaway"}</span>
    </div>
    <h3>{title}</h3>
    <p className="knowledge-entry-summary">{summary}</p>
    {record.supersededById && <div className="knowledge-update">
      <div><strong>This entry has been updated.</strong><span>Keep it for history; use the newer entry for current guidance.</span></div>
      <a href={`?knowledge=${encodeURIComponent(record.supersededById)}`}>See updated entry</a>
    </div>}
    {record.supersedesId && <p className="knowledge-revision">This entry replaces an earlier decision.</p>}
    <WorkflowDrawer open={open} onOpenChange={setOpen}
      trigger={<Button type="button" className="secondary-button knowledge-entry-trigger">Read the full entry</Button>}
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
        {record.supersededById && <p className="knowledge-update"><span>This entry has a newer version.</span>
          <a href={`?knowledge=${encodeURIComponent(record.supersededById)}`}>See updated entry</a></p>}
        {record.supersedesId && <p className="knowledge-revision">This entry replaces an earlier decision. <a href={`?knowledge=${encodeURIComponent(record.supersedesId)}`}>Read the earlier entry</a></p>}
        <section><h3>Source notes</h3><div className="knowledge-sources">{sources.map((source, index) =>
          <button className="secondary-button" key={sourceKey(source)} type="button"
            aria-label={`Read source note ${index + 1}`} aria-pressed={selectedSourceKey === sourceKey(source)}
            onClick={() => setSelectedSource(source)}>
            <span>Source note {index + 1}</span><span aria-hidden="true">Read excerpt →</span>
          </button>)}</div>
          {selectedSource && <div className="knowledge-source-excerpt">
            <h4>Source excerpt</h4>
            <EvidencePassage key={sourceKey(selectedSource)} sourceRef={selectedSource} plainLanguage />
          </div>}
        </section>
        <a href={`?knowledge=${encodeURIComponent(record.recordId)}`}>Open this entry on its own</a>
      </div>
    </WorkflowDrawer>
  </article>;
}

type CuratedKnowledgeProps = { caseId: string; inspect: InspectPassage; recordId?: never }
  | { caseId?: undefined; inspect?: never; recordId?: string };

function CuratedKnowledge({ caseId, recordId, inspect }: CuratedKnowledgeProps) {
  const [records, setRecords] = useState<KnowledgeCard[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setRecords(null);
    setError(false);
    const path = recordId ? `/api/knowledge/${encodeURIComponent(recordId)}` : `/api/knowledge${caseId ? `?caseId=${encodeURIComponent(caseId)}` : ""}`;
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
  }, [caseId, recordId]);
  if (error) return <p className="notice notice-error" role="alert">We couldn’t load these entries. Please try again.</p>;
  if (records === null) return <div className="knowledge-loading" role="status"><span className="knowledge-loading-indicator" aria-hidden="true" /><span>Gathering past decisions and lessons…</span></div>;
  if (caseId) {
    if (records.length === 0) return null;
    return <section className="content-section" aria-label="Reviewed decisions and lessons">
      <h3>Past decisions and lessons</h3>
      <div className="claim-list">{records.map((record) => <CuratedCard key={record.recordId} record={record} inspect={inspect} />)}</div>
    </section>;
  }
  if (records.length === 0) return <p className="knowledge-empty">No entries to explore yet.</p>;
  const corrections = records.filter((record) => record.supersededById || record.supersedesId);
  const groups = [
    { value: "all", label: "All entries", entries: records },
    { value: "decisions", label: "Decisions", entries: records.filter((record) => record.kind === "decision") },
    { value: "lessons", label: "Lessons", entries: records.filter((record) => record.kind === "lesson") },
    { value: "corrections", label: "Corrections", entries: corrections },
  ];
  return <section className="knowledge-library" aria-label="Reviewed decisions and lessons">
    <div className="knowledge-library-heading"><div><h2>Past decisions and lessons</h2>
      <p>What happened, what changed, and what to keep in mind next time.</p></div>
      <span>{records.length} {records.length === 1 ? "entry" : "entries"}</span>
    </div>
    <Tabs.Root defaultValue="all" className="knowledge-tabs-root">
      <Tabs.List className="workflow-tabs knowledge-tabs" aria-label="Filter past experience">
        {groups.map((group) => <Tabs.Tab value={group.value} key={group.value}>
          {group.label}<span className="knowledge-tab-count">{group.entries.length}</span>
        </Tabs.Tab>)}
      </Tabs.List>
      {groups.map((group) => <Tabs.Panel value={group.value} key={group.value} className="knowledge-tab-panel">
        {group.entries.length === 0 ? <p className="knowledge-empty">Nothing in this group yet.</p> :
          <div className="knowledge-entry-list">{group.entries.map((record) =>
            <KnowledgeEntry key={record.recordId} record={record} />)}</div>}
      </Tabs.Panel>)}
    </Tabs.Root>
  </section>;
}

function KnowledgePage({ recordId }: { recordId?: string }) {
  return <section className="workflow knowledge-page" aria-labelledby="knowledge-title">
    <div className="intro"><p className="eyebrow">Past experience</p><h1 id="knowledge-title">Knowledge from past work</h1>
      <span className="title-accent-bar" aria-hidden="true" />
      <p>Reviewed decisions and lessons to help teams learn from previous work.</p></div>
    {recordId && <a href="/?knowledge" className="back-link">← Back to all knowledge</a>}
    <div className="screen"><CuratedKnowledge recordId={recordId} /></div>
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
  const submitSemanticSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const searchQuery = semanticQuery.trim();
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
    <SourceLibrary sources={sources ?? []} indexStatus={indexStatus} inspect={setPassageRef} loading={sources === null && !error} error={error} />
    {sources !== null && !error && <details className="sources-search-disclosure">
      <summary>Search public corpus passages by meaning</summary>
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

function CaseCard({ item, claims, inspect }: { item: CaseAssessment; claims: ClaimMap; inspect: InspectPassage }) {
  const lookup = useSourceLookup();
  const outcomeHasSupport = claimsFor(item.outcomeClaimIds, claims).length > 0;
  return (
    <article className="case-card">
      <div className="card-heading">
        <div className="avatar-title-row">
          <AvatarCircle name={item.caseId} />
          <span className="record-id" title={item.caseId}>Case {lookup.caseTitle(item.caseId)}</span>
        </div>
        <div className="badge-row">
          <Badge tone={item.availability}>{label(item.availability === "partial" ? "partial_evidence" : item.availability)}</Badge>
          <Badge tone={outcomeHasSupport ? item.outcome : "unknown"}>{outcomeHasSupport ? label(item.outcome) : "Outcome not established"}</Badge>
        </div>
      </div>
      <ClaimGroup title="Checked case claims" ids={item.claimIds} claims={claims} inspect={inspect} />
      <ClaimGroup title="Evidence for observed outcome" ids={item.outcomeClaimIds} claims={claims} inspect={inspect} />
      <CuratedKnowledge caseId={item.caseId} inspect={inspect} />
    </article>
  );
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
}) {
  const lookup = useSourceLookup();
  const reviewRole = review?.role;
  const otherClaimIds = item.claimIds.filter((id) => id !== item.dispositionClaimId);
  const hasSupportedWorkClaim = claimsFor(item.claimIds, claims).length > 0;
  const refs = checkedArtifactRefs(caseId, availability, item, claims);
  const versions = Array.from(new Set(selectionRefs.map((ref) => ref.versionId)));
  const selectedVersion = versions.includes(draft.versionId) ? draft.versionId : (versions[0] ?? "");
  const passageRefs = Array.from(new Map(
    selectionRefs.filter((ref) => ref.versionId === selectedVersion).map((ref) => [ref.passageId, ref]),
  ).values());
  const canSelect = review?.verdict === "supported" && review.decision.disposition === item.disposition && reviewRole === "starting_point" && item.disposition !== null && item.availability !== "unavailable" && (availability === "available" || availability === "partial") && hasSupportedWorkClaim && versions.length > 0;
  const blocked = item.availability === "unavailable" || availability === "failed" || availability === "unavailable";
  const secondaryCount = otherClaimIds.length + item.blockerClaimIds.length + item.verificationClaimIds.length;
  return (
    <article className={`work-card${draft.selected ? " work-card-selected" : ""}`}>
      <div className="card-heading">
        <div className="avatar-title-row">
          <AvatarCircle name={caseId} />
          <div>
            <p className="eyebrow" title={caseId}>Case {lookup.caseTitle(caseId)}</p>
            <h3 title={item.artifactId}>{lookup.artifactTitle({ caseId, artifactId: item.artifactId })}</h3>
          </div>
        </div>
        <div className="badge-row">
          <Badge tone={item.availability}>{`Artifact: ${label(item.availability)}`}</Badge>
          {item.availability === "unavailable"
            ? <Badge tone="unavailable">Not assessed</Badge>
            : hasSupportedWorkClaim && item.disposition
              ? <Badge tone={item.disposition}>{label(item.disposition)}</Badge>
              : reviewRole === "context_only" || reviewRole === "not_relevant"
                ? <Badge tone="neutral">{reviewRole === "context_only" ? "Context only" : "Not applicable"}</Badge>
              : <Badge tone="unknown">Disposition withheld</Badge>}
        </div>
      </div>
      <ClaimGroup title="Reviewed disposition recommendation" ids={item.dispositionClaimId ? [item.dispositionClaimId] : []} claims={claims} inspect={inspect} />
      {review && review.reasons.length > 0 && <section className="inline-blocker" aria-label="Decision rejection reasons">
        <p><strong>Disposition withheld</strong> — relevance alone does not approve this proposal.</p>
        {review.reasons.map((reason, index) => <div key={index}>
          <p>{label(reason.target)}: {reason.explanation}</p>
          {reason.requestQuotes.map((quote) => <blockquote key={quote}>{quote}</blockquote>)}
          <SourceLinks refs={reason.sourceRefs} inspect={inspect} />
        </div>)}
      </section>}
      {secondaryCount > 0 && (
        <details className="claims-disclosure">
          <summary>Supporting work claims, blockers &amp; checks ({secondaryCount})</summary>
          <ClaimGroup title="Checked work claims" ids={otherClaimIds} claims={claims} inspect={inspect} />
          <ClaimGroup title="Blockers" ids={item.blockerClaimIds} claims={claims} inspect={inspect} />
          <ClaimGroup title="Verification claims" ids={item.verificationClaimIds} claims={claims} inspect={inspect} />
        </details>
      )}
      {item.exclusionReasons.length > 0 && (
        <ul className="inline-blocker" aria-label="Excluded source versions">
          {item.exclusionReasons.map((reason, index) => <li key={`${index}-${reason}`}>{reason}</li>)}
        </ul>
      )}
      <SourceLinks refs={refs} inspect={inspect} previews />
      {blocked && <p className="inline-blocker">{item.availability === "unavailable" ? "No usable source version is available; this artifact was not assessed and cannot be selected." : `This case is ${label(availability).toLowerCase()}; this work cannot be selected.`}</p>}
      {!canSelect && !blocked && <p className="inline-blocker">{reviewRole !== "starting_point" || item.disposition === null ? "No checked starting-work decision is available; this artifact cannot be selected." : hasSupportedWorkClaim ? "No complete verified passage inventory is available for this checked starting-work decision." : "No supported work claim is available; this artifact cannot be selected."}</p>}
      <label className="select-work">
        <input
          type="checkbox"
          checked={draft.selected}
          disabled={!canSelect}
          onChange={(event) => onChange({ ...draft, selected: event.currentTarget.checked, versionId: selectedVersion })}
        />
        <span>Include this work in the brief</span>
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
                  <Select.Label className="field-label">Retained version <span className="required-star" aria-hidden="true">*</span></Select.Label>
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
            {versions.length === 1 && <p className="muted small">Retained version: <span className="token-pill" title={selectedVersion}>[{lookup.entry(selectedVersion)?.title ?? selectedVersion}]</span></p>}
            <fieldset>
              <legend>Which original passages apply? <span className="required-star" aria-hidden="true">*</span></legend>
              {passageRefs.length === 0 ? <p className="muted">No passages are available for this retained version.</p> : passageRefs.map((ref) => (
                <div className="passage-option" key={ref.passageId}>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.passageIds.includes(ref.passageId)}
                      onChange={(event) => {
                        const passageIds = event.currentTarget.checked
                          ? [...new Set([...draft.passageIds, ref.passageId])]
                          : draft.passageIds.filter((id) => id !== ref.passageId);
                        onChange({ ...draft, versionId: selectedVersion, passageIds });
                      }}
                    />
                    <span><span className="token-pill" title={ref.passageId}>[{lookup.passageLabel(ref)}]</span></span>
                  </label>
                  <button className="text-button" type="button" onClick={() => inspect(ref)}>Inspect</button>
                </div>
              ))}
            </fieldset>
          </div>
        </div>
      )}
    </article>
  );
}

function BriefCard({ item, claims, inspect }: { item: BriefItem; claims: ClaimMap; inspect: InspectPassage }) {
  const lookup = useSourceLookup();
  return (
    <article className="brief-card">
      <div className="card-heading">
        <div className="avatar-title-row">
          <AvatarCircle name={item.caseId} />
          <div>
            <p className="eyebrow">Case <span title={item.caseId}>{lookup.caseTitle(item.caseId)}</span> · <span className="token-pill" title={item.versionId}>[{lookup.entry(item.versionId)?.title ?? item.versionId}]</span></p>
            <h3 title={`${item.caseId} / ${item.artifactId}`}>{lookup.artifactTitle(item)}</h3>
          </div>
        </div>
        <Badge tone={item.disposition}>{label(item.disposition)}</Badge>
      </div>
      <div className="source-links"><a href={`/api/evidence/originals/${encodeURIComponent(item.versionId)}`}>Download exact selected original</a></div>
      <ClaimGroup title="Reviewed disposition recommendation" ids={[item.dispositionClaimId]} claims={claims} inspect={inspect} />
      <ClaimGroup title="Supporting checked claims" ids={item.claimIds.filter((id) => id !== item.dispositionClaimId)} claims={claims} inspect={inspect} />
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
        throw new Error(response.status === 503 ? "Export blocked: exact source evidence is unavailable or corrupt. No replacement version was used." : `Export unavailable (HTTP ${response.status}). A ready owned unexpired checked brief is required.`);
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
        <h3 id="pack-title">Export evidence-linked starter pack</h3>
      </div>
      <p className="field-hint">Deterministic export of the checked brief, selected version hashes, and verbatim excerpts. Fictional data only; originals are linked, not bundled.</p>
    </div>
    <div className="action-row">
      <button className="primary-button" type="button" disabled={busy || expired} onClick={() => void download("markdown")}>Download Markdown pack</button>
      <button className="secondary-button" type="button" disabled={busy || expired} onClick={() => void download("json")}>Download JSON manifest</button>
    </div>
    {busy && <p role="status">Validating selected sources and preparing export…</p>}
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

function EvidencePassage({ sourceRef, preview = false, plainLanguage = false }: { sourceRef: SourceRef; preview?: boolean; plainLanguage?: boolean }) {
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
          <div className="badge-row">{plainLanguage ? <Badge tone="fictional">Past example</Badge> : <><Badge tone="fictional">Fictional record</Badge><Badge>{label(passage.sourceKind)}</Badge></>}</div>
          <h3>{passage.title}</h3>
          {passage.statedDate ? <p className="muted">{plainLanguage ? passage.statedDate : `Stated date: ${passage.statedDate}`}</p> : !plainLanguage && <p className="muted">No stated date</p>}
          <blockquote>{inlineMarkdown(passage.excerpt)}</blockquote>
          {Object.keys(passage.location).length > 0 && (
            <dl className="location-list">
              {locationEntries(passage.location).map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          )}
          <div className="source-links"><a href={`/api/evidence/originals/${encodeURIComponent(passage.versionId)}`}>{plainLanguage ? "Download original" : "Download exact fictional original"}</a></div>
        </div>
      )}
    </>
  );
}

function inlineMarkdown(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*|`[^`\n]+`)/g).map((part, index) => {
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    return part;
  });
}

function EvidenceWorkspace({ sourceRef, onInspect, children }: {
  sourceRef: SourceRef | null;
  onInspect: (ref: SourceRef | null) => void;
  children: ReactNode;
}) {
  const lookup = useSourceLookup();
  return <div className="evidence-workspace">
    <div className="evidence-main">{children}</div>
    <WorkflowDrawer open={sourceRef !== null} onOpenChange={(next) => { if (!next) onInspect(null); }}
      title="Exact passage"
      description="Source inspection · fictional. Inspecting a source does not select work or establish its applicability to this request.">
      {sourceRef && <>
        <p className="record-id" title={`${sourceRef.caseId} / ${sourceRef.artifactId} · ${sourceRef.versionId} · ${sourceRef.passageId}`}>Case {lookup.caseTitle(sourceRef.caseId)} · Artifact {lookup.artifactTitle(sourceRef)} · Retained version {sourceRef.versionId} · {lookup.passageLabel(sourceRef)}</p>
        <EvidencePassage key={JSON.stringify(sourceRef)} sourceRef={sourceRef} />
      </>}
    </WorkflowDrawer>
  </div>;
}

const stepNames = ["Client request", "Checked examples", "Selected work", "Checked brief"];

const assessmentSteps = [
  ["assembling", "Assembling source evidence"],
  ["drafting", "Drafting comparisons — not yet checked"],
  ["reference_check", "Checking source references"],
  ["support_review", "Independent support review"],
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

function TemplatePicker({ onChoose }: { onChoose: (request: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const applied = useRef(false);
  const matches = suggestedRequests.filter((item) => `${item.title} ${item.basis} ${item.focus}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <WorkflowDrawer open={open} onOpenChange={(next) => { if (next) applied.current = false; setOpen(next); }}
    trigger={<Button type="button" className="text-button">Use a template</Button>}
    title="Use a template" description="Choose a fictional scenario, then edit it for your client. Nothing is submitted automatically."
    finalFocus={() => applied.current ? document.getElementById("client-request") : true}>
    <label className="field-label" htmlFor="template-search">Search templates</label>
    <Input id="template-search" className="source-search" value={query} onValueChange={setQuery} placeholder="Search scenarios, clients, or focus…" />
    <SuggestionList suggestions={matches} onChoose={(value) => { applied.current = true; onChoose(value); setOpen(false); }} />
    {matches.length === 0 && <div className="empty-state"><p>No templates match “{query}”.</p><Button type="button" className="secondary-button" onClick={() => setQuery("")}>Clear search</Button></div>}
  </WorkflowDrawer>;
}

function App({ active }: { active: boolean }) {
  const lookup = useSourceLookup();
  const [step, setStep] = useState(1);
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
  const nextActionGroups = useMemo(() => {
    const groups = new Map<string, { caseId: string; artifactId: string; claims: Claim[] }>();
    for (const action of assessment?.nextActions ?? []) {
      const claim = assessmentClaims.get(action.claimId);
      if (!claim) continue;
      const key = `${action.caseId} ${action.artifactId}`;
      const group = groups.get(key);
      if (group) group.claims.push(claim);
      else groups.set(key, { caseId: action.caseId, artifactId: action.artifactId, claims: [claim] });
    }
    return [...groups.values()];
  }, [assessment, assessmentClaims]);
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
  const selectedCount = workChoices.filter(({ key }) => workDrafts[key]?.selected).length;
  const selections: Selection[] = workChoices.flatMap(({ caseId, item, selectionRefs, key }) => {
    const draft = workDrafts[key];
    if (!draft?.selected) return [];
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
        if (submissionId === requestSubmissionId.current && !controller.signal.aborted) setServiceError(message);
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
      setPollMode("assessment");
      setStep(2);
    } catch {
      if (submissionId === requestSubmissionId.current && !controller.signal.aborted) {
        setServiceError("The service could not be reached. Your request was not confirmed.");
      }
    } finally {
      if (submissionId === requestSubmissionId.current) setSubmittingRequest(false);
      if (requestController.current === controller) requestController.current = null;
    }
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

  async function submitBrief() {
    if (!session || !selectionsValid || submittingBrief) return;
    const generation = sessionGeneration.current;
    briefController.current?.abort();
    const controller = new AbortController();
    briefController.current = controller;
    setSubmittingBrief(true);
    setServiceError(null);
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
        const message = await admissionFailure(response, "Brief");
        if (generation === sessionGeneration.current && !controller.signal.aborted) setServiceError(message);
        return;
      }
      const receipt: unknown = await response.json();
      if (generation !== sessionGeneration.current || controller.signal.aborted) return;
      if (!isStartBriefResponse(receipt) || receipt.jobId !== session.jobId) {
        setServiceError("The service returned an unsupported brief receipt. No unchecked brief is shown.");
        return;
      }
      setJob((current) => current ? { ...current, brief: undefined, briefState: receipt.briefState } : current);
      setPollMode("brief");
      setStep(4);
    } catch {
      if (generation === sessionGeneration.current && !controller.signal.aborted) {
        setServiceError("The service could not be reached. The brief was not confirmed.");
      }
    } finally {
      if (generation === sessionGeneration.current && briefController.current === controller) setSubmittingBrief(false);
      if (briefController.current === controller) briefController.current = null;
    }
  }

  function getDraft(key: string, sourceRefs: SourceRef[]): WorkDraft {
    return workDrafts[key] ?? { selected: false, versionId: sourceRefs[0]?.versionId ?? "", passageIds: [] };
  }

  function updateDraft(key: string, next: WorkDraft) {
    setWorkDrafts((current) => ({ ...current, [key]: next }));
  }

  const assessmentState = job?.assessmentState ?? "not_started";
  const briefState = job?.briefState ?? "not_started";
  const assessmentAvailable = assessmentState === "ready" && !!assessment;
  const rechecking = submittingRequest || pollMode === "assessment" || pollMode === "restore";
  const selectableWorkChoices = useMemo(() => workChoices.filter(({ caseId, availability, item, selectionRefs }) =>
    item.disposition !== null && item.availability !== "unavailable" && (availability === "available" || availability === "partial")
    && assessment?.artifactReviews.some((review) => review.caseId === caseId && review.artifactId === item.artifactId && review.role === "starting_point" && review.verdict === "supported" && review.decision.disposition === item.disposition)
    && claimsFor(item.claimIds, assessmentClaims).length > 0 && selectionRefs.length > 0), [workChoices, assessmentClaims, assessment]);
  const nonSelectableWorkChoices = useMemo(() => {
    const eligibleKeys = new Set(selectableWorkChoices.map((w) => w.key));
    return workChoices.filter((w) => !eligibleKeys.has(w.key));
  }, [workChoices, selectableWorkChoices]);
  const supportedClaimsCount = assessment?.claims.length ?? 0;
  const withheldClaimsCount = assessment?.withheldClaimCount ?? 0;
  const totalEvaluatedClaims = supportedClaimsCount + withheldClaimsCount;
  const supportedPct = totalEvaluatedClaims > 0 ? Math.round((supportedClaimsCount / totalEvaluatedClaims) * 100) : 100;
  const withheldPct = 100 - supportedPct;

  return (
    <EvidenceWorkspace sourceRef={passageRef} onInspect={setPassageRef}>
      <section className="workflow" aria-labelledby="workflow-title">
        <div className="intro-toolbar">
          <div className="intro">
            <Badge tone="fictional">Fictional examples only</Badge>
            <h1 id="workflow-title">What can past work help you deliver?</h1>
            <p>Match client constraints against verified past examples and assemble an evidence-grounded reuse brief.</p>
          </div>
          <div className="workflow-actions">
            <WorkflowDrawer open={historyOpen && active} onOpenChange={setHistoryOpen}
              trigger={<Button className="secondary-button" type="button">History &amp; Saved <Badge>{`${localData.entries.length}`}</Badge></Button>}
              title="History and Saved" description="This browser/device only. Bookmarks expire seven days after creation; reopening checks live status without regenerating.">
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
        <nav className="step-nav" aria-label="Workflow steps">
          <ol>{stepNames.map((name, index) => (
            <li key={name} className={step === index + 1 ? "step-current" : step > index + 1 ? "step-complete" : ""} aria-current={step === index + 1 ? "step" : undefined}>
              <span className="step-number">{index + 1}</span><span>{name}</span>
            </li>
          ))}</ol>
        </nav>

        {serviceError && <p role="alert" className="notice notice-error">{serviceError}</p>}
        {step > 1 && request.trim() && <section className="submitted-request request-thread" aria-labelledby="conversation-title">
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
            {(requestMessages.length ? requestMessages : [{ id: "initial", text: request }]).map((message, index) => <li className="request-message" key={message.id}>
              <span className="eyebrow">{index === 0 ? "You · initial request" : `You · follow-up ${index}`}</span>
              <p>{message.text}</p>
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
        </section>}
        {step > 1 && job && <JobTimings job={job} />}

        {step === 1 && active && (
          <div className="step-one-grid">
            <section className="screen request-composer" aria-labelledby="request-title">
              <div className="composer-heading"><h2 id="request-title">Start a conversation</h2><TemplatePicker onChoose={setRequest} /></div>
              <form onSubmit={submitRequest} className="request-form">
                <Field.Root name="request">
                  <Field.Label htmlFor="client-request">Client request <span className="required-star" aria-hidden="true">*</span></Field.Label>
                  <Field.Description id="request-hint" className="field-hint">Tell us what arrived from the client and what you need to deliver. Add files for context; refine the request with follow-ups after checking. Do not include sensitive personal data.</Field.Description>
                  <Field.Control render={<textarea id="client-request" aria-describedby="request-hint request-privacy-summary" rows={8} maxLength={6000} required={!attachmentIds.length} placeholder="What past work could help with this client request?" />} value={request} onValueChange={setRequest} />
                  <span className="request-character-count">{request.length.toLocaleString()} / 6,000</span>
                </Field.Root>
                <RequestAttachments selected={attachmentIds} onChange={setAttachmentIds} />
                <p id="request-privacy-summary" className="field-hint">Sent to the configured model. Application access expires after 7 days.</p>
                <Popover.Root>
                  <Popover.Trigger render={<Button className="privacy-trigger" type="button" />}>Data processing &amp; 7-day retention policy <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></Popover.Trigger>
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
                  <Button className="primary-button" type="submit" disabled={submittingRequest || (!request.trim() && !attachmentIds.length) || attachmentIds.some((id) => !uploads.sources.some((source) => source.id === id && source.hasText)) || !modelInfo}>{submittingRequest ? "Sending request…" : "Send request"}</Button>
                </div>
              </form>
            </section>
            <section className="screen request-suggestions" aria-labelledby="suggestions-title">
              <div className="suggestions-header">
                <h3 id="suggestions-title">Suggested requests</h3>
                <p className="field-hint">Start with a fictional scenario. Make it your own.</p>
              </div>
              <SuggestionList suggestions={suggestedRequests} onChoose={(value) => { setRequest(value); document.getElementById("client-request")?.focus(); }} />
              <p className="suggestions-footnote">Templates fill the editor, not the submit button. Review the scope and constraints before checking.</p>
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
            <div className="screen-heading">
              <span className="step-kicker">Step 2 of 4</span>
              <h2 id="examples-title">Checked past examples</h2>
              <span className="title-accent-bar" aria-hidden="true" />
              <p>Verified fictional precedent, dimension comparisons, and required checks.</p>
            </div>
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
            {assessmentState === "reconciliation_required" && <div className="notice notice-warning" role="alert"><strong>Assessment needs operator reconciliation.</strong> {job?.error?.message ?? "The service could not establish the dispatch outcome. No automatic retry was made."}</div>}
            {assessmentState === "ready" && !assessment && <div className="notice notice-error" role="alert">The service did not return a supported checked assessment. No result is shown.</div>}
            {!session && !submittingRequest && <p className="notice notice-warning" role="status">No current checked answer is available. No selections or dependent brief remain.{previousJob ? " Previous content is historical only." : ""}</p>}
            {assessmentAvailable && (
              <Tabs.Root defaultValue="overview" className="assessment-tabs">
                <Tabs.List className="workflow-tabs" aria-label="Assessment views">
                  <Tabs.Tab value="overview">Overview</Tabs.Tab>
                  <Tabs.Tab value="claims">Checked claims ({assessment.claims.length})</Tabs.Tab>
                  <Tabs.Tab value="coverage">Evidence coverage ({assessment.cases.length})</Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="overview">
                <div className="anduin-overview-grid">
                  <div className={`conclusion-panel conclusion-${visibleConclusion(assessment, assessmentClaims)}`} role="status">
                    <span className="eyebrow">Assessment Conclusion</span>
                    <strong>{label(visibleConclusion(assessment, assessmentClaims))}</strong>
                    <p>{assessmentConclusions[visibleConclusion(assessment, assessmentClaims)]}</p>
                    <div className="overview-kpis">
                      <div><span>Checked leads</span><strong>{checkedLeads.length}</strong></div>
                      <div><span>Next actions</span><strong>{assessment.nextActions.length}</strong></div>
                      <div><span>Eligible work</span><strong>{selectableWorkChoices.length}</strong></div>
                      <div><span>Cases reviewed</span><strong>{assessment.cases.length}</strong></div>
                    </div>
                  </div>
                  <div className="donut-card" aria-label="Evidence review summary">
                    <h4>Evidence review</h4>
                    <div className="donut-layout">
                      <svg className="donut-svg" viewBox="0 0 42 42" aria-hidden="true">
                        <circle cx="21" cy="21" r="15.9155" fill="none" stroke="var(--chart-track)" strokeWidth="6" />
                        <circle cx="21"
                        cy="21"
                        r="15.9155"
                        fill="none" stroke="var(--chart-primary)" strokeWidth="6"
                        strokeDasharray={`${supportedPct} ${100 - supportedPct}`}
                        strokeDashoffset="25" />
                        <text x="21" y="22.5" textAnchor="middle" className="donut-center-text">{supportedPct}%</text>
                      </svg>
                      <div className="donut-legend">
                        <div className="legend-item"><span className="legend-swatch swatch-primary" /><span>Supported ({supportedClaimsCount})</span></div>
                        <div className="legend-item"><span className="legend-swatch swatch-pale" /><span>Withheld ({withheldClaimsCount}) · {withheldPct}%</span></div>
                      </div>
                    </div>
                    <WithheldNote count={assessment.withheldClaimCount} />
                  </div>
                </div>
                {(assessment.missingEvidenceRequests.length > 0 || incompleteEvidenceRequests) && <section className="content-section" aria-labelledby="missing-evidence-title">
                  <div className="section-heading"><div><p className="eyebrow">Evidence required</p><h3 id="missing-evidence-title">Missing evidence to request</h3></div></div>
                  <p className="field-hint">These requests do not offer implementation work.</p>
                  {incompleteEvidenceRequests && <p className="field-hint" role="status">The complete missing-evidence answer could not be established.</p>}
                  <div className="card-grid">{assessment.missingEvidenceRequests.map((item) =>
                    <ClaimCard key={item.claimId} claim={assessmentClaims.get(item.claimId)!} inspect={setPassageRef} />,
                  )}</div>
                </section>}
                {nextActionGroups.length > 0 && <section className="content-section" aria-labelledby="verify-next-title">
                  <div className="section-heading"><div><p className="eyebrow">Action Required</p><h3 id="verify-next-title">What to verify next</h3></div><span className="muted">{nextActionGroups.reduce((total, group) => total + group.claims.length, 0)} to verify</span></div>
                  <div className="action-group-list">{nextActionGroups.map((group) => <article className="action-group" key={`${group.caseId}/${group.artifactId}`}>
                    <div className="action-group-heading">
                      <div className="avatar-title-row"><AvatarCircle name={group.caseId} /><h4 title={`${group.caseId} / ${group.artifactId}`}>{lookup.caseTitle(group.caseId)} / {lookup.artifactTitle(group)}</h4></div>
                      <span className="muted">{group.claims.length} check{group.claims.length === 1 ? "" : "s"} · {new Set(group.claims.flatMap((claim) => claim.sourceRefs.map((ref) => `${ref.versionId} ${ref.passageId}`))).size} passages</span>
                    </div>
                    <ul className="verify-list">{group.claims.map((claim) => <VerifyItem key={claim.claimId} claim={claim} inspect={setPassageRef} />)}</ul>
                  </article>)}</div>
                </section>}
                <section className="content-section" aria-labelledby="lead-title">
                  <div className="section-heading"><div><p className="eyebrow">Checked leads</p><h3 id="lead-title">Examples that may be relevant</h3></div><span className="muted">Up to 3 leads</span></div>
                  {checkedLeads.length === 0 ? <p className="empty-state">No supported checked leads were returned.</p> : checkedLeads.slice(0, 3).map((lead) => <div className="lead-bundle" key={lead.caseId}>
                    <LeadCard lead={lead} claims={assessmentClaims} inspect={setPassageRef} />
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
                  </div>)}
                </section>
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
                </Tabs.Panel>
                <Tabs.Panel value="claims">
                  <h3>Checked facts, interpretations &amp; recommendations</h3>
                  {assessment.claims.length === 0 ? <p className="empty-state">No checked claims were returned.</p> : <div className="claim-list">{assessment.claims.map((claim) => <ClaimCard key={claim.claimId} claim={claim} inspect={setPassageRef} assessmentGoalQuotes={assessmentGoalQuotes.get(claim.claimId)} />)}</div>}
                </Tabs.Panel>
                <Tabs.Panel value="coverage">
                  <h3>Evidence coverage across all cases</h3>
                  {assessment.cases.length === 0 ? <p className="empty-state">No checked case records were returned.</p> : <div className="card-grid">{assessment.cases.map((item) => <CaseCard key={item.caseId} item={item} claims={assessmentClaims} inspect={setPassageRef} />)}</div>}
                </Tabs.Panel>
                <div className="action-row"><button className="primary-button" type="button" onClick={() => setStep(3)}>Choose work from these examples ›</button></div>
              </Tabs.Root>
            )}
            </section>
            </div>
            {previousJob && <AssessmentLineage previous={previousJob} current={assessmentAvailable ? assessment : undefined} inspect={setPassageRef} />}
          </section>
        )}

        {step === 3 && (
          <section className="screen" aria-labelledby="work-title">
            <div className="screen-heading">
              <span className="step-kicker">Step 3 of 4</span>
              <h2 id="work-title">Select work for the brief</h2>
              <span className="title-accent-bar" aria-hidden="true" />
              <p>Choose eligible artifacts and select at least one verified passage for each chosen item.</p>
            </div>
            {!assessmentAvailable && <div className="notice notice-warning" role="alert">A ready, supported assessment is required before work can be selected.</div>}
            {assessmentAvailable && workChoices.length === 0 && <div className="empty-state">No checked work artifacts are available for selection.</div>}
            {assessmentAvailable && workChoices.length > 0 && (
              <>
                {selectableWorkChoices.length > 0 && (
                  <div className="work-list">
                    {selectableWorkChoices.map(({ caseId, availability, item, selectionRefs, key }) => (
                      <WorkCard key={key} caseId={caseId} availability={availability} item={item} selectionRefs={selectionRefs} review={assessment.artifactReviews.find((review) => review.caseId === caseId && review.artifactId === item.artifactId)} claims={assessmentClaims} draft={getDraft(key, selectionRefs)} onChange={(next) => updateDraft(key, next)} inspect={setPassageRef} />
                    ))}
                  </div>
                )}
                {nonSelectableWorkChoices.length > 0 && (
                  <details className="section-disclosure content-section" open={selectableWorkChoices.length === 0}>
                    <summary><span>Other corpus artifacts (not eligible for selection)</span><Badge>{`${nonSelectableWorkChoices.length}`}</Badge></summary>
                    <div className="disclosure-body work-list">
                      {nonSelectableWorkChoices.map(({ caseId, availability, item, selectionRefs, key }) => (
                        <WorkCard key={key} caseId={caseId} availability={availability} item={item} selectionRefs={selectionRefs} review={assessment.artifactReviews.find((review) => review.caseId === caseId && review.artifactId === item.artifactId)} claims={assessmentClaims} draft={getDraft(key, selectionRefs)} onChange={(next) => updateDraft(key, next)} inspect={setPassageRef} />
                      ))}
                    </div>
                  </details>
                )}
              </>
            )}
            {selectedCount > 0 && !selectionsValid && <p className="notice notice-warning" role="status">Each selected artifact needs at least one verified original passage from its checked retained version.</p>}
            {selectedCount === 0 && assessmentAvailable && workChoices.length > 0 && <p className="field-hint">No work is selected. Choosing work is required to make a brief.</p>}
            <div className="action-row action-row-split">
              <button className="secondary-button" type="button" onClick={() => setStep(2)}>Back to checked examples</button>
              <button className="primary-button" type="button" onClick={() => void submitBrief()} disabled={!selectionsValid || submittingBrief || !session}>{submittingBrief ? "Starting brief…" : "Check selected work"}</button>
            </div>
          </section>
        )}

        {step === 4 && (
          <section className="screen" aria-labelledby="brief-title">
            <div className="screen-heading">
              <span className="step-kicker">Step 4 of 4</span>
              <h2 id="brief-title">Checked brief</h2>
              <span className="title-accent-bar" aria-hidden="true" />
              <p>Review supported reuse recommendations, required adaptations, and verification blockers.</p>
            </div>
            {(briefState === "queued" || briefState === "running" || briefState === "not_started") && (
              <div className="status-panel" role="status" aria-live="polite">
                <span className="status-indicator" aria-hidden="true" />
                <div><strong>{briefState === "queued" ? "Waiting in the brief queue" : briefState === "not_started" ? "Brief has not started" : job?.stage === "ready" ? "Retrieving brief status" : label(job?.stage ?? "running")}</strong><p>Results appear after reference checks and separate support review complete.</p></div>
              </div>
            )}
            {briefState === "ready" && !job?.brief && pollMode === "brief" && <div className="status-panel" role="status" aria-live="polite"><span className="status-indicator" aria-hidden="true" /><div><strong>Retrieving the checked brief</strong><p>The service reported readiness; the checked result is still being fetched.</p></div></div>}
            {briefState === "failed" && <div className="notice notice-error" role="alert"><strong>Brief check failed.</strong> {job?.error?.message ?? "No checked brief is available."}<FailureDiagnostics details={job?.error?.details} /></div>}
            {briefState === "reconciliation_required" && <div className="notice notice-warning" role="alert"><strong>Brief needs operator reconciliation.</strong> {job?.error?.message ?? "The service could not establish the dispatch outcome. No automatic retry was made."}</div>}
            {briefState === "ready" && !job?.brief && pollMode !== "brief" && <div className="notice notice-error" role="alert">The service did not return a supported checked brief. No result is shown.</div>}
            {briefState === "ready" && job?.brief && (
              <>
                <WithheldNote count={job.brief.withheldClaimCount} />
                {session && job.stage === "ready" && <PackExport key={session.jobId} session={session} expiresAt={job.expiresAt} />}
                {(["reuse", "adapt", "verify"] as const).map((kind) => {
                  const items = (job.brief?.[kind] ?? []).filter((item) => claimsFor(item.claimIds, briefClaims).length > 0);
                  return <section className="content-section" aria-labelledby={`brief-${kind}`} key={kind}>
                    <div className="section-heading"><div><p className="eyebrow">Disposition</p><h3 id={`brief-${kind}`}>{label(kind)}</h3></div><Badge tone={kind}>{`${items.length} item${items.length === 1 ? "" : "s"}`}</Badge></div>
                    {kind === "verify" && items.length > 0 && <p className="notice notice-warning">BLOCKED: unresolved checks. Not approved for unchanged reuse or production.</p>}
                    {kind === "adapt" && items.length > 0 && <p className="field-hint">Required adaptations must be completed before use.</p>}
                    {kind === "reuse" && items.length > 0 && <p className="field-hint">Checked reusable starting points only; not production approval.</p>}
                    {items.length === 0 ? <p className="empty-state">No supported {label(kind).toLowerCase()} items are available.</p> : <div className="card-grid">{items.map((item) => <BriefCard key={`${item.caseId}/${item.artifactId}/${item.versionId}`} item={item} claims={briefClaims} inspect={setPassageRef} />)}</div>}
                  </section>;
                })}
                <details className="section-disclosure content-section">
                  <summary><span id="brief-claims-title">All checked brief claims</span><Badge>{`${job.brief.claims.length}`}</Badge></summary>
                  <div className="disclosure-body">
                    {job.brief.claims.length === 0 ? <p className="empty-state">No checked claims were returned.</p> : <div className="claim-list">{job.brief.claims.map((claim) => <ClaimCard key={claim.claimId} claim={claim} inspect={setPassageRef} />)}</div>}
                  </div>
                </details>
                <div className="fictional-reminder"><Badge tone="fictional">Fictional examples only</Badge><p>Verify checked claims and limits with the client before applying.</p></div>
              </>
            )}
            <div className="action-row"><button className="secondary-button" type="button" onClick={() => setStep(3)}>Back to selected work</button></div>
          </section>
        )}
      </section>
    </EvidenceWorkspace>
  );
}

createRoot(document.getElementById("root")!).render(<PrivateUploadsProvider><AppShell
  ask={(active) => <App active={active} />}
  sources={<SourcesPage />}
  knowledge={(recordId) => <KnowledgePage key={recordId ?? "all"} recordId={recordId} />}
 /></PrivateUploadsProvider>);
