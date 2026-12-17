import { pdfPages, uploadBytes } from "./uploads.ts";
import { HttpFailure } from "./errors.ts";
import type { Env } from "./env.ts";

// Extractive Q&A over one uploaded SOP PDF: no model, embedding, or network call.
// It answers only from the PDF's own text and abstains when the question uses
// terms the PDF never mentions, rather than guessing from a partial match.

export interface SopUnit { id: string; page: number; kind: "step" | "done" | "example"; step?: number; title?: string; text: string }
export interface SopSection { page: number; section: string; title: string; intro: string; units: SopUnit[] }
export type SopAnswer =
  | { kind: "answer"; page: number; section: string; title: string; intro: string; steps: (SopUnit & { match: boolean })[]; done: SopUnit | null; example: SopUnit | null; matched: string[] }
  | { kind: "no_answer"; missing: string[]; reason: "unknown_terms" | "no_match" };

// Lines from the PDF's text layer; each section page has PROCEDURE, DONE WHEN, and WORKED EXAMPLES.
export function parseSop(pages: string[]): SopSection[] {
  const sections: SopSection[] = [];
  pages.forEach((raw, index) => {
    const page = index + 1;
    const lines = raw.split("\n").map((line) => line.trim()).filter(Boolean);
    const at = lines.findIndex((line) => /^0\d\s+\S/u.test(line));
    const procedure = lines.indexOf("PROCEDURE");
    const done = lines.indexOf("DONE WHEN");
    const examples = lines.indexOf("WORKED EXAMPLES");
    if (at < 0 || procedure < at || done < procedure || examples < done) return;
    const end = lines.findIndex((line, i) => i > examples && /^(PUBLIC ANDUIN|DEMO SOP)/u.test(line));
    const units: SopUnit[] = [];
    for (let i = procedure + 1; i < done; i++) {
      const step = lines[i].match(/^(\d+)\s+(.+)$/u);
      const next = units.filter((unit) => unit.kind === "step").length + 1;
      if (step && Number(step[1]) === next) units.push({ id: `p${page}-step-${next}`, page, kind: "step", step: next, title: step[2], text: "" });
      else if (units.length) units.at(-1)!.text = `${units.at(-1)!.text} ${lines[i]}`.trim();
    }
    units.push({ id: `p${page}-done`, page, kind: "done", text: lines.slice(done + 1, examples).join(" ") });
    for (const line of lines.slice(examples + 1, end < 0 ? undefined : end)) {
      if (/^Synthetic \w+:/u.test(line)) units.push({ id: `p${page}-example-${units.filter((unit) => unit.kind === "example").length + 1}`, page, kind: "example", text: line });
      else if (units.at(-1)?.kind === "example") units.at(-1)!.text += ` ${line}`;
    }
    if (!units.some((unit) => unit.kind === "step") || units.some((unit) => !unit.text)) return;
    sections.push({ page, section: lines[at].replace(/^0\d\s+/u, ""), title: lines[at + 1], intro: lines.slice(at + 2, procedure).join(" "), units });
  });
  return sections;
}

// Words that carry no topic. Present or absent, they neither match nor block an answer.
const stopwords = new Set(("a an the and or but if then than so of to in on at by for from with without into onto about as is are was were be been being am do does did done doing "
  + "have has had having i me my we us our you your it its this that these those there here what which whom whose when where why how can could should would will shall may might must "
  + "need needs want get gets go goes going make sure happen happens happening thing things something anything someone anyone somebody anybody step steps process procedure guidance sop "
  + "please tell show help know way best right ok okay just also still really any some all each every both either other others one two first next last before after now new old "
  + "between same different differs only very more most lot not no yes up down out over under again our team handle deal say says said do supposed tell "
  + "once whether while until off see sees seen look looks okay fine stuff kind sort mean means let lets keep goes go into onto via per").split(" "));

// Synonyms collapse to one concept on both the question and the PDF side.
const concepts: [string, string[]][] = [
  ["conflict", ["disagree", "disagreement", "conflict", "conflicting", "contradict", "contradiction", "contradictory", "mismatch", "mismatched", "inconsistent", "inconsistency", "discrepancy", "discrepancie", "differ", "clash", "dispute", "disputed"]],
  ["escalate", ["escalate", "escalation", "raise", "flag"]],
  ["approve", ["approve", "approval", "approver", "signoff", "authorize", "authorization", "sign-off"]],
  // "approved" describes a document's status, not the person who approves.
  ["approved", ["approved"]],
  ["release", ["release", "launch", "golive", "go-live", "publish", "live"]],
  ["handoff", ["handoff", "handover", "hand", "handing", "hand-off"]],
  ["check", ["qa", "test", "check", "verify", "validate", "validation", "inspect", "quality", "confirm"]],
  ["recent", ["newest", "newer", "latest", "recent", "newest"]],
  ["signature", ["signature", "signer", "sign", "signatory", "signing", "signed", "unsigned"]],
  ["investor", ["investor", "lp", "subscriber"]],
  ["trust", ["trust", "trustee"]],
  ["kyc", ["kyc", "aml", "compliance"]],
  ["owner", ["who", "owner", "accountable", "responsible", "human", "person", "decide", "decision", "decision-maker", "counsel", "lawyer", "legal"]],
  ["form", ["form", "configuration", "config", "configured", "build"]],
  ["source", ["source", "brief", "pdf", "document", "doc", "version", "revision", "rev", "filename", "controlling"]],
  ["example", ["example", "scenario", "case", "synthetic"]],
  ["defect", ["defect", "bug", "issue", "error", "exception", "problem", "fail", "failure", "broken", "missing", "skip", "skipped"]],
  ["finish", ["finish", "finished", "complete", "completed", "done", "pass", "passed", "ready"]],
  ["track", ["tracker", "track", "log", "ticket", "record"]],
];
// General English that says nothing about the topic. Unlike topic words, these may be absent from the SOP.
const general = ("enough instead information info cover covers covered include includes including product tool app system platform rule rules thing "
  + "usual usually normally always never often sometimes exactly actually basically maybe probably supposed allowed okay fine good bad wrong correct "
  + "start started starting stop happen use used using work works working put take took give gave send sent run running try tried find found "
  + "able unable whole part parts point points detail kind type types time times day days week later soon today yesterday tomorrow already yet "
  + "anything everything nothing else other another such like just even though although because since unless otherwise instead whatever "
  + "own owns owned their them they true false call called contain contains count counts chosen choose chose question questions avoid "
  + "who's what's it's that's there's don't doesn't didn't can't won't i'm we're they're").split(" ");
const stopStems = new Set([...stopwords, ...general].map((word) => stem(word)));
const conceptOf = new Map(concepts.flatMap(([name, words]) => words.map((word) => [stem(word), name] as const)));
const exactConcept = new Map(concepts.flatMap(([name, words]) => words.map((word) => [word, name] as const)));
// Every page is about the form, so the word locates nothing; it neither blocks nor scores.
const background = new Set(["form", "subscription"]);

function stem(word: string): string {
  if (word.length <= 3) return word;
  return word.replace(/ies$/u, "y").replace(/(?:ing|ed|es|s)$/u, "").replace(/e$/u, "").replace(/(.)\1$/u, "$1") || word;
}

export function terms(text: string): string[] {
  return (text.toLowerCase().replace(/sign[ -]off/gu, "signoff").replace(/hand(?:ing)?[ -]off/gu, "handoff").replace(/go[ -]live/gu, "golive").replace(/(?:do|does|did)(?:n't| not) match/gu, "mismatch")
    .replace(/['’]s\b/gu, "").match(/[a-z0-9]+(?:'[a-z]+)?/gu) ?? []).filter((word) => !stopwords.has(word) && !stopStems.has(stem(word)) && !/^\d+$/u.test(word) && word.length > 1)
    .map((word) => exactConcept.get(word) ?? conceptOf.get(stem(word)) ?? stem(word));
}

export function answerFrom(sections: SopSection[], question: string): SopAnswer {
  const units = sections.flatMap((section) => section.units.map((unit) => ({ unit, section, words: new Set(terms(`${unit.title ?? ""} ${unit.text}`)) })));
  const vocabulary = new Set(units.flatMap(({ words }) => [...words]).concat(sections.flatMap((section) => terms(`${section.intro}`))));
  const asked = [...new Set(terms(question))];
  const missing = asked.filter((word) => !vocabulary.has(word));
  const scoredAsked = asked.filter((word) => vocabulary.has(word));
  // Terms the SOP never uses (e.g. "wire", "retention") mean the question is about something else.
  // Report missing terms in the viewer's own words, not as stems.
  const shown = missing.map((term) => question.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/gu)?.find((word) => terms(word)[0] === term) ?? term);
  if (!asked.length || missing.length) return { kind: "no_answer", reason: "unknown_terms", missing: shown };
  const idf = (word: string) => background.has(word) ? 0 : Math.log(1 + units.length / Math.max(1, units.filter(({ words }) => words.has(word)).length));
  const weight = (words: Set<string>) => scoredAsked.reduce((sum, word) => sum + (words.has(word) ? idf(word) : 0), 0);
  const scored = units.map((item) => ({ ...item, score: weight(item.words) }));
  const pages = sections.map((section) => {
    const mine = scored.filter((item) => item.section === section).sort((a, b) => b.score - a.score);
    const coverage = weight(new Set([...terms(`${section.section} ${section.title} ${section.intro}`), ...mine.flatMap(({ words }) => [...words])]));
    const heading = weight(new Set(terms(`${section.section} ${section.title}`)));
    return { section, mine, coverage, score: coverage + 0.5 * (mine[0]?.score ?? 0) + heading };
  }).sort((a, b) => b.score - a.score);
  const best = pages[0];
  const total = scoredAsked.reduce((sum, word) => sum + idf(word), 0);
  // The chosen section must contain most of what was asked, not one shared word.
  if (!best || total === 0 || best.coverage < 0.6 * total) return { kind: "no_answer", reason: "no_match", missing: [] };
  const stepScores = best.mine.filter((item) => item.unit.kind === "step");
  const top = Math.max(...stepScores.map((item) => item.score));
  const steps = best.section.units.filter((unit) => unit.kind === "step").map((unit) => ({ ...unit, match: top > 0 && stepScores.find((item) => item.unit === unit)!.score >= 0.75 * top }));
  const examples = best.mine.filter((item) => item.unit.kind === "example");
  return {
    kind: "answer", page: best.section.page, section: best.section.section, title: best.section.title, intro: best.section.intro, steps,
    done: best.section.units.find((unit) => unit.kind === "done") ?? null,
    example: examples[0]?.unit ?? null,
    matched: scoredAsked,
  };
}

const parsed = new Map<string, SopSection[]>();

export async function askUploadedSop(env: Env, owner: string, uploadId: string, question: string): Promise<SopAnswer & { sourceId: string; name: string }> {
  const { source, bytes } = await uploadBytes(env, owner, uploadId);
  if (source.mimeType !== "application/pdf") throw new HttpFailure(409, "SOP_PDF_REQUIRED");
  let sections = parsed.get(source.sha256);
  if (!sections) {
    sections = parseSop(await pdfPages(new Uint8Array(bytes)));
    if (parsed.size > 20) parsed.clear();
    parsed.set(source.sha256, sections);
  }
  if (!sections.length) throw new HttpFailure(422, "SOP_STRUCTURE_NOT_FOUND");
  return { ...answerFrom(sections, question), sourceId: source.id, name: source.name };
}
