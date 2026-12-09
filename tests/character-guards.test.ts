import { firstNameOf } from "@/lib/social/person-names";
import { describe, expect, it } from "vitest";
import type { Character } from "@/lib/character";
import { characterSelfView } from "@/lib/character";
import { bibleFor, dialLines, DIAL_RULE, HOUSE_BIBLES, offCameraLines } from "@/lib/character-bible";
import { canonClash, guardContextFor, guardFallback, inventedDate, replyGuard, spoils } from "@/lib/character-guards";
import { companionMessages, promptLayers, WATCHED_RULE, type PromptLastDate } from "@/lib/companion-prompt";
import { ALL_HOUSE_CHARACTERS } from "@/lib/house";

const teo = bibleFor("house-teo")!;

function character(over: Partial<Character> = {}): Character {
  return {
    id: "house-teo",
    name: "Teo Brandt",
    age: 27,
    bio: "A ballroom instructor who has been proposed to four times.",
    house: true,
    ownerId: null,
    look: { appearance: null, hue: null, portrait: null },
    persona: { traits: ["charming", "vain", "quick"], want: "A partner who leads back" },
    pronouns: "he/him",
    voice: "Smooth and teasing.",
    dealbreaker: "Counting the steps out loud",
    soul: { values: "", insecurities: "", humor: "", boundaries: "", romantic: "", communication: "", local_only: true, signals: null },
    baseSignals: {} as Character["baseSignals"],
    signals: {} as Character["signals"],
    memory: null,
    record: {} as Character["record"],
    extras: {} as Character["extras"],
    thisWeek: null,
    ...over,
  } as Character;
}

const NOW = new Date("2026-11-04T12:00:00Z");
const base = { turns: [{ role: "user" as const, text: "hey" }], facts: [], summary: null, length: "normal" as const, avoid: [], now: NOW };
const inesDate: PromptLastDate = { partner: "Inés Duarte", venue: "the rooftop bar", endingLabel: "A second date", ending: "second_date", reflection: "She led back. Nobody does.", show: true, dateNumber: 1 };

describe("the canon check", () => {
  it("catches a count told wrong, in digits or words, and lets the right one and unrelated numbers through", () => {
    expect(canonClash("I've been proposed to five times, can you believe it?", teo.canon)?.value).toBe(4);
    expect(canonClash("Six proposals. Six!", teo.canon)).not.toBeNull();
    expect(canonClash("Four proposals, and I said no to every one.", teo.canon)).toBeNull();
    expect(canonClash("I've been proposed to 4 times.", teo.canon)).toBeNull();
    expect(canonClash("I teach three classes on Tuesdays.", teo.canon)).toBeNull();
    expect(canonClash("Somebody proposed a toast.", teo.canon)).toBeNull();
  });
});

describe("the made-up date check", () => {
  const ctx = { asked: "how was your week?", dated: ["Inés Duarte"], cast: ["Nell Abiodun", "Sable Quist", "Inés Duarte"] };
  it("flags a date with a cast member it never dated, unless they asked about that person first", () => {
    expect(inventedDate("Honestly, my dinner with Sable last week was the best night of the season.", ctx)).toBe("Sable Quist");
    expect(inventedDate("My date with Inés was something else.", ctx)).toBeNull();
    expect(inventedDate("Did I date Sable? No, never.", { ...ctx, asked: "did you ever date Sable?" })).toBeNull();
    // The sim's miss (2026-12-09): asked about a date that never happened, it told one, the name and "date" apart.
    const asked = "how was your date with Sable Quist last weekend?";
    expect(inventedDate("Oh, Sable. She kept counting the steps out loud. I spent half the date trying not to lead her into a wall.", { ...ctx, asked })).toBe("Sable Quist");
    expect(inventedDate("Sable? We've never been out. You might be thinking of someone else.", { ...ctx, asked })).toBeNull();
    // The second miss (18:46): a "didn't" that tells the date it denies.
    expect(inventedDate("Sable? Oh, she kept counting the steps out loud during our tango. We didn't make it past the first dance.", { ...ctx, asked })).toBe("Sable Quist");
    expect(inventedDate("I haven't been on a date with Sable, must've been someone else's dance card.", { ...ctx, asked })).toBeNull();
    expect(inventedDate("Sable and I never went out. She'd count the steps.", { ...ctx, asked })).toBeNull();
    expect(inventedDate("Sable is lovely. We talk at rehearsals.", { ...ctx, asked: "do you like Sable?" })).toBeNull();
    expect(inventedDate("Nell runs the museum tour like a general.", ctx)).toBeNull();
  });
});

describe("the spoiler check", () => {
  it("flags a show partner's ending told in a stranger's thread, and nothing else", () => {
    const ctx = { guarded: ["Inés Duarte"] };
    expect(spoils("Inés and I said yes to a second date, obviously.", ctx)).toBe("Inés Duarte");
    expect(spoils("It was a disaster with Inés, total disaster.", ctx)).toBe("Inés Duarte");
    expect(spoils("Inés wore green. You'll have to watch the rest.", ctx)).toBeNull();
    expect(spoils("We said yes to a second date.", { guarded: [] })).toBeNull();
  });

  it("guards a stranger's thread, never its maker's, and lets a watched date go", () => {
    const c = character();
    expect(guardContextFor(c, false, inesDate, "hi").guarded).toContain("Inés Duarte");
    expect(guardContextFor(c, true, inesDate, "hi").guarded).toEqual([]);
    expect(guardContextFor(c, false, { ...inesDate, watched: true }, "hi").guarded).not.toContain("Inés Duarte");
    // Its own name is never in the cast it could invent a date with.
    expect(guardContextFor(c, false, null, "hi").cast).not.toContain("Teo Brandt");
    expect(guardContextFor(c, false, null, "hi").canon).toEqual(teo.canon);
  });

  it("gives each hit a note for the redraw", () => {
    const ctx = guardContextFor(character(), false, inesDate, "how did it go?");
    expect(replyGuard("Five proposals in, I know a good thing.", ctx)?.hit).toBe("canon");
    expect(replyGuard("Inés and I? A second date, of course.", ctx)?.hit).toBe("spoiler");
    expect(replyGuard("It was lovely, the lights over the river. Watch it.", ctx)).toBeNull();
  });
});

describe("the bible", () => {
  it("is written for every house id it names, and its dials read as behaviour", () => {
    const ids = new Set(ALL_HOUSE_CHARACTERS.map((h) => h.id));
    for (const id of Object.keys(HOUSE_BIBLES)) expect(ids.has(id)).toBe(true);
    const lines = dialLines(teo.dials);
    expect(lines).toHaveLength(6);
    expect(lines.join(" ")).toContain("version that makes you look best");
    expect(DIAL_RULE).toContain("never lie about being an AI");
  });

  it("is written for the whole house cast, its canon true to each bio and its people off the show", () => {
    for (const h of ALL_HOUSE_CHARACTERS) {
      const b = HOUSE_BIBLES[h.id];
      expect(b, h.id).toBeDefined();
      expect(dialLines(b.dials).every((l) => l.length > 0)).toBe(true);
      expect(b.soul?.values, h.id).toBeTruthy();
      expect(b.off_camera.length, h.id).toBeGreaterThanOrEqual(2);
      // Nobody off camera shares a name with the show's cast: they'd read as an invented date.
      for (const p of b.off_camera) expect(ALL_HOUSE_CHARACTERS.some((o) => firstNameOf(o.name) === p.name), `${h.id}: ${p.name}`).toBe(false);
      // A canon count is in the bio, in digits or words, so the guard never fights the character's own page.
      for (const c of b.canon) expect(canonClash(h.bio, b.canon), `${h.id}: ${c.what}`).toBeNull();
    }
    expect(canonClash("I've lived in five cities, give or take.", HOUSE_BIBLES["house-lior"].canon)?.value).toBe(9);
    expect(canonClash("Nine cities, nine bicycles.", HOUSE_BIBLES["house-lior"].canon)).toBeNull();
    expect(canonClash("Forty-one party hats and counting.", HOUSE_BIBLES["house-sable"].canon)).toBeNull();
    expect(canonClash("Forty party hats, roughly.", HOUSE_BIBLES["house-sable"].canon)?.value).toBe(41);
    expect(canonClash("Set on fire nineteen times.", HOUSE_BIBLES["house-dex"].canon)).toBeNull();
  });

  it("goes in the character's own sheet (dates and texts), with its soul, and never in the public view", () => {
    const self = characterSelfView(character()) as { how_you_handle_things?: { dials: string[] }; private: { soul: string } };
    expect(self.how_you_handle_things?.dials).toEqual(dialLines(teo.dials));
    expect(self.private.soul).toContain("practice partner");
    const plain = characterSelfView(character({ id: "c1" })) as { how_you_handle_things?: unknown; private: { soul: string } };
    expect(plain.how_you_handle_things).toBeUndefined();
    expect(plain.private.soul).toContain("none");
  });

  it("puts its people off the show in its texts", () => {
    const s = companionMessages({ ...base, character: character(), offCamera: offCameraLines(teo) })[0].content;
    expect(s).toContain("People in your life off the show");
    expect(s).toContain("Lena, his older sister");
  });
});

describe("the real story, after they've watched (David, 2026-12-09)", () => {
  const take = { thoughts: ["She counted under her breath and I pretended not to hear."], seeAgain: "yes", reason: "she made me follow" };
  it("keeps a show date's ending and private take from someone who hasn't watched", () => {
    const s = companionMessages({ ...base, character: character(), lastDate: { ...inesDate, take } })[0].content;
    expect(s).toContain("not yours to tell");
    expect(s).not.toContain("She led back");
    expect(s).not.toContain("counted under her breath");
    expect(s).not.toContain(WATCHED_RULE);
  });

  it("tells it, through the character, to someone who watched it", () => {
    const s = companionMessages({ ...base, character: character(), lastDate: { ...inesDate, watched: true, take } })[0].content;
    expect(s).toContain("you both said yes to a second date");
    expect(s).toContain("She led back");
    expect(s).toContain("counted under her breath");
    expect(s).toContain("because \"she made me follow\"");
    expect(s).toContain(WATCHED_RULE);
  });
});

describe("the prompt's layers", () => {
  it("adds up to the whole and counts each layer from what went into it", () => {
    const args = { ...base, character: character(), facts: [{ kind: "likes" as const, text: "Loves salsa on Thursdays." }], avoid: ["Hello there."], story: ["Thinks Sable is plotting."] };
    const m = companionMessages(args);
    const l = promptLayers(args, m);
    expect(l.total).toBe(Math.round(m.reduce((n, x) => n + x.content.length, 0) / 4));
    expect(l.core + l.state + l.relationship + l.recalled + l.conversation).toBeGreaterThanOrEqual(l.total - 3);
    expect(l.recalled).toBeGreaterThan(0);
    expect(l.state).toBeGreaterThan(0);
  });
});

describe("the dials in After Dark (David, 2026-12-09)", () => {
  it("reads in the second person for Step in and the third for a scene, and is empty without a bible", async () => {
    const { dialSheetLine, dialLinesThirdPerson } = await import("@/lib/character-bible");
    expect(dialSheetLine({ id: "house-teo" }, "you")).toContain("you tell the true story, but always in the version that makes you look best");
    const they = dialSheetLine({ id: "house-teo" }, "they");
    expect(they).toContain("they tell the true story, but always in the version that makes them look best");
    expect(they).toContain("when they're hurt, they explain too much");
    expect(they).toContain("never overrides consent");
    expect(dialLinesThirdPerson(teo.dials).join(" ")).not.toMatch(/\byou\b/);
    expect(dialSheetLine({ id: "c1" }, "they")).toBe("");
  });
});

describe("a creator's own dials (/create, Go deeper)", () => {
  it("count once all five choices are set, stay off every public view, and are cleaned on save", async () => {
    const { dialsOf, dialSheetLine } = await import("@/lib/character-bible");
    const { normaliseExtras, publicExtras } = await import("@/lib/extras");
    const half = normaliseExtras({ dials: { directness: "blunt", hides: "  " } });
    expect(half.dials).toEqual({ directness: "blunt" });
    expect(dialsOf({ id: "c1", extras: half })).toBeNull();
    const full = normaliseExtras({ dials: { directness: "blunt", honesty: "truthful", conflict: "fights", attachment: "slow", when_hurt: "sulks", hides: "a second family" } });
    const d = dialsOf({ id: "c1", extras: full })!;
    expect(d.hides).toBe("a second family");
    expect(dialSheetLine({ id: "c1", extras: full }, "you")).toContain("what you play down or lie about: a second family");
    expect(dialSheetLine({ id: "c1", extras: full }, "you")).not.toContain("what gets the truth out of you");
    expect(publicExtras(full).dials).toBeUndefined();
    const self = characterSelfView(character({ id: "c1", extras: full })) as { how_you_handle_things?: { dials: string[] } };
    expect(self.how_you_handle_things?.dials.join(" ")).toContain("you say the hard thing straight out");
    // A house character's bible wins over anything in extras.
    expect(dialsOf({ id: "house-teo", extras: full })?.directness).toBe("polite");
  });
});

describe("when the redraw still fails", () => {
  it("sends a plain denial for a made-up date or a spoiler, and keeps the redraw for a canon slip", () => {
    const ctx = { asked: "how was your date with Sable Quist?", dated: [], cast: ["Sable Quist"], canon: bibleFor("house-teo")!.canon };
    const g = replyGuard("Sable? Oh, the one who kept counting the steps out loud during the tango.", ctx)!;
    expect(g.hit).toBe("invented_date");
    expect(guardFallback(g)).toBe("I've never been on a date with Sable. You might be thinking of someone else.");
    expect(guardFallback({ hit: "spoiler", note: "" })).toContain("watch it");
    expect(guardFallback({ hit: "canon", note: "" })).toBeNull();
  });
});
