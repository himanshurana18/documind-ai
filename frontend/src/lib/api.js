import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

const client = axios.create({
  baseURL: API,
  withCredentials: true, // send the httpOnly session_token cookie
});

// ---------- Auth ----------
export async function fetchMe() {
  const { data } = await client.get("/auth/me");
  return data;
}

export async function logout() {
  await client.post("/auth/logout");
}

// ---------- Workspaces ----------
export async function listWorkspaces() {
  const { data } = await client.get("/workspaces");
  return data;
}

export async function createWorkspace({ name, description }) {
  const { data } = await client.post("/workspaces", { name, description });
  return data;
}

export async function getWorkspace(id) {
  const { data } = await client.get(`/workspaces/${id}`);
  return data;
}

export async function joinWorkspace(shareToken) {
  const { data } = await client.post(`/workspaces/join/${shareToken}`);
  return data;
}

export async function listMembers(workspaceId) {
  const { data } = await client.get(`/workspaces/${workspaceId}/members`);
  return data;
}

// ---------- Documents ----------
export async function listDocuments(workspaceId) {
  const { data } = await client.get(`/documents/${workspaceId}`);
  return data;
}

export async function uploadDocument(workspaceId, file) {
  const form = new FormData();
  form.append("workspace_id", workspaceId);
  form.append("file", file);
  const { data } = await client.post("/documents/upload", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function uploadUrl(workspaceId, url) {
  const { data } = await client.post("/documents/upload-url", { workspace_id: workspaceId, url });
  return data;
}

export async function docStatus(documentId) {
  const { data } = await client.get(`/documents/status/${documentId}`);
  return data;
}

export async function deleteDocument(documentId) {
  const { data } = await client.delete(`/documents/${documentId}`);
  return data;
}

// ---------- Analytics ----------
export async function getAnalytics(workspaceId) {
  const { data } = await client.get(`/analytics/${workspaceId}`);
  return data;
}

export async function getMyUsage() {
  const { data } = await client.get("/analytics/user/me");
  return data;
}

// ---------- Chat (SSE streaming) ----------
export async function streamChat({ workspaceId, query, documentIds, model, sessionId, onEvent }) {
  const res = await fetch(`${API}/chat/stream`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      workspace_id: workspaceId,
      query,
      document_ids: documentIds,
      model,
      session_id: sessionId || null,
    }),
  });

  if (!res.ok || !res.body) {
    let detail = "Request failed";
    try {
      const errJson = await res.json();
      detail = errJson.detail || detail;
    } catch {}
    throw new Error(detail);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;
      try {
        const ev = JSON.parse(jsonStr);
        onEvent(ev);
      } catch {
        // ignore malformed chunk
      }
    }
  }
}

export default client;
