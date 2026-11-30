from collections import OrderedDict
import logging
from threading import Lock
from typing import Any, List, Optional

import numpy as np

from app.core.config import get_settings


logger = logging.getLogger(__name__)


class EmbeddingService:
    """CPU-only SentenceTransformer embedding service with lazy initialization and query cache."""

    def __init__(self, max_query_cache: int = 256) -> None:
        self._lock = Lock()
        self._model: Optional[Any] = None
        self._loaded_model_name: Optional[str] = None
        self._embedding_dim: Optional[int] = None
        self._max_seq_length: Optional[int] = None
        self._query_cache: OrderedDict[TupleKey := str, np.ndarray] = OrderedDict()
        self._max_query_cache = max_query_cache

    def _ensure_loaded(self) -> Any:
        settings = get_settings()
        target_name = settings.rag_embedding_model
        with self._lock:
            if self._model is not None and self._loaded_model_name == target_name:
                return self._model
            try:
                from sentence_transformers import SentenceTransformer

                try:
                    # Prefer local HuggingFace cache first to avoid network metadata checks on cold start.
                    model = SentenceTransformer(target_name, device="cpu", local_files_only=True)
                except Exception:
                    model = SentenceTransformer(target_name, device="cpu")
                self._model = model
                self._loaded_model_name = target_name
                self._embedding_dim = int(model.get_sentence_embedding_dimension())
                self._max_seq_length = int(getattr(model, "max_seq_length", 256))
                logger.info(
                    "Loaded embedding model %s (dim=%s, max_seq_length=%s, device=cpu)",
                    target_name,
                    self._embedding_dim,
                    self._max_seq_length,
                )
                return self._model
            except Exception as exc:
                logger.error("Failed to load embedding model %s (%s)", target_name, type(exc).__name__)
                raise RuntimeError(
                    f"Embedding model '{target_name}' is unavailable: {type(exc).__name__}"
                ) from exc

    @property
    def embedding_dimension(self) -> int:
        if self._embedding_dim is None:
            self._ensure_loaded()
        return int(self._embedding_dim or 384)

    @property
    def max_seq_length(self) -> int:
        if self._max_seq_length is None:
            self._ensure_loaded()
        return int(self._max_seq_length or 256)

    @property
    def tokenizer(self) -> Any:
        model = self._ensure_loaded()
        return getattr(model, "tokenizer", None)

    def is_loaded(self) -> bool:
        return self._model is not None

    def embed_documents(self, texts: List[str], batch_size: int = 32) -> np.ndarray:
        """Generate L2-normalized float32 embeddings for document chunks on CPU."""
        if not texts:
            return np.zeros((0, self.embedding_dimension), dtype=np.float32)
        model = self._ensure_loaded()
        vectors = model.encode(
            texts,
            batch_size=batch_size,
            show_progress_bar=False,
            normalize_embeddings=True,
            convert_to_numpy=True,
        )
        return np.asarray(vectors, dtype=np.float32)

    def embed_query(self, query: str) -> np.ndarray:
        """Generate an L2-normalized float32 embedding for a single query string."""
        cleaned = " ".join(query.strip().split())
        with self._lock:
            cached = self._query_cache.get(cleaned)
            if cached is not None:
                self._query_cache.move_to_end(cleaned)
                return cached

        model = self._ensure_loaded()
        vec = model.encode(
            [cleaned],
            batch_size=1,
            show_progress_bar=False,
            normalize_embeddings=True,
            convert_to_numpy=True,
        )
        arr = np.asarray(vec, dtype=np.float32)
        with self._lock:
            if len(self._query_cache) >= self._max_query_cache:
                self._query_cache.popitem(last=False)
            self._query_cache[cleaned] = arr
        return arr


embedding_service = EmbeddingService()
