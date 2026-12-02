from collections import Counter
from dataclasses import asdict, dataclass
import hashlib
from html.parser import HTMLParser
import json
import logging
from pathlib import Path
import re
from typing import Any, Callable, Dict, List, Optional, Tuple

from langchain_text_splitters import RecursiveCharacterTextSplitter
import pymupdf

from app.core.config import get_settings


logger = logging.getLogger(__name__)


@dataclass
class ExtractedPage:
    page_number: Optional[int]
    text: str
    headings: Tuple[str, ...] = ()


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
    section_title: Optional[str] = None
    page_end: Optional[int] = None

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class _HtmlTextExtractor(HTMLParser):
    """Conservative HTML text extractor skipping navigation, script, and style tags."""

    def __init__(self) -> None:
        super().__init__()
        self._parts: List[str] = []
        self.headings: List[str] = []
        self._heading: Optional[List[str]] = None
        self._cell: Optional[List[str]] = None
        self._row: List[str] = []
        self._headers: List[str] = []
        self._header_row = False

    def handle_starttag(self, tag: str, attrs: Any) -> None:
        tag = tag.lower()
        if tag == "table":
            self._headers = []
        elif tag == "tr":
            self._row = []
            self._header_row = False
        elif tag in ("th", "td"):
            self._cell = []
            self._header_row |= tag == "th"
        elif re.fullmatch(r"h[1-6]", tag):
            self._parts.append("\n")
            self._heading = []
        elif tag in ("p", "li", "br"):
            self._parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in ("th", "td") and self._cell is not None:
            self._row.append(" ".join(self._cell))
            self._cell = None
        elif tag == "tr":
            if self._header_row:
                self._headers = list(self._row)
            elif self._row:
                self._parts.append("\n" + _label_table_row(self._headers, self._row) + "\n")
        elif re.fullmatch(r"h[1-6]", tag) and self._heading is not None:
            title = normalize_text(" ".join(self._heading))
            if title:
                self.headings.append(title)
                self._parts.append(title + "\n")
            self._heading = None
        if tag.lower() in ("p", "li", "h1", "h2", "h3", "h4", "div", "tr", "br"):
            self._parts.append("\n")

    def handle_data(self, data: str) -> None:
        stripped = data.strip()
        if stripped and "does not support javascript" not in stripped.lower():
            if self._cell is not None:
                self._cell.append(stripped)
            elif self._heading is not None:
                self._heading.append(stripped)
            else:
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


def _label_table_row(headers: List[str], cells: List[str]) -> str:
    return "; ".join(
        f"{headers[i] if i < len(headers) and headers[i] else f'Column {i + 1}'}: {normalize_text(cell or '')}"
        for i, cell in enumerate(cells)
    )


def _pdf_page_content(page: Any) -> ExtractedPage:
    """Use font cues for headings and preserve labels in detectable ruled tables.

    Borderless/merged tables and complex reading order still require source review.
    Never infer table headers when the extractor cannot identify them.
    """
    blocks = page.get_text("dict")["blocks"]
    lines = [line for block in blocks for line in block.get("lines", [])]
    sizes: Counter[float] = Counter()
    for line in lines:
        for span in line["spans"]:
            sizes[round(span["size"], 1)] += len(span["text"].strip())
    body_size = sizes.most_common(1)[0][0] if sizes else 10
    tables = []
    # Avoid expensive table detection on pages without ruled graphics.
    if len(page.get_drawings()) >= 4:
        try:
            tables = list(page.find_tables().tables)
        except Exception as exc:
            logger.debug("Table detection skipped on page %s (%s)", page.number + 1, type(exc).__name__)
    rendered: List[str] = []
    headings: List[str] = []
    inserted: set[int] = set()
    for line in lines:
        rect = pymupdf.Rect(line["bbox"])
        table_idx = next((i for i, t in enumerate(tables) if pymupdf.Rect(t.bbox).contains(rect.tl + (rect.br - rect.tl) * 0.5)), None)
        if table_idx is not None:
            if table_idx not in inserted:
                table = tables[table_idx]
                rows = table.extract()
                headers = list(table.header.names) if table.header else []
                if headers and not table.header.external:
                    rows = rows[1:]
                rendered.extend(_label_table_row(headers, row) for row in rows)
                inserted.add(table_idx)
            continue
        text = normalize_text("".join(span["text"] for span in line["spans"]))
        if not text:
            continue
        rendered.append(text)
        spans = [s for s in line["spans"] if s["text"].strip()]
        # Numbered steps ("1. Apply pressure") must remain procedure body text.
        numbered_step = re.match(r"^\d+[.)]\s", text)
        emphasized = spans and all((s["flags"] & 16) or "bold" in s["font"].lower() for s in spans)
        large = spans and max(s["size"] for s in spans) >= body_size * 1.15
        if (emphasized or large) and not numbered_step and len(text) <= 140 and any(c.isalpha() for c in text) and not text.endswith((".", ",", ";")):
            headings.append(text)
    return ExtractedPage(page.number + 1, normalize_text("\n".join(rendered)), tuple(headings))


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
            cleaned.append(ExtractedPage(page_number=pg.page_number, text=joined, headings=tuple(h for h in pg.headings if h in kept)))
    return cleaned


def extract_document_pages(file_path: Path, doc_type: str) -> Tuple[List[ExtractedPage], str]:
    """Extract normalized pages from PDF, HTML, Markdown, or plain text files.

    Returns (pages, status) where status is 'ok', 'scanned_or_empty', or 'unsupported'.
    """
    dtype = doc_type.lower().strip()
    if dtype == "pdf":
        pages: List[ExtractedPage] = []
        with pymupdf.open(str(file_path)) as pdf_doc:
            for page in pdf_doc:
                extracted = _pdf_page_content(page)
                if extracted.text:
                    pages.append(extracted)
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
        return [ExtractedPage(page_number=None, text=norm, headings=tuple(parser.headings))], "ok"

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


_NUMBERED_HEADING = re.compile(r"^(?:[A-Z]\.)?\d+(?:\.\d+)+(?:\.?\s+[A-Z].*|\s*)$")
_CONTENTS_LINE = re.compile(r"\.{4,}\s*\d+(?:\s|$|[;:])")


def _document_sections(pages: List[ExtractedPage]) -> List[Tuple[str, List[Tuple[Optional[int], str]]]]:
    """Join continuations across pages; reset overlap at explicit section boundaries."""
    sections: List[Tuple[str, List[Tuple[Optional[int], str]]]] = []
    heading = ""
    fragments: List[Tuple[Optional[int], str]] = []
    numbered_titles: Dict[str, str] = {}
    pending_code: Optional[str] = None
    for page in pages:
        for line in page.text.splitlines():
            if _CONTENTS_LINE.search(line) or re.fullmatch(r"\d+|[ivxlcdm]+", line, flags=re.I):
                continue
            markdown = re.match(r"^#{1,6}\s+(.+)$", line)
            is_heading = line in page.headings or markdown or (len(line) <= 140 and _NUMBERED_HEADING.fullmatch(line))
            if is_heading:
                title = markdown.group(1) if markdown else line
                if title == heading:
                    continue
                had_body = bool(fragments)
                code_match = re.fullmatch(r"((?:[A-Z]\.)?\d+(?:\.\d+)*)(?:\s+(.+))?", title)
                if code_match:
                    pending_code = code_match.group(1)
                    numbered_titles[pending_code] = title
                elif pending_code and not had_body:
                    numbered_titles[pending_code] += " / " + title
                if fragments:
                    sections.append((heading, fragments))
                    fragments = []
                # Some manuals put the section number on its own line.
                if not had_body and heading:
                    heading = " / ".join((heading.split(" / ") + [title])[-3:])
                else:
                    heading = title
            elif line.strip():
                fragments.append((page.page_number, line))
    if fragments:
        sections.append((heading, fragments))
    elif heading and len(heading.split()) >= 3:
        # An emphasized warning at the end of a source is still useful content.
        sections.append(("", [(pages[-1].page_number, heading)]))
    enriched = []
    for title, content in sections:
        codes = re.findall(r"(?:^| / )((?:[A-Z]\.)?\d+(?:\.\d+)*)(?=\s|/|$)", title)
        if codes:
            code = max(codes, key=lambda value: len(value.split(".")))
            parts = code.split(".")
            parents = [numbered_titles[".".join(parts[:i])] for i in range(1, len(parts)) if ".".join(parts[:i]) in numbered_titles]
            # Preserve the condition name beside generic child headings such
            # as "What do I do?" in first-aid manuals.
            title = " > ".join(parents[-2:] + [title])
        enriched.append((title, content))
    return enriched


def chunk_extracted_pages(
    *,
    doc_meta: Dict[str, Any],
    pages: List[ExtractedPage],
    chunk_size: int,
    chunk_overlap: int,
    tokenizer: Optional[Any] = None,
    rejected_counter: Optional[List[int]] = None,
    max_sequence_length: Optional[int] = None,
) -> List[ProcessedChunk]:
    """Split sections with bounded heading context and exact page provenance."""
    if chunk_size <= 0 or chunk_overlap < 0 or chunk_overlap >= chunk_size:
        raise ValueError("Require 0 <= chunk_overlap < chunk_size.")
    if tokenizer is not None:
        special = tokenizer.num_special_tokens_to_add(pair=False)
        limit = max_sequence_length or getattr(tokenizer, "model_max_length", 256)
        chunk_size = min(chunk_size, int(limit) - special)
    def count(text: str) -> int:
        return len(tokenizer.encode(text, add_special_tokens=False, verbose=False)) if tokenizer is not None else max(1, (len(text) + 3) // 4)
    chunks: List[ProcessedChunk] = []
    for section_title, fragments in _document_sections(pages):
        # Keep short warnings searchable, but do not index a heading without body.
        body = "\n".join(text for _, text in fragments)
        heading = section_title
        while heading and count(heading + "\n") > min(40, chunk_size // 4):
            heading = heading.rsplit(" ", 1)[0] if " " in heading else heading[:-1]
        prefix = heading + "\n" if heading else ""
        budget = chunk_size - count(prefix) if prefix else chunk_size
        if budget <= 1:
            raise ValueError("Embedding token budget is too small for section context.")
        splitter = _build_text_splitter(budget, min(chunk_overlap, budget - 1), tokenizer=tokenizer)
        spans = []
        offset = 0
        for page_number, text in fragments:
            spans.append((offset, offset + len(text), page_number))
            offset += len(text) + 1
        previous_start = -1
        previous_end = 0
        for piece in splitter.split_text(body):
            clean_piece = prefix + piece.strip()
            # Tokenization at the heading/body join can differ from independent counts.
            if count(clean_piece) > chunk_size:
                raise ValueError("Chunk exceeds the embedding token budget; reduce chunk size or heading length.")
            # LangChain's add_start_index subtracts overlap as characters, even
            # when sizes are token-based. Locate exact text using the actual
            # token overlap instead, including repeated procedure text.
            start = body.find(piece, previous_start + 1)
            while start >= 0 and (
                start + len(piece) <= previous_end
                or (start < previous_end and count(body[start:previous_end]) > min(chunk_overlap, budget - 1))
            ):
                start = body.find(piece, start + 1)
            if start < 0:
                raise ValueError("Could not locate chunk text in its source section.")
            end = start + len(piece)
            previous_start, previous_end = start, end
            if is_corrupted_or_unusable_chunk(clean_piece) and (len(clean_piece) >= 40 or not any(c.isalpha() for c in clean_piece)):
                if rejected_counter is not None:
                    rejected_counter[0] += 1
                continue
            page_numbers = [number for a, b, number in spans if a < end and b > start and number is not None]
            page_number = min(page_numbers) if page_numbers else None
            page_end = max(page_numbers) if page_numbers else None
            page_tag = f"p{page_number}" if page_number is not None else "p0"
            chunk_id = f"{doc_meta['doc_id']}::{page_tag}::c{len(chunks):04d}"
            chunks.append(
                ProcessedChunk(
                    chunk_id=chunk_id,
                    doc_id=str(doc_meta["doc_id"]),
                    title=str(doc_meta["title"]),
                    publisher=str(doc_meta["publisher"]),
                    source_url=str(doc_meta["source_url"]),
                    topic=str(doc_meta["topic"]),
                    page_number=page_number,
                    chunk_index=len(chunks),
                    token_count=count(clean_piece),
                    text=clean_piece,
                    section_title=section_title or None,
                    page_end=page_end,
                )
            )
    return chunks


class DocumentIngestionService:
    """Ingests manifest documents, deduplicates by SHA-256, extracts text, and produces chunks."""

    def ingest_knowledge_base(
        self,
        kb_root: Path,
        tokenizer: Optional[Any] = None,
        max_sequence_length: Optional[int] = None,
        progress: Optional[Callable[[str], None]] = None,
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
            if progress:
                progress(f"Processing {doc_copy['doc_id']}...")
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

            # Cache extraction independently of chunking/model settings. This
            # makes repeat size/overlap experiments cheap without stale text.
            cache_path = processed_dir / f"{doc_copy['doc_id']}.pages.json"
            cached = None
            if cache_path.exists():
                try:
                    candidate = json.loads(cache_path.read_text(encoding="utf-8"))
                    if isinstance(candidate, dict) and candidate.get("checksum") == checksum and candidate.get("version") == "layout_v2":
                        cached = [ExtractedPage(p["page_number"], p["text"], tuple(p.get("headings", []))) for p in candidate["pages"]]
                except (ValueError, KeyError, TypeError):
                    logger.warning("Ignoring invalid extraction cache for %s", doc_copy["doc_id"])
            if cached is not None:
                pages, status = cached, "ok"
            else:
                pages, status = extract_document_pages(file_path, doc_copy.get("doc_type", "pdf"))
                if status == "ok":
                    cache_path.write_text(json.dumps({"version": "layout_v2", "checksum": checksum, "pages": [asdict(p) for p in pages]}, ensure_ascii=False), encoding="utf-8")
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
                max_sequence_length=max_sequence_length,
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
        manifest["chunking_strategy"] = "section_recursive_v2"
        manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
        return updated_docs, all_chunks


document_ingestion_service = DocumentIngestionService()
