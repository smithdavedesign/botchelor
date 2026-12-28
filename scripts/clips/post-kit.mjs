#!/usr/bin/env node
// A ready-to-post TikTok / Reels / Shorts kit for one aired date (David, 2026-11-09: "prepare everything for a post"):
// what the marketing loop runs (idea-factory buildVideoKit). The kit is the date cut as the day's episode
// (daily-episode.mjs): ~/BotchelorClips/posts/<day>-<a>-<b>/ with post.mp4 (1080×1920, H.264, its voices), cover.png,
// caption.txt and checklist.md. David posts it; this never does.
//   node scripts/clips/post-kit.mjs <episode_id>
import { pathToFileURL } from "node:url";

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * A clip's credit lines (pure): a character someone made is credited to them by the creator name its own page shows, the
 * casting invite's promise of credit on Botchelor's socials (#1699). The episode JSON carries `credit` only for an opt-in
 * creator name on an aired public date (lib/game.ts CharacterRef), so house characters add nothing.
 */
export function creditLines(characters) {
  const seen = new Set();
  return (characters ?? [])
    .filter((c) => c?.credit?.handle && c.credit.name && !seen.has(c.id) && seen.add(c.id))
    .map((c) => `${firstName(c.name)} is by ${c.credit.name}: botchelor.com/creators/${c.credit.handle}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = process.argv[2];
  if (!id || id.startsWith("--")) {
    console.error("usage: node scripts/clips/post-kit.mjs <episode_id>");
    process.exit(1);
  }
  // Loaded here, and not awaited: the episode's own scripts take creditLines from this file, so they wait for it to finish.
  import("./daily-episode.mjs")
    .then(({ buildDailyEpisode }) => buildDailyEpisode(id))
    .catch((err) => {
      console.error(err?.message ?? err);
      process.exit(1);
    });
}
