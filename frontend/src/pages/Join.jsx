import React, { useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { joinWorkspace } from "../lib/api";
import { useAuth } from "../lib/auth";
import { toast } from "sonner";

export default function Join() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user) { navigate(`/login`); return; }
    (async () => {
      try {
        const ws = await joinWorkspace(token);
        toast.success(`Joined ${ws.name}`);
        navigate(`/workspace/${ws.workspace_id}`, { replace: true });
      } catch {
        toast.error("Invalid invite");
        navigate("/dashboard", { replace: true });
      }
    })();
  }, [token, user, loading, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-white text-[#525252] font-mono text-sm" data-testid="join-page">
      Joining workspace…
    </div>
  );
}
