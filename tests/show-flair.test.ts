// Cast flair and the season round-up (lib/show-flair.ts, lib/season-roundup.ts; David 2026-11-29): what a character did
// on CLOSED seasons as chips, and a closed season's catch-up with its ending folded. The spoiler rule: a running
// season's results never become flair.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import CastFlair from "@/app/CastFlair";
import type { CharacterCredit } from "@/lib/profile/credits";
import { roundUpChars, roundUpOf } from "@/lib/season-roundup";
import type { SeasonRecap } from "@/lib/season-recap";
import { CARD_FLAIR, PAGE_FLAIR, flairLabel, flairOf, flairShown } from "@/lib/show-flair";
import { english } from "@/lib/i18n/translate";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) }));

const credit = (over: Partial<CharacterCredit>): CharacterCredit => ({
  season_id: "2026-11-01",
  show_id: "botchelor",
  number: 2,
  label: "November 2026",
  path: "/shows/botchelor/november-2026",
  format: null,
  format_title: null,
  role: "suitor",
  withdrawn: false,
  dates: 3,
  second_dates: 1,
  honours: [],
  when: "past",
  ...over,
});

describe("flairOf", () => {
  it("names a past winner, and says winner rather than contender", () => {
    const f = flairOf([credit({ honours: [{ key: "final_rose", label: "🌹 The final rose" }] })]);
    expect(f).toEqual([{ kind: "winner", n: 2, path: "/shows/botchelor/november-2026" }]);
    expect(flairLabel(f[0], english)).toBe("🌹 Season 2 winner");
  });

  it("never turns a running or upcoming season's results into flair", () => {
    const running = credit({ season_id: "2026-12-01", number: 3, when: "now", honours: [{ key: "runner_up", label: "Runner-up" }] });
    const next = credit({ season_id: "2027-01-01", number: 4, when: "next", role: "lead" });
    expect(flairOf([running, next], PAGE_FLAIR)).toEqual([]);
  });

  it("gives the final rose's award to the winner, not to the lead it also names", () => {
    const lead = credit({ role: "lead", honours: [{ key: "the-final-rose", label: "The final rose" }] });
    expect(flairOf([lead]).map((f) => f.kind)).toEqual(["lead"]);
    const winner = credit({ honours: [{ key: "the-final-rose", label: "The final rose" }] });
    expect(flairOf([winner]).map((f) => f.kind)).toEqual(["winner"]);
  });

  it("finalists, contenders, golden couples and the ensemble cast", () => {
    expect(flairOf([credit({ honours: [{ key: "runner_up", label: "Runner-up" }] })])[0].kind).toBe("finalist");
    expect(flairOf([credit({})])[0].kind).toBe("contender");
    expect(flairOf([credit({ role: "cast", season_id: "2026-10-19", number: 1, honours: [{ key: "the-golden-couple", label: "🏆 The golden couple" }] })])[0]).toMatchObject({ kind: "golden", n: 1 });
    expect(flairOf([credit({ role: "cast" })])[0].kind).toBe("cast");
    // A guest who only dated has no flair: their dates are on their page.
    expect(flairOf([credit({ role: "guest" })])).toEqual([]);
  });

  it("puts the best honour first, one chip a season on a card, and a veteran's tenure", () => {
    const oct = credit({ season_id: "2026-10-19", number: 1, role: "cast" });
    const nov = credit({ honours: [{ key: "final_rose", label: "" }, { key: "runner_up", label: "" }] });
    const card = flairOf([oct, nov], CARD_FLAIR);
    expect(card.map((f) => `${f.kind}:${f.n}`)).toEqual(["winner:2", "veteran:2"]);
    expect(flairLabel(card[1], english)).toBe("2 seasons on the show");
    const page = flairOf([oct, nov], PAGE_FLAIR);
    expect(page.map((f) => f.kind)).toEqual(["winner", "finalist", "cast", "veteran"]);
  });

  it("knows which suitor badges the flair already says", () => {
    const credits = [credit({}), credit({ season_id: "2026-12-01", number: 3, when: "now" })];
    expect(flairShown(credits, "final_rose-2026-11-01")).toBe(true);
    expect(flairShown(credits, "suitor-2026-12-01")).toBe(false);
    expect(flairShown(credits, "rose")).toBe(false);
  });

  it("renders chips, linked to their season on the character page", () => {
    const f = flairOf([credit({ honours: [{ key: "final_rose", label: "" }] })]);
    expect(renderToStaticMarkup(createElement(CastFlair, { flair: f }))).toContain('data-flair="winner"');
    expect(renderToStaticMarkup(createElement(CastFlair, { flair: f, links: true }))).toContain('href="/shows/botchelor/november-2026"');
    expect(renderToStaticMarkup(createElement(CastFlair, { flair: [] }))).toBe("");
  });
});

const char = (id: string) => ({ id, name: id.toUpperCase(), house: true, hue: 1, portrait: null });

describe("roundUpOf", () => {
  const recap = {
    narrative: "Previously on Botchelor: A and B found it.",
    narrative_by: "template",
    frozen_at: "2026-12-01T00:00:00Z",
    data: {
      cast: [{ character: char("a"), stayed: true, goodbye: null }, { character: char("b"), stayed: false, goodbye: null }],
      arrivals: [char("b"), char("c")],
      golden: { a: char("a"), b: char("b"), dates: 3, second_dates: 3, last_ending: "second_date", line: "Three for three.", stage: null },
      rewatch: [1, 2, 3, 4].map((i) => ({ id: `e${i}`, a: char("a"), b: char("c"), ending: "disaster", place: "a bar", day: i, calls: 0, best_line: null })),
      awards: [
        { title: "The final rose", name: "B", detail: "", chars: [char("lead"), char("b")] },
        { title: "🏆 The golden couple", name: "A & B", detail: "", chars: [char("a"), char("b")] },
        { title: "💥 Biggest disaster", name: "C", detail: "", chars: [char("c")] },
      ],
      numbers: { aired: 9, couples: 4, second_dates: 3, disasters: 1, calls: 0, debuts: 2 },
    },
  } as unknown as SeasonRecap;

  it("keeps the ending apart from what's safe to see", () => {
    const r = roundUpOf(recap);
    expect(r.lead?.id).toBe("lead");
    expect(r.cast.map((c) => c.id)).toEqual(["lead", "a", "b", "c"]);
    expect(r.start_here.map((e) => e.id)).toEqual(["e1", "e2", "e3"]);
    expect(r.final_rose?.winner.id).toBe("b");
    expect(r.awards).toEqual([{ title: "💥 Biggest disaster", name: "C" }]);
    expect(r.has_ending).toBe(true);
    expect(roundUpChars(r).map((c) => c.id)).toContain("b");
  });

  it("a season with nothing to reveal has no fold", () => {
    const bare = { ...recap, narrative: "", data: { ...recap.data, golden: null, awards: [] } } as SeasonRecap;
    const r = roundUpOf(bare);
    expect(r.has_ending).toBe(false);
    expect(r.lead).toBeNull();
  });
});
