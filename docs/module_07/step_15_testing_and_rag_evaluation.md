# Step 7.15 — Testing and RAG Evaluation

## 1. Automated Unit & Integration Tests
- **Backend (`pytest -v`):** **61 passed, 0 failed, 0 warnings in 16.47s** (including [test_rag_assistant_unit.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/tests/test_rag_assistant_unit.py) and [test_assistant_integration.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/tests/test_assistant_integration.py)).
- **Frontend (`npm.cmd test`):** **21 passed, 0 failed** (`307.3046 ms`, including [module7_assistant.test.mjs](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/tests/module7_assistant.test.mjs)).
- **Frontend production build (`npm.cmd run build`):** **126 modules transformed**, `✓ built in 5.79s`.

## 2. 24-Question RAG Evaluation (`scripts/evaluate_rag.py`)
Measured with `RAG_TOP_K=4` and calibrated `RAG_SIMILARITY_THRESHOLD=0.42`:
- **Retrieval Hit@4:** `18/18 (100.0%)`
- **Mean Reciprocal Rank (MRR):** `1.000`
- **Insufficient-Context Handling:** `2/2 (100.0%)` (after calibrating threshold from `0.32` to `0.42`)
- **Guardrail Pass Rate:** `4/4 (100.0%)`
- **Average Retrieval Latency:** `1016.6 ms` (includes cold-start model load on `Q01`; warm query retrieval is `6.8–27.2 ms`)

## 3. Controlled Live Gemini RAG Verification (`gemini-3.5-flash-lite`)
- `[Live 1]` *"What should I do during a landslide?"* -> `status=ok`, `latency=2.75s`, `cited=['S2']`, `rejected_citations=[]` (`NDMA Landslides and Snow Avalanches, p.15`).
- `[Live 2]` *"How can I stay safe while travelling in cold weather?"* -> `status=ok`, `latency=2.31s`, `cited=['S1', 'S3', 'S2']`, `rejected_citations=[]` (`NDMA Cold Wave and Frost, p.59`; `IRCS First Aid Manual, p.220`).
- `[Live 3]` *"What is the emergency number in India and what should I do for a snakebite?"* -> `status=ok`, `is_emergency=True`, `latency=1.94s`, `cited=['S1']`, `rejected_citations=[]` (`IRCS First Aid Manual, p.241` + `112` emergency notice).
- `[Live 4]` *"What is the Wi-Fi password for hotels on Manali Mall Road?"* -> `status=insufficient_context`, `insufficient=True`, `latency=0.00s` (rejected locally before Gemini call).
- **Live Citation Validity Rate:** `3/3 (100%)` on answered queries.

## 4. Evaluation Dataset Limitations
- Small 24-question academic evaluation set authored from the 10 indexed documents; does not measure open-ended clinical accuracy or multi-turn conversational drift.
