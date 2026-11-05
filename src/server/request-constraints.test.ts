import assert from "node:assert/strict";
import test from "node:test";
import { requestSpans, completeRequestQuotes } from "./request-constraints.ts";
import { requestSchema, reviewSchema } from "./schemas.ts";
import { buildCheckedBrief, revalidateBrief } from "./gates.ts";
import type { BriefDraft } from "./schemas.ts";
import type { CorpusSnapshot } from "./corpus.ts";

test("complete sentences fit the UTF-16 quotation bound without a 250-code-point cut", () => {
  for (const sentence of ["é".repeat(499) + ".", "😀".repeat(249) + "é.", "A ".repeat(160) + "requires terminal status before any resubmission."]) {
    const spans = requestSpans(sentence);
    assert.deepEqual(spans.map((span) => span.text), [sentence]);
    assert.equal(sentence.slice(spans[0].start, spans[0].end), sentence);
  }
  assert.equal(requestSchema.safeParse({ request: "x".repeat(501) }).success, false);
});

test("attached requests retain both quotation and attachment trust-boundary checks", () => {
  const attachmentIds = ["00000000-0000-4000-8000-000000000001"];
  assert.deepEqual(requestSchema.parse({ request: "Sandbox writes only.", attachmentIds }).attachmentIds, attachmentIds);
  assert.equal(requestSchema.safeParse({ request: "x".repeat(501), attachmentIds }).success, false);
  assert.equal(requestSchema.safeParse({ request: "Sandbox writes only.", attachmentIds: ["not-a-uuid"] }).success, false);
  assert.equal(requestSchema.safeParse({ request: "Sandbox writes only.", attachmentIds: Array(6).fill(attachmentIds[0]) }).success, false);
});

test("long sentences have stable clause spans and explicit complete coverage, including the decisive tail", () => {
  const request = `Use ${"a documented Unicode 😀 capability ".repeat(19)}; require bulk asynchronous processing and never use the retired route.`;
  const spans = requestSpans(request);
  assert.ok(spans.length > 1);
  for (const span of spans) {
    assert.ok(span.text.length <= 500);
    assert.equal(request.slice(span.start, span.end), span.text);
    assert.deepEqual(span.coverageIds, spans.map((item) => item.spanId));
    assert.ok(!/[\uD800-\uDBFF]$/u.test(span.text));
  }
  assert.deepEqual(requestSpans(request), spans);
  assert.deepEqual(completeRequestQuotes(request, [spans[0].text]), spans.map((span) => span.text));
  const target = { caseId: "case", artifactId: "artifact", versionId: "version" };
  const schema = reviewSchema({ claimIds: [], selections: [target] }, request);
  const review = schema.parse({
    constraintQuotes: { "case/artifact/version": [spans[0].spanId] },
    requestRoles: Object.fromEntries(spans.map((span) => [span.spanId, "constraint"])),
    claimVerdicts: {},
  });
  assert.ok("constraintReviews" in review);
  assert.deepEqual(review.constraintReviews[0].requestQuotes, spans.map((span) => span.text));

  const ref = { ...target, passageId: "passage" };
  const draft: BriefDraft = {
    reuse: [], verify: [], adapt: [{ ...target, disposition: "adapt", dispositionClaimId: "decision", claimIds: ["decision"] }],
    claims: [{ claimId: "decision", kind: "recommendation", text: `${spans[0].text} Check this before adapting.`, sourceRefs: [ref], requestQuotes: [spans[0].text], dependsOnClaimIds: [] }],
  };
  const requirements = { request, constraintReviews: review.constraintReviews };
  assert.deepEqual(buildCheckedBrief(draft, new Map([["decision", "supported"]]), new Set(), requirements).adapt, []);
  // A stored first-fragment inventory is no more authoritative than fresh wire output.
  const stored = { ...draft, constraintReviews: [{ ...target, requestQuotes: [spans[0].text] }], withheldClaimCount: 0 };
  const corpus = { passages: new Map([["passage", ref]]), manifest: { cases: [] } } as unknown as CorpusSnapshot;
  assert.deepEqual(revalidateBrief(stored, request, corpus).adapt, []);
});
test("assessment review roles require exact dimensions and complete every selected split sentence", () => {
  const request = `Run adapter v2 in staging with ${"an audited route ".repeat(35)}and process exactly 400 rows.`;
  const spans = requestSpans(request);
  assert.ok(spans.length > 1);
  assert.equal(new Set(spans.map((span) => span.sentenceId)).size, 1);
  const requestRoles = Object.fromEntries(spans.map((span, index) => [span.spanId, index === 0
    ? { role: "mixed", dimensions: ["environment"] }
    : { role: "uncertain", dimensions: [] }]));
  const schema = reviewSchema({ claimIds: [], artifacts: [] }, request);
  const wire = {
    requestRoles,
    missingEvidenceReview: { verdict: "supported", reason: null },
    claimJudgments: {}, decisions: {},
  };
  const review = schema.parse(wire);
  assert.ok("requestConstraints" in review);
  assert.deepEqual(review.requestRoles, spans.map((span, index) => ({
    requestQuote: span.text, role: index === 0 ? "mixed" : "uncertain",
  })));
  assert.deepEqual(review.requestConstraints, {
    product_version: [], environment: spans.map((span) => span.text), scale: [],
    identity_access: [], recovery_operations: [],
  });

  const invalid = [
    { ...wire, requestRoles: { ...requestRoles, [spans[0].spanId]: { role: "mixed", dimensions: [] } } },
    { ...wire, requestRoles: { ...requestRoles, [spans[0].spanId]: { role: "constraint", dimensions: [] } } },
    { ...wire, requestRoles: { ...requestRoles, [spans[0].spanId]: { role: "assessment_goal", dimensions: ["scale"] } } },
    { ...wire, requestRoles: { ...requestRoles, [spans[0].spanId]: { role: "uncertain", dimensions: ["scale"] } } },
    { ...wire, requestRoles: { ...requestRoles, [spans[0].spanId]: { role: "constraint", dimensions: ["scale", "scale"] } } },
    { ...wire, requestRoles: { ...requestRoles, [spans[0].spanId]: { role: "mixed", dimensions: ["not-a-dimension"] } } },
    { ...wire, requestConstraints: { product_version: [], environment: [], scale: [], identity_access: [], recovery_operations: [] } },
  ];
  for (const candidate of invalid) assert.equal(schema.safeParse(candidate).success, false);
});

test("65 request spans retain role coverage while constraint bounds stay at 64", () => {
  const request = Array(65).fill("Check status.").join(" ");
  assert.equal(requestSchema.safeParse({ request }).success, true);
  const spans = requestSpans(request);
  assert.equal(spans.length, 65);
  const assessmentSchema = reviewSchema({ claimIds: [], artifacts: [] }, request);
  const wire = (roles: Record<string, { role: string; dimensions: string[] }>) => ({
    requestRoles: roles, missingEvidenceReview: { verdict: "supported", reason: null },
    claimJudgments: {}, decisions: {},
  });
  const uncertainRoles = Object.fromEntries(spans.map((span) => [span.spanId, { role: "uncertain", dimensions: [] }]));
  const assessmentReview = assessmentSchema.parse(wire(uncertainRoles));
  assert.ok("requestConstraints" in assessmentReview);
  assert.equal(assessmentReview.requestRoles?.length, 65);
  assert.deepEqual(assessmentReview.requestConstraints, {
    product_version: [], environment: [], scale: [], identity_access: [], recovery_operations: [],
  });

  const sixtyFourConstraints = Object.fromEntries(spans.map((span, index) => [span.spanId,
    index < 64 ? { role: "constraint", dimensions: ["scale"] } : { role: "uncertain", dimensions: [] }]));
  assert.equal(assessmentSchema.safeParse(wire(sixtyFourConstraints)).success, true);
  const sixtyFiveConstraints = Object.fromEntries(spans.map((span) => [span.spanId, { role: "constraint", dimensions: ["scale"] }]));
  assert.equal(assessmentSchema.safeParse(wire(sixtyFiveConstraints)).success, false, "The normalized request constraint inventory retains its original 64-item bound.");

  const briefReview = reviewSchema({ claimIds: [], selections: [] }, request).parse({
    constraintQuotes: {},
    requestRoles: Object.fromEntries(spans.map((span) => [span.spanId, "constraint"])),
    claimVerdicts: {},
  });
  assert.equal(briefReview.requestRoles?.length, 65);
});
