# DocuMind AI

A document-chat SaaS: upload PDFs/DOCX/TXT/URLs, get streamed, cited answers
via hybrid (vector + BM25) retrieval, plus per-workspace analytics.

This zip is a **reassembly** of a project that was originally built inside
Emergent's hosted dev sandbox (you can see the build log you pasted). Two
pieces of that sandbox are platform-specific and won't run unmodified
anywhere else — see **"What was changed to make this portable"** below
before you dive in.

```
documind-ai/
├── backend/                 FastAPI + MongoDB
│   ├── server.py            all API routes
│   ├── db.py                Mongo collections
│   ├── auth.py               session-cookie auth dependency
│   ├── services/
│   │   ├── document_processor.py   parse + chunk + embed + store
│   │   ├── embedding_service.py    local sentence-transformers embeddings
│   │   ├── retrieval_service.py    hybrid vector+BM25 RRF search
│   │   └── llm_service.py          Claude streaming via Anthropic SDK
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env                 fill in ANTHROPIC_API_KEY
├── frontend/                 React (CRA + craco) + Tailwind + shadcn/ui
│   ├── src/
│   │   ├── pages/            Landing, Login, Dashboard, Workspace, Analytics, Join
│   │   ├── components/       Layout + ui/ (button, dialog, select, tabs, checkbox, progress, input, textarea)
│   │   └── lib/               api.js (backend client), auth.jsx (auth context), utils.js
│   ├── package.json
│   └── .env                  REACT_APP_BACKEND_URL
├── docker-compose.yml         mongo + backend for local dev
└── design_guidelines.json     visual spec the UI follows (Swiss/high-contrast)
```

## What was changed to make this portable

The original build ran two things through Emergent-only infrastructure.
I swapped both for public equivalents so the zip works outside Emergent:

1. **LLM calls** — originally went through a private `emergentintegrations`
   package + an Emergent "universal key". Replaced with the public
   **`anthropic`** Python SDK in `backend/services/llm_service.py`. You need
   your own key from https://console.anthropic.com/ in `backend/.env`
   (`ANTHROPIC_API_KEY=`). Without it, chat responses will just show an
   error message instead of streaming — everything else (upload, retrieval,
   citations panel) still works.

2. **Embeddings** — kept as **local, free, open-source** (`sentence-transformers`,
   `all-MiniLM-L6-v2`, runs on CPU, no API key). This was already
   free/self-contained, so no change needed there.

3. **Auth now uses real Google OAuth 2.0** — the old Emergent-only broker
   (`auth.emergentagent.com` / `POST /api/auth/session`) has been replaced
   with a standard server-side Authorization Code flow:
   - `GET /api/auth/google/login` builds the Google consent-screen URL
     (with a CSRF `state` token stored in a short-lived cookie) and redirects
     the browser there.
   - `GET /api/auth/google/callback` is what Google redirects back to. It
     verifies `state`, exchanges the `code` for tokens, fetches the user's
     email/name/picture from Google, upserts the user, creates a session in
     `user_sessions`, sets an httpOnly `session_token` cookie, and redirects
     to `FRONTEND_URL/dashboard`.
   - `Login.jsx`'s button is now a plain link to
     `${REACT_APP_BACKEND_URL}/api/auth/google/login` — no client-side
     callback page needed, so `AuthCallback.jsx` was removed entirely.
   - Cookie security is environment-aware: `ENVIRONMENT=development` (the
     default) sets `Secure=false, SameSite=Lax` so the cookie survives on
     plain `http://localhost`; set `ENVIRONMENT=production` once you're on
     a real HTTPS domain, which switches to `Secure=true, SameSite=None`.
   - See **"Google OAuth setup"** below for the 5-minute Google Cloud
     Console steps needed to get a Client ID/Secret.

I also had to write two frontend files from scratch that the transcript
referenced but never showed the contents of: `frontend/src/lib/api.js` (the
backend HTTP client, including SSE parsing for streaming chat) and (at the
time) `AuthCallback.jsx`, which has since been removed now that the OAuth
callback is handled entirely server-side. Both shadcn/ui primitives
(`button`, `input`, `textarea`, `checkbox`, `select`, `tabs`, `dialog`,
`progress`) and the Tailwind/craco/PostCSS config were also missing from
the transcript, so I added the standard Radix-based implementations and
config for those.

## Google OAuth setup

1. Go to https://console.cloud.google.com/apis/credentials
2. **Create Credentials → OAuth client ID → Application type: Web application**
3. Under **Authorized redirect URIs**, add:
   `http://localhost:8001/api/auth/google/callback`
   (must match `GOOGLE_REDIRECT_URI` in `backend/.env` exactly)
4. Copy the **Client ID** and **Client Secret** into `backend/.env`:
   ```
   GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=xxxxxxxx
   ```
5. Restart the backend (`uvicorn` picks up `.env` changes on restart, not
   automatically). Click "Continue with Google" — you should land on
   Google's real consent screen and come back signed in on `/dashboard`.

When you deploy for real, update `GOOGLE_REDIRECT_URI`, `FRONTEND_URL`, and
`CORS_ORIGINS` in `backend/.env` to your actual domains, add the production
redirect URI in the Google Cloud Console alongside the localhost one, and
set `ENVIRONMENT=production`.

## Local setup

**Prereqs:** Node 18+, Python 3.11+, MongoDB (local or Docker), an
Anthropic API key.

1. **Start MongoDB**
   ```bash
   docker run -d -p 27017:27017 --name documind-mongo mongo:7
   ```

2. **Backend**
   ```bash
   cd backend
   python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
   pip install -r requirements.txt
   ```
   Edit `backend/.env` and set:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
   Run it:
   ```bash
   uvicorn server:app --reload --port 8001
   ```
   Check `http://localhost:8001/api/` → `{"service":"DocuMind AI","status":"ok"}`

3. **Frontend**
   ```bash
   cd frontend
   yarn install   # or: npm install
   yarn start     # or: npm start
   ```
   Opens on `http://localhost:3000`. `frontend/.env` already points
   `REACT_APP_BACKEND_URL` at `http://localhost:8001`.

4. **Set up Google OAuth** — follow the **"Google OAuth setup"** section
   above (5 minutes, one-time), then add `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET` to `backend/.env` and restart uvicorn.

5. **Sign in** — click "Continue with Google" on `/login`. You'll go to
   Google's real consent screen and land back on `/dashboard`, signed in.
   Then in the browser devtools console on `http://localhost:3000`, run:
   ```js
   document.cookie = "session_token=PASTE_TOKEN_HERE; path=/";
   ```
   Refresh — you should land on the dashboard.

## Docker (backend + Mongo only)

```bash
export ANTHROPIC_API_KEY=sk-ant-...
docker compose up -d --build
```
This brings up Mongo + the FastAPI backend on port 8001. Run the frontend
with `yarn start` separately (or add your own frontend service/Dockerfile —
none is included since CRA dev servers aren't meant for production; build a
static bundle with `yarn build` and serve `frontend/build/` from any static
host or Nginx for production).

## How retrieval + chat work

- Upload → text extracted (`pypdf` / `python-docx` / `BeautifulSoup`) →
  split into ~800-char chunks with 150-char overlap → embedded locally with
  `all-MiniLM-L6-v2` → stored in `document_chunks` (Mongo), run as a
  background `asyncio` task so the upload request returns immediately.
- Query → embed the query, cosine-rank against selected documents' chunks,
  separately BM25-rank the same chunks, fuse both rankings with Reciprocal
  Rank Fusion, take the top 6.
- Those 6 chunks become numbered `[Source N]` context passed to Claude,
  which is asked to cite `[Source N]` inline. The backend streams tokens
  over SSE (`/api/chat/stream`) and the frontend renders them live plus a
  citations panel with per-chunk relevance scores.

## Known limitations / backlog

- Free-plan cap is 100 queries/user, enforced server-side (`total_queries`
  on the user doc) — no real billing, this is intentionally mocked.
- No chat-history sidebar in the UI yet (`/api/chat/sessions` exists on the
  backend but isn't wired into a session picker).
- Member role changes (promote to editor, remove member) aren't exposed in
  the UI — invite links join as `viewer` only; `workspace_members.role` can
  be updated manually in Mongo or you can extend `MemberManager`-style UI
  yourself.
- No automated tests included.
