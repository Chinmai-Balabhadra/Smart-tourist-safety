# Step 7.7 — Text Chunking

Implemented in [document_ingestion_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/document_ingestion_service.py):
- Uses `langchain_text_splitters.RecursiveCharacterTextSplitter.from_huggingface_tokenizer(...)` bound to the `all-MiniLM-L6-v2` tokenizer (max sequence length `256` tokens).
- **Final chunking configuration:** `chunk_size=200` tokens, `chunk_overlap=35` tokens (prevents silent truncation).
- **Deterministic chunk IDs:** `f"{doc_id}::p{page_number}::c{idx:04d}"`.
- **Generated chunks (10 PDFs):** `2,912` total chunks (`144 + 508 + 625 + 65 + 182 + 126 + 155 + 59 + 1026 + 22`).
