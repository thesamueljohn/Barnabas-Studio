import type { Metadata } from "next";
import { StorageSettings } from "@/components/settings/storage-settings";

export const metadata: Metadata = { title: "Storage · Settings · Barnabas Studio" };

export default function StoragePage() {
  return <StorageSettings />;
}
