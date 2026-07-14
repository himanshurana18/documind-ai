import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Folder, Users, FileText, ArrowUpRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { Button } from "../components/ui/button";
import { toast } from "sonner";
import { listWorkspaces, createWorkspace } from "../lib/api";

export default function Dashboard() {
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  const load = async () => {
    try {
      const ws = await listWorkspaces();
      setWorkspaces(ws);
    } catch (e) {
      toast.error("Failed to load workspaces");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const onCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      const ws = await createWorkspace({ name, description: desc });
      toast.success("Workspace created");
      setOpen(false); setName(""); setDesc("");
      navigate(`/workspace/${ws.workspace_id}`);
    } catch {
      toast.error("Failed to create workspace");
    } finally { setCreating(false); }
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-12" data-testid="dashboard-page">
      <div className="flex items-end justify-between mb-12 border-b border-[#E5E5E5] pb-8">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] font-semibold text-[#737373] mb-3">§ 01 · workspaces</div>
          <h1 className="font-heading text-4xl lg:text-5xl tracking-tighter font-medium">Your archives.</h1>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF]" data-testid="create-workspace-btn">
              <Plus className="w-4 h-4 mr-2" /> New workspace
            </Button>
          </DialogTrigger>
          <DialogContent className="rounded-none border-[#E5E5E5]" data-testid="create-workspace-dialog">
            <DialogHeader>
              <DialogTitle className="font-heading text-2xl tracking-tighter">Create workspace</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div>
                <label className="text-xs uppercase tracking-[0.2em] text-[#737373] mb-2 block">Name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="rounded-none border-[#E5E5E5]" placeholder="Research vault" data-testid="workspace-name-input" />
              </div>
              <div>
                <label className="text-xs uppercase tracking-[0.2em] text-[#737373] mb-2 block">Description</label>
                <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} className="rounded-none border-[#E5E5E5] resize-none" rows={3} placeholder="Optional" data-testid="workspace-desc-input" />
              </div>
              <Button onClick={onCreate} disabled={creating || !name.trim()} className="w-full rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF]" data-testid="submit-workspace-btn">
                {creating ? "Creating…" : "Create"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? (
        <div className="text-[#525252] font-mono text-sm">Loading workspaces…</div>
      ) : workspaces.length === 0 ? (
        <div className="border border-[#E5E5E5] bg-[#F7F7F8] p-16 text-center" data-testid="empty-state">
          <Folder className="w-10 h-10 text-[#737373] mx-auto mb-4" strokeWidth={1.5} />
          <h3 className="font-heading text-2xl tracking-tight mb-2">No workspaces yet</h3>
          <p className="text-sm text-[#525252] mb-6">Create your first workspace and upload documents.</p>
          <Button onClick={() => setOpen(true)} className="rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF]" data-testid="empty-create-btn">
            <Plus className="w-4 h-4 mr-2" /> New workspace
          </Button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-px bg-[#E5E5E5] border border-[#E5E5E5]">
          {workspaces.map((w) => (
            <Link key={w.workspace_id} to={`/workspace/${w.workspace_id}`}
              className="bg-white p-6 hover:bg-[#F7F7F8] transition-colors group block"
              data-testid={`workspace-card-${w.workspace_id}`}>
              <div className="flex items-start justify-between mb-6">
                <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono border border-[#E5E5E5] px-2 py-1">{w.role}</div>
                <ArrowUpRight className="w-4 h-4 text-[#737373] group-hover:text-[#0044FF] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-transform" strokeWidth={1.5} />
              </div>
              <h3 className="font-heading text-2xl tracking-tight font-medium mb-2 group-hover:text-[#0044FF] transition-colors">{w.name}</h3>
              <p className="text-sm text-[#525252] line-clamp-2 mb-6 min-h-[40px]">{w.description || "No description"}</p>
              <div className="flex items-center gap-4 text-xs text-[#737373] font-mono">
                <span className="flex items-center gap-1.5"><FileText className="w-3 h-3" strokeWidth={1.5} /> {w.document_count} docs</span>
                <span className="flex items-center gap-1.5"><Users className="w-3 h-3" strokeWidth={1.5} /> {w.member_count} member{w.member_count > 1 ? "s" : ""}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
