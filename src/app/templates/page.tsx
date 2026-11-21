import type { Metadata } from "next";
import { TemplateGallery } from "@/components/templates/template-gallery";

export const metadata: Metadata = { title: "Templates · Barnabas Studio" };

export default function TemplatesPage() {
  return (
    <main className="flex-1">
      <TemplateGallery />
    </main>
  );
}
