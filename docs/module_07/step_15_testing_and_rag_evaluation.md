# Step 7.15 — Testing and RAG Evaluation

## 1. Automated Unit & Integration Tests (Post-Corrections)
- **Backend (`pytest -v`):** **64 passed, 0 failed, 0 warnings in 14.20s** (including [test_rag_assistant_unit.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/tests/test_rag_assistant_unit.py) and [test_assistant_integration.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/tests/test_assistant_integration.py)).
- **Frontend (`npm.cmd test`):** **22 passed, 0 failed** (`708.1741 ms`, including `react-markdown` safe rendering and XSS/unsafe URL blocking in [module7_assistant.test.mjs](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/tests/module7_assistant.test.mjs)).
- **Frontend production build (`npm.cmd run build`):** **284 modules transformed**, `✓ built in 6.65s`.

## 2. Manual Microsoft Edge Verification (Baseline `a3afad8`, Recorded Separately)
- Observed working: `/tourist/assistant` page load, Gemini/FAISS readiness indicators, 6 starter questions, live Gemini responses, RAG retrieval with title/publisher/page/link source cards, cold weather practical tips, out-of-scope Wi-Fi password insufficient-context handling, `112` identification, Admin Knowledge Base overview (10 docs / 2,912 chunks), and preservation of existing users & risk assessments.
- Issues identified & fixed in `fix(module-07)`: raw Markdown symbols in responses, `[S2, S3, S4]` multi-citation card mismatch, verbose/noisy `112` response, ambiguous SOS wording, policy-heavy landslide retrieval, PDF control/PUA chars + garbled chunks, overlapping same-page chunks, and truncated Admin embedding model name.

## 3. Original 24-Question RAG Evaluation (`scripts/evaluate_rag.py`)
Measured after rebuilding FAISS (`12` documents, `2,611` chunks, `382` unusable chunks rejected, `RAG_TOP_K=4`, `RAG_SIMILARITY_THRESHOLD=0.42`):
- **Retrieval Hit@4:** `18/18 (100.0%)`
- **Mean Reciprocal Rank (MRR):** `0.917`
- **Insufficient-Context Handling:** `2/2 (100.0%)`
- **Guardrail Pass Rate:** `4/4 (100.0%)`
- **Average Retrieval Latency:** `682.2 ms` (warm retrieval `8.0–14.8 ms`)

## 4. Independent 7-Question Evaluation (`independent_evaluation_dataset.json`, Not Used for Calibration)
- **Retrieval Hit@4:** `4/4 (100.0%)` (landslide practical safety, cold weather/frostbite, flood precautions, earthquake safety)
- **Mean Reciprocal Rank (MRR):** `1.000`
- **Insufficient-Context Handling:** `1/1 (100.0%)`
- **Guardrail / Deterministic 112 Pass Rate:** `2/2 (100.0%)`

## 5. Controlled Live Gemini RAG Verification (`gemini-3.5-flash-lite`)
- `[Live 1]` *"What should I do during a landslide?"* -> `status=ok`, `latency=1.90s`, `cited=['S2']`, `rejected_citations=[]` (practical evacuation & warning signs from SDMA Maharashtra Do's & Don'ts).
- `[Live 2]` *"How can I stay safe while travelling in cold weather?"* -> `status=ok`, `latency=2.64s`, `cited=['S1', 'S2', 'S3', 'S4']`, `rejected_citations=[]`.
- `[Live 3]` *"What is the emergency number in India and what should I do for a snakebite?"* -> `status=ok`, `is_emergency=True`, `latency=2.15s`, `cited=['S1', 'S2', 'S3', 'S4']`, `rejected_citations=[]`.
- `[Live 4]` *"What is the Wi-Fi password for hotels on Manali Mall Road?"* -> `status=insufficient_context`, `insufficient=True`, `latency=0.01s`.
- **Live Citation Identifier Validity Rate:** `3/3 (100%)` on answered queries. Note: citation identifier validity verifies that cited `[S#]` tags match retrieved chunks; it is distinct from full human-audited clinical/factual groundedness.

## 6. Evaluation Limitations
- Small academic evaluation sets (24 + 7 questions) do not represent 100% overall chatbot accuracy across arbitrary phrasing or multi-turn edge cases.
