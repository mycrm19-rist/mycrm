import { AppWindow, BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, CheckSquare, ChevronRight, CircleHelp, ContactRound, FileClock, FileSpreadsheet, FolderKanban, Languages, LayoutDashboard, ListChecks, Menu, Moon, Search, Settings2, ShieldCheck, Sun, UsersRound, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ReactNode } from "react";

export default function Home() {
  return <FoundationNotice />;
}

function FoundationNotice() {
  return (
    <section className="welcome-card" aria-labelledby="welcome-title">
      <div className="welcome-icon"><AppWindow size={23} strokeWidth={1.8} /></div>
      <div className="eyebrow">FOUNDATION · PHASE 2</div>
      <h1 id="welcome-title">A clearer view of your customer relationships.</h1>
      <p className="welcome-copy">The MY CRM application shell is ready. CRM data features will be connected in upcoming phases after the database and access model are reviewed.</p>
      <div className="setup-status" role="status">
        <span className="status-dot" />
        <span><strong>No workspace connected</strong><small>Your business data will appear here after secure workspace setup.</small></span>
      </div>
      <div className="welcome-footer"><ShieldCheck size={16} /><span>No sample business records have been added.</span></div>
    </section>
  );
}
