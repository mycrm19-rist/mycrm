"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowDownToLine, BarChart3, BriefcaseBusiness, CalendarDays, CheckSquare, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ContactRound, Database, FileClock, FileSpreadsheet, FolderKanban, Globe2, LayoutDashboard, ListChecks, Menu, Moon, Search, Settings2, Sun, Trash2, UsersRound, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Language = "en" | "id";
type Theme = "light" | "dark" | "system";
type NavGroup = { key: string; items: { key: string; icon: LucideIcon; ready?: boolean }[] };

const groups: NavGroup[] = [
  { key: "main", items: [
    { key: "dashboard", icon: LayoutDashboard, ready: true }, { key: "workspaces", icon: BriefcaseBusiness },
    { key: "leads", icon: UsersRound }, { key: "contacts", icon: ContactRound }, { key: "companies", icon: BriefcaseBusiness },
    { key: "customers", icon: UsersRound }, { key: "tasks", icon: CheckSquare }, { key: "calendar", icon: CalendarDays },
    { key: "activities", icon: Activity }, { key: "followups", icon: ListChecks }, { key: "pipeline", icon: FolderKanban },
    { key: "reports", icon: BarChart3 }, { key: "importExport", icon: ArrowDownToLine },
  ] },
  { key: "data", items: [{ key: "trash", icon: Trash2 }, { key: "audit", icon: FileClock }, { key: "database", icon: Database }] },
  { key: "system", items: [{ key: "settings", icon: Settings2 }, { key: "profile", icon: ContactRound }, { key: "users", icon: UsersRound }] },
];

const copy = {
  en: {
    main: "MAIN", data: "DATA MANAGEMENT", system: "SYSTEM", dashboard: "Dashboard", workspaces: "Workspaces", leads: "Leads", contacts: "Contacts", companies: "Companies / Businesses", customers: "Customers", tasks: "Tasks", calendar: "Calendar", activities: "Activities", followups: "Follow-ups", pipeline: "Pipeline", reports: "Reports", importExport: "Import / Export", trash: "Trash", audit: "Activity Log", database: "Database", settings: "Settings", profile: "Profile", users: "User Management", noWorkspace: "No workspace connected", workspaceHint: "Workspace setup will be available in a later phase.", search: "Search navigation…", searchLabel: "Search navigation", theme: "Theme", language: "Language", compact: "Collapse sidebar", expand: "Expand sidebar", openMenu: "Open navigation", closeMenu: "Close navigation", unavailable: "Not available yet", dashboardTitle: "Dashboard", tagline: "Your business overview", phase: "PHASE 2 · APPLICATION FOUNDATION", notBuilt: "This module is planned but is not available yet.", help: "Help", light: "Light", dark: "Dark", systemTheme: "System", noResults: "No navigation items found", emptyTitle: "Your CRM foundation is ready", emptyBody: "The application shell is in place. Workspace data, sign-in, and CRM workflows will be added in later phases after the data model and security policies are verified.", noData: "No workspace connected", noDataHint: "Your business information will show here after secure workspace setup.", emptySafe: "No sample business records have been added.", dashboard: "Dashboard"
  },
  id: {
    main: "UTAMA", data: "MANAJEMEN DATA", system: "SISTEM", dashboard: "Dasbor", workspaces: "Ruang Kerja", leads: "Prospek", contacts: "Kontak", companies: "Perusahaan / Bisnis", customers: "Pelanggan", tasks: "Tugas", calendar: "Kalender", activities: "Aktivitas", followups: "Tindak Lanjut", pipeline: "Pipeline", reports: "Laporan", importExport: "Impor / Ekspor", trash: "Sampah", audit: "Log Aktivitas", database: "Database", settings: "Pengaturan", profile: "Profil", users: "Manajemen Pengguna", noWorkspace: "Belum ada ruang kerja", workspaceHint: "Pengaturan ruang kerja tersedia di fase berikutnya.", search: "Cari navigasi…", searchLabel: "Cari navigasi", theme: "Tema", language: "Bahasa", compact: "Ciutkan sidebar", expand: "Perluas sidebar", openMenu: "Buka navigasi", closeMenu: "Tutup navigasi", unavailable: "Belum tersedia", dashboardTitle: "Dasbor", tagline: "Ringkasan bisnis Anda", phase: "FASE 2 · FONDASI APLIKASI", notBuilt: "Modul ini direncanakan, tetapi belum tersedia.", help: "Bantuan", light: "Terang", dark: "Gelap", systemTheme: "Sistem", noResults: "Navigasi tidak ditemukan", emptyTitle: "Fondasi CRM Anda siap", emptyBody: "Kerangka aplikasi telah tersedia. Data ruang kerja, login, dan alur CRM akan ditambahkan pada fase berikutnya setelah model data dan kebijakan keamanan diverifikasi.", noData: "Belum ada ruang kerja", noDataHint: "Informasi bisnis Anda akan tampil setelah pengaturan ruang kerja yang aman.", emptySafe: "Belum ada data bisnis contoh yang ditambahkan."
  }
} as const;

type CopyKey = keyof typeof copy.en;

export default function AppShell({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>("en");
  const [theme, setTheme] = useState<Theme>("system");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("dashboard");
  const searchRef = useRef<HTMLInputElement>(null);
  const t = copy[language];

  const applyTheme = useCallback((next: Theme) => {
    setTheme(next);
    try { localStorage.setItem("mycrm-theme", next); } catch { /* Storage may be disabled. */ }
    const dark = next === "dark" || (next === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, []);

  useEffect(() => {
    try {
      const savedLanguage = localStorage.getItem("mycrm-language");
      if (savedLanguage === "en" || savedLanguage === "id") setLanguage(savedLanguage);
      const savedTheme = localStorage.getItem("mycrm-theme");
      if (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system") {
        setTheme(savedTheme);
        const dark = savedTheme === "dark" || (savedTheme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.dataset.theme = dark ? "dark" : "light";
      }
    } catch { /* Browser storage is optional. */ }
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visibleGroups = useMemo(() => groups.map(group => ({
    ...group,
    items: group.items.filter(item => t[item.key as CopyKey].toLowerCase().includes(query.trim().toLowerCase()))
  })).filter(group => group.items.length > 0), [query, t]);

  function toggleLanguage() {
    const next = language === "en" ? "id" : "en";
    setLanguage(next);
    try { localStorage.setItem("mycrm-language", next); } catch { /* Storage may be disabled. */ }
    document.documentElement.lang = next;
  }

  const themeOptions: { value: Theme; label: string }[] = [
    { value: "light", label: t.light }, { value: "dark", label: t.dark }, { value: "system", label: t.systemTheme },
  ];
  const themeIcon = theme === "dark" ? Moon : Sun;
  const ThemeIcon = themeIcon;
  const selectedThemeIndex = themeOptions.findIndex(option => option.value === theme);

  return (
    <div className={`app-frame${collapsed ? " is-collapsed" : ""}`}>
      {mobileOpen && <button className="mobile-scrim" aria-label={t.closeMenu} onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar${mobileOpen ? " mobile-open" : ""}${collapsed ? " sidebar-collapsed" : ""}`} aria-label={t.main}>
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">M</div>
          {!collapsed && <div className="brand-name">MY <span>CRM</span><small>BUSINESS WORKSPACE</small></div>}
          <button className="icon-button sidebar-mobile-close" onClick={() => setMobileOpen(false)} aria-label={t.closeMenu}><X size={18} /></button>
        </div>
        <div className="workspace-chip" title={t.workspaceHint}>
          <span className="workspace-avatar"><BriefcaseBusiness size={15} /></span>
          {!collapsed && <span className="workspace-copy"><strong>{t.noWorkspace}</strong><small>{t.workspaceHint}</small></span>}
          {!collapsed && <ChevronDown size={15} className="workspace-chevron" aria-hidden="true" />}
        </div>
        <div className="nav-search-wrap">
          <Search size={16} aria-hidden="true" />
          {!collapsed && <input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder={t.search} aria-label={t.searchLabel} />}
          {!collapsed && <kbd>⌘ K</kbd>}
        </div>
        <nav className="main-nav" aria-label={t.main}>
          {visibleGroups.length === 0 && <p className="nav-no-results">{t.noResults}</p>}
          {visibleGroups.map(group => (
            <div className="nav-group" key={group.key}>
              {!collapsed && <div className="nav-heading">{t[group.key as CopyKey]}</div>}
              {group.items.map(item => {
                const Icon = item.icon;
                const label = t[item.key as CopyKey];
                return <button key={item.key} className={`nav-item${active === item.key ? " active" : ""}${!item.ready ? " nav-disabled" : ""}`} title={!item.ready ? `${label} — ${t.unavailable}` : label} aria-current={active === item.key ? "page" : undefined} aria-disabled={!item.ready} onClick={() => { if (!item.ready) return; setActive(item.key); setMobileOpen(false); }}>
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                  {!collapsed && <><span>{label}</span>{!item.ready && <span className="nav-soon">{t.phase === "PHASE 2 · APPLICATION FOUNDATION" ? "Soon" : "Nanti"}</span>}</>}
                </button>;
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help"><CircleHelp size={17} />{!collapsed && <span>{t.help}</span>}</div>
          <button className="collapse-button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? t.expand : t.compact} title={collapsed ? t.expand : t.compact}>
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />} {!collapsed && <span>{t.compact}</span>}
          </button>
          {!collapsed && <div className="sidebar-version">MY CRM <span>·</span> Foundation</div>}
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label={t.openMenu}><Menu size={20} /></button>
            <div className="breadcrumb"><span>MY CRM</span><ChevronRight size={14} /><strong>{t[active as CopyKey]}</strong></div>
          </div>
          <div className="topbar-actions">
            <label className="language-control" title={t.language}>
              <Globe2 size={16} aria-hidden="true" />
              <span className="sr-only">{t.language}</span>
              <button onClick={toggleLanguage} aria-label={`${t.language}: ${language === "en" ? "English" : "Bahasa Indonesia"}`}>{language === "en" ? "EN" : "ID"}</button>
            </label>
            <label className="theme-control" title={t.theme}>
              <ThemeIcon size={16} aria-hidden="true" />
              <span className="sr-only">{t.theme}</span>
              <select aria-label={t.theme} value={theme} onChange={event => applyTheme(event.target.value as Theme)}>
                {themeOptions.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
            </label>
            <span className="topbar-divider" />
            <div className="user-placeholder" aria-label={t.noWorkspace}><span className="user-avatar">?</span><span className="user-placeholder-label">{t.noWorkspace}</span></div>
          </div>
        </header>
        <main className="page-content">
          <div className="page-heading"><div><div className="eyebrow">{t.phase}</div><h1>{t[active as CopyKey]}</h1><p>{active === "dashboard" ? t.tagline : t.notBuilt}</p></div><div className="page-heading-meta"><span className="environment-pill"><span className="environment-dot" />{language === "en" ? "Foundation" : "Fondasi"}</span></div></div>
          {active === "dashboard" ? children : <section className="module-notice"><div className="notice-icon"><FileSpreadsheet size={22} /></div><h2>{t.notBuilt}</h2><p>{t.emptyBody}</p></section>}
        </main>
        <footer className="app-footer"><span>MY CRM</span><span>{language === "en" ? "Incremental build · no connected data" : "Pengembangan bertahap · belum terhubung ke data"}</span></footer>
      </div>
    </div>
  );
}
