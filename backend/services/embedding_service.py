"""Local, free embeddings via sentence-transformers (no external API calls)."""
from __future__ import annotations
from functools import lru_cache
from typing import List

import numpy as np

MODEL_NAME = "all-MiniLM-L6-v2"  # 384-dim, runs on CPU, free/open-source


@lru_cache(maxsize=1)
def _get_model():
    from sentence_transformers import SentenceTransformer
    return SentenceTransformer(MODEL_NAME)


def embed_texts(texts: List[str]) -> List[List[float]]:
    """Embed a batch of texts, L2-normalized so dot product == cosine similarity."""
    if not texts:
        return []
    model = _get_model()
    vecs = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    return [np.asarray(v, dtype="float32").tolist() for v in vecs]


def embed_query(query: str) -> List[float]:
    return embed_texts([query])[0]
