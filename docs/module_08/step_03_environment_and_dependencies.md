# Step 8.3 — Environment and Dependencies

Verified inside `backend/.venv` (Python `3.12.10`, Windows 11) and pinned in [requirements.txt](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/requirements.txt):
- `langgraph==1.2.24`
- `langchain==1.5.2`
- `langchain-core==1.8.5`
- `google-genai==3.6.1`
- `sentence-transformers==6.3.0`, `faiss-cpu==1.16.0`, `PyMuPDF==2.2`

`pip check` reported `No broken requirements found.`
**Integration Method:** LangChain `@tool` definitions + `langgraph` `StateGraph` orchestration + official `google-genai` SDK (`gemini-3.5-flash-lite`) for structured Supervisor routing and native `FunctionDeclaration` tool calling.
