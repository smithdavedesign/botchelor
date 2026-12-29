/**
 * The show's own cast in the reader's language (lib/cast-words.ts): their profiles read as the page's own words do, a
 * trait fits whoever has it, and nobody else's character is touched.
 */
import { describe, expect, it } from "vitest";
import { CAST, castIn } from "@/lib/cast-words";
import { APPEARANCE_MAX, BIO_MAX, WANT_MAX } from "@/lib/field-limits";
import { LOCALES } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import { english } from "@/lib/i18n/translate";
import { VOICE_MAX } from "@/lib/rules";
import { wholeSentences } from "@/lib/whole-sentences";

const MAX = { bio: BIO_MAX, appearance: APPEARANCE_MAX, want: WANT_MAX, voice: VOICE_MAX };
const LINES = ["bio", "appearance", "want", "voice"] as const;
const OTHERS = LOCALES.filter((lang) => lang !== "en");

const member = (id: string) => CAST.find((c) => c.id === id)!;

describe("the cast's profiles", () => {
  it("has everybody on the show once, and says them in English as they were written", () => {
    expect(CAST).toHaveLength(26);
    expect(new Set(CAST.map((c) => c.id)).size).toBe(CAST.length);

    for (const c of CAST) expect(castIn(english, c)).toEqual(c);
  });

  it.each(OTHERS)("says every line in %s, whole, and no two traits alike", (lang) => {
    for (const c of CAST) {
      const said = castIn(tFor(lang), c);

      for (const line of LINES) {
        expect(said[line], `${c.id} ${line}`).not.toBe(c[line]);
        expect(wholeSentences(said[line], MAX[line]), `${c.id} ${line}`).toBe(said[line]);
      }

      expect(tFor(lang)(c.archetype), c.id).not.toBe(c.archetype);
      expect(new Set(said.traits).size, `${c.id}: ${said.traits.join(", ")}`).toBe(c.traits.length);
      expect(said.traits.join(), c.id).not.toContain("|");
    }
  });

  it("gives a trait the form that fits whose it is", () => {
    const wry = (pronouns: string | null) => castIn(tFor("es"), { id: "house-somebody", pronouns, traits: ["wry"] }).traits;

    expect([wry("she/her"), wry("he/him"), wry("they/them"), wry(null)]).toEqual([["irónica"], ["irónico"], ["con ironía"], ["con ironía"]]);
  });

  it("knows the cast's own pronouns where a page has none", () => {
    expect(castIn(tFor("es"), { id: "house-nell", traits: ["shy"] }).traits).toEqual(["tímida"]);
    expect(castIn(tFor("es"), { id: "house-lior", traits: ["observant"] }).traits).toEqual(["observador"]);
  });

  it("says Orin's dry humour, not a dry voice", () => {
    expect(castIn(english, member("house-orin")).traits[0]).toBe("dry");
    expect(tFor("es")("dry")).toBe("seca");
    expect(castIn(tFor("es"), member("house-orin")).traits[0]).toBe("de humor seco");
  });

  it("shows a line rewritten since as it's written", () => {
    expect(castIn(tFor("de"), { id: "house-nell", bio: "She has left the museum." }).bio).toBe("She has left the museum.");
  });
});

describe("anybody else's character", () => {
  it("stays as its maker wrote it, in words the catalogs know too", () => {
    const theirs = { id: "8f2c", pronouns: "she/her", bio: member("house-nell").bio, traits: ["curious", "dry"], want: "Surprise parties" };

    expect(castIn(tFor("ja"), theirs)).toBe(theirs);
  });
});
