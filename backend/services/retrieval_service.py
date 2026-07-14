"""Hybrid retrieval: vector cosine + BM25 keyword fusion via RRF."""
from __future__ import annotations
from typing import List, Dict
import re

import numpy as np
from rank_bm25 import BM25Okapi

from db import chunks_col, documents_col
from services.embedding_service import embed_query


TOKEN_RE = re.compile(r"[A-Za-z0-9]+")


def _tokenize(text: str) -> List[str]:
    return [t.lower() for t in TOKEN_RE.findall(text)]


async def retrieve(query: str, document_ids: List[str], k: int = 6) -> List[Dict]:
    if not document_ids:
        return []

    cursor = chunks_col.find(
        {"document_id": {"$in": document_ids}},
        {"_id": 0}
    )
    chunks = await cursor.to_list(length=5000)
    if not chunks:
        return []

    # Build doc name map
    doc_cursor = documents_col.find(
        {"document_id": {"$in": document_ids}},
        {"_id": 0, "document_id": 1, "name": 1}
    )
    doc_list = await doc_cursor.to_list(length=200)
    name_map = {d["document_id"]: d.get("name", "Untitled") for d in doc_list}

    # Vector scores
    qvec = np.asarray(embed_query(query), dtype="float32")
    embs = np.asarray([c["embedding"] for c in chunks], dtype="float32")
    sims = embs @ qvec  # normalized vectors -> cosine
    vec_order = np.argsort(-sims)[:30]

    # BM25 scores
    corpus_tokens = [_tokenize(c["content"]) for c in chunks]
    bm25 = BM25Okapi(corpus_tokens)
    bm_scores = np.asarray(bm25.get_scores(_tokenize(query)), dtype="float32")
    bm_order = np.argsort(-bm_scores)[:30]

    # Reciprocal Rank Fusion
    rrf: Dict[int, float] = {}
    for rank, idx in enumerate(vec_order):
        rrf[int(idx)] = rrf.get(int(idx), 0.0) + 1.0 / (60 + rank)
    for rank, idx in enumerate(bm_order):
        rrf[int(idx)] = rrf.get(int(idx), 0.0) + 1.0 / (60 + rank)

    ranked = sorted(rrf.items(), key=lambda x: -x[1])[:k]

    results = []
    for idx, score in ranked:
        c = chunks[idx]
        results.append({
            "chunk_id": c["chunk_id"],
            "document_id": c["document_id"],
            "document_name": name_map.get(c["document_id"], "Untitled"),
            "content": c["content"],
            "page_number": c.get("page_number", 1),
            "score": float(score),
            "vector_score": float(sims[idx]),
        })
    return results
