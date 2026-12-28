/**
 * The visual audit (scripts/visual.mjs) drives the theater by its markup, `.theater-verdict .ending` its last frame. The
 * early verdict (PR3) put the verdict card on the filming stage too; this keeps every selector the script clicks or waits
 * for present in the components, so a rename shows up here.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const visual = read("scripts/visual.mjs");
const theater = read("app/episodes/[id]/EpisodeTheater.tsx");
const card = read("app/episodes/[id]/VerdictCard.tsx");
const stage = read("app/episodes/[id]/GeneratingPoller.tsx");

describe("the visual audit's selectors", () => {
  it("its verdict walk still has its button and its ending, in the theater and on the filming stage alike", () => {
    expect(visual).toContain('name: "Skip to the end"');
    expect(theater).toContain('aria-label={t("Skip to the end")}');
    expect(visual).toContain(".theater-verdict .ending");
    expect(card).toContain('className="theater-verdict verdict-card"');
    expect(card).toContain('className="ending"');
    expect(theater).toContain('className="theater-verdict"');
    expect(stage).toContain('className="theater-verdict"');
  });
});

describe("the filming stage (GeneratingPoller.tsx)", () => {
  it("shows the same verdict card, a Skip to the ending once the ending stands, and keeps the failed-date fallback", () => {
    expect(stage).toContain("<VerdictCard");
    // "Hear from" is greyed only while the ending isn't final (lib/after-date-text.ts takes a generating date with ending_final).
    expect(stage).toContain("pending={!ready && final === null}");
    expect(stage).toContain("Skip to the ending");
    // Only an ending the job marked final counts; the booked one can still move.
    expect(stage).toContain("data.ending_final && data.ending");
    expect(stage).toContain('{t("That date didn\'t work out")}');
    // The ending is counted once, with `live`, and the theater is told so.
    expect(stage).toMatch(/queueEvent\("date_watched", \{ via: "stage", live: 1/);
    expect(stage).toContain("markDateWatchedLive(episodeId)");
    expect(theater).toContain("dateWatchedLive(episodeId)");
    // Exit folds the stage rather than leaving ?play=1 (a Link to the bare episode would drop it).
    expect(stage).not.toMatch(/<Link href=\{`\/episodes\/\$\{episodeId\}`\}/);
    expect(stage).toContain("Back to the stage");
  });
});
});
