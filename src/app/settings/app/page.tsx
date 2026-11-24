import type { Metadata } from "next";
import { AppSettings } from "@/components/settings/app-settings";

export const metadata: Metadata = { title: "Desktop app · Settings · Barnabas Studio" };

export default function AppPage() {
  return <AppSettings />;
}
