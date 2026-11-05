import { useEffect, useMemo, useState } from "react";
import type { SourceCatalogEntry } from "../src/shared/protocol";
import { buildSourceLookup, emptySourceLookup, type SourceLookup } from "../src/ui/source-labels";

let catalog: SourceCatalogEntry[] | null = null;
let inflight: Promise<SourceCatalogEntry[] | null> | null = null;

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isCatalogEntry(value: unknown): value is SourceCatalogEntry {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && isText((value as SourceCatalogEntry).versionId)
    && isText((value as SourceCatalogEntry).caseId)
    && isText((value as SourceCatalogEntry).caseTitle)
    && isText((value as SourceCatalogEntry).artifactId)
    && isText((value as SourceCatalogEntry).title)
    && Array.isArray((value as SourceCatalogEntry).passages);
}

async function loadCatalog(): Promise<SourceCatalogEntry[] | null> {
  try {
    const response = await fetch("/api/sources");
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !Array.isArray((body as { sources?: unknown }).sources)) return null;
    return (body as { sources: unknown[] }).sources.filter(isCatalogEntry);
  } catch {
    return null;
  }
}

/** Shared, once-fetched public source catalog for display labels. Falls back to null on failure. */
export function useSourceCatalogEntries(): SourceCatalogEntry[] | null {
  const [entries, setEntries] = useState<SourceCatalogEntry[] | null>(catalog);
  useEffect(() => {
    if (catalog) {
      setEntries(catalog);
      return;
    }
    inflight ??= loadCatalog().then((result) => {
      catalog = result;
      return result;
    });
    let active = true;
    void inflight.then((result) => { if (active) setEntries(result); });
    return () => { active = false; };
  }, []);
  return entries;
}

/** Friendly source labels; degrades to raw identifiers while the catalog is unavailable. */
export function useSourceLookup(): SourceLookup {
  const entries = useSourceCatalogEntries();
  return useMemo(() => (entries ? buildSourceLookup(entries) : emptySourceLookup), [entries]);
}
