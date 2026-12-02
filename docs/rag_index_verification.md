# Existing-source RAG index verification

Verified on 2026-12-02. No new corpus was added. The active manifest contains
the original ten PDFs and two HTML sources.

## Saved index

- FAISS `IndexFlatIP`: **3,797 vectors**, 384 dimensions, all 12 sources represented.
- Reopened `index.faiss` and checked its vector count against `chunks_meta.json`.
- Every vector is normalized; all chunk IDs are unique.
- Maximum chunk size: **200 embedding-tokenizer tokens**, including heading context.
- Configured overlap: **35 tokens**, within sections only.
- Chunks spanning PDF pages retain their page ranges.
- Section titles and page ranges flow through chatbot and agent citations.
- Status summaries use actual FAISS counts rather than stale database counts.
- A running reader reloads replacement index artifacts and invalidates its keyword
  cache when those files change.

## Chunking changes

Detect section headings; join continuing sections across pages; label detectable
table cells; remove repeated PDF boilerplate; exclude dot-leader contents rows.
Unchanged extraction results are cached by source checksum and extraction version.
Chunking is rerun on each build. Scans, complex tables and unusual reading order
still need source review; this change does not add OCR.

Numbered child sections now inherit parent condition names. For example, a
snakebite procedure titled "What do I do?" retains "Snake bites" in its embedding
text, rather than becoming generic first-aid content.

## Retrieval and answer improvements

- Fuse semantic FAISS ranking with cached BM25 keyword ranking. The existing
  cosine relevance threshold stays at 0.42; keyword ranks do not inflate it.
- Consider 60 candidates and retain up to four non-duplicate passages within a
  6,000-character context budget, including citation headers.
- Normalize a small set of spelling variants and resolve short follow-ups using
  recent, screened user questions. The same history reaches agent knowledge tools.
- Distinguish live weather, hospital capacity and road-status requests from static
  safety advice. Ask one focused clarification for topic-less follow-ups.
- Request direct answers and numbered steps with nearby citations. If Gemini is
  unavailable or generates no valid citations, show complete cited passages rather
  than an uncited summary or an excerpt cut off mid-procedure.
- Handle a missing embedding model as a service failure rather than an HTTP 500.

## Retrieval evaluation

| Existing dataset | Correct document in top four | MRR | Insufficient-context cases | Guardrails |
|---|---:|---:|---:|---:|
| Main, 24 questions | 18/18 | 0.972 | 2/2 | 4/4 |
| Independent, 7 questions | 4/4 | 0.875 | 1/1 | 2/2 |

A separate 39-case coverage regression in
`backend/scripts/evaluate_rag_coverage.py` improved from 32/39 to 39/39:
35 supported-question retrieval checks and four unavailable-information checks.
It covers short questions, spelling variants, several first-aid topics and three
conversation follow-ups. These are tests, not new knowledge-base sources.
The new coverage cases guided the changes; their results are not an independent
estimate of general answer accuracy. The original independent set remains intact.

These are document-retrieval and guardrail checks, not a claim of 100% answer
accuracy. Two live Gemini calls could not connect in this environment; both
successfully returned complete source excerpts with valid citation identifiers.
Live generated answer quality therefore remains unverified.

## Application checks and remaining dependency

39 targeted backend unit tests passed after the retrieval optimization. The
previous chunking change also passed all 28 frontend tests and the frontend
production build, with its bundle-size warning. No frontend files changed in the
retrieval optimization.

PostgreSQL was unavailable during verification. The local index was rebuilt
with `--skip-db`; database metadata synchronization and database-dependent
integration checks remain pending. Restart a backend process that already loaded
the old index so it reads the new artifacts. Source downloads are not needed for
each question; Gemini generation and live external services still need connectivity.
