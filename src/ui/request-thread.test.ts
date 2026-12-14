import assert from "node:assert/strict";
import test from "node:test";
import { attachmentHeading } from "../shared/uploads.ts";
import { attachedFiles, quoteFile, refinedRequest, requestWithoutFiles } from "./request-thread.ts";

test("follow-ups preserve complete context in order and reject oversized UTF-8 without truncation", () => {
  const original = "Individual investors only.\nAttached source: 投資家一覧";
  const first = refinedRequest(original, "Include entity investors instead.");
  const second = refinedRequest(first, "Require a separate administrator export.");
  assert.ok(second.startsWith(original));
  assert.ok(second.indexOf("Include entity investors instead.") < second.indexOf("Require a separate administrator export."));
  assert.equal(second.split("Attached source: 投資家一覧").length, 2);
  assert.throws(() => refinedRequest(original, "  "), /Enter a follow-up/);
  const boundary = "é".repeat(8192);
  assert.equal(refinedRequest(boundary), boundary);
  assert.throws(() => refinedRequest(boundary, "x"), /16 KiB/);
  assert.throws(() => refinedRequest(`${boundary}é`), /16 KiB/);
});

test("attached files are found by name and quotes are traced to the file or the person's own words", () => {
  const typed = "Map the vendor export. Keep the order ID.";
  const brief = `${attachmentHeading("brief (v2).pdf", "converted_text")}\nThe order ID must stay unchanged.`;
  const scan = `${attachmentHeading("scan.png", "visual_interpretation")}\nKeep the order ID. Totals in EUR.`;
  const request = refinedRequest(`${typed}\n\n${brief}\n\n${scan}`, "Totals in USD instead.");
  assert.deepEqual(attachedFiles(request).map((file) => file.name), ["brief (v2).pdf", "scan.png"]);
  assert.equal(quoteFile(request, "The order ID must stay unchanged."), "brief (v2).pdf");
  assert.equal(quoteFile(request, "Totals in EUR."), "scan.png");
  assert.equal(quoteFile(request, "Keep the order ID."), null, "typed words win over a file that repeats them");
  assert.equal(quoteFile(request, "Totals in USD instead."), null, "follow-ups are not part of the last file");
  assert.equal(requestWithoutFiles(request), refinedRequest(typed, "Totals in USD instead."));
  assert.equal(quoteFile(typed, "order ID"), null);
});
