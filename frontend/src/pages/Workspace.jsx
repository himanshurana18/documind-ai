import React, { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Upload, Link as LinkIcon, FileText, Trash2, Send, Copy, Share2, Loader2, Sparkles } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Checkbox } from "../components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "../components/ui/dialog";
import { toast } from "sonner";
import {
  getWorkspace, listDocuments, uploadDocument, uploadUrl, deleteDocument, docStatus,
  streamChat, listMembers,
} from "../lib/api";

export default function Workspace() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [ws, setWs] = useState(null);
  const [docs, setDocs] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [currentCitations, setCurrentCitations] = useState([]);
  const [model, setModel] = useState("smart");
  const [chatSessionId, setChatSessionId] = useState(null);
  const [urlInput, setUrlInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [members, setMembers] = useState([]);
  const [shareOpen, setShareOpen] = useState(false);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  const loadDocs = useCallback(async () => {
    try { setDocs(await listDocuments(id)); } catch {}
  }, [id]);

  useEffect(() => {
    (async () => {
      try {
        const w = await getWorkspace(id);
        setWs(w);
        const mems = await listMembers(id);
        setMembers(mems);
      } catch {
        toast.error("Workspace not found");
        navigate("/dashboard");
        return;
      }
      loadDocs();
    })();
  }, [id, navigate, loadDocs]);

  useEffect(() => {
    const processing = docs.filter((d) => d.status === "processing");
    if (!processing.length) return;
    const t = setInterval(async () => {
      for (const d of processing) {
        try {
          const s = await docStatus(d.document_id);
          if (s.status !== "processing") loadDocs();
        } catch {}
      }
    }, 2500);
    return () => clearInterval(t);
  }, [docs, loadDocs]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const onUpload = async (files) => {
    if (!files?.length) return;
    setUploading(true);
    for (const f of files) {
      try {
        await uploadDocument(id, f);
        toast.success(`Uploaded ${f.name}`);
      } catch (e) {
        toast.error(`Failed: ${f.name}`);
      }
    }
    setUploading(false);
    loadDocs();
  };

  const onUrlUpload = async () => {
    if (!urlInput.trim()) return;
    setUploading(true);
    try {
      await uploadUrl(id, urlInput);
      toast.success("URL queued for processing");
      setUrlInput("");
      loadDocs();
    } catch { toast.error("Failed to fetch URL"); }
    setUploading(false);
  };

  const onDelete = async (docId) => {
    try {
      await deleteDocument(docId);
      toast.success("Deleted");
      setSelected((p) => { const n = new Set(p); n.delete(docId); return n; });
      loadDocs();
    } catch { toast.error("Failed to delete"); }
  };

  const toggleSelect = (docId) => {
    setSelected((p) => { const n = new Set(p); n.has(docId) ? n.delete(docId) : n.add(docId); return n; });
  };

  const selectAll = () => {
    const ready = docs.filter((d) => d.status === "ready").map((d) => d.document_id);
    setSelected(new Set(ready));
  };

  const onSend = async () => {
    const q = input.trim();
    if (!q || streaming) return;
    if (selected.size === 0) {
      toast.error("Select at least one document");
      return;
    }
    setInput("");
    const userMsg = { role: "user", content: q, id: Date.now() };
    const aiMsg = { role: "assistant", content: "", id: Date.now() + 1, citations: [], streaming: true };
    setMessages((m) => [...m, userMsg, aiMsg]);
    setCurrentCitations([]);
    setStreaming(true);

    try {
      await streamChat({
        workspaceId: id,
        query: q,
        documentIds: Array.from(selected),
        model,
        sessionId: chatSessionId,
        onEvent: (ev) => {
          if (ev.type === "session") {
            setChatSessionId(ev.chat_session_id);
          } else if (ev.type === "citations") {
            setCurrentCitations(ev.data || []);
            setMessages((m) => m.map((x) => x.id === aiMsg.id ? { ...x, citations: ev.data || [] } : x));
          } else if (ev.type === "token") {
            setMessages((m) => m.map((x) => x.id === aiMsg.id ? { ...x, content: x.content + ev.data } : x));
          } else if (ev.type === "done") {
            setMessages((m) => m.map((x) => x.id === aiMsg.id ? { ...x, streaming: false, tokens_used: ev.tokens_used, latency_ms: ev.latency_ms } : x));
          }
        },
      });
    } catch (e) {
      setMessages((m) => m.map((x) => x.id === aiMsg.id ? { ...x, content: x.content + "\n[Error: " + (e.message || "request failed") + "]", streaming: false } : x));
      toast.error("Request failed");
    }
    setStreaming(false);
  };

  const copyShare = () => {
    if (!ws) return;
    const url = `${window.location.origin}/join/${ws.share_token}`;
    navigator.clipboard.writeText(url);
    toast.success("Invite link copied");
  };

  if (!ws) return <div className="p-12 text-[#525252] font-mono text-sm">Loading workspace…</div>;

  return (
    <div className="h-[calc(100vh-57px)] flex flex-col" data-testid="workspace-page">
      <div className="border-b border-[#E5E5E5] px-6 py-4 flex items-center justify-between bg-white">
        <div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono mb-1">workspace · {ws.role}</div>
          <h2 className="font-heading text-2xl tracking-tighter font-medium" data-testid="workspace-title">{ws.name}</h2>
        </div>
        <div className="flex items-center gap-2">
          <Dialog open={shareOpen} onOpenChange={setShareOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="rounded-none border-[#E5E5E5] hover:border-[#0A0A0A] hover:bg-[#F7F7F8]" data-testid="share-workspace-btn">
                <Share2 className="w-4 h-4 mr-2" strokeWidth={1.5} /> Share
              </Button>
            </DialogTrigger>
            <DialogContent className="rounded-none border-[#E5E5E5]" data-testid="share-dialog">
              <DialogHeader><DialogTitle className="font-heading tracking-tighter">Share workspace</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div>
                  <label className="text-xs uppercase tracking-[0.2em] text-[#737373] mb-2 block">Invite link</label>
                  <div className="flex gap-2">
                    <Input readOnly value={`${window.location.origin}/join/${ws.share_token}`} className="rounded-none border-[#E5E5E5] font-mono text-xs" data-testid="invite-link-input" />
                    <Button onClick={copyShare} className="rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF]" data-testid="copy-invite-btn"><Copy className="w-4 h-4" /></Button>
                  </div>
                </div>
                <div>
                  <label className="text-xs uppercase tracking-[0.2em] text-[#737373] mb-2 block">Members ({members.length})</label>
                  <div className="border border-[#E5E5E5] divide-y divide-[#E5E5E5]" data-testid="members-list">
                    {members.map((m) => (
                      <div key={m.user_id} className="flex items-center justify-between p-3">
                        <div className="flex items-center gap-3">
                          {m.picture ? <img src={m.picture} alt="" className="w-7 h-7 border border-[#E5E5E5]" /> : <div className="w-7 h-7 bg-[#0A0A0A] text-white text-xs flex items-center justify-center font-mono">{(m.name||"?")[0]}</div>}
                          <div>
                            <div className="text-sm">{m.name}</div>
                            <div className="text-xs text-[#737373] font-mono">{m.email}</div>
                          </div>
                        </div>
                        <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] border border-[#E5E5E5] px-2 py-1 font-mono">{m.role}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>
          <Select value={model} onValueChange={setModel}>
            <SelectTrigger className="rounded-none border-[#E5E5E5] w-[160px]" data-testid="model-selector"><SelectValue /></SelectTrigger>
            <SelectContent className="rounded-none border-[#E5E5E5]">
              <SelectItem value="fast" className="rounded-none">Fast (Haiku)</SelectItem>
              <SelectItem value="smart" className="rounded-none">Smart (Sonnet)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        <aside className="col-span-3 border-r border-[#E5E5E5] flex flex-col overflow-hidden bg-white">
          <div className="p-4 border-b border-[#E5E5E5]">
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono mb-3">§ documents</div>
            <Tabs defaultValue="file">
              <TabsList className="grid grid-cols-2 rounded-none bg-[#F7F7F8] p-0 h-auto border border-[#E5E5E5]">
                <TabsTrigger value="file" className="rounded-none data-[state=active]:bg-white data-[state=active]:border-r data-[state=active]:border-[#E5E5E5] text-xs uppercase tracking-[0.15em]" data-testid="tab-file">File</TabsTrigger>
                <TabsTrigger value="url" className="rounded-none data-[state=active]:bg-white text-xs uppercase tracking-[0.15em]" data-testid="tab-url">URL</TabsTrigger>
              </TabsList>
              <TabsContent value="file" className="mt-3">
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); onUpload(e.dataTransfer.files); }}
                  onClick={() => fileInputRef.current?.click()}
                  className="border border-dashed border-[#E5E5E5] hover:border-[#0A0A0A] p-6 text-center cursor-pointer transition-colors"
                  data-testid="doc-upload-zone">
                  {uploading ? <Loader2 className="w-5 h-5 mx-auto animate-spin text-[#0044FF]" /> : <Upload className="w-5 h-5 mx-auto text-[#737373] mb-2" strokeWidth={1.5} />}
                  <div className="text-xs text-[#525252]">Drop PDF, DOCX, TXT<br />or click to browse</div>
                  <input ref={fileInputRef} type="file" multiple hidden accept=".pdf,.docx,.txt" onChange={(e) => onUpload(e.target.files)} data-testid="file-input" />
                </div>
              </TabsContent>
              <TabsContent value="url" className="mt-3 space-y-2">
                <Input value={urlInput} onChange={(e) => setUrlInput(e.target.value)} placeholder="https://..." className="rounded-none border-[#E5E5E5] text-xs" data-testid="url-input" />
                <Button onClick={onUrlUpload} disabled={uploading || !urlInput.trim()} className="w-full rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF] text-xs" data-testid="url-submit-btn">
                  <LinkIcon className="w-3 h-3 mr-2" /> Scrape
                </Button>
              </TabsContent>
            </Tabs>
          </div>
          <div className="p-3 border-b border-[#E5E5E5] flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono">{docs.length} docs · {selected.size} selected</span>
            <button onClick={selectAll} className="text-[10px] uppercase tracking-[0.15em] text-[#0044FF] hover:underline" data-testid="select-all-docs">Select all</button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[#E5E5E5]" data-testid="doc-list">
            {docs.map((d) => (
              <div key={d.document_id} className="p-3 hover:bg-[#F7F7F8] group" data-testid={`doc-item-${d.document_id}`}>
                <div className="flex items-start gap-2">
                  <Checkbox
                    checked={selected.has(d.document_id)}
                    onCheckedChange={() => toggleSelect(d.document_id)}
                    disabled={d.status !== "ready"}
                    className="rounded-none border-[#E5E5E5] data-[state=checked]:bg-[#0044FF] data-[state=checked]:border-[#0044FF] mt-0.5"
                    data-testid={`doc-checkbox-${d.document_id}`}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1">
                      <FileText className="w-3 h-3 text-[#737373] flex-shrink-0" strokeWidth={1.5} />
                      <div className="text-xs font-medium truncate">{d.name}</div>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-mono">
                      <span className={`uppercase tracking-[0.15em] ${d.status === "ready" ? "text-[#0044FF]" : d.status === "error" ? "text-[#FF3B30]" : "text-[#737373]"}`}>
                        {d.status === "processing" && <Loader2 className="w-2.5 h-2.5 inline mr-1 animate-spin" />}
                        {d.status}
                      </span>
                      {d.chunk_count > 0 && <span className="text-[#737373]">· {d.chunk_count} chunks</span>}
                    </div>
                  </div>
                  <button onClick={() => onDelete(d.document_id)} className="opacity-0 group-hover:opacity-100 text-[#737373] hover:text-[#FF3B30] transition-all" data-testid={`delete-doc-${d.document_id}`}>
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            ))}
            {docs.length === 0 && (
              <div className="p-6 text-center text-xs text-[#737373]" data-testid="docs-empty">
                No documents yet. Upload to begin.
              </div>
            )}
          </div>
        </aside>

        <section className="col-span-6 flex flex-col overflow-hidden bg-white">
          <div className="flex-1 overflow-y-auto p-8 space-y-6" data-testid="chat-messages">
            {messages.length === 0 && (
              <div className="h-full flex items-center justify-center text-center" data-testid="chat-empty-state">
                <div className="max-w-md">
                  <Sparkles className="w-6 h-6 text-[#0044FF] mx-auto mb-4" strokeWidth={1.5} />
                  <h3 className="font-heading text-2xl tracking-tighter font-medium mb-2">Ask anything.</h3>
                  <p className="text-sm text-[#525252]">Select documents on the left, then type a question. Answers are streamed token-by-token with inline citations.</p>
                </div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "flex justify-end" : ""} data-testid={`msg-${m.role}-${m.id}`}>
                {m.role === "user" ? (
                  <div className="bg-[#F7F7F8] border border-[#E5E5E5] text-[#0A0A0A] p-4 rounded-none max-w-[85%] text-sm leading-relaxed">{m.content}</div>
                ) : (
                  <div className="border-l-2 border-l-[#0044FF] pl-5 max-w-[95%]">
                    <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono mb-2">DocuMind · {model}</div>
                    <div className="text-sm leading-relaxed whitespace-pre-wrap text-[#0A0A0A]" data-testid={`assistant-content-${m.id}`}>
                      {m.content}
                      {m.streaming && <span className="inline-block w-2 h-4 bg-[#0044FF] animate-pulse ml-1 align-middle" />}
                    </div>
                    {m.latency_ms != null && (
                      <div className="text-[10px] font-mono text-[#737373] mt-3 uppercase tracking-[0.15em]">
                        {m.tokens_used} tokens · {m.latency_ms}ms
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-[#E5E5E5] p-4 bg-white">
            <div className="flex gap-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSend(); } }}
                placeholder={selected.size === 0 ? "Select documents to begin…" : "Ask your documents…"}
                disabled={streaming}
                className="rounded-none border-[#E5E5E5] focus-visible:ring-0 focus-visible:border-[#0044FF]"
                data-testid="chat-input-field"
              />
              <Button onClick={onSend} disabled={streaming || !input.trim() || selected.size === 0} className="rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF] px-6" data-testid="chat-send-button">
                {streaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </Button>
            </div>
          </div>
        </section>

        <aside className="col-span-3 border-l border-[#E5E5E5] overflow-y-auto bg-[#F7F7F8]" data-testid="citations-panel">
          <div className="sticky top-0 bg-[#F7F7F8] border-b border-[#E5E5E5] p-4 z-10">
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono">§ sources</div>
          </div>
          <div className="p-4 space-y-3">
            {currentCitations.length === 0 ? (
              <div className="text-xs text-[#737373]">Citations will appear here after each response.</div>
            ) : (
              currentCitations.map((c) => (
                <div key={c.chunk_id} className="bg-white border border-[#E5E5E5] p-3 hover:border-[#0A0A0A] transition-colors" data-testid={`citation-card-${c.index}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[10px] uppercase tracking-[0.2em] text-[#0044FF] font-mono">[Source {c.index}]</div>
                    <div className="text-[10px] font-mono text-[#737373]">p.{c.page_number}</div>
                  </div>
                  <div className="text-xs font-medium mb-2 truncate">{c.document_name}</div>
                  <div className="text-xs text-[#525252] leading-relaxed line-clamp-4">{c.excerpt}</div>
                  <div className="mt-3">
                    <div className="h-0.5 bg-[#F7F7F8]"><div className="h-full bg-[#0044FF]" style={{ width: `${Math.min(100, c.score * 200)}%` }} /></div>
                    <div className="text-[10px] font-mono text-[#737373] mt-1">relevance {c.score.toFixed(3)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
