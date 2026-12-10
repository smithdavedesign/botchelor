import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 2026-12-10, Dave: "if you are not on the vote tab you don't see the countdown or a new vote." The room shows a
// floating vote card while a poll is open, in the standard view and the theater, and keeps it off while the Vote tab
// itself is on screen.
const room = readFileSync(new URL("../app/watch/[id]/WatchRoom.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/ux/show.css", import.meta.url), "utf8");

describe("the floating vote card", () => {
  it("is in both views, and steps aside while the Vote tab is showing", () => {
    expect(room).toContain("<VoteToast state={state} onDone={sync} hidden={voteInView} />");
    expect(room).toContain('<VoteToast state={state} onDone={sync} hidden={open && panelTab === "vote"} dark />');
    expect(room).toContain('const voteInView = panelTab === "vote" && (sheet !== null || (!narrow && !folded && !chatHidden));');
    // Every room panel reports its tab, so the card knows.
    expect(room.match(/onTab=\{setPanelTab\}/g)?.length).toBe(3);
  });

  it("counts down, votes in place, and folds to a pill after a vote", () => {
    expect(room).toContain("const left = useCountdown(tally.closes_in);");
    expect(room).toContain("if (left === null || left <= 0) return null;");
    expect(room).toContain("if (await vote(o.id)) setFolded(true);");
    // The Vote tab's cards and the card vote through one hook.
    expect(room.match(/usePollVote\(roomId, poll, tally, onDone\)/g)?.length).toBe(2);
  });

  it("sits above the phone bar, and in the flow on a phone's theater so it never covers the thread", () => {
    expect(css).toContain("bottom: calc(4.5rem + var(--space-2) + env(safe-area-inset-bottom, 0px));");
    expect(css).toMatch(/@media \(max-width: 760px\) \{[^}]*\.vote-toast\.is-dark \{\s*position: relative;/);
  });
});
