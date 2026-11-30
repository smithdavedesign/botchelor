import type { ReactNode } from "react";
import "@/app/ux/theater-stage.css";
import "@/app/ux/theater-show.css";

/**
 * The live theater in the watch room: their own sheets load here, not in app/layout.tsx, so a first visit to
 * any other page doesn't wait on them.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
