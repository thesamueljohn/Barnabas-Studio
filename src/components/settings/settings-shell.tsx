"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppWindow, ArrowLeft, Database, Palette, Type } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { href: "/settings/appearance", label: "Appearance", icon: Palette },
  { href: "/settings/fonts", label: "Fonts", icon: Type },
  { href: "/settings/storage", label: "Storage", icon: Database },
  { href: "/settings/app", label: "Desktop app", icon: AppWindow },
] as const;

export function SettingsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 pb-24 md:flex-row">
      <aside className="shrink-0 pt-8 md:w-52">
        <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 mb-4" })}>
          <ArrowLeft /> Dashboard
        </Link>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Settings</h1>
        <nav aria-label="Settings sections" className="mt-4 flex gap-1 md:flex-col">
          {SECTIONS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                  active ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 pt-8">{children}</main>
    </div>
  );
}
