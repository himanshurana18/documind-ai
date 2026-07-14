"""LLM streaming via the Anthropic API.

NOTE: The original build (done inside the Emergent sandbox) used a private
package called `emergentintegrations` that proxies calls through Emergent's
own "universal key". That package/key only works inside Emergent's hosted
environment, so it has been swapped here for the public `anthropic` Python
SDK. Set ANTHROPIC_API_KEY in backend/.env to your own key from
https://console.anthropic.com/ to run this outside Emergent.
"""
from __future__ import annotations
import os
import re
from typing import AsyncGenerator, List, Dict

from anthropic import AsyncAnthropic

ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY")
_client = AsyncAnthropic(api_key=ANTHROPIC_API_KEY) if ANTHROPIC_API_KEY else None

# "fast" / "smart" map to real Claude model names. Adjust to whatever is
# current on your account if these are renamed/retired.
MODEL_MAP = {
    "fast": "claude-haiku-4-5-20251001",
    "smart": "claude-sonnet-4-6",
}

SYSTEM_PROMPT = """You are DocuMind AI, an expert document analyst.
Answer questions based ONLY on the provided context passages.
Always cite sources by referencing [Source N] where N matches the passage number.
If the answer isn't in the context, say so clearly.
Be precise, structured, and helpful. Use markdown formatting where appropriate."""


def build_context(chunks: List[Dict]) -> str:
    parts = []
    for i, c in enumerate(chunks):
        parts.append(
            f"[Source {i+1}] (Document: {c['document_name']}, Page {c['page_number']}):\n{c['content']}"
        )
    return "\n\n".join(parts)


async def stream_chat(
    session_id: str,
    query: str,
    context_chunks: List[Dict],
    model_key: str = "smart",
) -> AsyncGenerator[str, None]:
    if _client is None:
        yield ("[Error: ANTHROPIC_API_KEY is not set on the backend. "
               "Add it to backend/.env to enable chat.]")
        return

    model_name = MODEL_MAP.get(model_key, MODEL_MAP["smart"])
    context = build_context(context_chunks)

    user_text = (
        f"Context passages:\n\n{context}\n\n---\n\nQuestion: {query}"
        if context else
        f"No context passages were retrieved. Question: {query}\n\nPlease let the user know no relevant context was found."
    )

    try:
        async with _client.messages.stream(
            model=model_name,
            max_tokens=1500,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_text}],
        ) as stream:
            async for text in stream.text_stream:
                yield text
    except Exception as e:
        yield f"\n\n[Error generating response: {str(e)[:200]}]"


def extract_cited_sources(answer: str, total_sources: int) -> List[int]:
    """Return 1-indexed source numbers referenced in the answer."""
    found = set()
    for m in re.finditer(r"\[Source\s+(\d+)\]", answer):
        n = int(m.group(1))
        if 1 <= n <= total_sources:
            found.add(n)
    return sorted(found)
