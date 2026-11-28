"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { loginTickerMessages } from "@/lib/crm/notification-rules";
import "./login-ticker.css";

function safeAuthErrorMessage(message: string, password: string) {
  const withoutPassword = password ? message.split(password).join("[redacted]") : message;
  return withoutPassword
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{20,}(?:\.[A-Za-z0-9_-]+){0,2}\b/g, "[redacted]")
    .replace(/\bsb_secret_[A-Za-z0-9_-]+\b/g, "[redacted]")
    .slice(0, 240);
}

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setLoading(true);
    setError("");

    try {
      const { data, error: signInError } = await createClient().auth.signInWithPassword({ email, password });
      if (signInError) {
        const message = safeAuthErrorMessage(signInError.message, password);
        console.error("Could not sign in.", { message, code: signInError.code, status: signInError.status });
        setError(message);
        return;
      }
      if (!data.session) {
        setError("Could not sign in. Please try again.");
        return;
      }
      window.location.replace("/");
    } catch (reason) {
      console.error("Could not sign in.", reason);
      setError("Could not sign in. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return <section className="login-card" aria-labelledby="login-title">
    <header className="login-brand">
      <span className="login-logo" aria-hidden="true">M</span>
      <span>MY <strong>CRM</strong></span>
    </header>
    <div className="login-ticker" aria-label="MY CRM welcome messages">
      <span className="login-ticker-label">MY CRM</span>
      <div className="login-ticker-window" tabIndex={0} aria-label={loginTickerMessages.join(" ")}>
        <div className="login-ticker-track" aria-hidden="true">
          {[...loginTickerMessages, ...loginTickerMessages].map((message, index) => <span key={`${index}-${message}`}>{message}</span>)}
        </div>
      </div>
    </div>
    <div className="login-heading">
      <div className="login-eyebrow">YOUR BUSINESS, IN SYNC</div>
      <h1 id="login-title">Welcome Back</h1>
      <p>Sign in to continue to your workspace.</p>
    </div>
    <form className="login-form" onSubmit={event => void submit(event)}>
      <label htmlFor="login-email">Email Address</label>
      <div className="login-input-wrap">
        <Mail size={18} aria-hidden="true" />
        <input id="login-email" name="email" type="email" autoComplete="email" placeholder="you@company.com" required disabled={loading} />
      </div>
      <label htmlFor="login-password">Password</label>
      <div className="login-input-wrap">
        <LockKeyhole size={18} aria-hidden="true" />
        <input id="login-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" required disabled={loading} />
        <button className="password-toggle" type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      <div className="session-note"><ShieldCheck size={16} /><span>Your session will be securely remembered on this device.</span></div>
      {error && <div className="login-error" role="alert">{error}</div>}
      <button className="login-submit" type="submit" disabled={loading}>
        {loading ? <><LoaderCircle className="auth-spinner" size={19} />Signing in…</> : "Sign In"}
      </button>
    </form>
  </section>;
}
