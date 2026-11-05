import type { SourceCatalogEntry, SourceRef } from "../shared/protocol.ts";

export interface SourceLookup {
  /** Catalog entry for a retained version, if loaded. */
  entry(versionId: string): SourceCatalogEntry | undefined;
  /** Human-readable case title, falling back to the case slug. */
  caseTitle(caseId: string): string;
  /** Human-readable artifact title, falling back to the artifact slug. */
  artifactTitle(ref: { caseId: string; artifactId: string; versionId?: string }): string;
  /** 1-based ordinal of the passage within its retained version, or undefined when unknown. */
  passageOrdinal(versionId: string, passageId: string): number | undefined;
  /** "Passage 3" for a known ordinal, otherwise the raw passage id. */
  passageLabel(ref: Pick<SourceRef, "versionId" | "passageId">): string;
  /** "Case title / Artifact title · Passage 3" — raw ids only as fallback. */
  refLabel(ref: SourceRef): string;
  /** "Artifact title · Passage 3" — compact label for evidence pills. */
  shortRefLabel(ref: SourceRef): string;
}

export function buildSourceLookup(sources: SourceCatalogEntry[]): SourceLookup {
  const byVersion = new Map(sources.map((source) => [source.versionId, source]));
  const caseTitles = new Map<string, string>();
  const artifactTitles = new Map<string, string>();
  const ordinals = new Map<string, number>();
  for (const source of sources) {
    caseTitles.set(source.caseId, source.caseTitle);
    artifactTitles.set(`${source.caseId}\u0000${source.artifactId}`, source.title);
    source.passages.forEach((ref, index) => ordinals.set(`${source.versionId}\u0000${ref.passageId}`, index + 1));
  }
  const caseTitle = (caseId: string) => caseTitles.get(caseId) ?? caseId;
  const artifactTitle = (ref: { caseId: string; artifactId: string; versionId?: string }) =>
    (ref.versionId ? byVersion.get(ref.versionId)?.title : undefined)
    ?? artifactTitles.get(`${ref.caseId}\u0000${ref.artifactId}`)
    ?? ref.artifactId;
  const passageOrdinal = (versionId: string, passageId: string) => ordinals.get(`${versionId}\u0000${passageId}`);
  const passageLabel = (ref: Pick<SourceRef, "versionId" | "passageId">) => {
    const ordinal = passageOrdinal(ref.versionId, ref.passageId);
    return ordinal === undefined ? ref.passageId : `Passage ${ordinal}`;
  };
  return {
    entry: (versionId) => byVersion.get(versionId),
    caseTitle,
    artifactTitle,
    passageOrdinal,
    passageLabel,
    refLabel: (ref) => `${caseTitle(ref.caseId)} / ${artifactTitle(ref)} · ${passageLabel(ref)}`,
    shortRefLabel: (ref) => `${artifactTitle(ref)} · ${passageLabel(ref)}`,
  };
}

export const emptySourceLookup: SourceLookup = buildSourceLookup([]);

type LocationValue = string | number | boolean | null | string[];

function locationValue(value: LocationValue): string {
  if (Array.isArray(value)) return value.join(", ");
  if (value === null) return "Not stated";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function locationKeyLabel(key: string): string {
  return key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase());
}

/** Renders a passage location record as labeled, human-readable entries — no internal field dumps. */
export function locationEntries(location: Record<string, LocationValue>): { label: string; value: string }[] {
  const entries: { label: string; value: string }[] = [];
  const startLine = typeof location.startLine === "number" ? location.startLine : null;
  const endLine = typeof location.endLine === "number" ? location.endLine : null;
  for (const [key, value] of Object.entries(location)) {
    if (key === "type" || key === "endLine") continue;
    if (key === "startLine") {
      if (startLine !== null) {
        const ranged = endLine !== null && endLine !== startLine;
        entries.push({ label: ranged ? "Lines" : "Line", value: ranged ? `${startLine}–${endLine}` : String(startLine) });
      }
      continue;
    }
    entries.push({ label: locationKeyLabel(key), value: locationValue(value) });
  }
  return entries;
}

/** Short nav caption for a passage: "p. 5", "Lines 3–7", or a 1-based fallback number. */
export function passageNavCaption(location: Record<string, LocationValue>, fallback: number): string {
  if (typeof location.page === "number") return `p. ${location.page}`;
  if (typeof location.startLine === "number") {
    const endLine = typeof location.endLine === "number" && location.endLine !== location.startLine ? `–${location.endLine}` : "";
    return `Line ${location.startLine}${endLine}`;
  }
  return String(fallback);
}
