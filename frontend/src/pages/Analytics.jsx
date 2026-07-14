import React, { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Activity, FileText, Zap, Database } from "lucide-react";
import { listWorkspaces, getAnalytics } from "../lib/api";

export default function Analytics() {
  const [workspaces, setWorkspaces] = useState([]);
  const [selected, setSelected] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const ws = await listWorkspaces();
      setWorkspaces(ws);
      if (ws.length) setSelected(ws[0].workspace_id);
      else setLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (!selected) return;
    setLoading(true);
    getAnalytics(selected).then((d) => { setData(d); setLoading(false); }).catch(() => setLoading(false));
  }, [selected]);

  const stats = data ? [
    { icon: Activity, label: "Total queries", value: data.total_queries },
    { icon: Zap, label: "Tokens used", value: data.total_tokens.toLocaleString() },
    { icon: FileText, label: "Documents", value: data.document_count },
    { icon: Database, label: "Avg latency", value: `${Math.round(data.avg_latency_ms)}ms` },
  ] : [];

  const usePct = data ? Math.min(100, (data.plan_usage.used / data.plan_usage.limit) * 100) : 0;

  return (
    <div className="max-w-7xl mx-auto px-6 py-12" data-testid="analytics-page">
      <div className="flex items-end justify-between mb-12 border-b border-[#E5E5E5] pb-8">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] font-semibold text-[#737373] mb-3">§ 02 · analytics</div>
          <h1 className="font-heading text-4xl lg:text-5xl tracking-tighter font-medium">Telemetry.</h1>
        </div>
        {workspaces.length > 0 && (
          <Select value={selected} onValueChange={setSelected}>
            <SelectTrigger className="rounded-none border-[#E5E5E5] w-[220px]" data-testid="analytics-workspace-select"><SelectValue /></SelectTrigger>
            <SelectContent className="rounded-none border-[#E5E5E5]">
              {workspaces.map((w) => <SelectItem key={w.workspace_id} value={w.workspace_id} className="rounded-none">{w.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {loading ? (
        <div className="text-[#525252] font-mono text-sm">Loading telemetry…</div>
      ) : !data ? (
        <div className="border border-[#E5E5E5] bg-[#F7F7F8] p-16 text-center" data-testid="analytics-empty">
          <div className="text-sm text-[#525252]">No analytics yet. Run some chats first.</div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#E5E5E5] border border-[#E5E5E5] mb-px">
            {stats.map((s, i) => (
              <div key={i} className="bg-white p-6" data-testid={`analytics-stat-card-${i}`}>
                <s.icon className="w-4 h-4 text-[#0044FF] mb-6" strokeWidth={1.5} />
                <div className="font-heading text-3xl lg:text-4xl tracking-tighter mb-1">{s.value}</div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono">{s.label}</div>
              </div>
            ))}
          </div>

          <div className="border-x border-b border-[#E5E5E5] bg-white p-6 mb-12" data-testid="plan-usage-bar">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono">{data.plan_usage.plan} plan · query usage</div>
                <div className="font-heading text-xl tracking-tight font-medium mt-1">{data.plan_usage.used} / {data.plan_usage.limit}</div>
              </div>
              <div className="text-xs font-mono text-[#737373]">{usePct.toFixed(0)}%</div>
            </div>
            <div className="h-1 bg-[#F7F7F8] overflow-hidden">
              <div className="h-full bg-[#0044FF]" style={{ width: `${usePct}%` }} />
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-px bg-[#E5E5E5] border border-[#E5E5E5]">
            <div className="bg-white p-6" data-testid="queries-chart">
              <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono mb-1">queries / day · last 30 days</div>
              <h3 className="font-heading text-xl tracking-tight font-medium mb-6">Activity</h3>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer>
                  <LineChart data={data.queries_by_day}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#737373", fontFamily: "IBM Plex Mono, monospace" }} axisLine={{ stroke: "#E5E5E5" }} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: "#737373", fontFamily: "IBM Plex Mono, monospace" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ border: "1px solid #E5E5E5", borderRadius: 0, fontSize: 12 }} />
                    <Line type="monotone" dataKey="count" stroke="#0044FF" strokeWidth={2} dot={{ r: 3, fill: "#0044FF" }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="bg-white p-6" data-testid="top-docs-chart">
              <div className="text-[10px] uppercase tracking-[0.2em] text-[#737373] font-mono mb-1">most cited · top 5</div>
              <h3 className="font-heading text-xl tracking-tight font-medium mb-6">Documents</h3>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer>
                  <BarChart data={data.top_documents}>
                    <CartesianGrid stroke="#E5E5E5" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 9, fill: "#737373", fontFamily: "IBM Plex Mono, monospace" }} axisLine={{ stroke: "#E5E5E5" }} tickLine={false} interval={0} angle={-15} textAnchor="end" height={60} />
                    <YAxis tick={{ fontSize: 10, fill: "#737373", fontFamily: "IBM Plex Mono, monospace" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ border: "1px solid #E5E5E5", borderRadius: 0, fontSize: 12 }} />
                    <Bar dataKey="query_count" fill="#0A0A0A" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
