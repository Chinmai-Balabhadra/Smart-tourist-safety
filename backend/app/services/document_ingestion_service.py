from collections import Counter
from dataclasses import asdict, dataclass
import hashlib
from html.parser import HTMLParser
import json
import logging
from pathlib import Path
import re
from typing import Any, Dict, List, Optional, Tuple

from langchain_text_splitters import RecursiveCharacterTextSplitter
import pymupdf

from app.core.config import get_settings


logger = logging.getLogger(__name__)


@dataclass
class ExtractedPage:
    page_number: Optional[int]
    text: str


@dataclass
class ProcessedChunk:
    chunk_id: str
    doc_id: str
    title: str
    publisher: str
    source_url: str
    topic: str
    page_number: Optional[int]
    chunk_index: int
    token_count: int
    text: str

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class _HtmlTextExtractor(HTMLParser):
    """Conservative HTML text extractor skipping navigation, script, and style tags."""

    def __init__(self) -> None:
        super().__init__()
        self._parts: List[str] = []

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in ("p", "li", "h1", "h2", "h3", "h4", "div", "tr", "br"):
            self._parts.append("\n")

    def handle_data(self, data: str) -> None:
        stripped = data.strip()
        if stripped and "does not support javascript" not in stripped.lower():
            self._parts.append(stripped + " ")

    def get_text(self) -> str:
        return "".join(self._parts)


def _strip_html_chrome(raw_html: str) -> str:
    """Remove HTML comments, scripts, styles, and navigation chrome safely."""
    cleaned = re.sub(r"<!--.*?-->", " ", raw_html, flags=re.S)
    cleaned = re.sub(
        r"<(script|style|noscript|nav|header|footer|aside)\b[^>]*>.*?</\1>",
        " ",
        cleaned,
        flags=re.S | re.I,
    )
    return cleaned


_CONTROL_AND_PUA_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufffd\uf000-\uf8ff]")


def normalize_text(raw: str) -> str:
    """Normalize whitespace and strip unwanted control/PUA glyphs while preserving valid Unicode."""
    if not raw:
        return ""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = _CONTROL_AND_PUA_RE.sub(" ", text)
    # Collapse hyphenated line breaks from PDF column wrapping
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in text.splitlines()]
    non_empty = [ln for ln in lines if ln]
    return "\n".join(non_empty)


def is_corrupted_or_unusable_chunk(text: str) -> bool:
    """Detect severely garbled PDF extraction, dot-leader TOCs, or pure front-matter blocks."""
    cleaned = text.strip()
    if len(cleaned) < 40:
        return True

    # Reject table-of-contents dot leaders (e.g. "Chapter 1 ........... 14")
    if cleaned.count("....") >= 3 or len(re.findall(r"\.{4,}", cleaned)) >= 2:
        return True

    # Reject severely garbled text where letters/spaces are overwhelmed by symbols/digits
    alpha_chars = sum(1 for ch in cleaned if ch.isalpha())
    total_non_space = sum(1 for ch in cleaned if not ch.isspace())
    if total_non_space == 0 or (alpha_chars / total_non_space) < 0.45:
        return True

    # Reject broken single-character PDF glyph spacing (e.g. "b o a t  s a f e t y")
    words = cleaned.split()
    if len(words) >= 12:
        single_char_words = sum(1 for w in words if len(w) == 1 and w.isalpha())
        if (single_char_words / len(words)) > 0.35:
            return True

    return False


def _remove_repeated_pdf_boilerplate(pages: List[ExtractedPage]) -> List[ExtractedPage]:
    """Conservatively strip repeated short header/footer lines appearing on >=40% of PDF pages."""
    if len(pages) < 4:
        return pages

    line_page_counts: Counter[str] = Counter()
    for pg in pages:
        unique_lines = {
            ln.strip()
            for ln in pg.text.splitlines()
            if 2 <= len(ln.strip()) <= 90
        }
        for ln in unique_lines:
            line_page_counts[ln] += 1

    threshold = max(3, int(len(pages) * 0.4))
    boilerplate = {ln for ln, cnt in line_page_counts.items() if cnt >= threshold}
    if not boilerplate:
        return pages

    cleaned: List[ExtractedPage] = []
    for pg in pages:
        kept = [ln for ln in pg.text.splitlines() if ln.strip() not in boilerplate]
        joined = "\n".join(kept).strip()
        if joined:
            cleaned.append(ExtractedPage(page_number=pg.page_number, text=joined))
    return cleaned


def extract_document_pages(file_path: Path, doc_type: str) -> Tuple[List[ExtractedPage], str]:
    """Extract normalized pages from PDF, HTML, Markdown, or plain text files.

    Returns (pages, status) where status is 'ok', 'scanned_or_empty', or 'unsupported'.
    """
    dtype = doc_type.lower().strip()
    if dtype == "pdf":
        pages: List[ExtractedPage] = []
        with pymupdf.open(str(file_path)) as pdf_doc:
            for idx, page in enumerate(pdf_doc, start=1):
                raw = page.get_text("text") or ""
                norm = normalize_text(raw)
                if norm:
                    pages.append(ExtractedPage(page_number=idx, text=norm))
        total_chars = sum(len(p.text) for p in pages)
        if total_chars < 150:
            return [], "scanned_or_empty"
        return _remove_repeated_pdf_boilerplate(pages), "ok"

    if dtype in ("txt", "md", "markdown"):
        raw = file_path.read_text(encoding="utf-8", errors="ignore")
        norm = normalize_text(raw)
        if len(norm) < 50:
            return [], "scanned_or_empty"
        return [ExtractedPage(page_number=None, text=norm)], "ok"

    if dtype in ("html", "htm"):
        raw_html = file_path.read_text(encoding="utf-8", errors="ignore")
        parser = _HtmlTextExtractor()
        parser.feed(_strip_html_chrome(raw_html))
        norm = normalize_text(parser.get_text())
        if len(norm) < 50:
            return [], "scanned_or_empty"
        return [ExtractedPage(page_number=None, text=norm)], "ok"

    return [], "unsupported"


def _build_text_splitter(
    chunk_size: int,
    chunk_overlap: int,
    tokenizer: Optional[Any] = None,
) -> RecursiveCharacterTextSplitter:
    """Create a token-aware LangChain RecursiveCharacterTextSplitter."""
    separators = ["\n\n", "\n", ". ", "; ", ", ", " ", ""]
    if tokenizer is not None:
        return RecursiveCharacterTextSplitter.from_huggingface_tokenizer(
            tokenizer=tokenizer,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
            separators=separators,
        )
    # Approximate character fallback (~4 chars per token) for offline/mocked unit tests
    return RecursiveCharacterTextSplitter(
        chunk_size=chunk_size * 4,
        chunk_overlap=chunk_overlap * 4,
        separators=separators,
    )


def chunk_extracted_pages(
    *,
    doc_meta: Dict[str, Any],
    pages: List[ExtractedPage],
    chunk_size: int,
    chunk_overlap: int,
    tokenizer: Optional[Any] = None,
    rejected_counter: Optional[List[int]] = None,
) -> List[ProcessedChunk]:
    """Split extracted pages into deterministic, metadata-preserving chunks, filtering corrupted text."""
    splitter = _build_text_splitter(chunk_size, chunk_overlap, tokenizer=tokenizer)
    chunks: List[ProcessedChunk] = []

    for page in pages:
        pieces = splitter.split_text(page.text)
        for idx, piece in enumerate(pieces):
            clean_piece = piece.strip()
            if is_corrupted_or_unusable_chunk(clean_piece):
                if rejected_counter is not None:
                    rejected_counter[0] += 1
                continue
            page_tag = f"p{page.page_number}" if page.page_number is not None else "p0"
            chunk_id = f"{doc_meta['doc_id']}::{page_tag}::c{idx:04d}"
            tok_count = (
                len(tokenizer.encode(clean_piece, add_special_tokens=False))
                if tokenizer is not None
                else max(1, len(clean_piece.split()))
            )
            chunks.append(
                ProcessedChunk(
                    chunk_id=chunk_id,
                    doc_id=str(doc_meta["doc_id"]),
                    title=str(doc_meta["title"]),
                    publisher=str(doc_meta["publisher"]),
                    source_url=str(doc_meta["source_url"]),
                    topic=str(doc_meta["topic"]),
                    page_number=page.page_number,
                    chunk_index=len(chunks),
                    token_count=tok_count,
                    text=clean_piece,
                )
            )
    return chunks


class DocumentIngestionService:
    """Ingests manifest documents, deduplicates by SHA-256, extracts text, and produces chunks."""

    def ingest_knowledge_base(
        self,
        kb_root: Path,
        tokenizer: Optional[Any] = None,
    ) -> Tuple[List[Dict[str, Any]], List[ProcessedChunk]]:
        settings = get_settings()
        manifest_path = kb_root / "metadata.json"
        if not manifest_path.exists():
            raise FileNotFoundError(f"Knowledge base manifest not found: {manifest_path}")

        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        processed_dir = kb_root / "processed_documents"
        chunks_dir = kb_root / "chunks"
        processed_dir.mkdir(parents=True, exist_ok=True)
        chunks_dir.mkdir(parents=True, exist_ok=True)

        seen_checksums: set[str] = set()
        all_chunks: List[ProcessedChunk] = []
        updated_docs: List[Dict[str, Any]] = []
        total_rejected_chunks = 0

        for doc in manifest.get("documents", []):
            doc_copy = dict(doc)
            local_rel = doc_copy.get("local_file")
            file_path = kb_root / str(local_rel)
            if not local_rel or not file_path.exists():
                doc_copy["processing_status"] = "missing_file"
                doc_copy["chunk_count"] = 0
                updated_docs.append(doc_copy)
                continue

            checksum = hashlib.sha256(file_path.read_bytes()).hexdigest()
            doc_copy["content_checksum"] = checksum
            if checksum in seen_checksums:
                logger.info("Skipping duplicate document %s (sha256=%s)", doc_copy["doc_id"], checksum[:12])
                doc_copy["processing_status"] = "duplicate_skipped"
                doc_copy["chunk_count"] = 0
                updated_docs.append(doc_copy)
                continue
            seen_checksums.add(checksum)

            pages, status = extract_document_pages(file_path, doc_copy.get("doc_type", "pdf"))
            if status != "ok" or not pages:
                logger.warning("Document %s rejected during extraction: %s", doc_copy["doc_id"], status)
                doc_copy["processing_status"] = status
                doc_copy["chunk_count"] = 0
                updated_docs.append(doc_copy)
                continue

            # Persist normalized text with explicit page markers
            rendered_pages = []
            for pg in pages:
                marker = f"--- Page {pg.page_number} ---\n" if pg.page_number is not None else ""
                rendered_pages.append(f"{marker}{pg.text}")
            (processed_dir / f"{doc_copy['doc_id']}.txt").write_text(
                "\n\n".join(rendered_pages),
                encoding="utf-8",
            )

            rejected_counter = [0]
            doc_chunks = chunk_extracted_pages(
                doc_meta=doc_copy,
                pages=pages,
                chunk_size=settings.rag_chunk_size,
                chunk_overlap=settings.rag_chunk_overlap,
                tokenizer=tokenizer,
                rejected_counter=rejected_counter,
            )
            total_rejected_chunks += rejected_counter[0]
            doc_copy["processing_status"] = "processed"
            doc_copy["chunk_count"] = len(doc_chunks)
            doc_copy["rejected_chunk_count"] = rejected_counter[0]
            all_chunks.extend(doc_chunks)
            updated_docs.append(doc_copy)

        # Save deterministic chunk catalog as JSON (safe non-pickle format)
        (chunks_dir / "chunks.json").write_text(
            json.dumps([c.to_dict() for c in all_chunks], indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        manifest["documents"] = updated_docs
        manifest["rejected_chunk_count"] = total_rejected_chunks
        manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
        return updated_docs, all_chunks


document_ingestion_service = DocumentIngestionService()
