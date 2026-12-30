/**
 * A regular's life off the show, on their page (app/characters/[id]/HeartseaseCard.tsx): their family, who's in their
 * life and what they do in town, in the reader's language (lib/off-the-show.ts).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HeartseaseCard from "@/app/characters/[id]/HeartseaseCard";
import { HOUSE_BIBLES } from "@/lib/character-bible";
import { ALL_HOUSE_CHARACTERS } from "@/lib/house";
import { LOCALES } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import { english, type T } from "@/lib/i18n/translate";
import { inTownLine, offTheShowStrings } from "@/lib/off-the-show";
import { escapeHtml } from "@/lib/text";
import { TOWN_SPOTS } from "@/lib/town";

const OTHERS = LOCALES.filter((lang) => lang !== "en");
/** Rafe calls his grandmother that in every language, and a French doctor is "Dr" as well. */
const SAME_IN_SOME = new Set(["Nonna Bea", "Dr Hale"]);
const REGULARS = ALL_HOUSE_CHARACTERS.filter((c) => HOUSE_BIBLES[c.id]);

const shown = (text: string): string => escapeHtml(text).replace(/'/g, "&#x27;");
const card = (t: T, { id, name }: { id: string; name: string }, onSeason = false): string =>
  renderToStaticMarkup(createElement(HeartseaseCard, { t, id, name, onSeason, textHref: "/text" }));

describe("a regular's life off the show", () => {
  it.each(OTHERS)("is in %s, every line of it", (lang) => {
    const t = tFor(lang);

    for (const words of offTheShowStrings()) if (!SAME_IN_SOME.has(words)) expect(t(words), words).not.toBe(words);

    for (const c of REGULARS) {
      const html = card(t, c);
      const { family, off_camera } = HOUSE_BIBLES[c.id];

      for (const words of [family, ...off_camera.map(({ who }) => who), inTownLine(c.name, TOWN_SPOTS[c.id])]) {
        expect(html, words).toContain(shown(t(words)));
        expect(html, words).not.toContain(shown(words));
      }
    }
  });

  it("reads in English as it was written", () => {
    const html = card(english, { id: "house-nell", name: "Nell" });

    expect(html).toContain("<strong>Now in Heartsease</strong> · Old Town: Nell gives the after-dark tour at the museum, to whoever&#x27;s there.</p>");
    expect(html).toContain("<li><strong>Femi</strong>, her younger brother, a loud and happy estate agent</li>");
    expect(html).toContain(">Ask Nell how Femi is doing</a>");
  });

  it("puts the name first as the language does, and a title with it", () => {
    expect(card(tFor("ja"), { id: "house-nell", name: "Nell" })).toContain("<li><strong>Hale博士</strong>：Nellがほしかった職に就いた学芸員</li>");
    expect(card(tFor("fr"), { id: "house-marisol", name: "Marisol" })).toContain("<li><strong>Tante Rosa</strong>, sa tante préférée");
    expect(card(tFor("es"), { id: "house-odalys", name: "Captain Odalys" })).toContain("Captain Odalys está a cargo de los botes cisne");
  });

  it("leaves town while they're on the show", () => {
    expect(card(tFor("de"), { id: "house-nell", name: "Nell" }, true)).not.toContain("Jetzt in Heartsease");
  });

  it("keeps what's going on with their people for their texts", () => {
    const said = offTheShowStrings();

    for (const { off_camera, dials } of Object.values(HOUSE_BIBLES)) {
      for (const { going_on } of off_camera) expect(said).not.toContain(going_on);
      expect(said).not.toContain(dials.hides);
    }
  });
});
