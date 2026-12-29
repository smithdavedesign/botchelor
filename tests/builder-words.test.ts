/**
 * The character builder (/create and /characters/[id]/edit) in the reader's language (docs/i18n.md). The coverage check
 * reads its files for English in the open; what it can't see is a label that comes from a list in lib/. So its parts are
 * read here in a made-up language that puts ⟦ ⟧ around everything it's asked for: words of ours outside them were never
 * asked for. And what a sheet saves stays what it is in English, whoever fills it in: the engine, the matching, the
 * picture prompts and the search compare it.
 */
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import DeeperStep from "@/app/create/DeeperStep";
import DetailsStep from "@/app/create/DetailsStep";
import FactsStep from "@/app/create/FactsStep";
import LooksBuilder from "@/app/create/LooksBuilder";
import ShowReadyPanel from "@/app/create/ShowReadyPanel";
import TemperamentSliders from "@/app/create/TemperamentSliders";
import TypeTagChips from "@/app/create/TypeTagChips";
import VoiceStep, { VOICE_IDEAS, voiceIn } from "@/app/create/VoiceStep";
import { placedTexts, sheetIssues } from "@/app/create/sheet-issues";
import I18nProvider from "@/app/I18nProvider";
import RoleplayPicker from "@/app/RoleplayPicker";
import { paletteIn, traitsFromPalette } from "@/lib/avatar";
import { fieldState } from "@/lib/character-question-fields";
import {
  BAGGAGE_IDEAS,
  BAGGAGE_MAX,
  ExtrasInput,
  FACT_IDEAS,
  FACT_LABEL_MAX,
  HIDING_CHARS,
  HIDING_IDEAS,
  hobbyIn,
  HOT_TAKE_CHARS,
  HOT_TAKE_IDEAS,
  ideasIn,
  LINE_SUGGESTIONS,
  NEVER_SAY_MAX,
  NEVER_SAY_SUGGESTIONS,
  normaliseExtras,
  PROMPT_IDEAS,
  SAMPLE_LINE_MAX,
  SUGGESTIONS,
  TELL_MAX,
  TELL_SUGGESTIONS,
  TEXT_DETAIL_KEYS,
  TEXT_DETAILS,
  WINS_THEM_OVER_IDEAS,
  WINS_THEM_OVER_MAX,
  type CharacterExtras,
} from "@/lib/extras";
import { APPEARANCE_MAX, BIO_MAX, DEALBREAKER_MAX, NAME_MAX, PROMPT_ANSWER_MAX, TRAIT_MAX, WANT_MAX } from "@/lib/field-limits";
import { GIFTS } from "@/lib/gift-catalog";
import { catalogFor } from "@/lib/i18n/catalogs";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/lib/i18n/locales";
import { LOCALE_HEADER } from "@/lib/i18n/paths";
import { askedT, everyLanguage, tFor } from "@/lib/i18n/server";
import { english, translator, type Messages } from "@/lib/i18n/translate";
import { AFTER_DARK_OUTFITS, AFTER_DARK_OUTFITS_MAN, detailsFor, GENDERS, hasWorkOutfit, looksAppearance, looksInWords, optionIn, optionLabel, optionsFor, stepsFor } from "@/lib/looks";
import { findCliches } from "@/lib/cliches";
import { originalityForAgents, scoreSheet } from "@/lib/originality";
import { LOOK_GALLERY } from "@/lib/presets";
import { fillProfile } from "@/lib/profile-fill";
import { VOICE_MAX } from "@/lib/rules";
import { samplesIn, type Sample } from "@/lib/samples";
import { assertSafeSoul, normaliseSoul } from "@/lib/souls";

/** A language that has every string, each between ⟦ and ⟧. Japanese for its lists and names of languages, which have no Latin letters. */
const MARKED: Messages = new Proxy({}, { get: (_, key) => `⟦${String(key)}⟧` });
const LOCALE = "ja";
const marked = translator(MARKED, LOCALE);

const inEnglish = (el: ReactElement): string => renderToStaticMarkup(el);
const inMarked = (el: ReactElement): string => renderToStaticMarkup(createElement(I18nProvider, { locale: LOCALE, messages: MARKED, children: el }));

/** `text` without what was translated, a sentence inside another included. */
function untranslated(text: string): string {
  const less = text.replace(/⟦[^⟦⟧]*⟧/g, "");

  return less === text ? text : untranslated(less);
}

const READ_ALOUD = /\s(?:aria-label|aria-valuetext|title|alt|placeholder)="([^"]*)"/g;

/** The Latin words a reader meets outside a translated sentence: on the page, or read out from an attribute. */
function englishIn(html: string): string[] {
  const said = [...html.matchAll(READ_ALOUD)].map((m) => m[1]);
  const seen = html.replace(/<[^>]*>/g, "");

  return [...said, seen].flatMap((text) => untranslated(text).match(/[A-Za-z][A-Za-z']+/g) ?? []);
}

/** What the form holds: the value of every option, box, tick and radio. */
const valuesIn = (html: string): string[] => [...html.matchAll(/\svalue="([^"]*)"/g)].map((m) => m[1]);

const noop = () => undefined;

// The sheet's own words are in Greek, so the only Latin ones on the page are ours.
const SHEET: CharacterExtras = {
  kind: "vampire",
  archetype: "fixer",
  here_for: "long_term",
  drawn_to: ["human", "witch"],
  occupation: "Φαροφύλακας",
  star_sign: "Leo",
  love_language: "Quality time",
  hobbies: ["Baking", "Σκάκι"],
  prompts: [{ id: "irrational_fear", answer: "Οι κλόουν" }, { id: "geek_out", answer: "Χάρτες" }],
  lines: { hello: "Γεια" },
  tells: { nervous: "γελάει" },
  never_says: ["ίσως"],
  // "Dream job" is one of the show's own ideas: its example is a job, which some languages have in three forms.
  facts: [{ label: "Φοβάται", value: "το νερό" }, { label: "Μυστικό", value: "ένα", private: true }, { label: "Dream job", value: "" }],
  hot_takes: ["Η βροχή είναι ωραία"],
  baggage: "Μια φορά",
  wins_them_over: "υπομονή",
  mood: "playful",
  looks: { gender: "woman", body: "curvy", hair_color: "red", eyes: "green", outfit: "work", style: "realistic" },
};

const SIGNALS = { warmth: 0.9, openness: 0.1, guardedness: 0.9, humor: 0.1 };

const parts = (extras: CharacterExtras, name: string): [string, ReactElement][] => {
  const step = { extras, setExtras: noop, name };

  return [
    ["the dating profile", createElement(DetailsStep, step)],
    ["voice", createElement(VoiceStep, { ...step, voice: "", setVoice: noop })],
    ["more about them", createElement(FactsStep, step)],
    ["go deeper", createElement(DeeperStep, { ...step, hiding: ["ένα"], setHiding: noop, hidingOut: ["ένα"], words: 120 })],
    ["the looks", createElement(LooksBuilder, { looks: extras.looks ?? {}, setLooks: noop, age: "30", tiles: [], afterDark: true, onAppearance: noop, occupation: extras.occupation })],
    ["ready for the show", createElement(ShowReadyPanel, { ...step, jump: noop })],
    ["the temperament", createElement(TemperamentSliders, { value: SIGNALS, source: "set", onChange: noop, onReset: noop })],
    ["the type tags", createElement(TypeTagChips, { value: null, onChange: noop, traits: ["shy"], bio: "" })],
  ];
};

describe("the builder in another language", () => {
  it("has no English of ours on any part, filled in or empty, with a name or without", () => {
    for (const [extras, name] of [[SHEET, "Μυρτώ"], [{}, ""]] as const) {
      for (const [part, el] of parts(extras, name)) expect(englishIn(inMarked(el)), part).toEqual([]);
    }
  });

  it("names the shelves and tags of the date's roleplays, which are the show's own and in English", () => {
    const html = inMarked(createElement(RoleplayPicker, { me: "Μυρτώ", them: null, value: null, onChange: noop, signedIn: false }));
    const shelves = html.match(/<button[^>]*class="rp-tag".*?<\/button>/g) ?? [];
    const tags = html.match(/<span class="rp-tile-tags">.*?<\/span>/g) ?? [];

    expect(shelves.length).toBeGreaterThan(5);
    expect(tags.length).toBeGreaterThan(5);
    expect([...shelves, ...tags].flatMap(englishIn)).toEqual([]);
  });

  it("says a word with a gender in one form, never all three", () => {
    for (const locale of LOCALES) {
      const messages = catalogFor(locale)?.client ?? {};

      for (const [part, el] of parts(SHEET, "Μυρτώ")) {
        const html = renderToStaticMarkup(createElement(I18nProvider, { locale, messages, children: el }));

        expect(html, `${locale}, ${part}`).not.toContain(" | ");
      }
    }
  });

  it("keeps a menu's choices as short as a closed menu on a phone can show", () => {
    // Its 238 px hold about 31 Latin letters. English's own two that are longer stood before the other languages did.
    const room: Partial<Record<Locale, number>> = { ja: 14, ko: 18 };

    for (const locale of LOCALES.filter((l) => l !== DEFAULT_LOCALE)) {
      const messages = catalogFor(locale)?.client ?? {};
      const page = parts(SHEET, "Μυρτώ").map(([, el]) => renderToStaticMarkup(createElement(I18nProvider, { locale, messages, children: el }))).join("");
      const choices = [...page.matchAll(/<option[^>]*>(.*?)<\/option>/g)].map((m) => m[1].replace(/&[^;]+;/g, "'"));

      expect(choices.length).toBeGreaterThan(80);
      expect(choices.filter((choice) => choice.length > (room[locale] ?? 31)), locale).toEqual([]);
    }
  });

  it("holds the values it holds in English", () => {
    for (const [part, el] of parts(SHEET, "Μυρτώ")) expect(valuesIn(inMarked(el)), part).toEqual(valuesIn(inEnglish(el)));
  });

  it("names every look, and says in English what it always said", () => {
    for (const gender of GENDERS) {
      const steps = [false, true].flatMap((afterDark) => stepsFor(gender, afterDark).flatMap((step) => optionsFor(step, gender, afterDark)));
      const details = detailsFor(gender, true).flatMap((d) => d.options);

      for (const option of [...steps, ...details, ...AFTER_DARK_OUTFITS, ...AFTER_DARK_OUTFITS_MAN]) {
        expect(englishIn(optionIn(marked, option, gender)), option.id).toEqual([]);
        expect(optionIn(english, option, gender)).toBe(optionLabel(option, gender));
      }
    }
  });

  it("shows the look in the reader's words and saves the line a portrait is drawn from in English", () => {
    const line = looksAppearance(SHEET.looks);

    expect(looksInWords(SHEET.looks, { t: english, locale: DEFAULT_LOCALE })).toBe(line);
    expect(englishIn(looksInWords(SHEET.looks, { t: marked, locale: LOCALE }))).toEqual([]);
  });

  it("knows every palette an image or a curated look can be read as", () => {
    const read = [null, 0, 40, 70, 100, 140, 170, 190, 220, 260, 285, 310, 350].flatMap((hue) =>
      [0.2, 0.5, 0.8].flatMap((lightness) => [0.1, 0.3, 0.6].map((saturation) => traitsFromPalette({ hue, lightness, saturation, variety: 1 }).descriptor)),
    );

    for (const line of [...read, ...LOOK_GALLERY.map((look) => look.appearance)]) {
      expect(paletteIn(english, line)).toBe(line);
      expect(englishIn(paletteIn(marked, line) ?? line), line).toEqual([]);
    }

    expect(paletteIn(marked, "round glasses")).toBeNull();
  });

  it("names the box and the reason when a line doesn't pass", () => {
    const draft = { name: "", bio: "", traits: [], want: "a naked swim", dealbreaker: "", appearance: "", voice: "", week: "", hiding: [], extras: {} };
    const [issue] = sheetIssues(draft, marked);

    expect(issue.label).toBe("⟦What they want from a date⟧");
    expect(issue.message).toMatch(/^⟦.*“naked”.*⟧$/);
    expect(sheetIssues(draft)[0].label).toBe("What they want");
  });
});

describe("ideas for a sheet in the reader's language", () => {
  it("fit the box they're put in, in every language", () => {
    const boxes: [string, readonly string[], number][] = [
      ["a hot take", HOT_TAKE_IDEAS, HOT_TAKE_CHARS],
      ["what they're hiding", HIDING_IDEAS, HIDING_CHARS],
      ["their last relationship", BAGGAGE_IDEAS, BAGGAGE_MAX],
      ["what wins them over", WINS_THEM_OVER_IDEAS, WINS_THEM_OVER_MAX],
      ["a fact's label", FACT_IDEAS, FACT_LABEL_MAX],
      ["a line", Object.values(LINE_SUGGESTIONS).flat(), SAMPLE_LINE_MAX],
      ["a tell", Object.values(TELL_SUGGESTIONS).flat(), TELL_MAX],
      ["never says", NEVER_SAY_SUGGESTIONS, NEVER_SAY_MAX],
      ["how they talk", VOICE_IDEAS.map((idea) => idea.voice), VOICE_MAX],
      ["a prompt's answer", Object.values(PROMPT_IDEAS).flat(), 200],
      ...TEXT_DETAIL_KEYS.map((key): [string, readonly string[], number] => [key, SUGGESTIONS[key] ?? [], TEXT_DETAILS[key].max]),
    ];

    for (const locale of LOCALES) {
      const t = tFor(locale);

      for (const [box, ideas, max] of boxes) for (const idea of ideas) expect(t(idea).length, `${locale}, ${box}: ${t(idea)}`).toBeLessThanOrEqual(max);
    }
  });

  it("leave out a job whose English words something reads: what a portrait wears, a gift that suits them", () => {
    const offered = ideasIn((idea) => (marked(idea) === idea ? idea : `${idea}!`), "occupation").map((idea) => idea.replace(/!$/, ""));
    const all = SUGGESTIONS.occupation ?? [];
    const read = all.filter((job) => hasWorkOutfit(job) || GIFTS.some((gift) => gift.likes?.test(job)));

    expect(offered.length).toBeGreaterThan(0);
    expect(read.length).toBeGreaterThan(0);

    for (const locale of LOCALES.filter((l) => l !== DEFAULT_LOCALE)) for (const job of read) expect(tFor(locale)(job), `${locale}: ${job}`).toBe(job);
  });

  it("show an interest or a voice translated and leave one somebody typed alone", () => {
    expect(hobbyIn(marked, "Baking")).toBe("⟦Baking⟧");
    expect(hobbyIn(marked, "Σκάκι")).toBe("Σκάκι");

    for (const { voice } of VOICE_IDEAS) expect(voiceIn(marked, voice)).toBe(`⟦${voice}⟧`);

    expect(voiceIn(marked, "Μιλάει σιγά")).toBe("Μιλάει σιγά");
  });
});

describe("the samples in the reader's language", () => {
  const draftOf = (sample: Sample) => ({ ...sample, week: "", hiding: [] });

  it("are in it whole, with what the show compares saved in English and shown translated", () => {
    const shown = new Map<string, (text: string) => string | null>([
      ["name", () => ""],
      ["hobbies", (text) => hobbyIn(marked, text)],
      ["appearance", (text) => paletteIn(marked, text)],
    ]);

    for (const sample of samplesIn(marked)) {
      const texts = placedTexts(draftOf(sample)).map(({ field, text }) => shown.get(field)?.(text) ?? text);

      expect(texts.flatMap(englishIn), sample.name).toEqual([]);
    }
  });

  it("fit their boxes, say a trait in one form and pass the sheet's own check, in every language", () => {
    const max = new Map([
      ["name", NAME_MAX],
      ["bio", BIO_MAX],
      ["traits", TRAIT_MAX],
      ["want", WANT_MAX],
      ["dealbreaker", DEALBREAKER_MAX],
      ["voice", VOICE_MAX],
      ["appearance", APPEARANCE_MAX],
    ]);

    for (const locale of LOCALES) {
      const t = tFor(locale);

      for (const sample of samplesIn(t)) {
        const draft = draftOf(sample);

        expect(sheetIssues(draft, t), `${locale}, ${sample.name}`).toEqual([]);
        expect(ExtrasInput.safeParse(sample.extras).success, `${locale}, ${sample.name}`).toBe(true);

        for (const { field, text } of placedTexts(draft)) {
          expect(text, locale).not.toContain(" | ");
          expect(text.length, `${locale}, ${field}: ${text}`).toBeLessThanOrEqual(max.get(field) ?? Infinity);
        }
      }
    }
  });
});

describe("the dating profile a first character is given", () => {
  const TYPED = { traits: ["στεγνή", "υπομονετική", "περίεργη"], want: "Κάποιον που μένει" };
  const answersOf = (extras: CharacterExtras) => (extras.prompts ?? []).map((p) => p.answer);

  it("has no English of ours in it, for one trait or three, or for a word the language shares with English", () => {
    for (const traits of [TYPED.traits, TYPED.traits.slice(1), TYPED.traits.slice(2), ["loyal", "warm", "wild"]]) {
      const filled = fillProfile({}, { ...TYPED, traits }, { t: marked, locale: LOCALE });
      const interests = (filled.hobbies ?? []).map((hobby) => hobbyIn(marked, hobby));

      expect(answersOf(filled)).toHaveLength(2);
      expect(interests).toHaveLength(2);
      expect([...answersOf(filled), ...interests].flatMap(englishIn), traits.join()).toEqual([]);
    }
  });

  it("fits an answer's box in every language, and only the want is cut short, never the sentence around it", () => {
    for (const { t, locale } of everyLanguage()) {
      const answers = (letters: number, words: number) =>
        answersOf(fillProfile({}, { traits: ["α", "β", "γ"].map((x) => x.repeat(letters)), want: "ω".repeat(words) }, { t, locale }));

      for (const answer of answers(TRAIT_MAX, WANT_MAX)) expect(answer.length, `${locale}: ${answer}`).toBeLessThanOrEqual(PROMPT_ANSWER_MAX);

      expect(answers(TRAIT_MAX, WANT_MAX).map((answer) => answer.replace(/ω+…?/, "ω").replace(/([αβγ])\1+/g, "$1")), locale).toEqual(answers(1, 1));
    }
  });

  it("is known for the show's guess in whichever language it was made, until its owner changes a word", () => {
    for (const words of everyLanguage()) {
      const extras = normaliseExtras(fillProfile({}, TYPED, words));
      const theirs = { ...extras, hobbies: ["Σκάκι"], prompts: extras.prompts?.map((p) => ({ ...p, answer: `${p.answer}!` })) };

      for (const field of ["dating_me_is_like", "hobbies"] as const) {
        expect(fieldState({ ...TYPED, extras }, field, everyLanguage()), `${words.locale}, ${field}`).toBe("auto");
        expect(fieldState({ ...TYPED, extras: theirs }, field, everyLanguage()), `${words.locale}, ${field}`).toBe("filled");
      }
    }
  });

  it("keeps a German noun's capital and drops the one a phone's keyboard gives every box", () => {
    const words = { t: tFor("de"), locale: "de" as const };
    const mix = (...traits: string[]) => answersOf(fillProfile({}, { ...TYPED, traits }, words))[0];

    expect(mix("stur", "Träumer", "loyal")).toContain("Träumer");
    expect(mix("Trocken", "Geduldig", "ADHS")).toMatch(/trocken.*geduldig.*ADHS/);
  });
});

describe("what the server says to the builder", () => {
  const asked = (headers: Record<string, string> = {}) => askedT(new Request("https://botchelor.com/api/characters", { headers }));

  it("is in the language the page asks in, and English for a call that names none (an agent's)", () => {
    expect(asked()).toBe(english);
    expect(asked({ "accept-language": "de" })).toBe(english);
    expect(asked({ [LOCALE_HEADER]: "xx" })).toBe(english);
    expect(asked({ [LOCALE_HEADER]: "de" })).toBe(tFor("de"));
    expect(asked({ [LOCALE_HEADER]: "en" })).toBe(english);
  });

  it("gives the tips on standing out in the reader's words, and in English to the letter", () => {
    const thin = { bio: "I love to travel.", traits: ["funny", "kind"], want: "Someone kind", dealbreaker: "Liars" };
    const twin = [{ id: "a", name: "Μυρτώ", kind: "concept" as const, why: marked("{name} reads a lot like this one.", { name: "Μυρτώ" }) }];
    const tips = (sheet: typeof thin, similar: typeof twin | []) => scoreSheet(sheet, findCliches(sheet, marked), similar, marked).tips;

    expect(tips(thin, []).flatMap(englishIn)).toEqual([]);
    expect(tips(thin, twin).flatMap(englishIn)).toEqual([]);
    expect(findCliches(thin).map((c) => c.tip)).toEqual([
      "Swap the stock phrase for one specific thing: a job, a habit, a story they'd actually tell.",
      "A specific want comes up on the date: what would they actually be hoping to see someone do?",
      "Make the dealbreaker theirs: an odd, specific thing the audience would never guess.",
      "“funny” is how half the cast describes itself. Try a trait only they would have: “collects bad puns”, “allergic to small talk”.",
    ]);
    // An agent has no builder steps: its tips name the fields instead.
    expect(originalityForAgents(scoreSheet({}, [], [])).tips.join(" ")).toContain("extras.lines");
  });

  it("says which step a refused inner life is on, where the field's own name would be English", async () => {
    const soul = normaliseSoul({ values: "a naked swim" });

    await expect(assertSafeSoul(soul)).rejects.toMatchObject({ body: { field: "soul.values", message: "Keep it free of sexual content." } });
    await expect(assertSafeSoul(soul, marked)).rejects.toMatchObject({ body: { message: "⟦⟦Inner life⟧: ⟦Keep it free of sexual content.⟧⟧" } });
  });
});
