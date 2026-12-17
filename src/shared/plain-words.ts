import type { ArtifactAssessment, ArtifactReview, AssessmentResult, Claim, Lead } from "./protocol.ts";

// What people read for a checked answer: the screens and the Markdown export share these words.
// Checked claim text stays the contract; these only change how it is shown.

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

// A standard check in plain words, or undefined for a check without a plain version.
export function plainCheck(text: string): string | undefined {
  return plainChecks.find(([pattern]) => pattern.test(text))?.[1];
}

// Generated verdict sentences in plain words, keeping the meaning: past work doesn't prove current fit.
export function plainWords(text: string): string {
  const limit = " Past work doesn’t prove this will work for your client.";
  if (/^Conditional Adapt starting material;/.test(text)) return `Usable with changes. Make the changes and run the checks first.${limit}`;
  if (/^Reuse starting material;/.test(text)) return `Reusable as a starting point.${limit}`;
  if (/^Verify starting material;/.test(text)) return `Check everything before using this.${limit}`;
  return text;
}

export const dispositionLabels = { reuse: "Reuse", adapt: "Usable with changes", verify: "Verify" } as const;

const claimsFor = (ids: string[], claims: Map<string, Claim>) => [...new Set(ids)].flatMap((id) => claims.get(id) ?? []);
const refKey = (ref: { caseId: string; artifactId: string; versionId: string; passageId: string }) => `${ref.caseId}/${ref.artifactId}/${ref.versionId}/${ref.passageId}`;

// Changes the checked review backs with a supported recommendation claim.
export function checkedAdaptations(review: ArtifactReview | undefined, claims: Map<string, Claim>) {
  const adaptationClaims = review?.decision.obligations.flatMap((obligation) => claimsFor(obligation.adaptationClaimIds, claims)) ?? [];
  return review?.decision.adaptations.filter((item) => adaptationClaims.some((claim) => claim.kind === "recommendation"
    && claim.text === `Proposed adaptation: ${item.text}${item.requestQuotes.map((quote) => ` Current request: ${quote}`).join("")}`)) ?? [];
}

// The words of the request a check covers.
export function checkRequirements(claimId: string, review: ArtifactReview | undefined): string[] {
  return review?.decision.obligations.filter((obligation) => obligation.checkClaimIds.includes(claimId)).map((obligation) => obligation.requirement) ?? [];
}

const dimensionWords = { product_version: "product version", environment: "target environment", scale: "record volume", identity_access: "access rules", recovery_operations: "recovery after a failed run" };
const listWords = (words: string[]) => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;

// Your call, first part: request details past work can't settle.
export function unstatedSentence(assessment: AssessmentResult): string | null {
  const unstated = (Object.keys(dimensionWords) as (keyof typeof dimensionWords)[])
    .filter((key) => assessment.requestConstraints[key].length === 0).map((key) => dimensionWords[key]);
  if (!unstated.length) return null;
  const many = unstated.length > 1;
  return `Your request doesn’t say the ${listWords(unstated)}. Past work can’t settle ${many ? "these" : "this"}; agree ${many ? "them" : "it"} with the client.`;
}

// Your call, second part: the past file's own checked record, minus passages "Why it fits" already cites and fictional-source labels.
export function recordLimits(leads: Lead[], claims: Map<string, Claim>, review: ArtifactReview | undefined, work: ArtifactAssessment | undefined): Claim[] {
  if (!review || !work) return [];
  const reasonPassages = new Set(leads.slice(0, 3).flatMap((item) => claimsFor(item.reasonClaimIds, claims)).flatMap((claim) => claim.sourceRefs.map(refKey)));
  const own = new Set(review.decision.historicalEvidence.map(refKey));
  return claimsFor(work.claimIds, claims).filter((claim) => claim.kind === "source_fact" && !/^FICTIONAL SOURCE\b/.test(claim.text) && claim.sourceRefs.length > 0
    && claim.sourceRefs.every((ref) => own.has(refKey(ref))) && !claim.sourceRefs.some((ref) => reasonPassages.has(refKey(ref))));
}

export function recordLimitsLead(caseTitle: string | undefined): string {
  return `${caseTitle ? `${caseTitle}’s record` : "The past record"} covers only that past work. Decide whether these limits fit your client:`;
}
