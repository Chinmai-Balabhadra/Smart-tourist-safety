from dataclasses import dataclass
import logging
import re
from typing import Any, Dict, List, Optional, Set

from app.core.config import get_settings
from app.services.guardrail_service import evaluate_user_input
from app.services.embedding_service import embedding_service
from app.services.vector_store_service import VectorStoreService, vector_store_service


logger = logging.getLogger(__name__)

_TOPIC_RE = re.compile(r"\b(flood\w*|earth\s*quake\w*|land\s*slide\w*|lightn?ing|lightening|thunder\w*|heat\w*|cold|hypothermia|frost\w*|avalanche\w*|cyclone\w*|glof|boat\w*|snake\w*|bite\w*|bit|bleed\w*|burn\w*|chok\w*|cpr|resuscitation|drown\w*|faint\w*|fracture\w*|broken|nosebleed|recovery|unconscious|breathing|first\s*aid)\b", re.I)
_FOLLOWUP_RE = re.compile(r"\b(it|its|that|this|those|them|also|and|avoid|symptoms|children|steps|precautions)\b", re.I)


def _retrieval_query(query: str, history: Optional[List[Dict[str, str]]] = None) -> str:
    """Normalize common spellings and resolve only topic-less follow-ups."""
    if not _TOPIC_RE.search(query) and _FOLLOWUP_RE.search(query):
        for turn in reversed((history or [])[-6:]):
            if turn.get("role") != "user":
                continue
            previous = str(turn.get("content") or "")[:500]
            if evaluate_user_input(previous).allowed and _TOPIC_RE.search(previous):
                query = previous + "\nFollow-up: " + query
                break
    for pattern, replacement in (
        (r"\bsnakebite\b", "snake bite"),
        (r"\bearth\s+quake\b", "earthquake"),
        (r"\bland\s+slide\b", "landslide"),
        (r"\blightening\b", "lightning"),
        (r"\bsnake\s+bit(?:e|ten)?\b", "snake bite"),
        (r"\bdog\s+bit(?:ten)?\b", "dog bite"),
        (r"\bfaints?\b", "fainting unconsciousness first aid"),
        (r"\bcpr\b", "CPR cardiopulmonary resuscitation"),
    ):
        query = re.sub(pattern, replacement, query, flags=re.I)
    if re.search(r"\bwater\b.*\brising\b|\brising\b.*\bwater\b", query, re.I):
        query += " flash flood safety"
    return query


def _static_coverage_message(query: str) -> Optional[str]:
    current = bool(re.search(r"\b(now|today|currently|current|live|right now|available|availability)\b", query, re.I))
    if current and re.search(r"\b(beds?|icu|capacity|opening hours|open hospital)\b", query, re.I):
        return "The safety documents cannot verify current hospital beds or capacity. Use Nearby Help to find facilities, then contact the facility to confirm availability."
    if current and re.search(r"\b(weather|temperature|forecast|rain forecast)\b", query, re.I):
        # General precautions for current conditions remain answerable.
        if not re.search(r"\b(safe|safety|precaution|protect|avoid|prepare|should|stay)\b", query, re.I):
            return "The safety documents do not contain live weather. Open Safety & Weather for current conditions; I can help with weather precautions from the safety guides."
    if current and re.search(r"\b(road|highway|route)\b.*\b(open|closed|closure|status)\b", query, re.I):
        return "The safety guides cannot confirm current road closures. Check the latest local authority or road operator advisory before travelling."
    return None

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
    section_title: Optional[str] = None
    page_end: Optional[int] = None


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
        max_context_chars: int = 6000,
        conversation_history: Optional[List[Dict[str, str]]] = None,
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

        coverage_message = _static_coverage_message(cleaned)
        if coverage_message:
            return RetrievalResult(True, True, [], "", coverage_message)
        cleaned = _retrieval_query(cleaned, conversation_history)
        if not _TOPIC_RE.search(cleaned) and _FOLLOWUP_RE.search(cleaned) and len(cleaned.split()) <= 7:
            return RetrievalResult(True, True, [], "", "Which situation do you mean - for example a flood, earthquake, cold weather, or a first-aid problem?")

        store_status = self._store.status()
        if not store_status["ready"]:
            return RetrievalResult(
                ready=False,
                insufficient_context=True,
                sources=[],
                context_block="",
                detail=store_status.get("error") or "Knowledge base index is unavailable.",
            )

        try:
            query_vec = self._embedder.embed_query(cleaned)
            raw_hits = self._store.search(query_vec, top_k=max(k * 15, 60), lexical_query=cleaned)
        except (RuntimeError, ValueError, OSError) as exc:
            logger.warning("Local RAG search unavailable (%s)", type(exc).__name__)
            return RetrievalResult(False, True, [], "", "Local knowledge-base search is unavailable. Ask an administrator to verify the saved index and cached embedding model.")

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
            if per_doc_counts.get(doc_id, 0) >= max(3, k - 1) and len(raw_hits) > k:
                continue

            page_info = f", Page {meta['page_number']}" if meta.get("page_number") is not None else ""
            if meta.get("page_end") is not None and meta.get("page_end") != meta.get("page_number"):
                page_info += f"-{meta['page_end']}"
            section_info = f" | Section: {meta['section_title']}" if meta.get("section_title") else ""
            block_chars = len(f"[S{len(selected) + 1}] Title: {meta.get('title') or 'Authoritative Safety Document'} | Publisher: {meta.get('publisher') or 'Official Source'}{page_info}{section_info}\nExcerpt: {text}") + (2 if selected else 0)
            if total_chars + block_chars > max_context_chars:
                continue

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
                    section_title=meta.get("section_title"),
                    page_end=meta.get("page_end"),
                )
            )
            total_chars += block_chars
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
            if src.page_end is not None and src.page_end != src.page_number:
                page_info += f"-{src.page_end}"
            section_info = f" | Section: {src.section_title}" if src.section_title else ""
            blocks.append(
                f"[{src.source_id}] Title: {src.title} | Publisher: {src.publisher}{page_info}{section_info}\n"
                f"Excerpt: {src.excerpt}"
            )

        return RetrievalResult(
            ready=True,
            insufficient_context=False,
            sources=selected,
            context_block="\n\n".join(blocks),
        )


rag_service = RagService()
