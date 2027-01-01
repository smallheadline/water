"use client";
import { usePathname } from "next/navigation";

export function spanishPath(path: string) {
  return path === "/es" || path.startsWith("/es/");
}
export function DocumentLanguage({ children }: { children: React.ReactNode }) {
  return (
    <html lang={spanishPath(usePathname()) ? "es" : "en"}>{children}</html>
  );
}
