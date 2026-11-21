import type { Metadata } from "next";
import { BulkHome } from "@/components/bulk/bulk-home";

export const metadata: Metadata = { title: "Bulk create · Barnabas Studio" };

export default function BulkPage() {
  return (
    <main className="flex-1">
      <BulkHome />
    </main>
  );
}
