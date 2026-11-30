import type { ReactNode } from "react";
import "@/app/ux/step-in.css";

/**
 * Step in's stage: their own sheets load here, not in app/layout.tsx, so a first visit to
 * any other page doesn't wait on them.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
