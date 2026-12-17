# Subscription SOP demo

A local walkthrough: the viewer uploads a sample SOP PDF into the existing Sources library, watches it get read, opens it, then asks it questions and gets steps quoted from the PDF with a link to the page.

The [sample SOP](../public/samples/anduin-subscription-sop-sample.pdf) is synthetic and **not approved Anduin policy**. Page 1 follows public Anduin Help Center pages. The exception rules and owners on pages 2 and 3 are proposals for the subscription operations team to review.

## Run it

```sh
npm ci
.venv/bin/python ingestion/publish_corpus.py --state-dir .cloudflare/anduin-sop   # case files for the library
MEMORY_BANK_SOP_DEMO=1 CLOUDFLARE_VITE_FORCE_LOCAL=true npm exec cf build -- --mode development
MEMORY_BANK_SOP_DEMO=1 CLOUDFLARE_VITE_FORCE_LOCAL=true npm exec vite preview -- --mode development --host 127.0.0.1 --port 8797
```

Open the root in a fresh browser profile. Sources shows the fictional case files and a three-step guide. **Upload the sample SOP** fetches the bundled PDF and uploads it exactly as a chosen file would be; **Add file** takes any PDF. The upload dialog shows *Saved privately → Reading text → Ready in your library*, or the reason a file couldn't be read. Open the file to read its text, then choose **Ask this SOP**.

## What the demo build does

- Uploads go through the normal private-upload API: stored under this browser's access key, deleted after 7 days, never added to the shared corpus.
- The Worker reads the PDF's native text with `unpdf`. No model, embedding, URL fetch, or remote binding is used; state lives in `.cloudflare/anduin-sop`.
- `POST /api/sop-demo/ask` takes `{ uploadId, question }` with the upload's bearer key. It finds the section whose steps share the most question terms, after folding synonyms (for example *disagree*, *mismatch*, *contradict*). It returns that section's steps word for word, flags the closest steps, and includes the "Done when" rule and a worked example. The citation opens the uploaded PDF at that page (`#page=N`).
- It **abstains** when the question uses any topic word the PDF never contains, and names that word. It also abstains when no section covers most of the question.
- Every API route except health, sources, evidence, private uploads, and the SOP ask route returns 404. The demo build hides Ask, Knowledge, URL upload, and semantic search.

To change the PDF, edit `scripts/render-anduin-sop.py` and run it with ReportLab (`uv pip install --python .venv/bin/python reportlab`). Keep the section layout (PROCEDURE, numbered steps, DONE WHEN, WORKED EXAMPLES), because the parser reads it.

## How reliable it is

On a fresh set of 22 questions, written after tuning stopped and scored once (14 paraphrased in-scope, 8 out of scope):

| Result | Count |
| --- | --- |
| Correct page and step | 9 of 14 in scope |
| Right page, different step highlighted | 1 |
| Wrong page | 2 |
| Abstained although covered (the question used "set up" or "during") | 2 |
| Out-of-scope questions answered | 0 of 8 |

Local response time through the API was a median of 6–7 ms across two runs. The first question for a file took 34–41 ms, because the PDF is parsed once and then cached. Earlier question sets were used to tune the synonyms and ignored words, so their higher scores are not evidence.

## What this does not establish

It shows one well-structured, three-page, text-based PDF answering paraphrases by word overlap. It does not show retrieval across many documents, long or loosely structured SOPs, scanned PDFs, tables, or questions that need reasoning across sections. The synonym list was written for this SOP's vocabulary. A different SOP would need its own synonyms, or semantic retrieval. Correct answers depend on the sample's wording, which is not approved policy.
