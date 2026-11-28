import type { Metadata } from "next";
import type { ReactNode } from "react";
import AppShell from "@/components/app-shell";
import "@/components/app-shell.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "MY CRM",
  description: "A workspace for managing your customer relationships.",
};

const themeBootstrap = `try { var t = localStorage.getItem('mycrm-theme') || 'system'; var d = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = d ? 'dark' : 'light'; } catch (_) {}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body><AppShell>{children}</AppShell></body>
    </html>
  );
}
