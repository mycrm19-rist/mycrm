"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { Activity, ArrowDownToLine, BarChart3, BriefcaseBusiness, CalendarDays, CheckSquare, ChevronDown, ChevronRight, CircleHelp, ContactRound, FileClock, FolderKanban, Globe2, LayoutDashboard, ListChecks, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings2, Sun, Trash2, UserRound, UsersRound, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Image from "next/image";
import ModuleWorkspace from "@/components/module-workspace";
import Dashboard from "@/components/dashboard";
import Customer360 from "@/components/customer-360";
import CustomerProfile from "@/components/customer-profile";
import ProfileWorkspace from "@/components/profile-workspace";
import SettingsWorkspace from "@/components/settings-workspace";
import NotificationCenter from "@/components/notification-center";
import LiveCrmTicker from "@/components/live-crm-ticker";
import GlobalCustomerSearch from "@/components/global-customer-search";
import ScrollExperience from "@/components/scroll-experience";
import { ActiveWorkspaceProvider } from "@/components/active-workspace-context";
import { createClient } from "@/lib/supabase/client";
import { listUserWorkspaces } from "@/lib/supabase/workspaces";
import { getUserAvatarUrl } from "@/lib/supabase/customer-assets";
import type { LocalRecord } from "@/lib/crm/types";
import type { ModuleKey } from "@/lib/crm/types";
import type { Session } from "@supabase/supabase-js";

gsap.registerPlugin(ScrollTrigger, useGSAP);

type Language = "en" | "id";
type Theme = "light" | "dark" | "system";
type NavGroup = { key: string; items: { key: string; icon: LucideIcon; ready?: boolean; subtitle?: string }[] };

const groups: NavGroup[] = [
  { key: "main", items: [{ key: "dashboard", icon: LayoutDashboard, ready: true }] },
  { key: "customerManagement", items: [
    { key: "customer360", icon: ContactRound },
    { key: "leads", icon: UsersRound, subtitle: "All Prospects" },
    { key: "customers", icon: UsersRound, subtitle: "Dealing" },
    { key: "companies", icon: BriefcaseBusiness, subtitle: "Priority" },
    { key: "followups", icon: ListChecks, subtitle: "Action Needed" },
  ] },
  { key: "workManagement", items: [
    { key: "tasks", icon: CheckSquare }, { key: "calendar", icon: CalendarDays },
    { key: "activities", icon: Activity }, { key: "pipeline", icon: FolderKanban },
  ] },
  { key: "reportsData", items: [{ key: "reports", icon: BarChart3 }, { key: "importExport", icon: ArrowDownToLine }] },
  { key: "data", items: [{ key: "trash", icon: Trash2 }, { key: "audit", icon: FileClock }] },
  { key: "system", items: [
    { key: "workspaces", icon: BriefcaseBusiness }, { key: "settings", icon: Settings2 },
    { key: "profile", icon: ContactRound },
  ] },
];

const copy = {
  en: {
    main: "MAIN", customerManagement: "CUSTOMER MANAGEMENT", workManagement: "WORK MANAGEMENT", reportsData: "REPORTS & DATA", data: "DATA MANAGEMENT", system: "SYSTEM", dashboard: "Dashboard", workspaces: "Workspaces", customer360: "Customer 360", leads: "Leads", contacts: "Contacts", companies: "Companies / Businesses", customers: "Customers", tasks: "Tasks", calendar: "Calendar", activities: "Activities", followups: "Follow-ups", pipeline: "Pipeline", reports: "Reports", importExport: "Import / Export", trash: "Trash", audit: "Activity Log", database: "System status", settings: "Settings", profile: "Profile", users: "User Management", noWorkspace: "No workspace connected", workspaceHint: "Sign in and create a Workspace to get started.", activeWorkspaceHint: "Active Workspace", loadingWorkspaces: "Loading Workspaces…", search: "Search navigation…", searchLabel: "Search navigation", theme: "Theme", language: "Language", compact: "Collapse sidebar", expand: "Expand sidebar", openMenu: "Open navigation", closeMenu: "Close navigation", unavailable: "Not available yet", dashboardTitle: "Dashboard", tagline: "Your business overview", help: "Help", light: "Light", dark: "Dark", systemTheme: "System", noResults: "No navigation items found", emptyTitle: "Your CRM foundation is ready", emptyBody: "Create workspaces and manage CRM records using the navigation.", noData: "No workspace connected", noDataHint: "Your business information will show here after setup.", emptySafe: "No sample business records have been added."
  },
  id: {
    main: "UTAMA", customerManagement: "MANAJEMEN PELANGGAN", workManagement: "MANAJEMEN PEKERJAAN", reportsData: "LAPORAN & DATA", data: "MANAJEMEN DATA", system: "SISTEM", dashboard: "Dasbor", workspaces: "Ruang Kerja", customer360: "Customer 360", leads: "Prospek", contacts: "Kontak", companies: "Perusahaan / Bisnis", customers: "Pelanggan", tasks: "Tugas", calendar: "Kalender", activities: "Aktivitas", followups: "Tindak Lanjut", pipeline: "Pipeline", reports: "Laporan", importExport: "Impor / Ekspor", trash: "Sampah", audit: "Log Aktivitas", database: "Status sistem", settings: "Pengaturan", profile: "Profil", users: "Manajemen Pengguna", noWorkspace: "Belum ada ruang kerja", workspaceHint: "Masuk dan buat Ruang Kerja untuk memulai.", activeWorkspaceHint: "Ruang Kerja aktif", loadingWorkspaces: "Memuat Ruang Kerja…", search: "Cari navigasi…", searchLabel: "Cari navigasi", theme: "Tema", language: "Bahasa", compact: "Ciutkan sidebar", expand: "Perluas sidebar", openMenu: "Buka navigasi", closeMenu: "Tutup navigasi", unavailable: "Belum tersedia", dashboardTitle: "Dasbor", tagline: "Ringkasan bisnis Anda", help: "Bantuan", light: "Terang", dark: "Gelap", systemTheme: "Sistem", noResults: "Navigasi tidak ditemukan", emptyTitle: "Fondasi CRM Anda siap", emptyBody: "Buat ruang kerja dan kelola catatan CRM melalui navigasi.", noData: "Belum ada ruang kerja", noDataHint: "Informasi bisnis Anda akan tampil setelah pengaturan.", emptySafe: "Belum ada data bisnis contoh yang ditambahkan."
  }
} as const;

type CopyKey = keyof typeof copy.en;

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [language, setLanguage] = useState<Language>("en");
  const [theme, setTheme] = useState<Theme>("system");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<"dashboard" | ModuleKey>("dashboard");
  const [selectedCustomer, setSelectedCustomer] = useState<LocalRecord | null>(null);
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [userAvatarUrl, setUserAvatarUrl] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState<Pick<LocalRecord, "id" | "name"> | null>(null);
  const [availableWorkspaces, setAvailableWorkspaces] = useState<Pick<LocalRecord, "id" | "name">[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileSidebarRef = useRef<HTMLElement>(null);
  const wasMobileOpen = useRef(false);
  const pageContentRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const activeNavRef = useRef<HTMLButtonElement>(null);
  const activeIndicatorRef = useRef<HTMLSpanElement>(null);
  const activeWorkspaceRevision = useRef(0);
  const t = copy[language];
  const isLoginRoute = pathname === "/login";
  const isSupabaseCheckRoute = pathname === "/dev/supabase-check";
  const isHelpRoute = pathname === "/help";

  useGSAP(() => {
    const content = pageContentRef.current;
    if (!content || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    gsap.fromTo(content, { autoAlpha: 0, y: 8 }, {
      autoAlpha: 1,
      y: 0,
      duration: 0.28,
      ease: "power2.out",
      clearProps: "transform,opacity,visibility",
    });

    const heading = content.querySelector(".page-heading h1");
    const words = gsap.utils.toArray<HTMLElement>(".page-heading-word", content);
    if (heading && words.length) {
      gsap.fromTo(words, { autoAlpha: 0, y: 10 }, {
        autoAlpha: 1,
        y: 0,
        duration: 0.35,
        stagger: 0.035,
        ease: "power2.out",
        scrollTrigger: { trigger: heading, start: "top 92%", once: true },
      });
    }
  }, { scope: pageContentRef, dependencies: [pathname, active, selectedCustomer], revertOnUpdate: true });

  useGSAP(() => {
    const nav = navRef.current;
    const activeItem = activeNavRef.current;
    const indicator = activeIndicatorRef.current;
    if (!nav || !indicator) return;
    if (!activeItem) {
      gsap.set(indicator, { autoAlpha: 0 });
      return;
    }

    const navBounds = nav.getBoundingClientRect();
    const itemBounds = activeItem.getBoundingClientRect();
    const position = {
      y: itemBounds.top - navBounds.top + nav.scrollTop,
      height: itemBounds.height,
      autoAlpha: 1,
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) gsap.set(indicator, position);
    else gsap.to(indicator, { ...position, duration: 0.24, ease: "power2.out", overwrite: true });
  }, { scope: navRef, dependencies: [active, collapsed, isHelpRoute, query], revertOnUpdate: true });

  useEffect(() => {
    let current = true;
    let authEventVersion = 0;
    let workspaceRequest = 0;
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch (reason) {
      console.error("Could not initialize sign-in.", reason);
      setAuthError("Sign-in is unavailable right now.");
      setAuthLoading(false);
      setWorkspaceLoading(false);
      return;
    }

    const loadWorkspaces = (session: Session | null) => {
      const request = ++workspaceRequest;
      activeWorkspaceRevision.current += 1;
      if (!session) {
        setActiveWorkspace(null);
        setAvailableWorkspaces([]);
        setWorkspaceError("");
        setWorkspaceLoading(false);
        return;
      }

      setWorkspaceLoading(true);
      queueMicrotask(() => {
        void listUserWorkspaces().then(workspaces => {
          if (!current || request !== workspaceRequest) return;
          setAvailableWorkspaces(workspaces);
          setActiveWorkspace(workspaces[0] ?? null);
          setWorkspaceError("");
        }).catch(reason => {
          if (!current || request !== workspaceRequest) return;
          setActiveWorkspace(null);
          setAvailableWorkspaces([]);
          console.error("Could not load Workspaces.", reason);
          const message = "Could not load Workspaces. Please try again.";
          setWorkspaceError(message);
        }).finally(() => {
          if (current && request === workspaceRequest) setWorkspaceLoading(false);
        });
      });
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventVersion += 1;
      setAuthSession(session);
      setAuthError("");
      setAuthLoading(false);
      queueMicrotask(() => loadWorkspaces(session));
    });

    void supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (!current || authEventVersion > 0) return;
      if (error) {
        console.error("Could not restore the sign-in session.", error);
        const message = "Could not restore your session. Please sign in again.";
        setAuthError(message);
        setWorkspaceError(message);
        setAuthSession(null);
        setAuthLoading(false);
        loadWorkspaces(null);
        return;
      }
      setAuthSession(session);
      setAuthError("");
      setAuthLoading(false);
      loadWorkspaces(session);
    }).catch(reason => {
      if (!current || authEventVersion > 0) return;
      console.error("Could not restore the sign-in session.", reason);
      const message = "Could not restore your session. Please sign in again.";
      setAuthError(message);
      setWorkspaceError(message);
      setAuthSession(null);
      setAuthLoading(false);
      loadWorkspaces(null);
    });

    return () => {
      current = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (authSession && isLoginRoute) router.replace("/");
    else if (!authSession && !isLoginRoute && !isSupabaseCheckRoute) router.replace("/login");
  }, [authLoading, authSession, isLoginRoute, isSupabaseCheckRoute, router]);

  const handleActiveWorkspaceChange = useCallback((workspace: Pick<LocalRecord, "id" | "name"> | null) => {
    activeWorkspaceRevision.current += 1;
    setSelectedCustomer(null);
    setActiveWorkspace(workspace);
    if (workspace) {
      setAvailableWorkspaces(current => current.some(item => item.id === workspace.id)
        ? current.map(item => item.id === workspace.id ? workspace : item)
        : [...current, workspace]);
    } else setAvailableWorkspaces([]);
    if (workspace) setWorkspaceError("");
  }, []);

  const switchActiveWorkspace = useCallback((workspaceId: string) => {
    const workspace = availableWorkspaces.find(item => item.id === workspaceId);
    if (!workspace) return;
    activeWorkspaceRevision.current += 1;
    setActiveWorkspace(workspace);
    setSelectedCustomer(null);
    setWorkspaceError("");
  }, [availableWorkspaces]);

  async function signOut() {
    setSigningOut(true);
    setAuthError("");
    try {
      const { error } = await createClient().auth.signOut();
      if (error) {
        console.error("Could not sign out.", error);
        setAuthError("Could not sign out. Please try again.");
      }
    } catch (reason) {
      console.error("Could not sign out.", reason);
      setAuthError("Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  const applyTheme = useCallback((next: Theme) => {
    setTheme(next);
    try { localStorage.setItem("mycrm-theme", next); } catch { /* Storage may be disabled. */ }
    const dark = next === "dark" || (next === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, []);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("mycrm-sidebar-collapsed") === "true");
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
    const preferences = authSession?.user.user_metadata.mycrm_preferences;
    if (!preferences || typeof preferences !== "object") return;
    const saved = preferences as Record<string, unknown>;
    if (saved.language === "en" || saved.language === "id") {
      setLanguage(saved.language);
      document.documentElement.lang = saved.language;
      try { localStorage.setItem("mycrm-language", saved.language); } catch { /* Browser storage is optional. */ }
    }
    if (saved.dateFormat === "YYYY-MM-DD" || saved.dateFormat === "DD/MM/YYYY" || saved.dateFormat === "MM/DD/YYYY") {
      document.documentElement.dataset.dateFormat = saved.dateFormat;
    }
    if (typeof saved.timezone === "string" && saved.timezone) document.documentElement.dataset.timezone = saved.timezone;
    if (saved.theme === "light" || saved.theme === "dark" || saved.theme === "system") applyTheme(saved.theme);
  }, [authSession, applyTheme]);

  useEffect(() => {
    try { localStorage.setItem("mycrm-sidebar-collapsed", String(collapsed)); } catch { /* Browser storage is optional. */ }
  }, [collapsed]);

  useEffect(() => {
    if (mobileOpen) {
      wasMobileOpen.current = true;
      const sidebar = mobileSidebarRef.current;
      const focusable = sidebar?.querySelector<HTMLElement>(".sidebar-mobile-close")
        ?? sidebar?.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), [href], [tabindex]:not([tabindex='-1'])");
      focusable?.focus();
    } else if (wasMobileOpen.current) {
      wasMobileOpen.current = false;
      mobileMenuButtonRef.current?.focus();
    }
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const sidebar = mobileSidebarRef.current;
      if (!sidebar) return;
      const focusable = Array.from(sidebar.querySelectorAll<HTMLElement>(
        "button:not(:disabled), input:not(:disabled), select:not(:disabled), [href], [tabindex]:not([tabindex='-1'])",
      )).filter(element => element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleTab);
    return () => window.removeEventListener("keydown", handleTab);
  }, [mobileOpen]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 801px)");
    const closeDrawerOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };
    desktop.addEventListener("change", closeDrawerOnDesktop);
    return () => desktop.removeEventListener("change", closeDrawerOnDesktop);
  }, []);

  useEffect(() => {
    const handleProfileUpdate = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown>>).detail;
      if (!detail) return;
      setAuthSession(current => current ? {
        ...current,
        user: { ...current.user, user_metadata: { ...current.user.user_metadata, ...detail } },
      } : current);
    };
    window.addEventListener("mycrm-profile-updated", handleProfileUpdate);
    return () => window.removeEventListener("mycrm-profile-updated", handleProfileUpdate);
  }, []);

  useEffect(() => {
    let active = true;
    const userId = authSession?.user.id;
    const path = authSession?.user.user_metadata.avatar_path;
    setUserAvatarUrl("");
    if (!userId || typeof path !== "string" || !path) return () => { active = false; };
    void getUserAvatarUrl(userId, path).then(url => {
      if (active) setUserAvatarUrl(url);
    }).catch(reason => {
      if (active) console.error("Could not load the profile photo.", reason);
    });
    return () => { active = false; };
  }, [authSession?.user.id, authSession?.user.user_metadata.avatar_path]);

  useEffect(() => {
    const handlePreferenceUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ language?: string; theme?: string; dateFormat?: string; timezone?: string }>).detail;
      if (detail?.language === "en" || detail?.language === "id") {
        setLanguage(detail.language);
        document.documentElement.lang = detail.language;
        try { localStorage.setItem("mycrm-language", detail.language); } catch { /* Browser storage is optional. */ }
      }
      if (detail?.dateFormat === "YYYY-MM-DD" || detail?.dateFormat === "DD/MM/YYYY" || detail?.dateFormat === "MM/DD/YYYY") {
        document.documentElement.dataset.dateFormat = detail.dateFormat;
      }
      if (typeof detail?.timezone === "string" && detail.timezone) document.documentElement.dataset.timezone = detail.timezone;
      if (detail?.theme === "light" || detail?.theme === "dark" || detail?.theme === "system") {
        applyTheme(detail.theme);
      }
    };
    window.addEventListener("mycrm-preferences-updated", handlePreferenceUpdate);
    return () => window.removeEventListener("mycrm-preferences-updated", handlePreferenceUpdate);
  }, [applyTheme]);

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
  const headingTitle = selectedCustomer?.name ?? (isHelpRoute ? "MY CRM Help Center" : t[active as CopyKey]);
  const accountName = String(authSession?.user.user_metadata.display_name ?? authSession?.user.user_metadata.full_name ?? authSession?.user.email ?? "Signed in");
  const accountInitials = accountName.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("");

  if (authLoading || (authSession ? isLoginRoute : !isLoginRoute && !isSupabaseCheckRoute)) {
    return <main className="auth-route-loading" role="status"><span className="auth-spinner" />Restoring your secure session…</main>;
  }
  if (isLoginRoute) return <main className="login-page">{children}</main>;

  return (
    <div className={`app-frame${collapsed ? " is-collapsed" : ""}`}>
      {mobileOpen && <button type="button" className="mobile-scrim" aria-label={t.closeMenu} onClick={() => setMobileOpen(false)} />}
      <aside ref={mobileSidebarRef} className={`sidebar${mobileOpen ? " mobile-open" : ""}${collapsed ? " sidebar-collapsed" : ""}`} aria-label={t.main} role={mobileOpen ? "dialog" : undefined} aria-modal={mobileOpen || undefined}>
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">M</div>
          {!collapsed && <div className="brand-name">MY <span>CRM</span><small>BUSINESS WORKSPACE</small></div>}
          <button type="button" className="icon-button sidebar-header-toggle" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? t.expand : t.compact} title={collapsed ? t.expand : t.compact} aria-expanded={!collapsed}>
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
          <button type="button" className="icon-button sidebar-mobile-close" onClick={() => setMobileOpen(false)} aria-label={t.closeMenu}><X size={18} /></button>
        </div>
        <div className="workspace-chip" title={t.workspaceHint}>
          <span className="workspace-avatar"><BriefcaseBusiness size={15} /></span>
          {!collapsed && <span className="workspace-copy"><strong>{activeWorkspace?.name ?? t.noWorkspace}</strong><small>{workspaceError || (activeWorkspace ? t.activeWorkspaceHint : workspaceLoading ? t.loadingWorkspaces : t.workspaceHint)}</small></span>}
          {!collapsed && <ChevronDown size={15} className="workspace-chevron" aria-hidden="true" />}
          {!collapsed && availableWorkspaces.length > 1 && <select className="workspace-switcher" aria-label="Switch active workspace" value={activeWorkspace?.id ?? ""} onChange={event => switchActiveWorkspace(event.target.value)}>
            {availableWorkspaces.map(workspace => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}
          </select>}
        </div>
        <div className="nav-search-wrap">
          <Search size={16} aria-hidden="true" />
          {!collapsed && <input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder={t.search} aria-label={t.searchLabel} />}
          {!collapsed && <kbd>⌘ K</kbd>}
        </div>
        <GlobalCustomerSearch
          workspaceId={activeWorkspace?.id}
          collapsed={collapsed}
          onSelect={record => { setSelectedCustomer(record); setMobileOpen(false); }}
        />
        <nav className="main-nav" aria-label={t.main} data-lenis-prevent ref={navRef}>
          <span className="nav-active-indicator" ref={activeIndicatorRef} aria-hidden="true" />
          {visibleGroups.length === 0 && <p className="nav-no-results">{t.noResults}</p>}
          {visibleGroups.map(group => (
            <div className="nav-group" key={group.key}>
              {!collapsed && <div className="nav-heading">{t[group.key as CopyKey]}</div>}
              {group.items.map(item => {
                const Icon = item.icon;
                const label = t[item.key as CopyKey];
                return <button key={item.key} ref={!isHelpRoute && active === item.key ? activeNavRef : undefined} className={`nav-item${!isHelpRoute && active === item.key ? " active" : ""}${item.ready === false ? " nav-disabled" : ""}`} title={item.ready === false ? `${label} — ${t.unavailable}` : label} aria-current={!isHelpRoute && active === item.key ? "page" : undefined} aria-disabled={item.ready === false} onClick={() => { if (item.ready === false) return; setSelectedCustomer(null); setActive(item.key as "dashboard" | ModuleKey); if (isHelpRoute) router.push("/"); setMobileOpen(false); }}>
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                  {!collapsed && <><span className="nav-item-copy"><span>{label}</span>{item.subtitle && <small>{item.subtitle}</small>}</span>{item.ready === false && <span className="nav-soon">{language === "en" ? "Soon" : "Nanti"}</span>}</>}
                </button>;
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button type="button" className="sidebar-account" onClick={() => { setSelectedCustomer(null); setActive("profile"); setMobileOpen(false); }} aria-label="Open your profile">
            <span className="sidebar-account-avatar">{userAvatarUrl ? <Image src={userAvatarUrl} alt="" width={30} height={30} unoptimized /> : accountInitials || <UserRound size={15} />}</span>
            {!collapsed && <span className="sidebar-account-copy"><strong>{accountName}</strong><small>My Profile</small></span>}
          </button>
          <button type="button" className={`sidebar-help${isHelpRoute ? " active" : ""}`} aria-current={isHelpRoute ? "page" : undefined} onClick={() => { router.push("/help"); setMobileOpen(false); }}><CircleHelp size={17} />{!collapsed && <span>{t.help}</span>}</button>
          {!collapsed && <div className="sidebar-version">MY CRM <span>·</span> Foundation</div>}
        </div>
      </aside>

      <div className="main-column">
        <ScrollExperience />
        <header className="topbar">
          <div className="topbar-left">
            <button ref={mobileMenuButtonRef} type="button" className="icon-button mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label={t.openMenu} aria-expanded={mobileOpen}><Menu size={20} /></button>
            <div className="breadcrumb"><span>MY CRM</span><ChevronRight size={14} /><strong>{isHelpRoute ? t.help : t[active as CopyKey]}</strong></div>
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
            <NotificationCenter
              workspaceId={activeWorkspace?.id}
              language={language}
              onOpenRecord={record => { setSelectedCustomer(record); setActive("customer360"); }}
              onNavigate={module => { setSelectedCustomer(null); setActive(module); }}
            />
            <details className="profile-menu">
              <summary aria-label="User profile"><span className="user-avatar">{userAvatarUrl ? <Image src={userAvatarUrl} alt="" width={29} height={29} unoptimized /> : <UserRound size={15} />}</span><span className="profile-email">{accountName}</span><ChevronDown size={14} /></summary>
              <div className="profile-dropdown">
                <strong>{authSession?.user.email}</strong>
                {authError && <p role="alert">{authError}</p>}
                <button type="button" onClick={() => void signOut()} disabled={signingOut}><LogOut size={15} />{signingOut ? "Signing out…" : "Sign out"}</button>
              </div>
            </details>
          </div>
        </header>
        <LiveCrmTicker workspaceId={activeWorkspace?.id} />
        <main className="page-content" ref={pageContentRef}>
          <div className="page-heading"><div><h1 aria-label={headingTitle}>{headingTitle.split(/\s+/).map((word, index, words) => <span className="page-heading-word" key={`${word}-${index}`} aria-hidden="true">{word}{index < words.length - 1 ? " " : ""}</span>)}</h1>{selectedCustomer ? <p>Customer 360 profile</p> : isHelpRoute ? <p>Panduan lengkap untuk memahami dan menggunakan MY CRM.</p> : active === "dashboard" && <p>{t.tagline}</p>}</div></div>
          <ActiveWorkspaceProvider workspaceId={activeWorkspace?.id ?? null}>
            {isHelpRoute ? children : selectedCustomer && activeWorkspace ? <CustomerProfile record={selectedCustomer} workspaceId={activeWorkspace.id} onBack={() => setSelectedCustomer(null)} /> : active === "profile" ? <ProfileWorkspace /> : active === "customer360" ? <Customer360 workspaceId={activeWorkspace?.id} onOpenCustomer={setSelectedCustomer} /> : active === "settings" ? <SettingsWorkspace workspaceId={activeWorkspace?.id} /> : active === "dashboard" ? <Dashboard workspaceId={activeWorkspace?.id} onNavigate={module => { setSelectedCustomer(null); setActive(module); }} /> : <ModuleWorkspace key={`${active}:${activeWorkspace?.id ?? "none"}`} module={active} activeWorkspaceId={activeWorkspace?.id} onActiveWorkspaceChange={handleActiveWorkspaceChange} onOpenCustomer={setSelectedCustomer} />}
          </ActiveWorkspaceProvider>
        </main>
        <footer className="app-footer"><span>MY CRM</span></footer>
      </div>
    </div>
  );
}
