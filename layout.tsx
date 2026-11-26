import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppProvider } from "@/contexts/AppContext";
import AppShell from "@/components/layout/AppShell";
import "./globals.css";

export const metadata: Metadata = { title: "MY CRM", description: "Personal Business Management" };
const themeInit = `try{var t=localStorage.getItem("mycrm-theme");if(!t&&matchMedia("(prefers-color-scheme: dark)").matches)t="dark";if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
      <body><AppProvider><AppShell>{children}</AppShell></AppProvider></body>
    </html>
  );
}
