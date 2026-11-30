import type { ReactNode } from "react";
import "@/app/ux/studio-media.css";
import "@/app/ux/showcase.css";

/**
 * The Studio and the showcase it publishes to: their own sheets load here, not in app/layout.tsx, so a first visit to
 * any other page doesn't wait on them.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
