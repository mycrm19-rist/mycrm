import type { Metadata } from "next";
import HelpCenter from "@/components/help-center";

export const metadata: Metadata = {
  title: "MY CRM Help Center",
  description: "Panduan lengkap untuk memahami dan menggunakan MY CRM.",
};

export default function HelpPage() {
  return <HelpCenter />;
}
