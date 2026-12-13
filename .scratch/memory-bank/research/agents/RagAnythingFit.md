## RAG-Anything fit: retain the confirmed stack; evaluate parser-only tooling offline

**Recommendation:** Do not adopt RAG-Anything’s live retrieval/graph stack for Memory Bank. Its parsers are possible offline ingestion components, subject to fidelity audits—not guaranteed evidence-preserving importers. Preserve **all-eight-case whole-context assessment** and the existing **16+2 generation/review design**.

The full sourced Markdown section and integration clarification were delivered to `agent://GraphitiFit`. No repository files changed.

### Observed version and runtime

Inspected default-branch commit [`da6e2d87a7d3f2746c4541f59953b8764213f6a2`](https://github.com/HKUDS/RAG-Anything/commit/da6e2d87a7d3f2746c4541f59953b8764213f6a2), dated 2026-10-12. Package metadata reports `1.4.2`; the observed latest stable release is [`v1.4.2`](https://github.com/HKUDS/RAG-Anything/releases/tag/v1.4.2), published 2026-10-06. **Default-branch source is not asserted identical to that release.** Storage findings use compatible LightRAG `v1.4.16`.

[`pyproject.toml`](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/pyproject.toml#L14-L63) requires **Python ≥3.10**, `lightrag-hku<1.5`, `mineru[core]>=3.4.1`, `huggingface_hub`, and `tqdm`. Optional extras add image, rendering, OCR, audio and video dependencies. Docling requires separate installation; `[office]` is empty because LibreOffice is external. `[all]` does not install LibreOffice or Docling.

### Actual parser options

| Parser/component | Source-observed behavior | Memory Bank consequence |
|---|---|---|
| **MinerU** | Subprocess parsing; `auto`/`txt`/`ocr`, language, page ranges, formula/table switches, CPU/GPU device and local/model-host sources. Pipeline, hybrid and VLM backends include HTTP-client options. Office follows **LibreOffice → PDF → MinerU**. | Text-PDF parsing is a candidate; OCR is not authorized. Generic Office conversion does not establish preservation of comments or revisions. |
| **Docling** | Inspected main uses cached Python `DocumentConverter`, directly passing Office originals without LibreOffice. Options include `table_mode`, `tables`, `allow_ocr`—**default true**—and `artifacts_path`. Writes JSON/Markdown and extracted images. | Native DOCX parsing is a candidate, not a completeness guarantee. Disable OCR for agreed scope. Wrapper-listed extensions do not prove every underlying Office format works. |
| **PaddleOCR** | OCR-focused PDF/image processing; Office conversion uses LibreOffice. Requires PaddleOCR/pypdfium2 and platform-appropriate `paddlepaddle`. | PDF/image route conflicts with no scans/OCR. |
| **Direct text/custom parsers** | TXT/MD parsing avoids PDF/OCR; normalizes text, splits paragraphs/headings and extracts local Markdown image references. Custom parser registry is in-process. No dedicated built-in CSV path was found. | Keep exact application-owned offsets/lines and a separate CSV importer. Custom registration supplies neither an implementation nor provenance guarantees. |

Sources: [`parser.py` Office/dispatch](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/parser.py#L2004-L2090), [Docling configuration](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/parser.py#L2233-L2368), [Docling Office](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/parser.py#L2587-L2636), [PaddleOCR dispatch](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/parser.py#L3005-L3044), [text transformations](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/parser.py#L841-L1024).

### Stores, services and cost consequences

**Remote graph infrastructure is optional, not mandatory.** LightRAG defaults to embedded JSON KV/status stores, NanoVectorDB JSON vectors and NetworkX backed by GraphML. Alternative backends include PostgreSQL, Neo4j/Memgraph, MongoDB, Redis, Milvus, Qdrant and OpenSearch. SQLite is not a built-in backend ([defaults](https://github.com/HKUDS/LightRAG/blob/v1.4.16/lightrag/lightrag.py#L217-L227), [registry](https://github.com/HKUDS/LightRAG/blob/v1.4.16/lightrag/kg/__init__.py#L1-L145)).

Whole-framework operation introduces **mutable documents, chunks, vectors, graph, status, parse caches and LLM caches**. Queries can write and flush cached answers; it is not merely a read-only viewer over immutable passage JSON ([initialization](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/raganything.py#L407-L470), [query writes](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/query.py#L282-L378)).

Full initialization requires **LLM and embedding functions**. Images require an image-capable callback; tables/equations receive LLM descriptions. Cloud providers are examples, not mandatory choices. Local serving is possible; the documented vLLM setup adds separate completion/embedding services and NVIDIA GPU compute, but that is an optional configuration—not a universal GPU requirement.

Ingestion adds description generation, embeddings, entity/relation extraction and graph merging. Queries add retrieval/generation, potentially multimodal input descriptions and VLM answers. Supplying a vision function automatically enables VLM-enhanced queries unless disabled. Context-only flags avoid final answer generation, not necessarily retrieval/model cost.

**[INFERENCE]** Adopting the framework would require separately admitting these providers, endpoints and ingestion/query calls into application-owned budget/rate accounting. Retrieval has not demonstrated a reduction of the existing 16+2 design.

**512 MB Render fit, latency, costs, parser completeness and model quality remain unmeasured.** Neither feasibility nor impossibility is established. Upstream release validations are author-reported observations, not measurements in Memory Bank.

### Evidence and contract limitations

1. **DOCX comments, notes and tracked changes are unverified.** Reviewed parser/processor/OMML sources contain no explicit preservation handling for comments, tracked insertions/deletions or Word footnote/endnote XML parts. That is not proof every upstream parser drops them; it prevents claiming a guarantee. Docling’s adapter traverses document body and reduces text to `orig` plus page index. Generic LibreOffice export selects no explicit revision/comment preservation settings ([adapter](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/parser.py#L2464-L2585)).

2. **PDF tables/corrections are not guaranteed exact.** Upstream documents silent text/layout corruption, lost merged cells/row order and caption misalignment. MinerU v2 preserves available page/bounding-box/anchor metadata but excludes **page footnotes and aside text by default**, and skips unknown block types with warnings. Docling’s flattened adapter retains only the first source page and uses `0` when provenance is missing ([failure guide](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/docs/multimodal_rag_failure_modes.md#L10-L45), [MinerU omissions](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/mineru_content.py#L64-L157)).

3. **Generated descriptions are not quotations.** Extracted text/table structures are derivative candidates requiring comparison against originals. VLM captions, LLM table explanations and graph facts are interpretations. Framework templates mix extracted material with generated descriptions into retrieval chunks ([templates](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/processor.py#L1307-L1431)).

4. **Retrieval and IDs do not implement the agreed contracts.** Custom document IDs are accepted, but chunks use content hashes; page attribution is best-effort. LightRAG applies top-k, cosine and token limits, not an all-eight-case assessment guarantee. Neither references nor framework-generated answers replace immutable application IDs, full relevant context, application reference checks or the separate model support review ([page limitations](https://github.com/HKUDS/RAG-Anything/releases/tag/v1.4.2), [query limits](https://github.com/HKUDS/LightRAG/blob/v1.4.16/lightrag/base.py#L81-L126)).

### Offline-only use and remaining audit

**Parser-only use can avoid running a live LightRAG graph/query service and avoid LLM API calls.** The standalone entry invokes parser classes; parsing-only examples require no API key. However, the RAG-Anything distribution still depends on MinerU/LightRAG and imports its RAG class. Using underlying parser tooling directly avoids adopting the framework pipeline, not the parser’s own dependencies ([entry point](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/parser.py#L3271-L3307), [package imports](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/raganything/__init__.py#L1-L5)).

Disconnected operation also requires staged models/dependencies and avoidance of URL/HTTP-client routes. The offline guide’s tokenizer cache addresses only tokenizer downloads, not all model services ([offline guide](https://github.com/HKUDS/RAG-Anything/blob/da6e2d87a7d3f2746c4541f59953b8764213f6a2/docs/offline_setup.md)).

**[INFERENCE]** Keep the existing architecture: offline import → audited immutable passage JSON and retained originals → FastAPI assessment of every case and both checks. Remaining prerequisites are representative artifact audits for DOCX editing evidence, PDF tables/corrections, exact locations and silent omissions; incomplete artifacts must be explicitly excluded.

Scans/OCR, visual interpretation, audio/video, additional original formats, URL imports/connectors/uploads, AI reconstruction and live graph/vector infrastructure would reopen scope. Research does not authorize any of them or resolve issues 07/09.