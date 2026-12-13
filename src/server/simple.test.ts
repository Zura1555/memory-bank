import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { Env } from "./env.ts";
import { assessmentPassageIds, loadCorpus } from "./corpus.ts";
import { requestSpans } from "./request-constraints.ts";
import { openRouterSchema } from "./schemas.ts";
import { reviewDraftMarkdown, reviewDraftView, simpleDraftPrompt, simpleDraftSchema, simpleReviewPrompt, simpleReviewSchema, type SimpleDraft } from "./simple.ts";

async function corpusFixture() {
  return loadCorpus({ ORIGINALS: { get: async (key: string) => {
    const path = key === "corpus/manifest.json" ? key : `corpus/originals/${key.split("/originals/")[1]}`;
    const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
    return { size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer, body: new Blob([bytes]).stream() };
  } } } as unknown as Env);
}

const request = "Adapt an existing CSV field map for a sandbox import that preserves the exact supplier ID. Keep the import below 700 rows. Which record applies?";

test("simple review drafts flag unsupported work and missing coverage and are never marked checked", async () => {
  const corpus = await corpusFixture();
  const [mapSpan, limitSpan, questionSpan] = requestSpans(request).map((span) => span.spanId);
  const labels = assessmentPassageIds(corpus);
  const label = (caseId: string, artifactId: string) =>
    labels.get([...corpus.passages.values()].find((p) => p.caseId === caseId && p.artifactId === artifactId)!.passageId)!;
  const cedarMap = label("cedar-batch-import", "mapping");
  const foreign = label("grove-scoped-access", "access-checklist");
  const draft: SimpleDraft = simpleDraftSchema(request, corpus).parse({
    requestParts: [{ spanId: questionSpan, kind: "question_or_framing" }],
    conclusion: "useful_precedent",
    summary: "Cedar's mapping is a starting point.",
    items: [
      { caseId: "cedar-batch-import", artifactId: "mapping", disposition: "adapt", rationale: "Same import mapping.",
        evidence: [cedarMap, foreign], changes: [{ text: "Map the supplier ID unchanged.", spanIds: [mapSpan] }], checks: [] },
      { caseId: "elm-bulk-integration", artifactId: "batch-adapter-notes", disposition: "reuse", rationale: "Looks similar.",
        evidence: [foreign], changes: [], checks: [{ text: "Confirm tenant access.", spanIds: [] }] },
    ],
    gaps: [],
  });
  // Unknown request spans are rejected by the schema, not repaired.
  assert.throws(() => simpleDraftSchema(request, corpus).parse({ ...draft, gaps: [{ text: "x", spanIds: ["quote-0-1"] }] }));
  const review = simpleReviewSchema(request, draft).parse({
    items: { "item-0": { verdict: "supported", note: "", missingChecks: ["Reconcile accepted and rejected rows by supplier ID."] },
      "item-1": { verdict: "unsupported", note: "Different operation.", missingChecks: [] } },
    unaddressedRequirements: [], overall: "",
  });
  const view = reviewDraftView({ draft, review, reviewErrorCode: null }, request, corpus);

  assert.equal(view.checked, false);
  assert.ok(view.items.every((item) => item.status === "needs_human_review"));
  const [cedar, elm] = view.items;
  // A citation outside the item's own artifact is flagged and excluded; the exact excerpt is shown for the valid one.
  assert.deepEqual(cedar.evidence.map((ref) => ref.artifactId), ["mapping"]);
  assert.equal(cedar.evidence[0].excerpt, corpus.passages.get(cedar.evidence[0].passageId)!.excerpt);
  assert.deepEqual(cedar.flags.map((flag) => flag.code).sort(), ["invalid_citation", "missing_check", "reviewer_missing_check"]);
  assert.deepEqual(elm.flags.map((flag) => flag.code).sort(), ["invalid_citation", "no_valid_evidence", "reuse_has_open_work", "reviewer_unsupported"]);
  // Request quotations are composed from the request itself.
  assert.deepEqual(cedar.changes[0].requestQuotes, [{ spanId: mapSpan, text: "Adapt an existing CSV field map for a sandbox import that preserves the exact supplier ID." }]);
  // The 700-row limit is a requirement nobody addressed; the framing question is not a requirement.
  assert.deepEqual(view.requirements.map((item) => [item.spanId, item.addressed]), [[mapSpan, true], [limitSpan, false]]);
  assert.ok(view.globalFlags.includes("requirement_not_addressed"));

  const unreviewed = reviewDraftView({ draft, review: null, reviewErrorCode: "MODEL_PROVIDER_REJECTED" }, request, corpus);
  assert.ok(unreviewed.globalFlags.includes("not_reviewed"));
  assert.ok(unreviewed.items.every((item) => item.flags.some((flag) => flag.code === "not_reviewed")));

  const markdown = reviewDraftMarkdown(view, request);
  assert.match(markdown, /^# Unchecked review draft/);
  assert.match(markdown, /Keep the import below 700 rows\.": NOT addressed/);
  assert.match(markdown, /Proposed adapt/);
  // Outside the notice that says otherwise, nothing claims to be checked or ready.
  assert.doesNotMatch(markdown.replace(view.notice, ""), /checked recommendation|ready to reuse|\bChecked brief\b/i);
});

test("simple stage schemas stay within the strict provider subset", async () => {
  const corpus = await corpusFixture();
  const draftSchema = openRouterSchema("simple_draft", simpleDraftPrompt(request, corpus).responseSchema!).json_schema.schema;
  const draft = simpleDraftSchema(request, corpus).parse({ requestParts: [], conclusion: "unclear", summary: "s",
    items: [{ caseId: "cedar-batch-import", artifactId: "mapping", disposition: "verify", rationale: "r", evidence: ["e1"], changes: [], checks: [] }], gaps: [] });
  const reviewSchema = openRouterSchema("simple_review", simpleReviewPrompt(request, corpus, draft).responseSchema!).json_schema.schema;
  const walk = (node: Record<string, any>) => {
    if (node.type === "object") {
      assert.equal(node.additionalProperties, false);
      assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort());
    }
    for (const child of [...Object.values(node.properties ?? {}), ...Object.values(node.$defs ?? {}), ...(node.anyOf ?? []), ...(node.items ? [node.items] : [])]) walk(child as Record<string, any>);
  };
  walk(draftSchema);
  walk(reviewSchema);
  // Request-independent except for a handful of span IDs: far below the checked path's ~375 KB.
  assert.ok(JSON.stringify(draftSchema).length < 5_000, `draft schema ${JSON.stringify(draftSchema).length} bytes`);
});
