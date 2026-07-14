"""Parse documents, chunk text, embed, and store chunks."""
from __future__ import annotations
import io
import re
import uuid
from datetime import datetime, timezone
from typing import List, Tuple

from db import documents_col, chunks_col
from services.embedding_service import embed_texts

CHUNK_SIZE = 800
CHUNK_OVERLAP = 150


def _split_text(text: str, page_number: int) -> List[Tuple[str, int]]:
    """Recursive-ish splitter by paragraphs/sentences, returns (chunk_text, page)."""
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return []
    chunks: List[Tuple[str, int]] = []
    i = 0
    while i < len(text):
        end = min(i + CHUNK_SIZE, len(text))
        # try to break at a sentence boundary
        if end < len(text):
            cut = text.rfind(". ", i, end)
            if cut > i + CHUNK_SIZE // 2:
                end = cut + 1
        chunks.append((text[i:end].strip(), page_number))
        if end >= len(text):
            break
        i = max(end - CHUNK_OVERLAP, i + 1)
    return chunks


def parse_pdf(data: bytes) -> List[Tuple[str, int]]:
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(data))
    out = []
    for idx, page in enumerate(reader.pages):
        try:
            txt = page.extract_text() or ""
        except Exception:
            txt = ""
        out.extend(_split_text(txt, idx + 1))
    return out


def parse_docx(data: bytes) -> List[Tuple[str, int]]:
    from docx import Document
    doc = Document(io.BytesIO(data))
    text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
    return _split_text(text, 1)


def parse_txt(data: bytes) -> List[Tuple[str, int]]:
    return _split_text(data.decode("utf-8", errors="ignore"), 1)


def parse_url_html(html: str) -> List[Tuple[str, int]]:
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(html, "html.parser")
    for s in soup(["script", "style", "noscript"]):
        s.decompose()
    text = soup.get_text(separator=" ")
    return _split_text(text, 1)


async def process_document(document_id: str, file_bytes: bytes, file_type: str,
                            source_url: str | None = None) -> None:
    """Process bytes -> chunks -> embeddings -> persist. Updates doc status."""
    try:
        if file_type == "pdf":
            chunks = parse_pdf(file_bytes)
        elif file_type == "docx":
            chunks = parse_docx(file_bytes)
        elif file_type == "txt":
            chunks = parse_txt(file_bytes)
        elif file_type == "url":
            chunks = parse_url_html(file_bytes.decode("utf-8", errors="ignore"))
        else:
            raise ValueError(f"Unsupported file type: {file_type}")

        if not chunks:
            await documents_col.update_one(
                {"document_id": document_id},
                {"$set": {"status": "error", "error": "No text extracted"}}
            )
            return

        texts = [c[0] for c in chunks]
        embeddings = embed_texts(texts)

        docs = []
        for idx, ((text, page), emb) in enumerate(zip(chunks, embeddings)):
            docs.append({
                "chunk_id": str(uuid.uuid4()),
                "document_id": document_id,
                "content": text,
                "embedding": emb,
                "chunk_index": idx,
                "page_number": page,
                "created_at": datetime.now(timezone.utc).isoformat(),
            })

        if docs:
            await chunks_col.insert_many(docs)

        await documents_col.update_one(
            {"document_id": document_id},
            {"$set": {
                "status": "ready",
                "chunk_count": len(docs),
                "page_count": max((c[1] for c in chunks), default=1),
            }}
        )
    except Exception as e:
        await documents_col.update_one(
            {"document_id": document_id},
            {"$set": {"status": "error", "error": str(e)[:300]}}
        )
