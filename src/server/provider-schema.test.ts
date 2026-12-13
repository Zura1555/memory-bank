import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as z from "zod";
import Ajv2020 from "ajv/dist/2020.js";
import { OPERATION_CHECKS } from "../shared/operations.ts";
import type { Env } from "./env.ts";
import { assessmentPassageIds, loadCorpus, modelCorpus } from "./corpus.ts";
import { callModel, type ModelStage } from "./model.ts";
import { assessmentCaseSources, assessmentDraftPrompt, assessmentReviewPrompt, briefDraftPrompt, briefReviewPrompt, type StagePrompt } from "./prompts.ts";
import { assessmentCaseDraftSchemaFor, assessmentCaseReviewSchemaFor, assessmentDraftSchema, assessmentRequestRolesFor, assessmentReviewTargetPartition, assessmentSynthesisReviewSchemaFor, assessmentSynthesisSchemaFor, briefDraftSchema, briefItemDraftSchemaFor, briefItemReviewSchemaFor, briefReviewClaimPartition, briefSynthesisReviewSchemaFor, composeAssessmentDraftWire, composeAssessmentReviewWire, composeBriefDraftWire, composeBriefReviewWire, openRouterSchema, parseAssessmentDraft, reviewSchema, type AssessmentReview, type BriefDraft, type ReviewTargets } from "./schemas.ts";
import { buildCheckedAssessment, buildCheckedBrief, revalidateAssessment, revalidateBrief, validateAssessmentDraft, validateArtifactReview, validateBriefDraft, validateSupportReview } from "./gates.ts";
import { validateSelections } from "./selections.ts";
import { isSourceHistoryQualification } from "./source-history.ts";
import { requestSpans } from "./request-constraints.ts";
import { repairPrompt, type RepairPlan } from "./repair.ts";

// Offline contract for the non-fine-tuned OpenAI strict-output subset used by
// the pinned OpenRouter route. Not a provider emulator or upstream acceptance.
// https://platform.openai.com/docs/guides/structured-outputs#supported-schemas
function checkProviderSubset(root: Record<string, any>) {
  const keywords = new Set(["type", "properties", "required", "additionalProperties", "$defs", "$ref", "anyOf", "enum", "minLength", "maxLength", "pattern", "items", "minItems", "maxItems"]);
  let properties = 0;
  let enumValues = 0;
  let stringBudget = 0;
  let references = 0;
  const nodes = (node: Record<string, any>, path: string) => {
    for (const key of Object.keys(node)) assert.ok(keywords.has(key), `${path}: unsupported ${key}`);
    if (node.$ref) {
      assert.match(node.$ref, /^#\/\$defs\/[^/]+$/);
      assert.ok(root.$defs?.[node.$ref.split("/")[2]], `${path}: unresolved reference`);
      // Emit pure references, not dialect-dependent assertion siblings.
      assert.deepEqual(Object.keys(node), ["$ref"], `${path}: constrained reference`);
      references++;
    } else if (node.anyOf) {
      assert.ok(node.anyOf.length > 0);
    } else {
      assert.ok(["object", "array", "string", "boolean", "null", "integer", "number"].includes(node.type), `${path}: unsupported type`);
    }
    if (node.type === "object") {
      assert.equal(node.additionalProperties, false, `${path}: object must be closed`);
      assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort(), `${path}: every property must be required`);
      properties += Object.keys(node.properties).length;
      stringBudget += Object.keys(node.properties).join("").length;
    }
    if (node.type === "array") assert.ok(node.items && !Array.isArray(node.items), `${path}: homogeneous items required`);
    if (node.enum) {
      enumValues += node.enum.length;
      const bytes = node.enum.filter((value: unknown) => typeof value === "string").join("").length;
      stringBudget += bytes;
      if (node.enum.length > 250) assert.ok(bytes <= 15_000, `${path}: large enum string limit`);
    }
    for (const [name, child] of Object.entries(node.properties ?? {})) nodes(child as Record<string, any>, `${path}/properties/${name}`);
    for (const [name, child] of Object.entries(node.$defs ?? {})) {
      stringBudget += name.length;
      nodes(child as Record<string, any>, `${path}/$defs/${name}`);
    }
    if (node.items) nodes(node.items, `${path}/items`);
    node.anyOf?.forEach((child: Record<string, any>, index: number) => nodes(child, `${path}/anyOf/${index}`));
  };
  assert.equal(root.type, "object");
  assert.equal(root.anyOf, undefined);
  nodes(root, "#");
  assert.ok(properties <= 5_000, `property budget: ${properties}`);
  assert.ok(enumValues <= 1_000, `enum budget: ${enumValues}`);
  assert.ok(stringBudget <= 120_000, `schema string budget: ${stringBudget}`);
  assert.ok(references > 0, "Exercise reused definitions, not an inlined toy schema");
  const depth = (node: Record<string, any>, parents: Set<object>): number => {
    assert.ok(!parents.has(node), "These stage schemas must have finite nesting");
    const next = new Set([...parents, node]);
    if (node.$ref) return depth(root.$defs[node.$ref.split("/")[2]], next);
    if (node.anyOf) return Math.max(...node.anyOf.map((child: Record<string, any>) => depth(child, next)));
    if (node.type === "object") return 1 + Math.max(0, ...Object.values(node.properties).map((child) => depth(child as Record<string, any>, next)));
    if (node.type === "array") return 1 + depth(node.items, next);
    return 0;
  };
  assert.ok(depth(root, new Set()) <= 10, "schema nesting budget");
}

function originalJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const generated = z.toJSONSchema(schema, {
    target: "draft-2020-12", io: "input", reused: "ref",
    override: ({ jsonSchema }) => {
      if (jsonSchema.type === "object") jsonSchema.required ??= [];
      if (jsonSchema.const !== undefined) {
        jsonSchema.enum = [jsonSchema.const];
        delete jsonSchema.const;
      }
    },
  }) as Record<string, unknown>;
  delete generated.$schema;
  return generated;
}

function assertSameAcceptance(
  baseline: Record<string, unknown>,
  compact: Record<string, unknown>,
  values: unknown[],
  context: string,
) {
  const baselineValidate = new Ajv2020({ strict: false }).compile(baseline);
  const compactValidate = new Ajv2020({ strict: false }).compile(compact);
  for (const [index, value] of values.entries()) {
    assert.equal(compactValidate(value), baselineValidate(value),
      `${context}: compact acceptance differs from original for example ${index}; compact errors: ${JSON.stringify(compactValidate.errors)}`);
  }
}

async function corpusFixture() {
  return loadCorpus({ ORIGINALS: { get: async (key: string) => {
    const path = key === "corpus/manifest.json" ? key : `corpus/originals/${key.split("/originals/")[1]}`;
    const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
    return { size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer, body: new Blob([bytes]).stream() };
  } } } as unknown as Env);
}

test("assessment-review provider schema binds role dimensions and supports 65 spans within strict limits", () => {
  const request = Array(65).fill("Check status.").join(" ");
  const spans = requestSpans(request);
  const schema = reviewSchema({ claimIds: [], artifacts: [] }, request);
  const provider = openRouterSchema("assessment_review", schema).json_schema.schema;
  checkProviderSubset(provider);
  const validate = new Ajv2020({ strict: false }).compile(provider);
  const wire = {
    requestRoles: Object.fromEntries(spans.map((span) => [span.spanId, { role: "uncertain", dimensions: [] }])),
    missingEvidenceReview: { verdict: "supported", reason: null },
    claimJudgments: {}, decisions: {},
  };
  const invalid = [
    { ...wire, requestRoles: { ...wire.requestRoles, [spans[0].spanId]: { role: "mixed", dimensions: [] } } },
    { ...wire, requestRoles: { ...wire.requestRoles, [spans[0].spanId]: { role: "constraint", dimensions: [] } } },
    { ...wire, requestRoles: { ...wire.requestRoles, [spans[0].spanId]: { role: "assessment_goal", dimensions: ["scale"] } } },
    { ...wire, requestRoles: { ...wire.requestRoles, [spans[0].spanId]: { role: "uncertain", dimensions: ["scale"] } } },
    { ...wire, requestRoles: { ...wire.requestRoles, [spans[0].spanId]: { role: "mixed", dimensions: ["scale", "environment", "identity_access", "product_version", "recovery_operations", "scale"] } } },
    { ...wire, requestConstraints: { product_version: [], environment: [], scale: [], identity_access: [], recovery_operations: [] } },
  ];
  assertSameAcceptance(originalJsonSchema(schema), provider, [wire, ...invalid], "65-span assessment review");
  for (const value of invalid) assert.equal(validate(value), false);
});


test("compact schemas preserve enum unions and correlated object alternatives", () => {
  const shared = `shared-${"s".repeat(96)}`;
  const left = `left-${"l".repeat(96)}`;
  const right = `right-${"r".repeat(96)}`;
  const enumSchema = z.strictObject({
    answer: z.union([z.enum([shared, left]), z.enum([shared, right])]),
  });
  const compactEnum = openRouterSchema("synthetic_enum_union", enumSchema).json_schema.schema;
  const enumExamples: [unknown, boolean][] = [
    [{ answer: shared }, true],
    [{ answer: left }, true],
    [{ answer: right }, true],
    [{ answer: "not-in-either-enum" }, false],
    [{ answer: null }, false],
    [{}, false],
    [{ answer: shared, extra: true }, false],
  ];
  const originalEnum = originalJsonSchema(enumSchema);
  const originalEnumValidate = new Ajv2020({ strict: false }).compile(originalEnum);
  const compactEnumValidate = new Ajv2020({ strict: false }).compile(compactEnum);
  for (const [value, expected] of enumExamples) {
    assert.equal(originalEnumValidate(value), expected, "Synthetic enum example must have its specified language.");
    assert.equal(compactEnumValidate(value), expected, "Compaction must preserve the exact enum-union language.");
  }
  assert.ok(JSON.stringify(compactEnum).length < JSON.stringify(originalEnum).length,
    "The overlapping enum union should compact without losing or adding values.");

  const correlatedSchema = z.strictObject({
    choice: z.union([
      z.strictObject({ operation: z.literal("api_adapter"), check: z.literal("client_api_access") }),
      z.strictObject({ operation: z.literal("recovery_handover"), check: z.literal("checkpoint_replay") }),
    ]),
  });
  const compactCorrelated = openRouterSchema("synthetic_correlated_union", correlatedSchema).json_schema.schema;
  const correlatedExamples: [unknown, boolean][] = [
    [{ choice: { operation: "api_adapter", check: "client_api_access" } }, true],
    [{ choice: { operation: "recovery_handover", check: "checkpoint_replay" } }, true],
    [{ choice: { operation: "api_adapter", check: "checkpoint_replay" } }, false],
    [{ choice: { operation: "recovery_handover", check: "client_api_access" } }, false],
    [{ choice: { operation: "api_adapter", check: "unknown_check" } }, false],
    [{ choice: { operation: "api_adapter" } }, false],
    [{ choice: { operation: "api_adapter", check: "client_api_access", extra: true } }, false],
  ];
  assertSameAcceptance(originalJsonSchema(correlatedSchema), compactCorrelated,
    correlatedExamples.map(([value]) => value), "correlated object alternatives");
  const correlatedValidate = new Ajv2020({ strict: false }).compile(compactCorrelated);
  for (const [value, expected] of correlatedExamples) {
    assert.equal(correlatedValidate(value), expected, "Compaction must not cross-combine correlated fields.");
  }

  for (const wrap of [
    (value: z.ZodType) => value,
    (value: z.ZodType) => z.strictObject({ values: value }),
  ]) {
    const arrays = z.strictObject({
      choice: z.union([wrap(z.array(z.literal("left"))), wrap(z.array(z.literal("right")))]),
    });
    const compact = openRouterSchema("homogeneous_alternatives", arrays).json_schema.schema;
    const boxed = wrap(z.string()) instanceof z.ZodObject;
    const values = [["left"], ["right"], ["left", "right"]].map((items) => ({
      choice: boxed ? { values: items } : items,
    }));
    assertSameAcceptance(originalJsonSchema(arrays), compact, values, "homogeneous arrays");
    const validate = new Ajv2020({ strict: false }).compile(compact);
    assert.equal(validate(values[0]), true);
    assert.equal(validate(values[1]), true);
    assert.equal(validate(values[2]), false, "Distinct array alternatives cannot admit mixed items.");
  }
});
test("all four production stages emit strict provider-subset schemas without weakening identities or cardinality", async (t) => {
  const corpus = await corpusFixture();
  const request = "Verify 450 records within six hours, only after terminal status 😀. Assess whether named read-only access for five business days is supported, and keep that access window to five business days. Assess whether the documented access procedure supports the requested duration.";
  const spans = requestSpans(request);
  const goalSpan = spans[2]!;
  const labels = assessmentPassageIds(corpus);
  const constraints = { product_version: [], environment: [], scale: [spans[0].spanId], identity_access: [spans[1].spanId], recovery_operations: [spans[0].spanId] };
  const first = corpus.manifest.cases[0];
  const firstArtifact = first.artifacts[0];
  const ownLabel = labels.get(firstArtifact.versions[0].passages[0].passageId)!;
  const foreignLabel = labels.get(first.artifacts[1].versions[0].passages[0].passageId)!;
  const elmLimitRecord = corpus.manifest.cases.flatMap((item) => item.records)
    .find((record) => record.kind === "source_fact" && record.recordId === "elm-sandbox-limitations");
  assert.ok(elmLimitRecord?.kind === "source_fact");
  const fact = (label: string) => ({ kind: "source_fact", sourceRefs: [label], requestQuotes: [], dependsOnClaimIds: [] });
  type WireRequirement = { requestQuote: string; requirement: string; checkKind: string | null };
  type WireGroup = { adaptation: { text: string; sourceRefs: string[] } | null; requirements: WireRequirement[] };
  type WireChecks = Record<string, string[] | null>;
  const requirement = (quote: string, text: string, checkKind: string | null = null) => ({
    requestQuote: quote, requirement: text, checkKind,
  });
  const group = (label: string, text: string | null, requirements: WireRequirement[]): WireGroup => ({
    adaptation: text === null ? null : { text, sourceRefs: [label] }, requirements,
  });
  const checksFor = (operation: keyof typeof OPERATION_CHECKS, label: string, obligations: WireGroup[]): WireChecks => {
    const authoredRefsByKind: Record<string, string[]> = {};
    for (const item of obligations) for (const authored of item.requirements) {
      if (authored.checkKind !== null) (authoredRefsByKind[authored.checkKind] ??= []).push(label);
    }
    return Object.fromEntries(Object.keys(OPERATION_CHECKS[operation]).map((kind) => {
      const refs = [...new Set(authoredRefsByKind[kind] ?? [])];
      const requestDriven = kind === "client_operation_limits" || kind === "completion_feasibility";
      return [kind, requestDriven ? (refs.length ? refs : null) : [...new Set([label, ...refs])]];
    }));
  };
  const wire = {
    assessmentGoals: Object.fromEntries(spans.map((span) => [span.spanId,
      span.spanId === spans[1].spanId
        ? { text: "The cited passage documents a five-business-day access procedure.", sourceRefs: [ownLabel] }
        : span.spanId === goalSpan.spanId
          ? { text: "The cited passage includes the documented access procedure.", sourceRefs: [ownLabel] }
          : null])),
    requestConstraints: constraints, clarifyingClaimIds: [],
    missingEvidenceRequests: [],
    claims: [{ ...fact(ownLabel), claimId: "historical-fact", caseId: first.caseId, outcomeEvidence: false }],
    cases: Object.fromEntries(corpus.manifest.cases.map((item, index) => [item.caseId, {
      outcome: "unknown", tier: index === 0 ? "lead" : "context",
      ...(index === 0 ? { state: "conditional", reasons: [fact(ownLabel)], comparisons: [{
        dimension: "scale", requirementQuote: spans[0].spanId, relation: "unknown",
        evidence: { sourceRefs: [ownLabel], requestQuotes: [] },
        assessment: { sourceRefs: [ownLabel], requestQuotes: [spans[0].spanId], dependsOnClaimIds: [] },
        implication: { artifactId: firstArtifact.artifactId, effect: "checked_decision" },
      }] } : {}),
      artifactWork: Object.fromEntries(item.artifacts.map((artifact, artifactIndex) => {
        const sourceHistoryPassageId = item.caseId === elmLimitRecord.caseId && artifact.artifactId === "batch-adapter-notes"
          ? elmLimitRecord.evidence[3].passageId
          : artifact.versions[0].passages[0].passageId;
        const label = labels.get(sourceHistoryPassageId)!;
        const operation = artifactIndex === 0 ? "api_adapter" : artifactIndex === 1 ? "recovery_handover" : "data_mapping";
        const quote = operation === "recovery_handover" ? spans[1].spanId : spans[0].spanId;
        const obligations = artifactIndex === 0
          ? [
            group(label, null, [requirement(spans[0].spanId, "within six hours")]),
            group(label, "Process 450 records while preserving the five-business-day access duration.", [
              requirement(spans[0].spanId, "450 records", "client_operation_limits"),
              requirement(spans[1].spanId, "five business days"),
            ]),
            group(label, "Preserve terminal status in a separate adaptation.", [
              requirement(spans[0].spanId, "terminal status"),
            ]),
          ]
          : [group(label, "Validate client compatibility before adapting this recorded procedure.", [
            requirement(quote, operation === "data_mapping" ? "450 records" : "five business days",
              operation === "data_mapping" ? "completion_feasibility" : null),
          ])];
        return [artifact.artifactId, {
          disposition: "adapt", operation, historicalEvidence: [label],
          obligations, checks: checksFor(operation, label, obligations),
        }];
      })),
    }])),
  };
  const unchangedDrafts = ["reuse", "verify"].map((disposition) => {
    const value = structuredClone(wire);
    const work = value.cases[first.caseId].artifactWork[firstArtifact.artifactId];
    work.disposition = disposition;
    work.obligations = [group(ownLabel, null, [requirement(spans[0].spanId, "within six hours")])];
    work.checks = disposition === "reuse" ? {} : checksFor("api_adapter", ownLabel, work.obligations);
    return value;
  });
  const originalFetch = globalThis.fetch;
  const exchange = async (stage: ModelStage, prompt: StagePrompt, output: unknown, check?: (schema: Record<string, any>, original: z.ZodType) => void) => {
    let schema: Record<string, any> | undefined;
    globalThis.fetch = async (_input, init) => {
      schema = JSON.parse(init!.body as string).response_format.json_schema.schema;
      return Response.json({ id: "gen-offline-contract", choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }] });
    };
    const result = await callModel({ OPENROUTER_API_KEY: "synthetic-no-network" } as Env, stage, prompt);
    if (check) {
      const original = stage === "assessment_review" || stage === "brief_review"
        ? reviewSchema(prompt.reviewTargets!, prompt.currentRequest ?? "")
        : prompt.responseSchema;
      assert.ok(original, `${stage} must expose its original Zod response schema.`);
      check(schema!, original);
    }
    return result;
  };
  const inspect = (valid: unknown, invalid: unknown[], otherValid: unknown[] = []) =>
    (schema: Record<string, any>, original: z.ZodType) => {
      checkProviderSubset(schema);
      const values = [valid, ...otherValid, ...invalid];
      assertSameAcceptance(originalJsonSchema(original), schema, values, "stage provider schema");
      const validate = new Ajv2020({ strict: false }).compile(schema);
      for (const value of [valid, ...otherValid]) assert.equal(validate(value), true, JSON.stringify(validate.errors));
      for (const [index, value] of invalid.entries()) assert.equal(validate(value), false, `Provider grammar must reject invalid draft ${index}.`);
    };
  try {
    const prompt = assessmentDraftPrompt(request, corpus);
    const gapDraft = { ...wire, missingEvidenceRequests: [{
      caseId: first.caseId, artifactId: firstArtifact.artifactId, text: "Provide current-tenant acceptance evidence; no implementation is offered.",
      sourceRefs: [ownLabel], requestQuotes: [spans[0].spanId],
    }] };
    type WireWork = {
      disposition: string | null; operation: string | null; historicalEvidence: string[];
      obligations: WireGroup[]; checks: WireChecks;
    };
    const alterFirstWork = (mutate: (work: WireWork) => void) => {
      const value = structuredClone(wire);
      mutate(value.cases[first.caseId].artifactWork[firstArtifact.artifactId] as WireWork);
      return value;
    };
    const wireWork = wire.cases[first.caseId].artifactWork[firstArtifact.artifactId] as WireWork;
    const requestTokens = [...new Set(request.match(/[\p{L}\p{N}]+/gu) ?? [])];
    const distinctRequirements = requestTokens.slice(0, 17).map((text) => {
      const span = spans.find((item) => item.text.includes(text))!;
      return requirement(span.spanId, text);
    });
    assert.equal(distinctRequirements.length, 17);
    const boundedEvidence = alterFirstWork((work) => { work.historicalEvidence = Array(16).fill(ownLabel); });
    const boundedAdaptations = alterFirstWork((work) => {
      const requirementTexts = ["450 records", "within six hours", "only after terminal status", "terminal status", "only after", "six hours", "records", "Verify"];
      work.obligations = requirementTexts.map((text) => group(ownLabel, `Apply ${text} as requested.`, [
        requirement(spans[0].spanId, text),
      ]));
      work.checks = checksFor("api_adapter", ownLabel, work.obligations);
    });
    const boundedChecks = alterFirstWork((work) => {
      work.checks.client_api_access = Array(16).fill(ownLabel);
    });
    const tooManyCheckRefs = alterFirstWork((work) => {
      work.checks.client_api_access = Array(17).fill(ownLabel);
    });
    const nullDisposition = alterFirstWork((work) => Object.assign(work, {
      disposition: null, operation: null, obligations: [], checks: {},
    }));
    const checkpointReplayMissing = structuredClone(wire);
    const missingRecoveryChecks = checkpointReplayMissing.cases[first.caseId].artifactWork[first.artifacts[1].artifactId].checks;
    assert.ok(Array.isArray(missingRecoveryChecks.witnessed_acceptance));
    delete missingRecoveryChecks.checkpoint_replay;
    const checkpointReplayNull = structuredClone(wire);
    const nullRecoveryChecks = checkpointReplayNull.cases[first.caseId].artifactWork[first.artifacts[1].artifactId].checks;
    assert.ok(Array.isArray(nullRecoveryChecks.witnessed_acceptance));
    nullRecoveryChecks.checkpoint_replay = null;
    const duplicateAcrossGroups = alterFirstWork((work) => {
      const changedGroup = work.obligations.find((item) => item.adaptation !== null)!;
      const requirement = structuredClone(changedGroup.requirements.find((item) => item.checkKind === null)!);
      work.obligations.push(group(ownLabel, null, [requirement]));
    });
    const allNullAdaptations = alterFirstWork((work) => {
      for (const group of work.obligations) group.adaptation = null;
    });
    const runtimeInvalidDrafts = [
      duplicateAcrossGroups,
      allNullAdaptations,
      alterFirstWork((work) => { work.checks.client_operation_limits = null; }),
      alterFirstWork((work) => { work.obligations[1]!.requirements[0]!.checkKind = null; }),
    ];
    const tooManyGroupRequirements = alterFirstWork((work) => {
      work.obligations = [group(ownLabel, `Apply ${distinctRequirements.map((item) => item.requirement).join(", ")}.`, distinctRequirements)];
      work.checks = checksFor("api_adapter", ownLabel, work.obligations);
    });
    const acceptedDrafts = [boundedEvidence, boundedAdaptations, boundedChecks, nullDisposition, ...unchangedDrafts];
    const invalidDrafts = [
      (() => { const value = structuredClone(wire); delete value.assessmentGoals[goalSpan.spanId]; return value; })(),
      (() => { const value = structuredClone(wire); Object.assign(value.assessmentGoals, { "unknown-span": null }); return value; })(),
      (() => { const value = structuredClone(wire); value.assessmentGoals[goalSpan.spanId]!.sourceRefs = []; return value; })(),
      (() => { const value = structuredClone(wire); value.assessmentGoals[goalSpan.spanId]!.sourceRefs = ["unknown-passage"]; return value; })(),
      (() => { const value = structuredClone(wire); value.assessmentGoals[goalSpan.spanId]!.sourceRefs = Array(17).fill(ownLabel); return value; })(),
      (() => { const value = structuredClone(wire); value.assessmentGoals[goalSpan.spanId]!.text = "x".repeat(1_201); return value; })(),
      { ...gapDraft, missingEvidenceRequests: gapDraft.missingEvidenceRequests.map((item) => ({ ...item, requestQuotes: [] })) },
      ...unchangedDrafts.map((draft) => {
        const value = structuredClone(draft);
        value.cases[first.caseId].artifactWork[firstArtifact.artifactId].obligations.push(structuredClone(wireWork.obligations[1]!));
        return value;
      }),
      alterFirstWork((work) => { work.disposition = "reuse"; work.checks = { ...wireWork.checks }; }),
      alterFirstWork((work) => {
        work.disposition = "reuse";
        work.checks = {};
        work.obligations = [group(ownLabel, null, [requirement(spans[0].spanId, "450 records", "client_operation_limits")])];
      }),
      alterFirstWork((work) => { work.disposition = "verify"; work.obligations = [wireWork.obligations[1]!]; }),
      alterFirstWork((work) => { work.obligations = []; }),
      ...[0, 17].map((count) => alterFirstWork((work) => { work.historicalEvidence = Array(count).fill(ownLabel); })),
      alterFirstWork((work) => { work.historicalEvidence = [foreignLabel]; }),
      alterFirstWork((work) => { delete (work as Partial<WireWork>).obligations; }),
      alterFirstWork((work) => { work.obligations = Array(17).fill(work.obligations[0]!); }),
      tooManyGroupRequirements,
      tooManyCheckRefs,
      alterFirstWork((work) => { delete work.checks.client_api_access; }),
      alterFirstWork((work) => { work.checks.client_api_access = null; }),
      alterFirstWork((work) => { work.checks.client_api_access = []; }),
      alterFirstWork((work) => { work.checks.client_api_access = [foreignLabel]; }),
      alterFirstWork((work) => { delete work.checks.client_operation_limits; }),
      alterFirstWork((work) => Object.assign(work, { checks: [] })),
      alterFirstWork((work) => Object.assign(work, { checks: { client_api_access: { sourceRefs: [ownLabel] } } })),
      ...[
        (work: WireWork) => { work.obligations[1]!.requirements[0]!.checkKind = "completion_feasibility"; },
        (work: WireWork) => { Object.assign(work.obligations[1]!.requirements[0]!, { checkSourceRefs: [] }); },
        (work: WireWork) => { Object.assign(work.obligations[1]!.requirements[0]!, { checkSourceRefs: [foreignLabel] }); },
        (work: WireWork) => { work.obligations[1]!.adaptation!.sourceRefs = [foreignLabel]; },
        (work: WireWork) => { work.obligations[1]!.adaptation!.sourceRefs = []; },
        (work: WireWork) => { work.obligations[1]!.requirements[0]!.requestQuote = "unknown-span"; },
        (work: WireWork) => { work.obligations[1]!.requirements[0]!.requirement = ""; },
        (work: WireWork) => { work.obligations[1]!.requirements[0]!.requirement = "x".repeat(501); },
        (work: WireWork) => { work.obligations[1]!.requirements = []; },
        (work: WireWork) => { Object.assign(work.obligations[0]!.requirements[0]!, { checkSourceRefs: [ownLabel] }); },
        (work: WireWork) => { work.operation = "not-an-operation"; },
        (work: WireWork) => { Object.assign(work, { operation: undefined }); },
        (work: WireWork) => { work.operation = null; },
        (work: WireWork) => { work.disposition = null; },
        (work: WireWork) => { Object.assign(work, { disposition: null, operation: null }); },
        (work: WireWork) => { Object.assign(work, { requestQuotes: [spans[0].spanId] }); },
        (work: WireWork) => { Object.assign(work, { adaptations: [wireWork.obligations[1]!.adaptation] }); },
        (work: WireWork) => { Object.assign(work.obligations[1]!.adaptation!, { obligations: [] }); },
        (work: WireWork) => { Object.assign(work.obligations[1]!.requirements[0]!, { requestQuotes: [spans[0].spanId] }); },
        (work: WireWork) => { Object.assign(work.obligations[1]!.requirements[0]!, { requiresAdaptation: true }); },
        (work: WireWork) => { Object.assign(work.obligations[1]!.requirements[0]!, { adaptationIndexes: ["0"] }); },
        (work: WireWork) => { Object.assign(work.obligations[1]!.requirements[0]!, { checkIndexes: ["0"] }); },
        (work: WireWork) => { Object.assign(work.checks, { text: "Provider-authored check text." }); },
        (work: WireWork) => { Object.assign(work.obligations[0]!, { requiresAdaptation: false }); },
        (work: WireWork) => { work.obligations = [{ requestQuote: spans[0].spanId, requirement: "450 records", checkKind: null, checkSourceRefs: [] } as unknown as WireGroup]; },
      ].map((mutate) => alterFirstWork(mutate)),
      (() => {
        const value = structuredClone(wire);
        const mappingWork = value.cases[first.caseId].artifactWork[first.artifacts[2].artifactId];
        mappingWork.checks.completion_feasibility = [foreignLabel];
        return value;
      })(),
      (() => { const value = structuredClone(wire); value.cases[first.caseId].reasons![0]!.sourceRefs = [ownLabel, ownLabel]; return value; })(),
      (() => { const value = structuredClone(wire); value.cases[first.caseId].comparisons![0]!.evidence.sourceRefs = [ownLabel, ownLabel]; return value; })(),
      (() => { const value = structuredClone(wire); value.claims[0]!.sourceRefs = [ownLabel, ownLabel]; return value; })(),
      (() => { const value = structuredClone(wire); value.requestConstraints.scale = ["unknown-span"]; return value; })(),
      (() => { const value = structuredClone(wire); delete value.cases[first.caseId]; return value; })(),
      { ...wire, invented: true },
    ];
    let normalized: unknown;
    await t.test("assessment_draft", async (stageTest) => {
      normalized = (await exchange("assessment_draft", prompt, wire, inspect(wire, [...invalidDrafts, checkpointReplayMissing, checkpointReplayNull], [
        gapDraft, ...acceptedDrafts, ...runtimeInvalidDrafts,
      ]))).output;
      for (const value of acceptedDrafts) await exchange("assessment_draft", prompt, value);
      for (const [index, value] of invalidDrafts.entries()) {
        await assert.rejects(exchange("assessment_draft", prompt, value), { code: "MODEL_OUTPUT_SCHEMA_INVALID" }, `Invalid draft ${index} must fail closed.`);
      }
      for (const value of runtimeInvalidDrafts) {
        await assert.rejects(exchange("assessment_draft", prompt, value), { code: "MODEL_OUTPUT_SCHEMA_INVALID" });
      }
      await stageTest.test("conditional handover rejects missing or null checkpoint replay despite witnessed acceptance", async () => {
        for (const value of [checkpointReplayMissing, checkpointReplayNull]) {
          await assert.rejects(exchange("assessment_draft", prompt, value), { code: "MODEL_OUTPUT_SCHEMA_INVALID" },
            "A conditional handover cannot proceed to review when checkpoint replay is absent.");
        }
      });
      await assert.rejects(exchange("assessment_draft", prompt, alterFirstWork((work) => {
        work.obligations[1]!.requirements[0]!.requirement = "a condition not stated in the request";
      })), { code: "MODEL_OUTPUT_SCHEMA_INVALID" });
      const adaptationRequirementTexts = ["450 records", "within six hours", "only after terminal status", "terminal status", "only after", "six hours", "records", "Verify", "status"];
      const withAdaptationCount = (count: number) => {
        const value = structuredClone(wire);
        const work = value.cases[first.caseId].artifactWork[firstArtifact.artifactId];
        work.obligations = adaptationRequirementTexts.slice(0, count).map((text) => group(ownLabel, `Apply ${text} as requested.`, [
          requirement(spans[0].spanId, text),
        ]));
        work.checks = checksFor("api_adapter", ownLabel, work.obligations);
        return value;
      };
      const eightAdaptations = withAdaptationCount(8);
      const nineAdaptations = withAdaptationCount(9);
      await exchange("assessment_draft", prompt, eightAdaptations, inspect(eightAdaptations, []));
      await assert.rejects(exchange("assessment_draft", prompt, nineAdaptations), { code: "MODEL_OUTPUT_SCHEMA_INVALID" });
      const extendedRequest = `${request} ${Array.from({ length: 6 }, (_, index) => `Extra requirement ${index}.`).join(" ")}`;
      const extendedSpans = requestSpans(extendedRequest);
      assert.equal(extendedSpans.length, 9);
      const extendedGoalSpan = extendedSpans.find((span) => span.text === goalSpan.text)!;
      const extendedMixedSpan = extendedSpans.find((span) => span.text === spans[1].text)!;
      const requirementPairs = extendedSpans.map((_span, index) => index === 0
        ? ["450 records", "within six hours", "terminal status"]
        : index === 1
          ? ["five business days", "read-only access"]
          : index === 2 ? []
            : [`Extra requirement ${index - 3}`, `requirement ${index - 3}`]);
      const withTotalRequirements = (count: number) => {
        const value = structuredClone(wire);
        value.assessmentGoals = Object.fromEntries(extendedSpans.map((span) => [span.spanId,
          span.spanId === extendedMixedSpan.spanId
            ? { text: "The cited passage documents a five-business-day access procedure.", sourceRefs: [ownLabel] }
            : span.spanId === extendedGoalSpan.spanId
              ? { text: "The cited passage includes the documented access procedure.", sourceRefs: [ownLabel] }
              : null]));
        const work = value.cases[first.caseId].artifactWork[firstArtifact.artifactId];
        let remaining = count;
        work.obligations = [];
        for (const [index, span] of extendedSpans.entries()) {
          if (remaining === 0) break;
          const texts = requirementPairs[index]!.slice(0, Math.min(remaining, requirementPairs[index]!.length));
          if (!texts.length) continue;
          const requirements = texts.map((text) => requirement(span.spanId, text));
          work.obligations.push(group(ownLabel, index === 0 ? "Process 450 records within six hours, only after terminal status." : null, requirements));
          remaining -= texts.length;
        }
        assert.equal(remaining, 0);
        work.checks = checksFor("api_adapter", ownLabel, work.obligations);
        return value;
      };
      const sixteenRequirements = withTotalRequirements(16);
      const seventeenRequirements = withTotalRequirements(17);
      const extendedPrompt = assessmentDraftPrompt(extendedRequest, corpus);
      await exchange("assessment_draft", extendedPrompt, sixteenRequirements, inspect(sixteenRequirements, []));
      await assert.rejects(exchange("assessment_draft", extendedPrompt, seventeenRequirements), { code: "MODEL_OUTPUT_SCHEMA_INVALID" });
      const boundedDraft = parseAssessmentDraft(prompt.responseSchema!.parse(boundedEvidence), corpus);
      assert.equal(validateAssessmentDraft(boundedDraft, request, corpus).size, 0, "Repeated evidence labels must not create duplicate server-owned claim identities.");
    });
    await t.test("scoped assessment repair stays within the strict provider subset", async () => {
      const path = ["cases", first.caseId, "artifactWork", firstArtifact.artifactId];
      const repairPlan: RepairPlan = {
        editablePaths: [path],
        defects: [{ code: "unsupported_check", path, message: "The independently reviewed check was rejected." }],
      };
      const repair = repairPrompt(prompt, wire, repairPlan);
      const validPatch = { slot_1: wire.cases[first.caseId].artifactWork[firstArtifact.artifactId] };
      const reply = await exchange("assessment_draft", repair, validPatch, inspect(validPatch, [
        {}, { ...validPatch, slot_2: "foreign" }, wire,
      ]));
      assert.deepEqual(reply.output, prompt.responseSchema!.parse(wire));
      assert.deepEqual(reply.rawOutput, validPatch, "The captured provider payload remains the raw scoped patch.");
    });
    // Continue inspecting the other stages even when the subset regression is red.
    const draft = parseAssessmentDraft(normalized ?? prompt.responseSchema!.parse(wire), corpus);
    assert.deepEqual(draft.assessmentGoals?.map(({ requestQuote, claimId }) => ({ requestQuote, claimId })), [
      { requestQuote: spans[1].text, claimId: "assessment-goal-0" },
      { requestQuote: goalSpan.text, claimId: "assessment-goal-1" },
    ]);
    for (const [index, quote] of [spans[1].text, goalSpan.text].entries()) {
      const goalClaim = draft.claims.find((claim) => claim.claimId === `assessment-goal-${index}`)!;
      assert.equal(goalClaim.kind, "interpretation");
      assert.deepEqual(goalClaim.requestQuotes, [quote]);
      assert.deepEqual(goalClaim.sourceRefs.map((ref) => ref.passageId), [firstArtifact.versions[0].passages[0].passageId]);
      assert.ok(goalClaim.dependsOnClaimIds.every((claimId) => draft.claims.find((claim) =>
        claim.claimId === claimId)?.kind === "source_fact"));
    }
    const apiWork = draft.cases[0].artifactWork[0];
    const handoverWork = draft.cases[0].artifactWork[1];
    const apiDecision = apiWork.decision;
    assert.deepEqual(apiDecision.adaptations.map(({ requestQuotes }) => requestQuotes), [[spans[0].text, spans[1].text], [spans[0].text]]);
    assert.deepEqual(apiDecision.obligations.map(({ requestQuote, requirement, requiresAdaptation, adaptationClaimIds }) =>
      [requestQuote, requirement, requiresAdaptation, adaptationClaimIds]), [
      [spans[0].text, "within six hours", false, []],
      [spans[0].text, "450 records", true, ["artifact-0-0-adapt-0"]],
      [spans[1].text, "five business days", true, ["artifact-0-0-adapt-0"]],
      [spans[0].text, "terminal status", true, ["artifact-0-0-adapt-1"]],
    ]);
    const boundCheck = apiDecision.checks.find((check) => check.kind === "client_operation_limits");
    assert.ok(boundCheck);
    assert.deepEqual(boundCheck.requestQuotes, [spans[0].text]);
    assert.deepEqual(boundCheck.sourceRefs.map((ref) => ref.artifactId), [firstArtifact.artifactId]);
    const boundCheckClaimId = apiDecision.obligations[1].checkClaimIds[0]!;
    assert.ok(apiWork.verificationClaimIds.includes(boundCheckClaimId));
    assert.deepEqual(apiDecision.obligations.map(({ checkClaimIds }) => checkClaimIds), [
      [], [boundCheckClaimId], [], [],
    ]);
    const boundCheckClaim = draft.claims.find((claim) => claim.claimId === boundCheckClaimId)!;
    assert.equal(boundCheckClaim.kind, "recommendation");
    assert.equal(boundCheckClaim.text, boundCheck.text);
    assert.deepEqual(boundCheckClaim.sourceRefs, boundCheck.sourceRefs);
    assert.deepEqual(boundCheckClaim.requestQuotes, [spans[0].text]);
    const operationClaimId = "artifact-0-0-operation";
    assert.ok(apiWork.claimIds.includes(operationClaimId));
    const operationClaim = draft.claims.find((claim) => claim.claimId === operationClaimId)!;
    assert.equal(operationClaim.kind, "interpretation");
    assert.ok(operationClaim.dependsOnClaimIds.length > 0);
    assert.ok(operationClaim.dependsOnClaimIds.every((claimId) => {
      const factClaim = draft.claims.find((claim) => claim.claimId === claimId);
      return factClaim?.kind === "source_fact" && factClaim.sourceRefs.every((ref) => ref.caseId === first.caseId && ref.artifactId === firstArtifact.artifactId);
    }));
    assert.deepEqual(operationClaim.sourceRefs, apiWork.decision.historicalEvidence);
    assert.ok(apiWork.decision.checks.every((check) => check.sourceRefs.every((ref) => ref.caseId === first.caseId && ref.artifactId === firstArtifact.artifactId)));
    assert.ok(handoverWork.decision.checks.every((check) => check.sourceRefs.every((ref) => ref.caseId === first.caseId && ref.artifactId === first.artifacts[1].artifactId)));
    const reviewPrompt = assessmentReviewPrompt(request, corpus, draft);
    // The reviewer must read the same labels its schema lets it cite.
    const reviewData = reviewPrompt.untrustedData as { historicalContext: { corpus: { artifacts: { versions: { passages: { passageId: string }[] }[] }[] }[]; reviewTargets: object } };
    const suppliedLabels = reviewData.historicalContext.corpus.flatMap((item) => item.artifacts.flatMap((artifact) => artifact.versions.flatMap((version) => version.passages.map((passage) => passage.passageId))));
    assert.deepEqual(suppliedLabels.sort(), Object.keys(reviewPrompt.reviewTargets!.sourceRefs!).sort());
    assert.equal("sourceRefs" in JSON.parse(JSON.stringify(reviewData.historicalContext.reviewTargets)), false);
    assert.ok(reviewPrompt.reviewTargets!.claimIds.includes(operationClaimId));
    assert.ok(reviewPrompt.reviewTargets!.artifacts![0].claimIds.history.includes(operationClaimId));
    const requestRoles = Object.fromEntries(spans.map((span, index) => [span.spanId, index === 2
      ? { role: "assessment_goal", dimensions: [] }
      : index === 1 ? { role: "mixed", dimensions: ["identity_access"] }
        : { role: "constraint", dimensions: ["scale", "recovery_operations"] }]));
    const reviewWire: Record<string, any> = {
      requestRoles,
      missingEvidenceReview: { verdict: "supported", reason: null },
      decisions: Object.fromEntries(reviewPrompt.reviewTargets!.artifacts!.map((item) => [`${item.caseId}/${item.artifactId}`, { disposition: item.disposition, role: "starting_point", verdict: "supported", reasons: [] }])),
      claimJudgments: Object.fromEntries(reviewPrompt.reviewTargets!.claimIds.map((claimId) => [claimId, { verdict: "supported", reason: null }])),
    };
    const operationRejectedWire = structuredClone(reviewWire);
    operationRejectedWire.claimJudgments[operationClaimId] = {
      verdict: "unsupported",
      reason: { explanation: "Synthetic historical interpretation is unsupported.", sourceRefs: [ownLabel], requestQuotes: [] },
    };
    const checkClaimId = boundCheckClaimId;
    const decisionKey = `${first.caseId}/${firstArtifact.artifactId}`;
    const checkRejectedWire = structuredClone(reviewWire);
    checkRejectedWire.claimJudgments[checkClaimId] = {
      verdict: "unsupported",
      reason: { explanation: "Synthetic prerequisite lacks independent support.", sourceRefs: [ownLabel], requestQuotes: [spans[0].spanId] },
    };
    let review: AssessmentReview | undefined;
    await t.test("assessment_review", async () => {
      const missing = structuredClone(reviewWire); delete missing.claimJudgments[draft.claims[0].claimId];
      const short = structuredClone(reviewWire); delete short.decisions[Object.keys(short.decisions)[0]];
      const long = structuredClone(reviewWire); long.decisions["foreign/artifact"] = Object.values(long.decisions)[0];
      const missingReason = structuredClone(checkRejectedWire);
      missingReason.claimJudgments[checkClaimId] = { verdict: "unsupported", reason: null };
      const unknownQuote = structuredClone(checkRejectedWire);
      unknownQuote.claimJudgments[checkClaimId].reason.requestQuotes = ["unknown-span"];
      const wrongCategory = structuredClone(reviewWire);
      wrongCategory.decisions[decisionKey].reasons = [{
        target: "check", claimId: checkClaimId, explanation: "Model-authored claim defect is forbidden.",
        sourceRefs: [ownLabel], requestQuotes: [spans[0].spanId],
      }];
      const supportedWithReason = structuredClone(reviewWire);
      supportedWithReason.claimJudgments[checkClaimId] = {
        verdict: "supported",
        reason: { explanation: "Supported finding with rejection reason.", sourceRefs: [ownLabel], requestQuotes: [] },
      };
      const foreign = structuredClone(reviewWire); foreign.claimJudgments.foreign = { verdict: "supported", reason: null };
      const missingAnswerReview = structuredClone(reviewWire); delete missingAnswerReview.missingEvidenceReview;
      const contradictoryAnswerReview = { ...reviewWire, missingEvidenceReview: { verdict: "supported", reason: {
        explanation: "A supported complete answer cannot own a negative reason.", sourceRefs: [ownLabel], requestQuotes: [],
      } } };
      const missingRole = structuredClone(reviewWire); delete missingRole.requestRoles[spans[0].spanId];
      const unknownRoleKey = structuredClone(reviewWire); Object.assign(unknownRoleKey.requestRoles, { "unknown-span": { role: "constraint", dimensions: ["scale"] } });
      const unknownRole = structuredClone(reviewWire); unknownRole.requestRoles[spans[0].spanId].role = "not-a-role";
      const mixedWithoutDimensions = structuredClone(reviewWire); mixedWithoutDimensions.requestRoles[spans[1].spanId].dimensions = [];
      const constraintWithoutDimensions = structuredClone(reviewWire); constraintWithoutDimensions.requestRoles[spans[0].spanId].dimensions = [];
      const goalWithDimensions = structuredClone(reviewWire); goalWithDimensions.requestRoles[spans[2].spanId].dimensions = ["scale"];
      const legacyInventory = { ...reviewWire, requestConstraints: constraints };
      const invalid = [missing, short, long, missingReason, unknownQuote, wrongCategory, supportedWithReason, foreign, missingAnswerReview, contradictoryAnswerReview, missingRole, unknownRoleKey, unknownRole, mixedWithoutDimensions, constraintWithoutDimensions, goalWithDimensions, legacyInventory];
      const duplicateDimension = structuredClone(reviewWire);
      duplicateDimension.requestRoles[spans[0].spanId].dimensions = ["scale", "scale"];
      review = (await exchange("assessment_review", reviewPrompt, reviewWire, inspect(reviewWire, invalid, [operationRejectedWire, checkRejectedWire]))).output as AssessmentReview;
      for (const value of invalid) await assert.rejects(exchange("assessment_review", reviewPrompt, value), { code: "MODEL_OUTPUT_SCHEMA_INVALID" });
      await assert.rejects(exchange("assessment_review", reviewPrompt, duplicateDimension), { code: "MODEL_OUTPUT_SCHEMA_INVALID" });
    });
    review ??= (await exchange("assessment_review", reviewPrompt, reviewWire)).output as AssessmentReview;
    assert.deepEqual(review.requestRoles, spans.map((span, index) => ({
      requestQuote: span.text, role: index === 2 ? "assessment_goal" : index === 1 ? "mixed" : "constraint",
    })));
    assert.deepEqual(review.requestConstraints, {
      product_version: [], environment: [], scale: [spans[0].text],
      identity_access: [spans[1].text], recovery_operations: [spans[0].text],
    });
    const checked = buildCheckedAssessment(draft, validateSupportReview(draft.claims.filter((claim) => reviewPrompt.reviewTargets!.claimIds.includes(claim.claimId)), review), validateAssessmentDraft(draft, request, corpus), corpus, validateArtifactReview(draft, review), { request, constraints: review.requestConstraints, missingEvidenceReview: review.missingEvidenceReview, requestRoles: review.requestRoles });
    const reread = revalidateAssessment(checked, request, corpus);
    const qualifiedWork = draft.cases.find((item) => item.caseId === elmLimitRecord.caseId)!.artifactWork
      .find((work) => work.artifactId === "batch-adapter-notes")!;
    const changedObligation = qualifiedWork.decision.obligations.find((item) => item.requiresAdaptation)!;
    const obligationClaim = draft.claims.find((claim) => claim.claimId === changedObligation.claimId)!;
    const qualifierId = obligationClaim.dependsOnClaimIds.find((claimId) => claimId.startsWith("source-history-"))!;
    const qualifier = draft.claims.find((claim) => claim.claimId === qualifierId)!;
    assert.equal(isSourceHistoryQualification(corpus, qualifier), true);
    const persistedObligation = reread.claims.find((claim) => claim.claimId === obligationClaim.claimId)!;
    assert.ok(persistedObligation.dependsOnClaimIds.includes(qualifierId));
    assert.equal(reread.artifactReviews.find((item) => item.artifactId === "batch-adapter-notes")!
      .claimFindings.find((finding) => finding.claimId === obligationClaim.claimId)!.verdict, "supported");
    assert.ok(obligationClaim.dependsOnClaimIds.includes(qualifiedWork.dispositionClaimId));
    assert.ok(obligationClaim.dependsOnClaimIds.some((claimId) => qualifiedWork.claimIds
      .some((ownClaimId) => ownClaimId === claimId && ownClaimId.includes("-adapt-"))));
    const qualifiedSelection = [{
      caseId: elmLimitRecord.caseId,
      artifactId: "batch-adapter-notes",
      versionId: elmLimitRecord.evidence[3].versionId,
      passageIds: [elmLimitRecord.evidence[3].passageId],
    }];
    assert.deepEqual(validateSelections(qualifiedSelection, reread, corpus), qualifiedSelection,
      "A valid source-history qualifier may remain an extra dependency of obligation coverage through reread and selection.");
    const canonicalApiReview = reread.artifactReviews.find((item) => item.artifactId === firstArtifact.artifactId)!;
    assert.ok(canonicalApiReview.decision.checks.every((check) => check.sourceRefs.every((ref) => ref.caseId === first.caseId && ref.artifactId === firstArtifact.artifactId)));
    const independentOperationReview = reviewSchema(reviewPrompt.reviewTargets!, request).parse(operationRejectedWire) as AssessmentReview;
    const rejectedOperation = buildCheckedAssessment(draft, validateSupportReview(draft.claims.filter((claim) => reviewPrompt.reviewTargets!.claimIds.includes(claim.claimId)), independentOperationReview), validateAssessmentDraft(draft, request, corpus), corpus, validateArtifactReview(draft, independentOperationReview), { request, constraints: independentOperationReview.requestConstraints, missingEvidenceReview: independentOperationReview.missingEvidenceReview, requestRoles: independentOperationReview.requestRoles });
    assert.equal(rejectedOperation.cases[0].artifactWork.find((work) => work.artifactId === firstArtifact.artifactId)?.disposition, null);
    const selected = first.artifacts.slice(0, 2).map((artifact) => ({ caseId: first.caseId, artifactId: artifact.artifactId, versionId: artifact.versions[0].versionId, passageIds: [artifact.versions[0].passages[0].passageId] }));
    assert.deepEqual(validateSelections(selected, reread, corpus), selected,
      "The provider-normalized multi-span adaptation remains selectable after independent review and reread.");
    const keys = selected.map((item) => `${item.caseId}/${item.artifactId}/${item.versionId}`);
    const briefWire = { items: Object.fromEntries(selected.map((item) => {
      const label = labels.get(item.passageIds[0])!;
      return [`${item.caseId}/${item.artifactId}/${item.versionId}`, {
        disposition: "adapt",
        recommendation: { text: "Validate client compatibility before adapting this recorded procedure.", sourceRefs: [label] },
        requestRecommendations: Object.fromEntries(spans.map((span) => [
          span.spanId, span.spanId === goalSpan.spanId ? null : {
            text: span.spanId === spans[1].spanId
              ? "Maintain named read-only access for five business days while checking source support."
              : "Confirm the request before using this procedure.",
            sourceRefs: [label],
          },
        ])),
        claims: [{ text: "The selected source records an adapter workflow.", sourceRefs: [label] }],
      }];
    })) };
    const briefPrompt = briefDraftPrompt(request, selected, corpus, checked);
    let brief: BriefDraft | undefined;
    await t.test("brief_draft", async () => {
      const empty = structuredClone(briefWire);
      empty.items[keys[0]].requestRecommendations[spans[0].spanId]!.sourceRefs = [];
      const foreign = structuredClone(briefWire);
      foreign.items[keys[0]].requestRecommendations[spans[0].spanId]!.sourceRefs = [foreignLabel];
      const missing = structuredClone(briefWire); delete missing.items[keys[0]];
      const bounds = [0, 17].map((count) => {
        const value = structuredClone(briefWire);
        value.items[keys[0]].recommendation.sourceRefs = Array(count).fill(ownLabel);
        return value;
      });
      const bounded = structuredClone(briefWire);
      bounded.items[keys[0]].recommendation.sourceRefs = Array(16).fill(ownLabel);
      const unknownRequestKey = structuredClone(briefWire);
      Object.assign(unknownRequestKey.items[keys[0]].requestRecommendations, { "unknown-span": null });
      const missingRequiredRecommendations = spans.map((span) => {
        const value = structuredClone(briefWire);
        delete value.items[keys[0]].requestRecommendations[span.spanId];
        return value;
      });
      const nullRequiredRecommendations = spans.slice(0, 2).map((span) => {
        const value = structuredClone(briefWire);
        Object.assign(value.items[keys[0]].requestRecommendations, { [span.spanId]: null });
        return value;
      });
      const goalAnswer = structuredClone(briefWire);
      goalAnswer.items[keys[0]].requestRecommendations[goalSpan.spanId] = { text: "Treat the assessment goal as implementation work.", sourceRefs: [ownLabel] };
      const forbiddenDependencies = [
        (() => { const value = structuredClone(briefWire); Object.assign(value.items[keys[0]].recommendation, { dependsOnClaimIds: [] }); return value; })(),
        (() => { const value = structuredClone(briefWire); Object.assign(value.items[keys[0]].claims[0], { dependsOnClaimIds: [] }); return value; })(),
        (() => {
          const value = structuredClone(briefWire);
          Object.assign(value.items[keys[0]].requestRecommendations[spans[0].spanId]!, { dependsOnClaimIds: [] });
          return value;
        })(),
      ];
      const oldRequestQuotes = [
        (() => { const value = structuredClone(briefWire); Object.assign(value.items[keys[0]].recommendation, { requestQuotes: [spans[0].spanId] }); return value; })(),
        (() => { const value = structuredClone(briefWire); Object.assign(value.items[keys[0]].claims[0], { requestQuotes: [spans[0].spanId] }); return value; })(),
        (() => {
          const value = structuredClone(briefWire);
          Object.assign(value.items[keys[0]].requestRecommendations[spans[0].spanId]!, { requestQuotes: [spans[0].spanId] });
          return value;
        })(),
      ];
      const wrongKind = structuredClone(briefWire);
      Object.assign(wrongKind.items[keys[0]].claims[0], { kind: "recommendation" });
      const legacyGlobal = { ...briefWire, claims: [] };
      const legacyMembership = structuredClone(briefWire);
      Object.assign(legacyMembership.items[keys[0]], { dispositionClaimId: "model-id", claimIds: ["model-id"] });
      const foreignItem = structuredClone(briefWire);
      Object.assign(foreignItem.items, { "foreign/artifact/version": foreignItem.items[keys[0]] });
      const invalid = [
        empty, foreign, missing, ...bounds, unknownRequestKey, goalAnswer, ...missingRequiredRecommendations,
        ...nullRequiredRecommendations, ...forbiddenDependencies, ...oldRequestQuotes,
        wrongKind, legacyGlobal, legacyMembership, foreignItem,
      ];
      brief = briefDraftSchema.parse((await exchange("brief_draft", briefPrompt, briefWire, inspect(briefWire, invalid, [bounded]))).output);
      const path = ["items", keys[0]!, "recommendation"];
      const repairPlan: RepairPlan = {
        editablePaths: [path],
        defects: [{ code: "unsupported_base_recommendation", path, message: "The base recommendation was rejected." }],
      };
      const repair = repairPrompt(briefPrompt, briefWire, repairPlan);
      const replacement = {
        ...briefWire.items[keys[0]],
        recommendation: {
          ...briefWire.items[keys[0]].recommendation,
          text: "Use the documented workflow only after verifying client compatibility.",
        },
      };
      const patch = { slot_1: replacement.recommendation };
      const expanded = {
        ...briefWire,
        items: { ...briefWire.items, [keys[0]!]: replacement },
      };
      const invalidPatches = [
        {}, { ...patch, slot_2: "foreign" },
        { slot_1: { ...patch.slot_1, sourceRefs: [] } },
        { slot_1: { ...patch.slot_1, dependsOnClaimIds: [] } },
      ];
      const reply = await exchange("brief_draft", repair, patch, inspect(patch, invalidPatches));
      assert.deepEqual(reply.output, briefPrompt.responseSchema!.parse(expanded));
      assert.deepEqual(reply.rawOutput, patch);
    });
    assert.ok(brief);
    assert.equal(brief.adapt.length, 2);
    const mixedRequirement = brief.claims.find((claim) => claim.requestQuotes.includes(spans[1].text));
    assert.ok(mixedRequirement?.text.includes("keep that access window to five business days"),
      "The operative clause in a mixed span remains intact in the checked brief.");
    assert.equal(brief.claims.some((claim) => claim.requestQuotes.includes(goalSpan.text)), false,
      "A pure assessment goal does not become implementation material.");
    assert.equal(validateBriefDraft(brief, request, selected, corpus).size, 0);
    const briefReview = briefReviewPrompt(request, selected, corpus, checked, brief);
    const briefReviewWire = {
      constraintQuotes: Object.fromEntries(keys.map((key) => [key, spans.slice(0, 2).map((span) => span.spanId)])),
      requestRoles: Object.fromEntries(Object.entries(requestRoles).map(([spanId, { role }]) => [spanId, role])),
      claimVerdicts: Object.fromEntries(brief.claims.map((item) => [item.claimId, "supported"])),
    };
    await t.test("brief_review", async () => {
      const missing = structuredClone(briefReviewWire); delete missing.claimVerdicts[brief!.claims[0].claimId];
      const quote = structuredClone(briefReviewWire); quote.constraintQuotes[keys[0]] = ["unknown-span"];
      const overflow = structuredClone(briefReviewWire); overflow.constraintQuotes[keys[0]] = Array(65).fill(spans[0].spanId);
      const missingRole = structuredClone(briefReviewWire); delete missingRole.requestRoles[spans[0].spanId];
      const unknownRoleKey = structuredClone(briefReviewWire); Object.assign(unknownRoleKey.requestRoles, { "unknown-span": "constraint" });
      const unknownRole = structuredClone(briefReviewWire); unknownRole.requestRoles[spans[0].spanId] = "not-a-role";
      const invalid = [
        missing, quote, overflow, missingRole, unknownRoleKey, unknownRole,
        { ...briefReviewWire, claimVerdicts: { ...briefReviewWire.claimVerdicts, "assessment-only": "supported" } },
        { ...briefReviewWire, constraintQuotes: { ...briefReviewWire.constraintQuotes, foreign: [] } },
      ];
      const result = (await exchange("brief_review", briefReview, briefReviewWire, inspect(briefReviewWire, invalid))).output;
      for (const value of invalid) await assert.rejects(exchange("brief_review", briefReview, value), { code: "MODEL_OUTPUT_SCHEMA_INVALID" });
      const reviewed = result as { claimReviews: { claimId: string; verdict: "supported" }[]; constraintReviews: { caseId: string; artifactId: string; versionId: string; requestQuotes: string[] }[]; requestRoles: { requestQuote: string; role: "constraint" | "assessment_goal" | "mixed" | "uncertain" }[] };
      assert.deepEqual(reviewed.requestRoles, spans.map((span, index) => ({
        requestQuote: span.text, role: index === 2 ? "assessment_goal" : index === 1 ? "mixed" : "constraint",
      })));
      const pack = buildCheckedBrief(brief!, validateSupportReview(brief!.claims, reviewed), new Set(), { request, constraintReviews: reviewed.constraintReviews, assessment: checked, requestRoles: reviewed.requestRoles });
      assert.equal(pack.adapt.length, 2);
      assert.deepEqual(revalidateBrief(pack, request, corpus, checked), pack);
    });
    assert.deepEqual(revalidateAssessment(checked, request, corpus), checked);
    assert.equal(assessmentDraftSchema.safeParse(normalized ?? prompt.responseSchema!.parse(wire)).success, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("decomposed assessment stage schemas stay within the strict provider subset", async () => {
  const corpus = await corpusFixture();
  const request = "Verify 450 records within six hours, only after terminal status. Assess whether named read-only access for five business days is supported, and keep that access window to five business days. Describe prior adapter outcomes.";
  const labels = assessmentPassageIds(corpus);
  const sources = assessmentCaseSources(modelCorpus(corpus, labels));
  checkProviderSubset(openRouterSchema("request_parse", assessmentRequestRolesFor(request)).json_schema.schema);
  for (const source of sources) {
    checkProviderSubset(openRouterSchema("case_draft", assessmentCaseDraftSchemaFor(request, source)).json_schema.schema);
  }
  checkProviderSubset(openRouterSchema("synthesis_draft", assessmentSynthesisSchemaFor(request, sources)).json_schema.schema);
});

test("decomposed substage outputs compose into the monolithic wire shape", async () => {
  const corpus = await corpusFixture();
  const request = "Check 10 records within one hour. Describe prior adapter outcomes.";
  const labels = assessmentPassageIds(corpus);
  const sources = assessmentCaseSources(modelCorpus(corpus, labels));
  const spans = requestSpans(request);
  const rolesWire = Object.fromEntries(spans.map((span) => [span.spanId, { role: "constraint", dimensions: ["scale"] }]));
  assert.doesNotThrow(() => assessmentRequestRolesFor(request).parse(rolesWire));
  const caseWires = sources.map((source) => ({
    outcome: "unknown",
    artifactWork: Object.fromEntries(source.artifacts.map((artifact) => [artifact.artifactId, {
      disposition: null, operation: null, historicalEvidence: [artifact.passageIds[0]], obligations: [], checks: {},
    }])),
    claims: [{
      claimId: `${source.caseId}-fact`, caseId: source.caseId, kind: "source_fact", outcomeEvidence: false,
      sourceRefs: [source.passageIds[0]], requestQuotes: [], dependsOnClaimIds: [],
    }],
  }));
  caseWires.forEach((wire, index) => assert.doesNotThrow(() => assessmentCaseDraftSchemaFor(request, sources[index]).parse(wire)));
  const synthesisWire = {
    assessmentGoals: Object.fromEntries(spans.map((span, index) => [span.spanId,
      index === 1 ? { text: "Prior outcomes are recorded in the cited passage.", sourceRefs: [sources[0].passageIds[0]] } : null])),
    leads: Object.fromEntries(sources.map((source) => [source.caseId, null])),
    contrasts: Object.fromEntries(sources.map((source) => [source.caseId, null])),
    clarifyingClaimIds: [],
    missingEvidenceRequests: [],
    claims: [{
      claimId: "synth-interp", caseId: sources[0].caseId, kind: "interpretation", outcomeEvidence: false,
      sourceRefs: [sources[0].passageIds[0]], requestQuotes: [spans[0].spanId], dependsOnClaimIds: [],
    }],
  };
  assert.doesNotThrow(() => assessmentSynthesisSchemaFor(request, sources).parse(synthesisWire));
  const composed = composeAssessmentDraftWire(request, sources, rolesWire, caseWires, synthesisWire);
  assert.equal(composed.claimSourceIndex.get(`${sources[3].caseId}-fact`), 3);
  assert.equal(composed.claimSourceIndex.get("synth-interp"), sources.length);
  const wire = {
    requestConstraints: {
      product_version: [], environment: [], scale: spans.map((span) => span.spanId), identity_access: [], recovery_operations: [],
    },
    assessmentGoals: synthesisWire.assessmentGoals,
    cases: Object.fromEntries(sources.map((source, index) => [source.caseId, {
      outcome: caseWires[index].outcome, artifactWork: caseWires[index].artifactWork, tier: "context",
    }])),
    clarifyingClaimIds: [],
    missingEvidenceRequests: [],
    claims: [...caseWires.flatMap((item) => item.claims), ...synthesisWire.claims],
  };
  const prompt = assessmentDraftPrompt(request, corpus);
  assert.deepEqual(prompt.responseSchema!.parse(composed.wire), prompt.responseSchema!.parse(wire));
  const conflicted = { ...synthesisWire, leads: { ...synthesisWire.leads, [sources[0].caseId]: { state: "useful", reasons: [], comparisons: [] } }, contrasts: { ...synthesisWire.contrasts, [sources[0].caseId]: { state: "partial", reasons: [], comparisons: [] } } };
  assert.throws(() => composeAssessmentDraftWire(request, sources, rolesWire, caseWires, conflicted), /ASSESSMENT_COMPOSE_TIER_CONFLICT/);
});

// Synthetic review targets shared by the decomposed-review contract tests.
function reviewTargetsFixture(request: string): { targets: ReviewTargets; wire: {
  requestRoles: Record<string, { role: string; dimensions: string[] }>;
  claimJudgments: Record<string, { verdict: string; reason: null }>;
  decisions: Record<string, { disposition: string | null; role: string; verdict: string; reasons: unknown[] }>;
  missingEvidenceReview: { verdict: string; reason: null };
} } {
  const ref = (caseId: string, artifactId: string, passageId: string) => ({ caseId, artifactId, versionId: `${artifactId}-v1`, passageId });
  const targets: ReviewTargets = {
    missingEvidenceClaimIds: ["missing-evidence-1"],
    claimIds: [
      "case-1-fact", "case-1-obligation-1", "outcome-1",
      "case-2-fact", "comparison-1-evidence",
      "missing-evidence-1", "assessment-goal-1", "clarifying-1",
    ],
    artifacts: [
      {
        caseId: "case-1", artifactId: "art-1", disposition: "adapt", operation: "api_adapter",
        claimIds: { history: ["case-1-fact"], adaptation: [], check: [], obligation: ["case-1-obligation-1"] },
      },
      {
        caseId: "case-2", artifactId: "art-2", disposition: null, operation: null,
        claimIds: { history: ["case-2-fact"], adaptation: [], check: [], obligation: [] },
      },
    ],
    sourceRefs: { e1: ref("case-1", "art-1", "p-1"), e2: ref("case-2", "art-2", "p-2") },
  };
  const supported = { verdict: "supported", reason: null };
  const spans = requestSpans(request);
  const wire = {
    requestRoles: Object.fromEntries(spans.map((span) => [span.spanId, { role: "constraint", dimensions: ["scale"] }])),
    claimJudgments: Object.fromEntries(targets.claimIds.map((claimId) => [claimId, { ...supported }])),
    decisions: Object.fromEntries((targets.artifacts ?? []).map((item) => [
      `${item.caseId}/${item.artifactId}`,
      { disposition: item.disposition, role: "starting_point", verdict: "supported", reasons: [] },
    ])),
    missingEvidenceReview: { ...supported },
  };
  return { targets, wire };
}

test("decomposed assessment review schemas stay within the strict provider subset and compose into the monolithic wire", () => {
  const request = "Check 10 records within one hour. Describe prior adapter outcomes.";
  const { targets, wire } = reviewTargetsFixture(request);
  const draft = {
    cases: [
      { caseId: "case-1", claimIds: ["case-1-fact", "missing-evidence-1"], outcomeClaimIds: ["outcome-1"], artifactWork: [{ artifactId: "art-1", claimIds: ["case-1-obligation-1", "disposition-1"], blockerClaimIds: [], verificationClaimIds: [], dispositionClaimId: "disposition-1" }] },
      { caseId: "case-2", claimIds: ["case-2-fact"], outcomeClaimIds: [], artifactWork: [{ artifactId: "art-2", claimIds: [], blockerClaimIds: [], verificationClaimIds: [], dispositionClaimId: "disposition-2" }] },
    ],
    leads: [], contrasts: [],
    comparisons: [{ caseId: "case-1", evidenceClaimId: "comparison-1-evidence", assessmentClaimId: "comparison-1-assessment", implicationClaimId: "comparison-1-implication" }],
    clarifyingClaimIds: ["clarifying-1"],
    missingEvidenceRequests: [{ claimId: "missing-evidence-1", caseId: "case-1", artifactId: "art-1" }],
  };
  const partition = assessmentReviewTargetPartition(draft as never, targets);
  assert.deepEqual(partition.caseClaimIds, [
    ["case-1-fact", "case-1-obligation-1", "outcome-1", "comparison-1-evidence"],
    ["case-2-fact"],
  ]);
  assert.deepEqual(partition.synthesisClaimIds, ["missing-evidence-1", "assessment-goal-1", "clarifying-1"]);
  assert.deepEqual(
    [...partition.caseClaimIds.flat(), ...partition.synthesisClaimIds].sort(),
    [...targets.claimIds].sort(),
    "every reviewed claim is judged by exactly one substage",
  );
  const caseTargets: ReviewTargets[] = draft.cases.map((item, index) => ({
    claimIds: partition.caseClaimIds[index],
    artifacts: (targets.artifacts ?? []).filter((artifact) => artifact.caseId === item.caseId),
    sourceRefs: Object.fromEntries(Object.entries(targets.sourceRefs ?? {}).filter(([, ref]) => ref.caseId === item.caseId)),
  }));
  const synthesisTargets: ReviewTargets = {
    claimIds: partition.synthesisClaimIds,
    missingEvidenceClaimIds: targets.missingEvidenceClaimIds,
    artifacts: [],
    sourceRefs: targets.sourceRefs,
  };
  for (const slice of caseTargets) {
    checkProviderSubset(openRouterSchema("case_review", assessmentCaseReviewSchemaFor(slice, request)).json_schema.schema);
  }
  checkProviderSubset(openRouterSchema("synthesis_review", assessmentSynthesisReviewSchemaFor(synthesisTargets, request)).json_schema.schema);
  const caseWires = caseTargets.map((slice) => ({
    claimJudgments: Object.fromEntries(slice.claimIds.map((claimId) => [claimId, wire.claimJudgments[claimId]])),
    decisions: Object.fromEntries((slice.artifacts ?? []).map((item) => [
      `${item.caseId}/${item.artifactId}`, wire.decisions[`${item.caseId}/${item.artifactId}`],
    ])),
  }));
  const synthesisWire = {
    requestRoles: wire.requestRoles,
    claimJudgments: Object.fromEntries(synthesisTargets.claimIds.map((claimId) => [claimId, wire.claimJudgments[claimId]])),
    missingEvidenceReview: wire.missingEvidenceReview,
  };
  for (const [index, caseWire] of caseWires.entries()) {
    assert.doesNotThrow(() => assessmentCaseReviewSchemaFor(caseTargets[index], request).parse(caseWire));
  }
  assert.doesNotThrow(() => assessmentSynthesisReviewSchemaFor(synthesisTargets, request).parse(synthesisWire));
  const composed = composeAssessmentReviewWire(targets, synthesisWire, caseWires);
  assert.deepEqual(
    reviewSchema(targets, request).parse(composed),
    reviewSchema(targets, request).parse(wire),
    "composed per-case + synthesis review wires must equal the monolithic review wire",
  );
});

test("decomposed brief stage schemas stay within the strict provider subset and compose into monolithic wires", async () => {
  const corpus = await corpusFixture();
  const artifacts = [...new Map([...corpus.passages.values()].map((passage) => [
    `${passage.caseId}/${passage.artifactId}/${passage.versionId}`, passage,
  ])).values()];
  const seenCases = new Set<string>();
  const picked = artifacts.filter((artifact) => !seenCases.has(artifact.caseId) && seenCases.add(artifact.caseId));
  const [first, second] = picked;
  const request = "Check 10 records within one hour. Describe prior adapter outcomes.";
  const work = (artifact: typeof first, disposition: "adapt" | "reuse", index: number) => ({
    artifactId: artifact.artifactId, disposition, claimIds: [], blockerClaimIds: [], verificationClaimIds: [], dispositionClaimId: `d-${index}`,
  });
  const reviewFor = (artifact: typeof first, disposition: "adapt" | "reuse") => ({
    caseId: artifact.caseId, artifactId: artifact.artifactId, role: "starting_point", verdict: "supported", reasons: [], claimFindings: [],
    decision: { disposition, operation: "api_adapter", historicalEvidence: [{ caseId: artifact.caseId, artifactId: artifact.artifactId, versionId: artifact.versionId, passageId: artifact.passageId }], requestQuotes: [], adaptations: [], checks: [], obligations: [] },
  });
  const assessment = {
    cases: [
      { caseId: first.caseId, claimIds: [], outcomeClaimIds: [], artifactWork: [work(first, "adapt", 1)] },
      { caseId: second.caseId, claimIds: [], outcomeClaimIds: [], artifactWork: [work(second, "reuse", 2)] },
    ],
    leads: [], contrasts: [], comparisons: [], nextActions: [], clarifyingClaimIds: [], assessmentGoals: [],
    artifactReviews: [reviewFor(first, "adapt"), reviewFor(second, "reuse")],
    claims: [], missingEvidenceRequests: [],
  };
  const selections = [first, second].map((artifact) => ({
    caseId: artifact.caseId, artifactId: artifact.artifactId, versionId: artifact.versionId, passageIds: [artifact.passageId],
  }));
  const chunks = [selections.slice(0, 1), selections.slice(1)];
  for (const chunk of chunks) {
    checkProviderSubset(openRouterSchema("brief_item_draft", briefItemDraftSchemaFor(request, selections, chunk, corpus, assessment as never)).json_schema.schema);
  }
  checkProviderSubset(openRouterSchema("brief_synthesis_review", briefSynthesisReviewSchemaFor(request)).json_schema.schema);
  const claimIds = ["brief-0-disposition", "brief-0-fact-0", "brief-1-disposition"];
  const reviewTargets: ReviewTargets = { claimIds, selections };
  const partition = briefReviewClaimPartition(
    { reuse: [], adapt: [{ caseId: first.caseId, artifactId: first.artifactId, versionId: first.versionId, disposition: "adapt", dispositionClaimId: "brief-0-disposition", claimIds: ["brief-0-disposition", "brief-0-fact-0"] }, { caseId: second.caseId, artifactId: second.artifactId, versionId: second.versionId, disposition: "reuse", dispositionClaimId: "brief-1-disposition", claimIds: ["brief-1-disposition"] }], verify: [], claims: [] } as never,
    reviewTargets,
    chunks,
  );
  assert.deepEqual(partition.itemClaimIds, [["brief-0-disposition", "brief-0-fact-0"], ["brief-1-disposition"]]);
  assert.deepEqual(partition.synthesisClaimIds, []);
  const itemReviewTargets: ReviewTargets[] = chunks.map((chunk, index) => ({ claimIds: partition.itemClaimIds[index], selections: chunk }));
  for (const slice of itemReviewTargets) {
    checkProviderSubset(openRouterSchema("brief_item_review", briefItemReviewSchemaFor(slice, request)).json_schema.schema);
  }
  // Composed draft/review wires must equal the monolithic wires byte-for-byte.
  const monolithDraftWire = { items: Object.fromEntries(selections.map((item) => [`${item.caseId}/${item.artifactId}/${item.versionId}`, { disposition: "adapt", recommendation: { text: "rec", sourceRefs: [] }, requestRecommendations: {}, claims: [] }])) };
  const chunkWires = chunks.map((chunk) => ({ items: Object.fromEntries(chunk.map((item) => [`${item.caseId}/${item.artifactId}/${item.versionId}`, monolithDraftWire.items[`${item.caseId}/${item.artifactId}/${item.versionId}`]])) }));
  assert.deepEqual(composeBriefDraftWire(selections, chunkWires), monolithDraftWire);
  const monolithReviewWire = {
    constraintQuotes: Object.fromEntries(selections.map((item) => [`${item.caseId}/${item.artifactId}/${item.versionId}`, []])),
    requestRoles: { "quote-0": "constraint" },
    claimVerdicts: Object.fromEntries(claimIds.map((claimId) => [claimId, "supported"])),
  };
  const itemReviewWires = chunks.map((chunk, index) => ({
    constraintQuotes: Object.fromEntries(chunk.map((item) => [`${item.caseId}/${item.artifactId}/${item.versionId}`, []])),
    claimVerdicts: Object.fromEntries(partition.itemClaimIds[index].map((claimId) => [claimId, "supported"])),
  }));
  assert.deepEqual(
    composeBriefReviewWire(reviewTargets, { requestRoles: monolithReviewWire.requestRoles }, itemReviewWires),
    monolithReviewWire,
    "composed item + synthesis review wires must equal the monolithic review wire",
  );
});
