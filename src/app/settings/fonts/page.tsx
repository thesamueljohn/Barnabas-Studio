import type { Metadata } from "next";
import { FontSettings } from "@/components/settings/font-settings";

export const metadata: Metadata = { title: "Fonts · Settings · Barnabas Studio" };

export default function FontsPage() {
  return <FontSettings />;
}
