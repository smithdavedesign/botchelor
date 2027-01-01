import Link from "next/link";
import type { T } from "@/lib/i18n/translate";
import { REUNION_PATH } from "@/lib/shared-reunion-shared";
import type { StoryAction as Action } from "@/lib/tabloid";

/**
 * A world story's one action (docs/PRDs/heartsease-world.md "One action per story"): watch it, text them, or vote. A
 * vote is a title for someone, or, on the shared reunion's story (lib/reunion-story.ts), what a pair is asked.
 */
export default function StoryAction({ t, action, className }: { t: T; action: Action; className?: string }) {
  const reunion = action.kind === "vote" && action.href === REUNION_PATH;
  const label = action.kind === "watch" ? t("Watch the date") : action.kind === "text" ? t("Ask them what really happened") : reunion ? t("Cast your vote") : t("Give them a title");
  const track = action.kind === "watch" ? "world-tabloid-watch" : action.kind === "text" ? "world-text-from-story" : reunion ? "world-reunion-vote" : "world-title-vote";
  return (
    <Link className={className ?? "button small"} href={action.href} data-track={track}>
      {label}
    </Link>
  );
}
