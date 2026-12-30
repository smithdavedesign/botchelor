/**
 * A character's page in the reader's language (docs/i18n.md): what the show says about them (who made them, their type,
 * what they're here for, the questions they answered) as well as the page around it. Their creator's words stay as written.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const visitor = vi.hoisted(() => ({ locale: "en", session: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = name === "bz_lang" ? visitor.locale : name === "bz_uid" ? visitor.session : "";

      return value ? { name, value } : undefined;
    },
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
}));
// Loaded later on the page, for the cast only, and in English by design.
vi.mock("@/app/AfterDarkTeaser", () => ({ default: () => null }));

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CharacterPage from "@/app/characters/[id]/page";
import I18nProvider from "@/app/I18nProvider";
import { CAST, castIn } from "@/lib/cast-words";
import { profileNeeds, type CharacterExtras } from "@/lib/extras";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import { english } from "@/lib/i18n/translate";
import { wordsFile } from "@/lib/i18n/words-file";
import { MILESTONE_LABELS } from "@/lib/memory";
import { escapeHtml } from "@/lib/text";
import { detailsOf, SAME_IN_SOME } from "./cast-details";
import { api, newUserCookie, startTestDb, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
let character = "";

const OWNER = newUserCookie();

/** A text as the page's HTML holds it. */
const shown = (text: string): string => escapeHtml(text).replace(/'/g, "&#x27;");

// Every one of the show's own words a sheet can hold, and one answer of its creator's.
const EXTRAS: CharacterExtras = {
  kind: "witch",
  archetype: "thrill_seeker",
  here_for: "long_term",
  drawn_to: ["ghost", "witch"],
  star_sign: "Leo",
  love_language: "Quality time",
  mood: "playful",
  hobbies: ["Baking"],
  prompts: [{ id: "irrational_fear", answer: "Garden gnomes" }],
  lines: { dodge: "Is that the time?" },
  tells: { nervous: "She hums the shopping list." },
};

const page = async (locale: Locale, session = newUserCookie(), id = character): Promise<string> => {
  visitor.locale = locale;
  visitor.session = session.slice(session.indexOf("=") + 1);

  const children = await CharacterPage({ params: Promise.resolve({ id }) });

  return renderToStaticMarkup(createElement(I18nProvider, { locale, words: wordsFile(locale)?.path ?? null, children }));
};

beforeAll(async () => {
  t = await startTestDb();
  const made = await api.createCharacter(validCharacter({ name: "Isolde Vane", pronouns: "she/her", extras: EXTRAS }), OWNER);
  character = (await made.json()).id;
});

afterAll(() => t.close());

describe("a character's page in another language", () => {
  const LABELS = [
    "Made by a person",
    "Fresh face",
    "The thrill-seeker",
    "Something real",
    "Quality time",
    "Baking",
    "How they dodge a question",
    "When they're nervous",
  ];

  for (const locale of LOCALES.filter((l) => l !== "en"))
    it(`says in ${locale} what the show says about them, and keeps their creator's words`, async () => {
      const html = await page(locale);
      const said = tFor(locale);

      for (const label of LABELS) {
        expect(said(label), label).not.toBe(label);
        expect(html, label).toContain(shown(said(label)));
        expect(html, label).not.toContain(`>${shown(label)}<`);
      }

      expect(html).not.toMatch(/Witch|she\/her|My most irrational fear|ghosts|witches/);

      for (const theirs of ["Garden gnomes", "Is that the time?", "She hums the shopping list."]) expect(html).toContain(theirs);
    });

  it("reads as before in English, in her own pronouns", async () => {
    const html = await page("en");

    for (const words of ["Made by a person", "🧙 Witch", "💘 Into ghosts, witches", "she/her", "When she&#x27;s nervous", "How they dodge a question"]) expect(html, words).toContain(words);
  });

  it("tells their creator what the profile still needs", async () => {
    expect(await page("es", OWNER)).toContain("1 pregunta respondida más y 1 interés más");
    expect(profileNeeds(english, {}).map(({ said }) => said)).toEqual(["2 more answered prompts", "2 more interests"]);
    expect(profileNeeds(english, { prompts: [{ id: "geek_out", answer: "Maps" }, { id: "irrational_fear", answer: " " }], hobbies: ["Baking", "Chess"] })).toEqual([{ kind: "prompts", said: "1 more answered prompt" }]);
  });
});

describe("the page of one of the show's cast", () => {
  const nell = CAST.find((c) => c.id === "house-nell")!;
  const lines = [nell.bio, nell.appearance, nell.want, nell.voice];

  it.each(LOCALES.filter((l) => l !== "en"))("says who they are in %s, line by line, and what they've been through", async (locale) => {
    await t.db.query(
      `insert into character_memory (character_id, dates, milestones, sources) values ('house-nell', 6, $1::jsonb, '{}'::jsonb)
       on conflict (character_id) do nothing`,
      [JSON.stringify([{ id: "five_dates", label: MILESTONE_LABELS.five_dates, season: "S1", episode_id: "e1" }])],
    );
    const html = await page(locale, newUserCookie(), nell.id);
    const said = tFor(locale);

    for (const line of [...lines, MILESTONE_LABELS.five_dates]) {
      expect(html, line).toContain(shown(said(line)));
      expect(html, line).not.toContain(`>${shown(line)}<`);
    }

    const { traits, extras } = castIn(said, nell);

    for (const trait of traits) expect(html, trait).toContain(`<li class="chip">${shown(trait)}</li>`);

    for (const detail of detailsOf(extras)) expect(html, detail).toContain(shown(detail));

    for (const detail of detailsOf(nell.extras)) if (!SAME_IN_SOME.has(detail)) expect(html, detail).not.toContain(`>${shown(detail)}<`);
  });

  it("is as it was in English", async () => {
    const html = await page("en", newUserCookie(), nell.id);

    for (const line of [...lines, ...nell.traits]) expect(html, line).toContain(shown(line));
    expect(html).toContain('<p class="contestant-job">Museum night guard · from Manchester</p>');
  });

  it("is from a place as a sentence says it", async () => {
    expect(await page("en", newUserCookie(), "house-juniper")).toContain(" · from a rock off the Cornish coast</p>");
    expect(await page("de", newUserCookie(), "house-juniper")).toMatch(/<p class="contestant-job">[^<]+ · Heimat: [^<]+<\/p>/);
  });
});
