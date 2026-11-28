import { AppWindow } from "lucide-react";

export default function Home() {
  return (
    <section className="welcome-card" aria-labelledby="welcome-title">
      <div className="welcome-icon"><AppWindow size={23} strokeWidth={1.8} /></div>
      <div className="eyebrow">MY CRM</div>
      <h1 id="welcome-title">Manage customer relationships, one workspace at a time.</h1>
      <p className="welcome-copy">Organize your workspaces, customers, and day-to-day business activity in one place.</p>
      <div className="setup-status" role="status">
        <span className="status-dot" />
        <span><strong>Get started</strong><small>Open Workspaces to view or create a workspace for your account.</small></span>
      </div>
    </section>
  );
}
