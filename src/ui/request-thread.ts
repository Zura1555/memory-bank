const FOLLOW_UP = "\n\nFollow-up supplied by the delivery lead (updates earlier requirements where they conflict):\n";

export function refinedRequest(current: string, followUp?: string): string {
  const update = followUp?.trim();
  if (followUp !== undefined && !update) throw new Error("Enter a follow-up before sending.");
  const request = update ? `${current.trim()}${FOLLOW_UP}${update}` : current.trim();
  if (new TextEncoder().encode(request).byteLength > 16 * 1024) {
    throw new Error("The full request, attached text, and follow-ups must stay within 16 KiB. Shorten the update or start a new request. Nothing was submitted.");
  }
  return request;
}

// Matches attachmentHeading() in src/shared/uploads.ts.
const HEADING = /\n\nAttached new-client context — (.+) \((?:native text|converted text|visual interpretation); not checked historical evidence\):\n/gu;

export interface AttachedFile { name: string; start: number; end: number }

// The attached files in a submitted request, with the span of each file's heading and text.
export function attachedFiles(request: string): AttachedFile[] {
  const headings = [...request.matchAll(HEADING)];
  return headings.map((match, index) => {
    const start = match.index;
    const next = headings[index + 1]?.index ?? request.length;
    const followUp = request.indexOf(FOLLOW_UP, start + match[0].length);
    return { name: match[1], start, end: followUp >= 0 && followUp < next ? followUp : next };
  });
}

// The request as the person wrote it, without attached file text.
export function requestWithoutFiles(request: string): string {
  return attachedFiles(request).reduceRight((text, file) => text.slice(0, file.start) + text.slice(file.end), request).trim();
}

// The attached file a quote comes from, or null when the person's own words contain it.
export function quoteFile(request: string, quote: string): string | null {
  const files = attachedFiles(request);
  if (!files.length || !quote) return null;
  let found: string | null = null;
  for (let at = request.indexOf(quote); at >= 0; at = request.indexOf(quote, at + 1)) {
    const file = files.find((item) => at >= item.start && at + quote.length <= item.end);
    if (!file) return null;
    found ??= file.name;
  }
  return found;
}
