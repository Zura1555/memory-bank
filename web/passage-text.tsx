import { useEffect, useState } from "react";
import type { PassageView, SourceRef } from "../src/shared/protocol";
import { isPassage } from "../src/ui/passage";

// One request per passage per page load; Ask, the brief, and Sources share it.
const cache = new Map<string, Promise<PassageView | null>>();

export function loadPassage(ref: SourceRef): Promise<PassageView | null> {
  let pending = cache.get(ref.passageId);
  if (!pending) {
    pending = fetch(`/api/evidence/passages/${encodeURIComponent(ref.passageId)}`)
      .then((response) => response.ok ? response.json() as Promise<unknown> : null)
      .then((body) => isPassage(body, ref) ? body : null)
      .catch(() => null);
    pending.then((passage) => { if (!passage) cache.delete(ref.passageId); });
    cache.set(ref.passageId, pending);
  }
  return pending;
}

export function usePassage(ref: SourceRef | null): PassageView | null {
  const [passage, setPassage] = useState<PassageView | null>(null);
  const id = ref?.passageId;
  useEffect(() => {
    setPassage(null);
    if (!ref) return;
    let active = true;
    void loadPassage(ref).then((value) => { if (active) setPassage(value); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return passage;
}

const tableRow = /^\|([^|\n]+\|){2,}[^|\n]*\|?$/;

// Show a Markdown table row ("| a | b | rule |") as field chips plus its rule.
export function QuotedText({ text }: { text: string }) {
  const trimmed = text.trim();
  if (!tableRow.test(trimmed)) return <>{text}</>;
  const cells = trimmed.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
  if (cells.every((cell) => /^:?-+:?$/.test(cell) || cell === "")) return <span className="answer-quoted-row answer-quoted-divider">Table divider</span>;
  return <span className="answer-quoted-row">{cells.map((cell, index) => <span key={index}>{cell || "—"}</span>)}</span>;
}

// Disclaimers, document titles, version stamps, and table dividers are real
// passages but rarely what a brief should rely on.
export function isStructuralPassage(excerpt: string): boolean {
  const text = excerpt.trim();
  return /^FICTIONAL SOURCE\b/.test(text) || /^#{1,6}\s/.test(text) || /^Version stated:/i.test(text)
    || /^\|(\s*:?-+:?\s*\|)+$/.test(text) || (tableRow.test(text) && text.split("|").length <= 5 && !/[.;]/.test(text));
}

// A short label for a passage: its section, or the opening of its text.
export function passageLabel(passage: PassageView, index: number): string {
  if (typeof passage.location.section === "string") return passage.location.section;
  const text = passage.excerpt.trim();
  const cells = tableRow.test(text) ? text.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()).filter(Boolean) : null;
  const opening = cells ? cells.slice(0, 2).join(" → ") : text.replace(/^#+\s*/, "");
  return opening.length > 0 ? (opening.length > 48 ? `${opening.slice(0, 46).trimEnd()}…` : opening) : `Passage ${index + 1}`;
}
