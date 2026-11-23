"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { setNavigator } from "@/lib/tbcs/navigate";

/** Gives command code (which has no React context) access to the app router. */
export function NavRegistrar() {
  const router = useRouter();
  useEffect(() => {
    setNavigator((href) => router.push(href));
    return () => setNavigator(null);
  }, [router]);
  return null;
}
