"use client";

import { usePathname } from "next/navigation";
import { splitLocalePath } from "@/lib/i18n/paths";

/**
 * The page this is, without its address's language: /de/watch is /watch. For whatever goes by address: a menu's current
 * page, where a bar isn't shown. A page's own address, language and all, is usePathname's.
 */
export function usePagePath(): string {
  const pathname = usePathname() ?? "/";

  return splitLocalePath(pathname)?.path ?? pathname;
}
