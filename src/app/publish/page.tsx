import type { Metadata } from "next";
import { PublishHistory } from "@/components/publish/publish-history";

export const metadata: Metadata = { title: "Publishing Desk · Barnabas Studio" };

export default function PublishPage() {
  return (
    <main className="flex-1">
      <PublishHistory />
    </main>
  );
}
