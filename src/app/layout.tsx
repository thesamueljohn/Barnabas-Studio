import type { Metadata } from "next";
import { uiDisplay, uiSans } from "@/lib/fonts/ui";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { DropToOpen } from "@/components/files/drop-open";
import { SyncRunner } from "@/components/sync/sync-runner";
import { ConflictDialog } from "@/components/sync/conflict-dialog";
import { NavRegistrar } from "@/components/files/nav-registrar";
import { FontLibraryDialog } from "@/components/fonts/font-library-dialog";
import { CommandPalette } from "@/components/palette/command-palette";
import { AppearanceSync } from "@/components/appearance/appearance-sync";
import { BOOT_SCRIPT } from "@/lib/appearance/boot";
import { InstallListener } from "@/components/pwa/install-listener";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import "./globals.css";

export const metadata: Metadata = {
  title: "Barnabas Studio",
  description: "Design once. Create endlessly.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${uiSans.variable} ${uiDisplay.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the saved theme before first paint so there is no flash of the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <TooltipProvider delay={300}>{children}</TooltipProvider>
        <Toaster position="bottom-right" />
        <ServiceWorkerRegistrar />
        <InstallListener />
        <AppearanceSync />
        <CommandPalette />
        <FontLibraryDialog />
        <NavRegistrar />
        <SyncRunner />
        <ConflictDialog />
        <DropToOpen />
      </body>
    </html>
  );
}
