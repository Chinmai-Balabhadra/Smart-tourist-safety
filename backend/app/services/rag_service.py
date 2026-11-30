from dataclasses import dataclass
import logging
import re
from typing import Any, Dict, List, Optional, Set

from app.core.config import get_settings
from app.services.embedding_service import embedding_service
from app.services.vector_store_service import VectorStoreService, vector_store_service


logger = logging.getLogger(__name__)

_ADMIN_NOISE_RE = re.compile(
    r"\b("
    r"fax\s*[:\-]|tel\s*[:\.\-]|telephone\s*[:\.\-]|e-?mail\s*[:\-]|website\s*[:\-]|isbn\b|"
    r"acknowledg(e)?ments|table\s+of\s+contents|steering\s+committee|working\s+group\s+members|"
    r"foreword|preface|editorial\s+board|member\s+secretary|joint\s+secretary|"
    r"ndma\s+bhawan|safdarjung\s+enclave|red\s+cross\s+bhawan|indian\s+red\s+cross\s+society|"
    r"st\.?\s+john\s+ambulance|for\s+further\s+information\s+contact|headquarters\s+address|"
    r"published\s+by|printed\s+at|all\s+rights\s+reserved"
    r")\b",
    re.I,
)

_ACTIONABLE_GUIDANCE_RE = re.compile(
    r"\b(avoid|stay|wear|seek|move|cover|drink|call|apply|keep|check|layer|shelter|evacuate|treat|warm|protect|prevent|symptom|warning|precaution)\b",
    re.I,
)


def _token_shingles(text: str, n: int = 3) -> Set[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    if len(words) < n:
        return set(words)
    return {" ".join(words[i : i + n]) for i in range(len(words) - n + 1)}


def _is_substantially_overlapping(shingles: Set[str], existing_shingles: List[Set[str]], threshold: float = 0.50) -> bool:
    if not shingles:
        return False
    for prev in existing_shingles:
        if not prev:
            continue
        inter = len(shingles & prev)
        union = len(shingles | prev)
        if union > 0 and (inter / union) >= threshold:
            return True
    return False


def _is_administrative_noise(text: str) -> bool:
    """Reject front-matter/directory/address chunks dominated by phone/fax/committee/office info."""
    matches = len(_ADMIN_NOISE_RE.findall(text))
    phone_count = len(re.findall(r"\b\d{3,5}[-\s]\d{6,8}\b", text))
    pin_count = len(re.findall(r"\b(?:pin\s*[-:]?\s*\d{6}|1100\d{2})\b", text, re.I))
    if matches >= 2 or phone_count >= 2:
        return True
    if matches >= 1 and (pin_count >= 1 or phone_count >= 1):
        return True
    if matches >= 1 and not _ACTIONABLE_GUIDANCE_RE.search(text):
        return True
    return False


@dataclass
class RetrievedSource:
    source_id: str  # e.g. "S1", "S2"
    chunk_id: str
    doc_id: str
    title: str
    publisher: str
    source_url: str
    topic: str
    page_number: Optional[int]
    similarity_score: float
    excerpt: str


@dataclass
class RetrievalResult:
    ready: bool
    insufficient_context: bool
    sources: List[RetrievedSource]
    context_block: str
    detail: Optional[str] = None


class RagService:
    """Grounded retrieval service converting user queries into bounded, deduplicated source context."""

    def __init__(
        self,
        embedder: Any = embedding_service,
        store: Optional[VectorStoreService] = None,
    ) -> None:
        self._embedder = embedder
        self._store = store or vector_store_service

    def retrieve(
        self,
        query: str,
        *,
        top_k: Optional[int] = None,
        similarity_threshold: Optional[float] = None,
        max_context_chars: int = 3800,
    ) -> RetrievalResult:
        settings = get_settings()
        k = top_k if top_k is not None else settings.rag_top_k
        threshold = (
            similarity_threshold
            if similarity_threshold is not None
            else settings.rag_similarity_threshold
        )

        cleaned = " ".join(query.strip().split())
        if not cleaned:
            return RetrievalResult(
                ready=True,
                insufficient_context=True,
                sources=[],
                context_block="",
                detail="Question cannot be empty.",
            )

        store_status = self._store.status()
        if not store_status["ready"]:
            return RetrievalResult(
                ready=False,
                insufficient_context=True,
                sources=[],
                context_block="",
                detail=store_status.get("error") or "Knowledge base index is unavailable.",
            )

        query_vec = self._embedder.embed_query(cleaned)
        raw_hits = self._store.search(query_vec, top_k=max(k * 5, 20))

        selected: List[RetrievedSource] = []
        selected_shingles: List[Set[str]] = []
        per_doc_counts: Dict[str, int] = {}
        total_chars = 0

        for score, meta in raw_hits:
            if score < threshold:
                continue

            text = str(meta.get("text") or "").strip()
            if not text or _is_administrative_noise(text):
                continue

            shingles = _token_shingles(text)
            if _is_substantially_overlapping(shingles, selected_shingles):
                continue

            doc_id = str(meta.get("doc_id") or "")
            if per_doc_counts.get(doc_id, 0) >= 2 and len(raw_hits) > k:
                continue

            if total_chars + len(text) > max_context_chars and selected:
                break

            selected_shingles.append(shingles)
            per_doc_counts[doc_id] = per_doc_counts.get(doc_id, 0) + 1
            source_id = f"S{len(selected) + 1}"
            selected.append(
                RetrievedSource(
                    source_id=source_id,
                    chunk_id=str(meta.get("chunk_id") or ""),
                    doc_id=doc_id,
                    title=str(meta.get("title") or "Authoritative Safety Document"),
                    publisher=str(meta.get("publisher") or "Official Source"),
                    source_url=str(meta.get("source_url") or ""),
                    topic=str(meta.get("topic") or "safety"),
                    page_number=meta.get("page_number"),
                    similarity_score=round(float(score), 4),
                    excerpt=text,
                )
            )
            total_chars += len(text)
            if len(selected) >= k:
                break

        if not selected:
            return RetrievalResult(
                ready=True,
                insufficient_context=True,
                sources=[],
                context_block="",
                detail=(
                    "No sufficiently relevant passages were found in the indexed safety knowledge base "
                    "for this query."
                ),
            )

        blocks: List[str] = []
        for src in selected:
            page_info = f", Page {src.page_number}" if src.page_number is not None else ""
            blocks.append(
                f"[{src.source_id}] Title: {src.title} | Publisher: {src.publisher}{page_info}\n"
                f"Excerpt: {src.excerpt}"
            )

        return RetrievalResult(
            ready=True,
            insufficient_context=False,
            sources=selected,
            context_block="\n\n".join(blocks),
        )


rag_service = RagService()
