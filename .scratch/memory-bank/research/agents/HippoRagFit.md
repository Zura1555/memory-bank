## HippoRAG 2 — retain the confirmed stack

**Recommendation:** Do not adopt HippoRAG in Memory Bank’s request path on this evidence. An optional, separately approved **offline derived-index experiment** can coexist with the stack; it must not replace assessment of every case, canonical passages, correction context, or the existing **16+2 generation/review design**.

**Delivered:** Full sourced Markdown section and integration clarification sent to `agent://GraphitiFit`. No files changed, dependencies installed, model requests made, or checks run.

### 1. Observed version and dependency weight

- Inspected commit [`d5c8329422e0a0b834a15874545cb6a74b4f9b26`](https://github.com/OSU-NLP-Group/HippoRAG/commit/d5c8329422e0a0b834a15874545cb6a74b4f9b26), dated 2026-10-06. Current-main metadata declares **2.0.0a5**, Python **>=3.10**; README recommends Python 3.10.
- Main still requires PyTorch 2.5.1, Transformers 4.45.2, LiteLLM, igraph, NetworkX, NumPy/SciPy, pandas/PyArrow and other dependencies. vLLM/GritLM are optional extras there.
- **Distribution differs:** [PyPI metadata](https://pypi.org/pypi/hipporag/json) reports **2.0.0a4**, with **mandatory vLLM and GritLM**, and OpenAI pinned to 1.91.1. [GitHub’s latest release](https://api.github.com/repos/OSU-NLP-Group/HippoRAG/releases/latest) is legacy **HippoRAG 1 / v1.0.0**. Do not attribute inspected-main features to a normal PyPI install.
- Compatibility of the pinned dependency set with Memory Bank’s eventual Python/Render environment is **unmeasured**. A Python lower-bound declaration is not compatibility proof for every newer interpreter.

Sources: [pyproject.toml](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/pyproject.toml), [requirements.txt](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/requirements.txt).

### 2. Actual architecture, services and costs

| Concern | Source finding | Memory Bank consequence |
|---|---|---|
| Graph/index storage | In-process **igraph**, persisted as `graph.pickle`; default vectors are local **Parquet** files. JSON holds OpenIE state, metadata and index identity. Optional Qdrant/Chroma/Milvus are vector backends. | **No mandatory Neo4j or external graph service.** |
| Models and GPU | Configuration defaults to `gpt-4o-mini` plus local `nvidia/NV-Embed-v2`. Explicit hosted chat and embedding configuration avoids requiring a local GPU; synonym KNN supports CPU fallback. | GPU optional does **not** mean the default dependency/model configuration is lightweight. No vision/OCR requirement in this text pipeline. |
| Ingestion cost | Online OpenIE performs **separate NER and triple-extraction inferences** per new unique passage, before cache effects/retries. It embeds passages, entities and facts, then constructs synonym/graph edges. | Additional ingestion spend and computation; not a replacement for complete document parsing. |
| Query cost | `retrieve()` embeds queries and normally invokes an **LLM fact filter** before PageRank. `rag_qa()` adds answer generation. | Retrieval is not generally LLM-free. These calls do not replace the agreed checked workflow. |
| Memory and writes | Retrieval materializes passage/entity/fact embeddings as NumPy arrays. Default OpenAI inference uses writable **SQLite response caches and lock files**, including when querying prebuilt indexes. Manifest validation also acquires a lock. | Stock online use conflicts with **SQLite only for budget/rate bookkeeping**; a prebuilt graph is not a wholly read-only runtime. No low-memory claim established. |

Key implementation anchors: [graph loading](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/HippoRAG.py#L435-L472), [embedding-store routing](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/embedding_store.py#L272-L303), [OpenIE inferences](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/information_extraction/openie_openai.py#L87-L188), [retrieval](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/HippoRAG.py#L703-L778), [SQLite cache](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/llm/openai_gpt.py#L31-L112).

**Documentation discrepancy:** The current plugin skill says retrieval makes no LLM call and indexing costs one extraction call per passage. The inspected Python source contradicts those general statements.

### 3. Provenance and evidence selection

**Original resolution is possible only with application-owned mapping—not guaranteed by HippoRAG.**

`Chunk` accepts `source_id` and arbitrary metadata, and retrieval returns the stored passage text plus metadata. But internal IDs are **content-MD5**, not immutable application passage IDs. Identical text from different artifacts shares one internal chunk; indexing different metadata **replaces the existing metadata row**. Application mapping must preserve all original occurrences, case/artifact/version/passage IDs and exact locations.

Selection has three independent ceilings:

1. Default fact linking selects **5 facts**.
2. Default retrieval returns **200 passages**, or the caller’s requested count.
3. Built-in QA reads only **5 passages**; `QuerySolution.to_dict()` independently serializes only **5 documents/scores/metadata rows**.

Returning or ranking every passage is still not assessment of every case. No inspected mechanism ensures that failed attempts, uncertainty, disagreements or corrections accompany the selected evidence.

Sources: [metadata replacement](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/HippoRAG.py#L528-L544), [retrieval mapping](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/HippoRAG.py#L795-L801), [defaults](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/utils/config_utils.py#L183-L204), [serialization truncation](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/utils/misc_utils.py#L62-L72).

### 4. Checked workflow and offline-only use

`retrieve()` is separable from `rag_qa()`. Built-in QA constructs a prompt, invokes a model and parses its answer; it does **not** perform application reference checks followed by an independent model support-review pass. Recognition-memory filtering is fact relevance selection, not claim support review.

**[INFERENCE]** An offline experiment could compute derived relationships from already-validated passage text and export application-ID-linked hints. The app would still assess all eight cases and recover full relevant context from canonical passage JSON. HippoRAG’s named `openie_mode="offline"` specifically means **local vLLM batch extraction**; it intentionally ends after saving extraction results and instructs a subsequent graph-building phase. It does not promise network-free retrieval or a complete canonical JSON exporter.

Any later integration must route every provider attempt—including upstream retries—through application budget/rate admission. Token metadata and response caching are not advance budget reservation. Injection points exist for custom LLMs/embeddings, but that integration is **not implemented or approved**.

Sources: [QA implementation](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/HippoRAG.py#L1116-L1176), [offline phase](https://github.com/OSU-NLP-Group/HippoRAG/blob/d5c8329422e0a0b834a15874545cb6a74b4f9b26/src/hipporag/HippoRAG.py#L474-L496).

### 5. Claims versus measured fit

The [paper](https://arxiv.org/html/2502.14802#A6) reports benchmark improvements and resource comparisons on **11,656 MuSiQue passages**, using Llama-3.3-70B-Instruct served on **four H100 GPUs**. It explicitly acknowledges increased memory from fact embeddings.

Those author results do **not** establish Memory Bank’s performance, cost, parser completeness, correction preservation or model quality. All remain **unmeasured**. The research changes neither issues 07/09 nor graph-infrastructure authorization.