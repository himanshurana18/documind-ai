import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, Files, MessageSquare, BarChart3, Users, Sparkles } from "lucide-react";
import { Button } from "../components/ui/button";
import { useAuth } from "../lib/auth";

const features = [
  { icon: Files, title: "Multi-format ingestion", desc: "PDF, DOCX, TXT, and any URL — parsed, chunked, embedded." },
  { icon: MessageSquare, title: "Cited streaming answers", desc: "Token-by-token replies with inline source passages and page numbers." },
  { icon: BarChart3, title: "Usage analytics", desc: "Queries per day, top documents, latency, and token spend." },
  { icon: Users, title: "Shareable workspaces", desc: "Invite teammates with role-based access. Owner / Editor / Viewer." },
];

export default function Landing() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const onGetStarted = () => {
    if (user) navigate("/dashboard");
    else navigate("/login");
  };

  return (
    <div className="min-h-screen bg-white text-[#0A0A0A]">
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-[#E5E5E5]" data-testid="landing-header">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link to="/" className="font-heading text-xl tracking-tight font-medium" data-testid="brand-logo">
            DocuMind<span className="text-[#0044FF]">.</span>AI
          </Link>
          <nav className="flex items-center gap-2">
            {user ? (
              <Button onClick={() => navigate("/dashboard")} className="rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF]" data-testid="nav-dashboard-btn">
                Dashboard <ArrowUpRight className="w-4 h-4 ml-1" />
              </Button>
            ) : (
              <Button onClick={() => navigate("/login")} className="rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF]" data-testid="nav-login-button">
                Sign in
              </Button>
            )}
          </nav>
        </div>
      </header>

      <section className="border-b border-[#E5E5E5]">
        <div className="max-w-7xl mx-auto px-6 py-24 grid md:grid-cols-12 gap-8 items-end">
          <div className="md:col-span-8">
            <div className="text-xs uppercase tracking-[0.2em] font-semibold text-[#737373] mb-6 flex items-center gap-2" data-testid="hero-eyebrow">
              <Sparkles className="w-3 h-3 text-[#0044FF]" />
              Document intelligence, weaponized.
            </div>
            <h1 className="font-heading text-5xl lg:text-7xl tracking-tighter font-medium leading-[0.95] mb-8">
              Chat with your<br />
              <span className="text-[#0044FF]">entire archive.</span>
            </h1>
            <p className="text-lg text-[#525252] max-w-xl leading-relaxed mb-10">
              Upload PDFs, contracts, research, and URLs. Get streaming answers with inline citations, page numbers, and source excerpts. Built for analysts, lawyers, and operators.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={onGetStarted} className="rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF] px-8 py-6 text-base" data-testid="hero-cta-button">
                Start free — 100 queries
                <ArrowUpRight className="w-4 h-4 ml-2" />
              </Button>
              <Button variant="outline" onClick={() => document.getElementById("features").scrollIntoView({ behavior: "smooth" })} className="rounded-none border-[#E5E5E5] hover:border-[#0A0A0A] hover:bg-[#F7F7F8] px-8 py-6 text-base" data-testid="hero-features-btn">
                See features
              </Button>
            </div>
          </div>
          <div className="md:col-span-4 hidden md:block">
            <div className="border border-[#E5E5E5] p-1 bg-[#F7F7F8]">
              <div className="aspect-[3/4] bg-cover bg-center" style={{
                backgroundImage: "url('https://images.unsplash.com/photo-1483959651481-dc75b89291f1?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA2MjJ8MHwxfHNlYXJjaHwyfHxhYnN0cmFjdCUyMHBhcGVyJTIwbGF5ZXJzJTIwYXJjaGl0ZWN0dXJlfGVufDB8fHx8MTc4MjM4NjI0MXww&ixlib=rb-4.1.0&q=85')"
              }} />
            </div>
            <div className="border-x border-b border-[#E5E5E5] p-4 bg-white">
              <div className="text-xs font-mono text-[#737373] uppercase tracking-widest">v1.0 · ga</div>
              <div className="text-sm text-[#0A0A0A] mt-1">Claude · Hybrid RAG · MongoDB</div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-[#E5E5E5]" data-testid="stats-strip">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-2 md:grid-cols-4 divide-x divide-[#E5E5E5]">
          {[
            ["100", "free queries/mo"],
            ["50 MB", "max upload"],
            ["6 src", "hybrid retrieval"],
            ["≤1.2s", "p50 latency"],
          ].map(([k, v], i) => (
            <div key={i} className="py-10 px-6">
              <div className="font-heading text-3xl lg:text-5xl tracking-tighter">{k}</div>
              <div className="text-xs uppercase tracking-[0.2em] text-[#737373] mt-2">{v}</div>
            </div>
          ))}
        </div>
      </section>

      <section id="features" className="border-b border-[#E5E5E5]">
        <div className="max-w-7xl mx-auto px-6 py-24">
          <div className="grid md:grid-cols-12 gap-8 mb-16">
            <div className="md:col-span-5">
              <div className="text-xs uppercase tracking-[0.2em] font-semibold text-[#737373] mb-4">§ 02 · capabilities</div>
              <h2 className="font-heading text-4xl lg:text-5xl tracking-tighter font-medium leading-tight">
                Engineered for serious documents.
              </h2>
            </div>
            <p className="md:col-span-6 md:col-start-7 text-[#525252] leading-relaxed self-end">
              Hybrid retrieval combines dense vector search with BM25 keyword ranking, fused via Reciprocal Rank Fusion. Every answer is grounded, every claim is cited.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-px bg-[#E5E5E5] border border-[#E5E5E5]">
            {features.map((f, i) => (
              <div key={i} className="bg-white p-10 hover:bg-[#F7F7F8] transition-colors group" data-testid={`feature-card-${i}`}>
                <f.icon className="w-6 h-6 text-[#0044FF] mb-6" strokeWidth={1.5} />
                <h3 className="font-heading text-xl tracking-tight font-medium mb-3 group-hover:translate-x-1 transition-transform">{f.title}</h3>
                <p className="text-[#525252] text-sm leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-[#E5E5E5]" data-testid="pricing-section">
        <div className="max-w-7xl mx-auto px-6 py-24">
          <div className="text-xs uppercase tracking-[0.2em] font-semibold text-[#737373] mb-4">§ 03 · pricing</div>
          <h2 className="font-heading text-4xl lg:text-5xl tracking-tighter font-medium mb-16">Pay nothing. Or pay later.</h2>
          <div className="grid md:grid-cols-2 gap-px bg-[#E5E5E5] border border-[#E5E5E5]">
            <div className="bg-white p-10">
              <div className="text-xs uppercase tracking-[0.2em] text-[#737373] mb-2">Free</div>
              <div className="font-heading text-5xl tracking-tighter mb-6">$0<span className="text-base text-[#737373] font-normal"> /forever</span></div>
              <ul className="space-y-3 text-sm text-[#525252] mb-8">
                <li>· 100 queries/month</li>
                <li>· Unlimited workspaces</li>
                <li>· PDF, DOCX, TXT, URL</li>
                <li>· Claude-powered chat</li>
              </ul>
              <Button onClick={onGetStarted} className="rounded-none w-full bg-[#0A0A0A] text-white hover:bg-[#0044FF]" data-testid="pricing-free-cta">Get started</Button>
            </div>
            <div className="bg-[#0A0A0A] text-white p-10 relative">
              <div className="absolute top-4 right-4 text-[10px] uppercase tracking-[0.2em] bg-[#0044FF] text-white px-2 py-1">Soon</div>
              <div className="text-xs uppercase tracking-[0.2em] text-[#A3A3A3] mb-2">Pro</div>
              <div className="font-heading text-5xl tracking-tighter mb-6">$12<span className="text-base text-[#A3A3A3] font-normal"> /mo</span></div>
              <ul className="space-y-3 text-sm text-[#A3A3A3] mb-8">
                <li>· Unlimited queries</li>
                <li>· Team collaboration</li>
                <li>· Priority models</li>
                <li>· API access</li>
              </ul>
              <Button disabled className="rounded-none w-full bg-white/10 text-white border border-white/20" data-testid="pricing-pro-cta">Coming soon</Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="py-8 px-6 max-w-7xl mx-auto flex justify-between text-xs uppercase tracking-[0.2em] text-[#737373]">
        <span>© 2026 DocuMind AI</span>
        <span>Self-hosted</span>
      </footer>
    </div>
  );
}
