import type { Metadata } from "next";
import { AppearanceSettings } from "@/components/settings/appearance-settings";

export const metadata: Metadata = { title: "Appearance · Settings · Barnabas Studio" };

export default function AppearancePage() {
  return <AppearanceSettings />;
}
