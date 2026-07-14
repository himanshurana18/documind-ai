"""DocuMind AI FastAPI application."""
from __future__ import annotations
import os
import uuid
import json
import asyncio
import logging
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, Request, Response, HTTPException, UploadFile, File, Form, Depends
from fastapi.responses import StreamingResponse, RedirectResponse
from starlette.middleware.cors import CORSMiddleware
from pydantic import BaseModel

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from db import (
    users_col, sessions_col, workspaces_col, members_col, documents_col,
    chunks_col, chat_sessions_col, chat_messages_col, analytics_col,
)
from auth import get_current_user
from services.document_processor import process_document
from services.retrieval_service import retrieve
from services.llm_service import stream_chat, extract_cited_sources

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("documind")

app = FastAPI(title="DocuMind AI")
api = APIRouter(prefix="/api")

FREE_PLAN_LIMIT = 100
MAX_FILE_SIZE_MB = 50

# ---- Google OAuth config ----
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")
GOOGLE_REDIRECT_URI = os.environ.get("GOOGLE_REDIRECT_URI", "http://localhost:8001/api/auth/google/callback")
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000")
ENVIRONMENT = os.environ.get("ENVIRONMENT", "development")  # "development" | "production"

GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"

# In production (real HTTPS domain) cookies must be Secure + SameSite=None
# to survive being set on one origin and read on another. On localhost over
# plain HTTP, Secure cookies are silently dropped by the browser, so we use
# Lax + non-secure there instead. This flag is the difference between
# "login works" and "login silently fails" when you move from local dev to
# a real deployment.
COOKIE_SECURE = ENVIRONMENT == "production"
COOKIE_SAMESITE = "none" if ENVIRONMENT == "production" else "lax"


def _set_session_cookie(response: Response, key: str, value: str, max_age: int):
    response.set_cookie(
        key=key, value=value,
        httponly=True, secure=COOKIE_SECURE, samesite=COOKIE_SAMESITE,
        path="/", max_age=max_age,
    )


# ========================== AUTH (Google OAuth 2.0) ==========================
@api.get("/auth/google/login")
async def google_login():
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=500, detail="GOOGLE_CLIENT_ID is not configured on the server")

    state = uuid.uuid4().hex
    params = httpx.QueryParams({
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "access_type": "online",
        "prompt": "select_account",
    })
    authorize_url = f"{GOOGLE_AUTHORIZE_URL}?{params}"

    redirect = RedirectResponse(url=authorize_url)
    # Short-lived CSRF-protection cookie, checked against `state` in the callback.
    redirect.set_cookie(
        key="oauth_state", value=state,
        httponly=True, secure=COOKIE_SECURE, samesite=COOKIE_SAMESITE,
        path="/", max_age=600,
    )
    return redirect


@api.get("/auth/google/callback")
async def google_callback(request: Request, code: Optional[str] = None,
                           state: Optional[str] = None, error: Optional[str] = None):
    if error:
        return RedirectResponse(url=f"{FRONTEND_URL}/login?error=access_denied")

    cookie_state = request.cookies.get("oauth_state")
    if not code or not state or not cookie_state or state != cookie_state:
        return RedirectResponse(url=f"{FRONTEND_URL}/login?error=invalid_state")

    async with httpx.AsyncClient(timeout=15) as client:
        token_resp = await client.post(GOOGLE_TOKEN_URL, data={
            "code": code,
            "client_id": GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "redirect_uri": GOOGLE_REDIRECT_URI,
            "grant_type": "authorization_code",
        })
        if token_resp.status_code != 200:
            log.error("Google token exchange failed: %s", token_resp.text)
            return RedirectResponse(url=f"{FRONTEND_URL}/login?error=token_exchange_failed")
        tokens = token_resp.json()

        userinfo_resp = await client.get(
            GOOGLE_USERINFO_URL,
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
        )
        if userinfo_resp.status_code != 200:
            return RedirectResponse(url=f"{FRONTEND_URL}/login?error=userinfo_failed")
        info = userinfo_resp.json()

    email = info.get("email")
    if not email:
        return RedirectResponse(url=f"{FRONTEND_URL}/login?error=no_email")

    # upsert user
    user = await users_col.find_one({"email": email}, {"_id": 0})
    if not user:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user = {
            "user_id": user_id,
            "email": email,
            "name": info.get("name") or email.split("@")[0],
            "picture": info.get("picture"),
            "plan": "free",
            "total_queries": 0,
            "total_tokens_used": 0,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await users_col.insert_one(user.copy())
    else:
        await users_col.update_one(
            {"user_id": user["user_id"]},
            {"$set": {"name": info.get("name", user.get("name")),
                      "picture": info.get("picture", user.get("picture"))}}
        )

    session_token = uuid.uuid4().hex
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await sessions_col.insert_one({
        "user_id": user["user_id"],
        "session_token": session_token,
        "expires_at": expires_at.isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })

    redirect = RedirectResponse(url=f"{FRONTEND_URL}/dashboard")
    _set_session_cookie(redirect, "session_token", session_token, 7 * 24 * 60 * 60)
    redirect.delete_cookie("oauth_state", path="/")
    return redirect


@api.get("/auth/me")
async def auth_me(user: dict = Depends(get_current_user)):
    return {k: user.get(k) for k in ("user_id", "email", "name", "picture", "plan",
                                      "total_queries", "total_tokens_used")}


@api.post("/auth/logout")
async def auth_logout(request: Request, response: Response):
    token = request.cookies.get("session_token")
    if token:
        await sessions_col.delete_one({"session_token": token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


# ========================== WORKSPACES ==========================
class WorkspaceCreate(BaseModel):
    name: str
    description: Optional[str] = ""


async def _user_can_access_workspace(user_id: str, workspace_id: str) -> Optional[dict]:
    ws = await workspaces_col.find_one({"workspace_id": workspace_id}, {"_id": 0})
    if not ws:
        return None
    if ws["owner_id"] == user_id:
        return {**ws, "role": "owner"}
    member = await members_col.find_one(
        {"workspace_id": workspace_id, "user_id": user_id}, {"_id": 0}
    )
    if member:
        return {**ws, "role": member["role"]}
    return None


@api.post("/workspaces")
async def create_workspace(payload: WorkspaceCreate, user: dict = Depends(get_current_user)):
    ws = {
        "workspace_id": str(uuid.uuid4()),
        "name": payload.name,
        "description": payload.description or "",
        "owner_id": user["user_id"],
        "share_token": uuid.uuid4().hex,
        "is_public": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await workspaces_col.insert_one(ws.copy())
    return ws


@api.get("/workspaces")
async def list_workspaces(user: dict = Depends(get_current_user)):
    owned = await workspaces_col.find({"owner_id": user["user_id"]}, {"_id": 0}).to_list(200)
    member_links = await members_col.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(200)
    member_ws_ids = [m["workspace_id"] for m in member_links]
    member_ws = []
    if member_ws_ids:
        member_ws = await workspaces_col.find(
            {"workspace_id": {"$in": member_ws_ids}}, {"_id": 0}
        ).to_list(200)

    by_id = {w["workspace_id"]: {**w, "role": "owner"} for w in owned}
    for w in member_ws:
        if w["workspace_id"] not in by_id:
            role = next((m["role"] for m in member_links if m["workspace_id"] == w["workspace_id"]), "viewer")
            by_id[w["workspace_id"]] = {**w, "role": role}

    workspaces = list(by_id.values())
    for w in workspaces:
        w["document_count"] = await documents_col.count_documents({"workspace_id": w["workspace_id"]})
        w["member_count"] = await members_col.count_documents({"workspace_id": w["workspace_id"]}) + 1
    return workspaces


@api.get("/workspaces/{workspace_id}")
async def get_workspace(workspace_id: str, user: dict = Depends(get_current_user)):
    ws = await _user_can_access_workspace(user["user_id"], workspace_id)
    if not ws:
        raise HTTPException(status_code=404, detail="Workspace not found")
    ws["document_count"] = await documents_col.count_documents({"workspace_id": workspace_id})
    return ws


@api.post("/workspaces/join/{share_token}")
async def join_workspace(share_token: str, user: dict = Depends(get_current_user)):
    ws = await workspaces_col.find_one({"share_token": share_token}, {"_id": 0})
    if not ws:
        raise HTTPException(status_code=404, detail="Invalid invite link")
    if ws["owner_id"] == user["user_id"]:
        return ws
    existing = await members_col.find_one(
        {"workspace_id": ws["workspace_id"], "user_id": user["user_id"]}, {"_id": 0}
    )
    if not existing:
        await members_col.insert_one({
            "workspace_id": ws["workspace_id"],
            "user_id": user["user_id"],
            "role": "viewer",
            "joined_at": datetime.now(timezone.utc).isoformat(),
        })
    return ws


@api.get("/workspaces/{workspace_id}/members")
async def list_members(workspace_id: str, user: dict = Depends(get_current_user)):
    if not await _user_can_access_workspace(user["user_id"], workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")
    members = await members_col.find({"workspace_id": workspace_id}, {"_id": 0}).to_list(200)
    ws = await workspaces_col.find_one({"workspace_id": workspace_id}, {"_id": 0})
    owner = await users_col.find_one({"user_id": ws["owner_id"]}, {"_id": 0})
    out = [{"user_id": owner["user_id"], "name": owner.get("name"),
            "email": owner.get("email"), "picture": owner.get("picture"),
            "role": "owner"}]
    for m in members:
        u = await users_col.find_one({"user_id": m["user_id"]}, {"_id": 0})
        if u:
            out.append({"user_id": u["user_id"], "name": u.get("name"),
                        "email": u.get("email"), "picture": u.get("picture"),
                        "role": m["role"]})
    return out


# ========================== DOCUMENTS ==========================
@api.post("/documents/upload")
async def upload_document(
    workspace_id: str = Form(...),
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    if not await _user_can_access_workspace(user["user_id"], workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")

    filename = file.filename or "untitled"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in {"pdf", "docx", "txt"}:
        raise HTTPException(status_code=400, detail="Unsupported file type")

    data = await file.read()
    if len(data) > MAX_FILE_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"File exceeds {MAX_FILE_SIZE_MB}MB")

    doc_id = str(uuid.uuid4())
    doc = {
        "document_id": doc_id,
        "workspace_id": workspace_id,
        "uploaded_by": user["user_id"],
        "name": filename,
        "file_type": ext,
        "file_size_bytes": len(data),
        "status": "processing",
        "source_url": None,
        "page_count": 0,
        "chunk_count": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await documents_col.insert_one(doc.copy())
    asyncio.create_task(process_document(doc_id, data, ext))

    await analytics_col.insert_one({
        "event_id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "workspace_id": workspace_id,
        "event_type": "upload",
        "metadata": {"file_type": ext, "size": len(data)},
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return doc


class UrlUpload(BaseModel):
    workspace_id: str
    url: str


@api.post("/documents/upload-url")
async def upload_url(payload: UrlUpload, user: dict = Depends(get_current_user)):
    if not await _user_can_access_workspace(user["user_id"], payload.workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")

    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
            r = await client.get(payload.url, headers={"User-Agent": "Mozilla/5.0 DocuMind"})
        r.raise_for_status()
        html = r.text
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to fetch URL: {e}")

    doc_id = str(uuid.uuid4())
    doc = {
        "document_id": doc_id,
        "workspace_id": payload.workspace_id,
        "uploaded_by": user["user_id"],
        "name": payload.url[:80],
        "file_type": "url",
        "file_size_bytes": len(html),
        "status": "processing",
        "source_url": payload.url,
        "page_count": 1,
        "chunk_count": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await documents_col.insert_one(doc.copy())
    asyncio.create_task(process_document(doc_id, html.encode("utf-8"), "url", source_url=payload.url))
    return doc


@api.get("/documents/{workspace_id}")
async def list_documents(workspace_id: str, user: dict = Depends(get_current_user)):
    if not await _user_can_access_workspace(user["user_id"], workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")
    docs = await documents_col.find(
        {"workspace_id": workspace_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    return docs


@api.get("/documents/status/{document_id}")
async def doc_status(document_id: str, user: dict = Depends(get_current_user)):
    doc = await documents_col.find_one({"document_id": document_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if not await _user_can_access_workspace(user["user_id"], doc["workspace_id"]):
        raise HTTPException(status_code=403, detail="Access denied")
    return {"document_id": doc["document_id"], "status": doc["status"],
            "chunk_count": doc.get("chunk_count", 0),
            "page_count": doc.get("page_count", 0),
            "error": doc.get("error")}


@api.delete("/documents/{document_id}")
async def delete_document(document_id: str, user: dict = Depends(get_current_user)):
    doc = await documents_col.find_one({"document_id": document_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    ws = await _user_can_access_workspace(user["user_id"], doc["workspace_id"])
    if not ws or ws.get("role") == "viewer":
        raise HTTPException(status_code=403, detail="Not allowed")
    await chunks_col.delete_many({"document_id": document_id})
    await documents_col.delete_one({"document_id": document_id})
    return {"ok": True}


# ========================== CHAT ==========================
class ChatRequest(BaseModel):
    workspace_id: str
    session_id: Optional[str] = None
    query: str
    document_ids: List[str] = []
    model: str = "smart"  # "fast" | "smart"


@api.post("/chat/sessions")
async def create_chat_session(payload: dict, user: dict = Depends(get_current_user)):
    workspace_id = payload.get("workspace_id")
    if not workspace_id or not await _user_can_access_workspace(user["user_id"], workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")
    s = {
        "chat_session_id": str(uuid.uuid4()),
        "workspace_id": workspace_id,
        "user_id": user["user_id"],
        "title": payload.get("title") or "New Chat",
        "model_used": payload.get("model") or "smart",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await chat_sessions_col.insert_one(s.copy())
    return s


@api.get("/chat/sessions/{workspace_id}")
async def list_chat_sessions(workspace_id: str, user: dict = Depends(get_current_user)):
    if not await _user_can_access_workspace(user["user_id"], workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")
    sessions = await chat_sessions_col.find(
        {"workspace_id": workspace_id, "user_id": user["user_id"]}, {"_id": 0}
    ).sort("updated_at", -1).to_list(100)
    return sessions


@api.get("/chat/messages/{chat_session_id}")
async def get_messages(chat_session_id: str, user: dict = Depends(get_current_user)):
    s = await chat_sessions_col.find_one({"chat_session_id": chat_session_id}, {"_id": 0})
    if not s or s["user_id"] != user["user_id"]:
        raise HTTPException(status_code=404, detail="Not found")
    msgs = await chat_messages_col.find(
        {"chat_session_id": chat_session_id}, {"_id": 0}
    ).sort("created_at", 1).to_list(500)
    return msgs


@api.post("/chat/stream")
async def chat_stream(payload: ChatRequest, user: dict = Depends(get_current_user)):
    if not await _user_can_access_workspace(user["user_id"], payload.workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")

    user_doc = await users_col.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if user_doc.get("plan") == "free" and user_doc.get("total_queries", 0) >= FREE_PLAN_LIMIT:
        raise HTTPException(status_code=402, detail="Free plan limit reached")

    chat_session_id = payload.session_id
    if not chat_session_id:
        chat_session_id = str(uuid.uuid4())
        await chat_sessions_col.insert_one({
            "chat_session_id": chat_session_id,
            "workspace_id": payload.workspace_id,
            "user_id": user["user_id"],
            "title": payload.query[:60],
            "model_used": payload.model,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })

    chunks = await retrieve(payload.query, payload.document_ids, k=6)

    await chat_messages_col.insert_one({
        "message_id": str(uuid.uuid4()),
        "chat_session_id": chat_session_id,
        "role": "user",
        "content": payload.query,
        "citations": [],
        "created_at": datetime.now(timezone.utc).isoformat(),
    })

    started = datetime.now(timezone.utc)

    async def event_gen():
        citations_payload = [{
            "index": i + 1, "chunk_id": c["chunk_id"], "document_id": c["document_id"],
            "document_name": c["document_name"], "page_number": c["page_number"],
            "excerpt": c["content"][:240], "score": c["score"],
        } for i, c in enumerate(chunks)]

        yield f"data: {json.dumps({'type':'session','chat_session_id':chat_session_id})}\n\n"
        yield f"data: {json.dumps({'type':'citations','data':citations_payload})}\n\n"

        full = ""
        try:
            async for token in stream_chat(chat_session_id, payload.query, chunks, payload.model):
                full += token
                yield f"data: {json.dumps({'type':'token','data':token})}\n\n"
        except Exception as e:
            err = f"\n\n[Error generating response: {str(e)[:200]}]"
            full += err
            yield f"data: {json.dumps({'type':'token','data':err})}\n\n"

        latency_ms = int((datetime.now(timezone.utc) - started).total_seconds() * 1000)
        tokens_used = max(1, len(full.split()))
        cited = extract_cited_sources(full, len(chunks))
        cited_citations = [c for c in citations_payload if c["index"] in cited]

        await chat_messages_col.insert_one({
            "message_id": str(uuid.uuid4()),
            "chat_session_id": chat_session_id,
            "role": "assistant",
            "content": full,
            "citations": cited_citations or citations_payload[:3],
            "tokens_used": tokens_used,
            "latency_ms": latency_ms,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        await chat_sessions_col.update_one(
            {"chat_session_id": chat_session_id},
            {"$set": {"updated_at": datetime.now(timezone.utc).isoformat()}}
        )
        await users_col.update_one(
            {"user_id": user["user_id"]},
            {"$inc": {"total_queries": 1, "total_tokens_used": tokens_used}}
        )
        await analytics_col.insert_one({
            "event_id": str(uuid.uuid4()),
            "user_id": user["user_id"],
            "workspace_id": payload.workspace_id,
            "event_type": "query",
            "tokens_used": tokens_used,
            "latency_ms": latency_ms,
            "model_used": payload.model,
            "metadata": {"document_ids": payload.document_ids},
            "created_at": datetime.now(timezone.utc).isoformat(),
        })

        yield f"data: {json.dumps({'type':'done','tokens_used':tokens_used,'latency_ms':latency_ms})}\n\n"

    return StreamingResponse(
        event_gen(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )


# ========================== ANALYTICS ==========================
@api.get("/analytics/{workspace_id}")
async def workspace_analytics(workspace_id: str, user: dict = Depends(get_current_user)):
    if not await _user_can_access_workspace(user["user_id"], workspace_id):
        raise HTTPException(status_code=404, detail="Workspace not found")

    cutoff = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    events = await analytics_col.find(
        {"workspace_id": workspace_id, "created_at": {"$gte": cutoff}}, {"_id": 0}
    ).to_list(5000)

    queries = [e for e in events if e["event_type"] == "query"]
    total_queries = len(queries)
    total_tokens = sum(e.get("tokens_used", 0) for e in queries)
    avg_latency = (sum(e.get("latency_ms", 0) for e in queries) / total_queries) if total_queries else 0

    by_day = {}
    for e in queries:
        d = e["created_at"][:10]
        by_day[d] = by_day.get(d, 0) + 1
    queries_by_day = [{"date": k, "count": v} for k, v in sorted(by_day.items())]

    msgs = await chat_messages_col.find(
        {"role": "assistant"}, {"_id": 0, "citations": 1, "chat_session_id": 1}
    ).to_list(5000)
    chat_sess_in_ws = await chat_sessions_col.find(
        {"workspace_id": workspace_id}, {"_id": 0, "chat_session_id": 1}
    ).to_list(1000)
    sess_ids = {s["chat_session_id"] for s in chat_sess_in_ws}
    doc_counts = {}
    for m in msgs:
        if m["chat_session_id"] not in sess_ids:
            continue
        for c in m.get("citations") or []:
            n = c.get("document_name", "Unknown")
            doc_counts[n] = doc_counts.get(n, 0) + 1
    top_documents = sorted(
        [{"name": k, "query_count": v} for k, v in doc_counts.items()],
        key=lambda x: -x["query_count"]
    )[:5]

    user_doc = await users_col.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return {
        "total_queries": total_queries,
        "total_tokens": total_tokens,
        "avg_latency_ms": round(avg_latency, 1),
        "queries_by_day": queries_by_day,
        "top_documents": top_documents,
        "plan_usage": {
            "used": user_doc.get("total_queries", 0),
            "limit": FREE_PLAN_LIMIT,
            "plan": user_doc.get("plan", "free"),
        },
        "document_count": await documents_col.count_documents({"workspace_id": workspace_id}),
    }


@api.get("/analytics/user/me")
async def user_analytics(user: dict = Depends(get_current_user)):
    u = await users_col.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return {
        "total_queries": u.get("total_queries", 0),
        "total_tokens_used": u.get("total_tokens_used", 0),
        "plan": u.get("plan", "free"),
        "limit": FREE_PLAN_LIMIT,
    }


# ========================== HEALTH ==========================
@api.get("/")
async def root():
    return {"service": "DocuMind AI", "status": "ok"}


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=[o.strip() for o in os.environ.get("CORS_ORIGINS", FRONTEND_URL).split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)
