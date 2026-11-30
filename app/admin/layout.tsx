import type { ReactNode } from "react";
import "@/app/ux/after-dark.css";
import "@/app/ux/showcase.css";

/**
 * After Dark's admin and the showcase requests: their own sheets load here, not in app/layout.tsx, so a first visit to
 * any other page doesn't wait on them.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
