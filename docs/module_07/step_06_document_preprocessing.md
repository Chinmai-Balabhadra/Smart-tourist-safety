# Step 7.6 — Document Extraction and Preprocessing

Implemented in [document_ingestion_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/document_ingestion_service.py):
- Supports `.pdf` (`pymupdf`), `.txt`, `.md`, and `.html` (built-in `HTMLParser` skipping `<nav>`, `<script>`, `<style>`, `<header>`, `<footer>`, `<aside>`).
- Normalizes line endings, hyphenated line wraps, and whitespace.
- Conservatively strips repeated short PDF header/footer boilerplate appearing on >= 40% of pages.
- Rejects empty or scanned-only PDFs (`scanned_or_empty` status).
- Deduplicates documents by SHA-256 checksum (`duplicate_skipped`) and preserves `page_number` for PDFs.
