import React, { useEffect } from "react";
import { Outlet, Link, useNavigate, useLocation } from "react-router-dom";
import { LogOut, LayoutGrid, BarChart3 } from "lucide-react";
import { useAuth } from "../lib/auth";

export default function DashboardLayout() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!loading && !user) navigate("/login", { replace: true });
  }, [user, loading, navigate]);

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-white text-[#525252] font-mono text-sm" data-testid="layout-loading">Loading…</div>;
  }
  if (!user) return null;

  const nav = [
    { to: "/dashboard", label: "Workspaces", icon: LayoutGrid, testid: "nav-workspaces" },
    { to: "/analytics", label: "Analytics", icon: BarChart3, testid: "nav-analytics" },
  ];

  const onWorkspace = location.pathname.startsWith("/workspace/");

  return (
    <div className="min-h-screen bg-white text-[#0A0A0A] flex flex-col">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E5E5E5]" data-testid="dashboard-header">
        <div className="px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <Link to="/dashboard" className="font-heading text-lg tracking-tight font-medium" data-testid="brand-logo-app">
              DocuMind<span className="text-[#0044FF]">.</span>AI
            </Link>
            <nav className="flex items-center gap-1">
              {nav.map((n) => (
                <Link key={n.to} to={n.to}
                  data-testid={n.testid}
                  className={`text-xs uppercase tracking-[0.15em] px-3 py-2 transition-colors ${location.pathname === n.to ? "text-[#0A0A0A] border-b-2 border-[#0044FF]" : "text-[#737373] hover:text-[#0A0A0A]"}`}>
                  <n.icon className="w-3 h-3 inline mr-1.5" strokeWidth={1.5} />
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1 border border-[#E5E5E5] bg-[#F7F7F8]" data-testid="user-plan-badge">
              <span className="text-[10px] uppercase tracking-[0.2em] text-[#737373]">{user.plan || "free"}</span>
              <span className="text-xs font-mono text-[#0A0A0A]">{user.total_queries || 0}/100</span>
            </div>
            {user.picture ? (
              <img src={user.picture} alt={user.name} className="w-8 h-8 border border-[#E5E5E5]" data-testid="user-avatar" />
            ) : (
              <div className="w-8 h-8 bg-[#0A0A0A] text-white flex items-center justify-center text-xs font-mono" data-testid="user-avatar">{(user.name || "?")[0]?.toUpperCase()}</div>
            )}
            <button onClick={async () => { await logout(); navigate("/"); }} className="text-xs uppercase tracking-[0.15em] text-[#737373] hover:text-[#FF3B30] px-3 py-2 transition-colors flex items-center gap-1.5" data-testid="logout-btn">
              <LogOut className="w-3 h-3" strokeWidth={1.5} /> Sign out
            </button>
          </div>
        </div>
      </header>
      <main className={onWorkspace ? "flex-1 overflow-hidden" : "flex-1"}>
        <Outlet />
      </main>
    </div>
  );
}
