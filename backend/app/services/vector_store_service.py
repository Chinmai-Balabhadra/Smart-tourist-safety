from datetime import datetime, timezone
from collections import Counter
import json
import logging
import math
import os
from pathlib import Path
from threading import Lock
import re
from typing import Any, Dict, List, Optional, Tuple

import faiss
import numpy as np

from app.core.config import BACKEND_DIR


logger = logging.getLogger(__name__)
DEFAULT_VECTOR_STORE_DIR = BACKEND_DIR.parent / "knowledge_base" / "vector_store"

_STOPWORDS = set("a an the is are was were be been being i me my we our you your he she it its they their this that these those what which how when where why who do does did should would could can may for to of in on at by from with and or as if someone person people please tell help about during before after now".split())


def _search_terms(text: str) -> List[str]:
    text = re.sub(r"\bsnake\s*bites?\b", "snakebite", text, flags=re.I)
    words = re.findall(r"[a-z0-9]+", text.lower())
    return [re.sub(r"(?:ing|s)$", "", w) if w.startswith(("faint", "bleed", "burn", "chok", "drown")) else w for w in words if len(w) > 2 and w not in _STOPWORDS and w not in {"first", "aid", "safety", "guidance", "guidelines"}]


class VectorStoreService:
    """Local FAISS IndexFlatIP vector store with JSON metadata (no pickle) and atomic persistence."""

    def __init__(self, store_dir: Optional[Path] = None) -> None:
        self._store_dir = store_dir or DEFAULT_VECTOR_STORE_DIR
        self._lock = Lock()
        self._index: Optional[faiss.Index] = None
        self._chunks_meta: List[Dict[str, Any]] = []
        self._index_meta: Dict[str, Any] = {}
        self._last_error: Optional[str] = None
        self._lexical_cache: Optional[Tuple[List[Counter], Counter, List[int], float]] = None
        self._loaded_signature: Optional[Tuple] = None

    def _artifact_signature(self) -> Optional[Tuple]:
        try:
            return tuple((p.stat().st_mtime_ns, p.stat().st_size) for p in self._paths())
        except OSError:
            return None

    @property
    def store_dir(self) -> Path:
        return self._store_dir

    def _paths(self) -> Tuple[Path, Path, Path]:
        return (
            self._store_dir / "index.faiss",
            self._store_dir / "chunks_meta.json",
            self._store_dir / "index_meta.json",
        )

    def build_and_save(
        self,
        *,
        vectors: np.ndarray,
        chunks_meta: List[Dict[str, Any]],
        embedding_model: str,
        chunk_size: int,
        chunk_overlap: int,
        document_count: int,
        build_seconds: float,
    ) -> Dict[str, Any]:
        """Atomically build and persist a FAISS IndexFlatIP index and JSON metadata."""
        if vectors.ndim != 2 or vectors.shape[0] != len(chunks_meta):
            raise ValueError("Vector matrix row count must match chunks_meta length.")
        if vectors.shape[0] == 0:
            raise ValueError("Cannot build FAISS index from 0 vectors.")

        arr = np.ascontiguousarray(vectors, dtype=np.float32)
        dim = int(arr.shape[1])
        index = faiss.IndexFlatIP(dim)
        index.add(arr)

        if index.ntotal != len(chunks_meta):
            raise RuntimeError("FAISS vector count mismatch after add().")

        self._store_dir.mkdir(parents=True, exist_ok=True)
        index_path, chunks_path, meta_path = self._paths()
        tmp_index = index_path.with_suffix(".faiss.tmp")
        tmp_chunks = chunks_path.with_suffix(".json.tmp")
        tmp_meta = meta_path.with_suffix(".json.tmp")

        built_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        meta_payload = {
            "index_type": "IndexFlatIP",
            "metric": "cosine_similarity_via_l2_normalized_ip",
            "embedding_model": embedding_model,
            "dimension": dim,
            "vector_count": int(index.ntotal),
            "document_count": int(document_count),
            "chunk_size": int(chunk_size),
            "chunk_overlap": int(chunk_overlap),
            "built_at": built_at,
            "build_seconds": round(float(build_seconds), 2),
        }

        faiss.write_index(index, str(tmp_index))
        tmp_chunks.write_text(json.dumps(chunks_meta, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp_meta.write_text(json.dumps(meta_payload, indent=2), encoding="utf-8")

        os.replace(tmp_index, index_path)
        os.replace(tmp_chunks, chunks_path)
        os.replace(tmp_meta, meta_path)

        with self._lock:
            self._index = index
            self._chunks_meta = list(chunks_meta)
            self._index_meta = meta_payload
            self._last_error = None
            self._lexical_cache = None
            self._loaded_signature = self._artifact_signature()

        logger.info("Persisted FAISS IndexFlatIP (%s vectors, dim=%s) to %s", index.ntotal, dim, self._store_dir)
        return meta_payload

    def load(self, expected_dimension: Optional[int] = None, force: bool = False) -> bool:
        """Load and validate persisted FAISS index and JSON metadata."""
        with self._lock:
            signature = self._artifact_signature()
            if self._index is not None and not force and signature == self._loaded_signature and signature is not None:
                return True

            index_path, chunks_path, meta_path = self._paths()
            if not index_path.exists() or not chunks_path.exists() or not meta_path.exists():
                self._last_error = "Knowledge base FAISS index has not been built yet."
                self._index = None
                self._chunks_meta = []
                self._index_meta = {}
                self._lexical_cache = None
                self._loaded_signature = None
                return False

            try:
                index = faiss.read_index(str(index_path))
                chunks_meta = json.loads(chunks_path.read_text(encoding="utf-8"))
                index_meta = json.loads(meta_path.read_text(encoding="utf-8"))

                if not isinstance(chunks_meta, list) or not isinstance(index_meta, dict):
                    raise ValueError("Corrupted JSON metadata structure.")
                if index.ntotal != len(chunks_meta):
                    raise ValueError(
                        f"Index vector count ({index.ntotal}) != metadata count ({len(chunks_meta)})."
                    )
                if expected_dimension is not None and index.d != expected_dimension:
                    raise ValueError(
                        f"Index dimension ({index.d}) != expected embedding dimension ({expected_dimension})."
                    )

                self._index = index
                self._chunks_meta = chunks_meta
                self._index_meta = index_meta
                self._last_error = None
                self._lexical_cache = None
                self._loaded_signature = signature
                return True
            except Exception as exc:
                logger.error("Failed to load FAISS index from %s (%s)", self._store_dir, exc)
                self._index = None
                self._chunks_meta = []
                self._index_meta = {}
                self._last_error = f"FAISS index invalid or corrupted: {exc}"
                self._lexical_cache = None
                self._loaded_signature = None
                return False

    def status(self) -> Dict[str, Any]:
        """Return readiness status and persisted index statistics."""
        self.load()
        with self._lock:
            return {
                "ready": self._index is not None and self._index.ntotal > 0,
                "error": self._last_error,
                "vector_count": int(self._index.ntotal) if self._index is not None else 0,
                "dimension": int(self._index.d) if self._index is not None else 0,
                "index_meta": dict(self._index_meta),
            }

    def search(self, query_vector: np.ndarray, top_k: int = 5, *, lexical_query: Optional[str] = None) -> List[Tuple[float, Dict[str, Any]]]:
        """Search IndexFlatIP and return (similarity_score, chunk_meta) sorted descending."""
        loaded = self.load(expected_dimension=int(query_vector.shape[-1]))
        if not loaded:
            return []

        with self._lock:
            if self._index is None or self._index.ntotal == 0:
                return []
            q = np.ascontiguousarray(query_vector.reshape(1, -1), dtype=np.float32)
            if q.shape[1] != self._index.d:
                raise ValueError(f"Query vector dim {q.shape[1]} != index dim {self._index.d}.")
            k = int(self._index.ntotal) if lexical_query else min(max(1, top_k), int(self._index.ntotal))
            scores, indices = self._index.search(q, k)

            if lexical_query:
                if self._lexical_cache is None:
                    counts = [Counter(_search_terms(str(m.get("text") or ""))) for m in self._chunks_meta]
                    df: Counter = Counter()
                    for terms in counts:
                        df.update(terms.keys())
                    lengths = [sum(t.values()) for t in counts]
                    self._lexical_cache = counts, df, lengths, max(1.0, sum(lengths) / max(1, len(lengths)))
                counts, df, lengths, average = self._lexical_cache
                terms = set(_search_terms(lexical_query))
                sparse = []
                n = len(counts)
                for idx, frequencies in enumerate(counts):
                    value = 0.0
                    for term in terms & frequencies.keys():
                        tf = frequencies[term]
                        idf = math.log(1 + (n - df[term] + 0.5) / (df[term] + 0.5))
                        value += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * lengths[idx] / average))
                    if value:
                        sparse.append((value, idx))
                sparse.sort(reverse=True)
                lexical_ranks = {idx: rank for rank, (_, idx) in enumerate(sparse[:60], 1)}
                ranked = []
                for rank, (score, idx) in enumerate(zip(scores[0], indices[0]), 1):
                    # Reciprocal rank fusion changes ordering, never the cosine
                    # score used by the caller's relevance threshold.
                    if rank <= max(60, top_k) or int(idx) in lexical_ranks:
                        fusion = 1 / (60 + rank)
                        if int(idx) in lexical_ranks:
                            fusion += 1 / (60 + lexical_ranks[int(idx)])
                        ranked.append((fusion, float(score), int(idx)))
                ranked.sort(key=lambda item: item[0], reverse=True)
                scores = np.asarray([[r[1] for r in ranked[:top_k]]])
                indices = np.asarray([[r[2] for r in ranked[:top_k]]])

            results: List[Tuple[float, Dict[str, Any]]] = []
            for score, idx in zip(scores[0], indices[0]):
                if idx < 0 or idx >= len(self._chunks_meta):
                    continue
                results.append((float(score), dict(self._chunks_meta[idx])))
            return results


vector_store_service = VectorStoreService()
