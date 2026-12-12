import Link from "next/link";
import type { T } from "@/lib/i18n/translate";
import type { StoryAction as Action } from "@/lib/tabloid";

/** A world story's one action (docs/PRDs/heartsease-world.md "One action per story"): watch it, text them, or vote. */
export default function StoryAction({ t, action, className }: { t: T; action: Action; className?: string }) {
  const label = action.kind === "watch" ? t("Watch the date") : action.kind === "text" ? t("Ask them what really happened") : t("Give them a title");
  const track = action.kind === "watch" ? "world-tabloid-watch" : action.kind === "text" ? "world-text-from-story" : "world-title-vote";
  return (
    <Link className={className ?? "button small"} href={action.href} data-track={track}>
      {label}
    </Link>
  );
}
