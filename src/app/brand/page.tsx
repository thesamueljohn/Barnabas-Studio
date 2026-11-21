import type { Metadata } from "next";
import { BrandKitEditor } from "@/components/brand/brand-kit-editor";

export const metadata: Metadata = { title: "Brand Kit · Barnabas Studio" };

export default function BrandPage() {
  return (
    <main className="flex-1">
      <BrandKitEditor />
    </main>
  );
}
