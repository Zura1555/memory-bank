import type { OperationCheckKind, OperationCheckRequirement, OperationKind } from "./operations.ts";
export type JobKind = "assessment" | "brief";
export type PhaseState = "not_started" | "queued" | "running" | "ready" | "failed" | "reconciliation_required";
export type JobStage = "queued" | "assembling" | "drafting" | "reference_check" | "support_review" | "ready" | "failed" | "reconciliation_required";
export type CaseAvailability = "available" | "partial" | "unavailable" | "failed";
export type OutcomeStatus = "observed_success" | "partial" | "failed" | "unknown";
export type ClaimKind = "source_fact" | "interpretation" | "recommendation";
export type SupportVerdict = "supported" | "unsupported" | "uncertain";
export type BriefDisposition = "reuse" | "adapt" | "verify";
export type AssessmentConclusion = "precedent_found" | "no_useful_precedent" | "cannot_be_established";

export interface SourceRef {
  caseId: string;
  artifactId: string;
  versionId: string;
  passageId: string;
}

interface KnowledgeRecordBase {
  recordId: string;
  caseId: string;
  basis: "source_fact" | "curator_interpretation";
  applicability: string;
  evidence: SourceRef[];
  reviewStatus: "reviewed";
  reviewer: string;
  reviewedAt: string;
  supersedesId?: string;
}

export type KnowledgeRecord = KnowledgeRecordBase & ({
  kind: "decision";
  context: string;
  choice: string;
  recordedRationale?: string;
  recordedRejectedAlternatives?: string[];
} | {
  kind: "lesson";
  observation: string;
  recommendedFutureAction: string;
  outcomeLimitations: string;
});

export type KnowledgeCard = KnowledgeRecord & { supersededById?: string };

export interface Claim {
  claimId: string;
  text: string;
  kind: ClaimKind;
  sourceRefs: SourceRef[];
  requestQuotes: string[];
  dependsOnClaimIds: string[];
}

export interface ClaimReview {
  claimId: string;
  verdict: SupportVerdict;
}

export type ArtifactRole = "starting_point" | "context_only" | "not_relevant" | "unresolved";
export interface DecisionCondition {
  text: string;
  sourceRefs: SourceRef[];
  requestQuotes: string[];
}
export interface OperationCheck {
  kind: OperationCheckKind;
  text: string;
  sourceRefs: SourceRef[];
  requestQuotes: string[];
  requirements: OperationCheckRequirement[];
}
export interface OperationObligation extends OperationCheckRequirement {
  claimId: string;
  requiresAdaptation: boolean;
  checkKind: OperationCheckKind | null;
  adaptationClaimIds: string[];
  checkClaimIds: string[];
}
export interface ArtifactDecision {
  disposition: BriefDisposition | null;
  operation: OperationKind | null;
  historicalEvidence: SourceRef[];
  requestQuotes: string[];
  adaptations: DecisionCondition[];
  checks: OperationCheck[];
  obligations: OperationObligation[];
}
export interface DecisionReason {
  target: "history" | "request_constraint" | "adaptation" | "check" | "disposition";
  explanation: string;
  sourceRefs: SourceRef[];
  requestQuotes: string[];
  claimId?: string;
  requirement?: string;
}
export type EvidenceJudgment = {
  verdict: "supported";
  reason: null;
} | {
  verdict: "unsupported" | "uncertain";
  reason: {
    explanation: string;
    sourceRefs: SourceRef[];
    requestQuotes: string[];
  };
};
export type ClaimFinding = { claimId: string } & EvidenceJudgment;
export interface MissingEvidenceRequest {
  caseId: string;
  artifactId: string;
  claimId: string;
}
export type MissingEvidenceReview = EvidenceJudgment & { claimIds: string[] };
export interface ArtifactReview {
  caseId: string;
  artifactId: string;
  decision: ArtifactDecision;
  verdict: SupportVerdict;
  reasons: DecisionReason[];
  role: ArtifactRole;
  claimFindings: ClaimFinding[];
}

export interface ArtifactAssessment {
  artifactId: string;
  availability: "available" | "partial" | "unavailable";
  exclusionReasons: string[];
  disposition: BriefDisposition | null;
  dispositionClaimId: string | null;
  claimIds: string[];
  blockerClaimIds: string[];
  verificationClaimIds: string[];
}

export interface CaseAssessment {
  caseId: string;
  availability: CaseAvailability;
  outcome: OutcomeStatus;
  outcomeClaimIds: string[];
  claimIds: string[];
  artifactWork: ArtifactAssessment[];
}

export interface Lead {
  caseId: string;
  state: "useful" | "conditional" | "partial";
  usefulArtifactIds: string[];
  reasonClaimIds: string[];
}

export interface ComparisonRow {
  caseId: string;
  artifactId: string;
  implicationEffect: "checked_decision" | "context_only" | "missing_evidence";
  dimension: "product_version" | "environment" | "scale" | "identity_access" | "recovery_operations";
  requirementQuote: string | null;
  evidenceClaimId: string;
  relation: "match" | "mismatch" | "unknown";
  assessmentClaimId: string;
  implicationClaimId: string;
}

export type RequestConstraints = Record<ComparisonRow["dimension"], string[]>;

export interface RequestConstraintDisagreement {
  dimension: ComparisonRow["dimension"];
  draftQuotes: string[];
  reviewQuotes: string[];
}

export interface RequestRole {
  requestQuote: string;
  role: "constraint" | "assessment_goal" | "mixed" | "uncertain";
}

export interface AssessmentGoal {
  requestQuote: string;
  claimId: string;
}

export interface NextAction {
  caseId: string;
  artifactId: string;
  claimId: string;
}

export interface AssessmentResult {
  conclusion: AssessmentConclusion;
  clarifyingClaimIds: string[];
  missingEvidenceRequests: MissingEvidenceRequest[];
  missingEvidenceReview: MissingEvidenceReview;
  comparisons: ComparisonRow[];
  requestConstraints: RequestConstraints;
  assessmentGoals?: AssessmentGoal[];
  requestRoles?: RequestRole[];
  requestConstraintDisagreements?: RequestConstraintDisagreement[];
  artifactReviews: ArtifactReview[];
  nextActions: NextAction[];
  cases: CaseAssessment[];
  leads: Lead[];
  contrasts: Lead[];
  claims: Claim[];
  withheldClaimCount: number;
}

export interface BriefItem {
  artifactId: string;
  caseId: string;
  versionId: string;
  disposition: BriefDisposition;
  dispositionClaimId: string;
  claimIds: string[];
}
export interface BriefConstraintReview {
  caseId: string;
  artifactId: string;
  versionId: string;
  requestQuotes: string[];
}
export interface BriefResult {
  reuse: BriefItem[];
  adapt: BriefItem[];
  verify: BriefItem[];
  claims: Claim[];
  constraintReviews: BriefConstraintReview[];
  requestRoles?: RequestRole[];
  withheldClaimCount: number;
}

export interface CreateJobRequest {
  request: string;
  attachmentIds?: string[];
}

export interface CreateJobResponse {
  jobId: string;
  capability: string;
  expiresAt: string;
}

export interface Selection {
  caseId: string;
  artifactId: string;
  versionId: string;
  passageIds: string[];
}

export interface StartBriefRequest {
  selections: Selection[];
}
export interface StartBriefResponse {
  jobId: string;
  briefState: PhaseState;
}

export interface JobView {
  jobId: string;
  request: string;
  createdAt: string;
  expiresAt: string;
  stage: JobStage;
  assessmentState: PhaseState;
  briefState: PhaseState;
  assessmentQueueWaitMs: number | null;
  assessmentProcessingMs: number | null;
  briefQueueWaitMs: number | null;
  briefProcessingMs: number | null;
  assessment?: AssessmentResult;
  brief?: BriefResult;
  // Only for the opt-in simple prototype: an unchecked review draft, never a checked result.
  method?: "simple";
  reviewDraft?: object;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
    details?: {
      callIndex?: number;
      failurePhase?: string | null;
      issueCount: number;
      issues?: { path: (string | number)[]; message: string }[];
    };
  };
}

export interface PassageView extends SourceRef {
  title: string;
  fictional: true;
  statedDate: string | null;
  excerpt: string;
  sourceKind: "native" | "ocr_transcription" | "visual_observation" | "visual_interpretation";
  location: Record<string, string | number | boolean | null | string[]>;
}
export interface PassageSearchRequest {
  query: string;
  caseId?: string;
  mimeType?: string;
}

export interface PassageSearchResponse {
  results: PassageView[];
}


export interface SourceCatalogEntry {
  caseId: string;
  caseTitle: string;
  artifactId: string;
  title: string;
  versionId: string;
  mimeType: string;
  statedDate: string | null;
  fictional: true;
  availability: "available" | "incomplete" | "unavailable";
  exclusionReasons: string[];
  passages: (SourceRef & { sourceKind: PassageView["sourceKind"] })[];
}

// HTTP contract used by the browser and Worker.
// POST /api/jobs {request} -> 202 CreateJobResponse
// GET /api/jobs/:jobId (Authorization: Bearer <capability>) -> 200 JobView
// POST /api/jobs/:jobId/brief (capability + StartBriefRequest) -> 202 StartBriefResponse
// GET /api/jobs/:jobId/pack/:format (capability, ready checked brief) -> attachment; format = markdown | json
// POST /api/search {query, caseId?, mimeType?} -> 200 PassageSearchResponse (ranked passages; relevance is not applicability)
// GET /api/evidence/passages/:passageId -> 200 PassageView
// GET /api/evidence/originals/:versionId -> exact retained original bytes
// GET /api/sources -> 200 {sources: SourceCatalogEntry[]}
// GET /api/health -> 200 {status:"ok"}
// GET /api/model-info -> 200 {provider: "openrouter" | "openai" | "anthropic" | "opencode-go", model: string, endpoint: string}
