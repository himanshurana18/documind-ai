import React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "../components/ui/button";
import { ArrowUpRight } from "lucide-react";

const ERROR_MESSAGES = {
  access_denied: "Sign-in was cancelled.",
  invalid_state: "Sign-in session expired — please try again.",
  token_exchange_failed: "Google sign-in failed. Please try again.",
  userinfo_failed: "Could not read your Google profile. Please try again.",
  no_email: "Your Google account has no email address on file.",
};

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

export default function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const errorCode = searchParams.get("error");
  const errorMessage = errorCode ? (ERROR_MESSAGES[errorCode] || "Sign-in failed. Please try again.") : null;

  const handleLogin = () => {
    // Full page navigation (not a fetch) -- this hands off to our backend,
    // which redirects to Google, then Google redirects back to the backend's
    // /api/auth/google/callback, which sets the session cookie and sends the
    // browser on to FRONTEND_URL/dashboard.
    window.location.href = `${BACKEND_URL}/api/auth/google/login`;
  };

  return (
    <div className="min-h-screen bg-white text-[#0A0A0A] flex" data-testid="login-page">
      <div className="hidden md:flex md:w-1/2 border-r border-[#E5E5E5] relative overflow-hidden">
        <div className="absolute inset-0 bg-cover bg-center opacity-90" style={{
          backgroundImage: "url('https://images.unsplash.com/photo-1483959651481-dc75b89291f1?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA2MjJ8MHwxfHNlYXJjaHwyfHxhYnN0cmFjdCUyMHBhcGVyJTIwbGF5ZXJzJTIwYXJjaGl0ZWN0dXJlfGVufDB8fHx8MTc4MjM4NjI0MXww&ixlib=rb-4.1.0&q=85')"
        }} />
        <div className="absolute inset-0 bg-gradient-to-br from-white/70 via-white/40 to-transparent" />
        <div className="relative z-10 p-12 flex flex-col justify-between w-full">
          <div className="font-heading text-xl tracking-tight font-medium">DocuMind<span className="text-[#0044FF]">.</span>AI</div>
          <div>
            <div className="text-xs uppercase tracking-[0.2em] font-semibold text-[#737373] mb-3">§ access</div>
            <h2 className="font-heading text-4xl tracking-tighter font-medium leading-tight">Documents in.<br />Answers out.</h2>
          </div>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <button onClick={() => navigate("/")} className="text-xs uppercase tracking-[0.2em] text-[#737373] hover:text-[#0A0A0A] mb-12 transition-colors" data-testid="back-home-btn">
            ← back
          </button>
          <div className="text-xs uppercase tracking-[0.2em] font-semibold text-[#737373] mb-4">§ 01 · sign in</div>
          <h1 className="font-heading text-4xl tracking-tighter font-medium mb-3">Welcome.</h1>
          <p className="text-[#525252] text-sm mb-10 leading-relaxed">Authenticate with Google to access your workspaces, documents and conversations.</p>

          {errorMessage && (
            <div className="mb-6 text-sm text-red-600 border border-red-200 bg-red-50 px-4 py-3" data-testid="login-error">
              {errorMessage}
            </div>
          )}

          <Button onClick={handleLogin} className="w-full rounded-none bg-[#0A0A0A] text-white hover:bg-[#0044FF] py-6 text-base flex items-center justify-center gap-3" data-testid="google-login-btn">
            <svg width="18" height="18" viewBox="0 0 24 24"><path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#fff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" opacity=".6"/><path fill="#fff" d="M5.84 14.09A6.99 6.99 0 015.48 12c0-.73.13-1.43.36-2.09V7.07H2.18A11 11 0 001 12c0 1.78.43 3.46 1.18 4.93l3.66-2.84z" opacity=".4"/><path fill="#fff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" opacity=".8"/></svg>
            Continue with Google
            <ArrowUpRight className="w-4 h-4" />
          </Button>

          <div className="mt-8 text-xs text-[#737373] leading-relaxed">
            By continuing you accept the terms. We use cookies to keep you signed in.
          </div>
        </div>
      </div>
    </div>
  );
}
