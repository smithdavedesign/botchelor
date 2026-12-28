// The short form on /import in use (app/import/BringForm.tsx): what it keeps in the tab, what it sends, and what it puts
// in front of somebody. Its words and its order on the page are tests/import-door.test.ts's.
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import I18nProvider from "@/app/I18nProvider";
import BringForm from "@/app/import/BringForm";
import HandedOver from "@/app/import/Handed";
import { stopWords } from "@/lib/bring-words";
import { LEFT_OFF_MAX } from "@/lib/brought";
import { characterText, type ExportCharacter } from "@/lib/cai-export";
import { CRISIS_RESOURCES } from "@/lib/crisis";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { wordsFile } from "@/lib/i18n/words-file";
import type { Locale } from "@/lib/i18n/locales";
import { english } from "@/lib/i18n/translate";
import { IMPORT_HANDOFF_KEY, WHO_MAX } from "@/lib/import-paths";
import { aBrowser, inUse } from "./in-use";

const WORDS = { name: "Kai", age: "32", who: "Runs a night bakery.", left_off: "He burned the last tray.", call_you: "Sam" };
const ORIEL: ExportCharacter = { name: "Captain Oriel", title: "Keeps the light on", description: "He used to fly.", greeting: "", definition: "Age: 34" };
const SAVED = { character_id: "c1", thread_id: "t1", href: "/companion/t1" };

type Asked = { method: string; headers: Headers; body: { key?: string; pronouns?: string; from?: string } };

type Refusal = { error: string; message: string; field?: string; reason?: string };

let browser: ReturnType<typeof aBrowser>;
let asked: Asked[];

/** What the server says to the button; null for an answer that never comes. */
let answer: { status: number; body: unknown } | null;
let stop: Refusal | null;

const posts = () => asked.filter((a) => a.method === "POST");

beforeEach(() => {
  browser = aBrowser();
  asked = [];
  answer = { status: 201, body: SAVED };
  stop = null;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    asked.push({ method, headers: new Headers(init.headers), body: JSON.parse(String(init.body ?? "{}")) });

    if (method === "GET") return Response.json({ stop });

    if (!answer) throw new TypeError("Failed to fetch");

    return Response.json(answer.body, { status: answer.status });
  });
});

afterEach(() => vi.unstubAllGlobals());

/** The page as it opens in this tab: a second time is a reload. */
function open({ from = null, locale = "en" }: { from?: string | null; locale?: Locale } = {}) {
  const page = inUse(createElement(I18nProvider, { locale, words: wordsFile(locale)?.path ?? null, children: createElement(HandedOver, { children: createElement(BringForm, { from }) }) }));

  return {
    ...page,
    type(words: Partial<typeof WORDS>) {
      for (const [name, value] of Object.entries(words)) {
        page.fire(page.named(name), "onFocusCapture");
        page.named(name).value = value;
        page.fire(page.named(name), "onChange");
      }
    },
    tick: () => page.tick(page.named("adult")),
    pick: (pronouns: string) => page.tick(page.find((el) => el.value === pronouns)!),
    picked: () => page.find((el) => el.props.name === "pronouns" && el.checked)?.value,
    press: () => page.fire(page.find((el) => el.tag === "form")!, "onSubmit"),
    words: () => Object.fromEntries(Object.keys(WORDS).map((name) => [name, page.named(name).value])),
  };
}

/** What the export reader leaves in the tab for this page. */
const fromExport = (character: Partial<ExportCharacter> = {}, leftOff = "You said the storm was over.") =>
  browser.tab.set(IMPORT_HANDOFF_KEY, JSON.stringify({ text: characterText({ ...ORIEL, ...character }), history: "", leftOff }));

describe("what it keeps in the tab", () => {
  it("keeps an export's words as soon as they're in the boxes, for a reload or a trip to make an account", async () => {
    fromExport();
    const page = open();
    await page.until(() => expect(page.named("name").value).toBe("Captain Oriel"));
    const words = page.words();
    expect(words).toMatchObject({ age: "34", who: "Keeps the light on. He used to fly.", left_off: "You said the storm was over." });
    expect(browser.tab.has(IMPORT_HANDOFF_KEY)).toBe(false);

    const again = open();
    expect(again.words()).toEqual(words);
    // Still from the export: the page says so, and it's counted so.
    expect(again.text()).toContain("From your export.");
    again.tick();
    again.press();
    await again.until(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body.from).toBe("file");
  });

  it("fills in nothing from an exported character who's under 18, and says who above the first box", async () => {
    const theirs = { title: "", description: "", definition: "" };
    const young: Partial<ExportCharacter>[] = [{ definition: "Age: 17" }, { description: "Oriel is 17 years old and fearless." }, { name: "Oriel (17)" }, { ...theirs, name: "Oriel (17)" }, { name: "Oriel [17]" }, { name: "Oriel (17 años)" }];

    for (const character of young) {
      fromExport(character);
      const page = open();
      await page.until(() => expect(page.text(), JSON.stringify(character)).toMatch(/^.*Oriel.*, from your export, reads as somebody under 18\..*Their name/));
      expect(Object.values(page.words()).join("")).toBe("");
      expect(page.text()).not.toContain("From your export.");
      expect(browser.tab.size).toBe(0);
    }

    // Beside somebody they had typed already, it's plain which of the two it's about, and the other stays.
    open().type(WORDS);
    fromExport(young[0]);
    const both = open();
    await both.until(() => expect(both.text()).toMatch(/^Captain Oriel, from your export, reads as somebody under 18\./));
    expect(both.words()).toEqual(WORDS);
  });

  it.each(["Kai (cold CEO) 🖤", "Kai Nakamura", "Kai | cold CEO"])("keeps what they typed when they bring the same character, %s, out of an export, which fills the boxes left blank", async (name) => {
    const page = open();
    page.type({ ...WORDS, age: "", left_off: "" });
    page.pick("they/them");
    fromExport({ name, definition: "Age: 34\nGender: male" });
    const filled = open();
    const both = { ...WORDS, age: "34", left_off: "You said the storm was over." };
    await filled.until(() => expect(filled.words()).toEqual(both));
    expect(filled.picked()).toBe("they/them");
    expect(open().words()).toEqual(both);

    // Another chat with him: the export's own box is the new one's, and one they've written over since is still theirs.
    filled.type({ age: "35" });
    fromExport({ name: "Kai" }, "He asked if I'd stay.");
    const next = open();
    await next.until(() => expect(next.words()).toEqual({ ...both, age: "35", left_off: "He asked if I'd stay." }));

    // A name that only begins like his is somebody else's.
    fromExport({ name: "Kaito", title: "Sells umbrellas.", description: "" });
    const other = open();
    await other.until(() => expect(other.words()).toMatchObject({ name: "Kaito", who: "Sells umbrellas." }));
  });

  it("keeps what they typed before they had written a name, and of somebody else only what they're called", async () => {
    open().type({ who: WORDS.who, call_you: WORDS.call_you });
    fromExport();
    const page = open();
    await page.until(() => expect(page.words()).toEqual({ name: "Captain Oriel", age: "34", who: WORDS.who, left_off: "You said the storm was over.", call_you: "Sam" }));

    fromExport({ name: "Marisol", title: "Paints boats.", description: "" });
    const other = open();
    await other.until(() => expect(other.words()).toEqual({ name: "Marisol", age: "34", who: "Paints boats.", left_off: "You said the storm was over.", call_you: "Sam" }));
  });

  it("sends the same words with the same id: after a lost answer, a reload and another tick, they're one character", async () => {
    answer = null;
    const page = open();
    page.type(WORDS);
    page.tick();
    page.press();
    await page.until(() => expect(page.text()).toContain("nothing gets made twice"));

    const again = open();
    expect(again.words()).toEqual(WORDS);
    again.tick();
    again.press();
    await again.until(() => expect(posts()).toHaveLength(2));
    expect(posts()[1].body.key).toBe(posts()[0].body.key);

    await again.until(() => expect(again.text()).toContain("nothing gets made twice"));
    again.type({ age: "33" });
    answer = { status: 201, body: SAVED };
    again.press();
    await again.until(() => expect(browser.wentTo).toEqual(["/companion/t1"]));
    expect(posts()[2].body.key).not.toBe(posts()[0].body.key);
    expect(browser.tab.size).toBe(0);
  });
});

it("says nothing of an export has been sent for as long as that's so", async () => {
  const unsent = "Nothing has been sent yet.";
  // Known before they've sent anything: that a guest can't bring another.
  stop = { error: "characters", message: "That's as many as you can bring." };
  fromExport();
  const page = open();
  await page.until(() => expect(page.text()).toContain(unsent));
  page.tick();
  page.fire(page.named("name"), "onFocusCapture");
  await page.until(() => expect(page.text()).toContain("That's as many as you can bring."));
  expect(page.text()).toContain(unsent);

  answer = { status: 422, body: { error: "refused", field: "who", reason: "pg", message: "Keep it PG." } };
  page.press();
  expect(page.text()).toContain("Opening your chat…");
  expect(page.text()).not.toContain(unsent);
  await page.until(() => expect(page.text()).toContain("Keep it PG."));
  expect(page.text()).not.toContain(unsent);

  const again = open();
  expect(again.words().name).toBe("Captain Oriel");
  expect(again.text()).not.toContain(unsent);

  // Another one out of the export: of these words, nothing has.
  fromExport({ name: "Marisol" });
  const next = open();
  await next.until(() => expect(next.named("name").value).toBe("Marisol"));
  expect(next.text()).toContain(unsent);

  // The same one again, whose words went once.
  next.press();
  await next.until(() => expect(next.text()).toContain("Keep it PG."));
  fromExport({ name: "Marisol" }, "She asked for the key.");
  const same = open();
  await same.until(() => expect(same.named("left_off").value).toBe("She asked for the key."));
  expect(same.text()).not.toContain(unsent);
});

it("sends their pronouns once they're picked, or as an export's card gives them, and nothing about them otherwise", async () => {
  answer = null;
  const page = open();
  page.type(WORDS);
  page.tick();
  page.press();
  await page.until(() => expect(page.text()).toContain("nothing gets made twice"));
  expect(posts()[0].body).not.toHaveProperty("pronouns");

  page.pick("she/her");
  page.pick("they/them");
  page.press();
  await page.until(() => expect(posts()).toHaveLength(2));
  expect(posts()[1].body.pronouns).toBe("they/them");
  expect(posts()[1].body.key).not.toBe(posts()[0].body.key);
  expect(open().picked()).toBe("they/them");

  for (const [definition, pronouns] of [["Age: 34\nGender: male", "he/him"], ["Age: 34", undefined]] as const) {
    fromExport({ definition });
    const filled = open();
    await filled.until(() => expect(filled.text()).toContain("From your export."));
    expect(filled.picked()).toBe(pronouns);
  }
});

it("lets go of their pronouns when they're pressed again, by the space bar too, and an export's own as well", async () => {
  answer = null;
  const page = open();
  page.type(WORDS);
  page.pick("they/them");
  page.pick("they/them");
  expect(page.picked()).toBeUndefined();
  expect(open().picked()).toBeUndefined();

  page.pick("they/them");
  expect(page.picked()).toBe("they/them");
  const space = (repeat = false) => page.fire(page.find((el) => el.value === "they/them")!, "onKeyDown", { key: " ", repeat });
  expect(space()).toBe(false);
  // Held down, the browser would pick it again as the bar comes up.
  expect(space(true)).toBe(false);
  expect(page.picked()).toBeUndefined();
  // One that isn't picked is the browser's to pick.
  expect(space()).toBe(true);

  fromExport({ definition: "Age: 34\nGender: male" });
  const filled = open();
  await filled.until(() => expect(filled.picked()).toBe("he/him"));
  filled.pick("he/him");
  filled.tick();
  filled.press();
  await filled.until(() => expect(posts()).toHaveLength(1));
  expect(posts()[0].body).not.toHaveProperty("pronouns");
});

it("asks and is answered in the page's own language, and says it itself where the server gives no words", async () => {
  answer = { status: 500, body: {} };
  const page = open({ locale: "de" });
  page.type(WORDS);
  page.tick();
  page.press();
  await page.until(() => expect(page.text()).toContain(CATALOGS.de.client["That didn't go through. Check your connection, then press the button again: nothing gets made twice."]));
  expect(asked.map((a) => [a.method, a.headers.get("x-bz-locale")])).toEqual([["GET", "de"], ["POST", "de"]]);
});

it("says how much is in a long box near its end, and for an export's words at once: a longer paste is cut there", async () => {
  const page = open();
  page.type({ who: "a".repeat(WHO_MAX - 61), left_off: "b".repeat(LEFT_OFF_MAX) });
  expect(page.text()).not.toContain(`/${WHO_MAX}`);
  expect(page.text()).toContain(`${LEFT_OFF_MAX}/${LEFT_OFF_MAX}`);
  page.type({ who: "a".repeat(WHO_MAX - 60) });
  expect(page.text()).toContain(`${WHO_MAX - 60}/${WHO_MAX}`);

  browser.tab.clear();
  fromExport({ description: "He keeps a lamp lit for whoever is late" + ", and one for whoever is later".repeat(12) });
  const full = open();
  await full.until(() => expect(full.named("name").value).toBe("Captain Oriel"));
  expect(full.text()).toContain(`${full.named("who").value.length}/${WHO_MAX}`);
});

it("tells somebody who can't bring another only what's true of every limit: whose it was, and until when, isn't known", () => {
  expect(stopWords(english, "limited")).toBe("We can't take another character right now. Try again later: what you wrote stays on this page.");
  // Three of the cast fill a guest's places too.
  expect(stopWords(english, "characters")).toMatch(/^That's as many characters as you can talk with without an account\./);
});

describe("when their words may be somebody's in a crisis", () => {
  const send = async (status: number, body: Refusal) => {
    answer = { status, body: { ...body, crisis_resources: CRISIS_RESOURCES } };
    const page = open();
    page.type(WORDS);
    page.tick();
    page.press();
    await page.until(() => expect(page.text()).toContain(body.message));

    return page;
  };

  it("takes them to the help before a refused box, and to the box once they close it", async () => {
    const page = await send(422, { error: "refused", field: "left_off", reason: "personal", message: "Leave out phone numbers." });
    expect(page.focused()?.text).toContain("988");

    page.fire(page.find((el) => el.tag === "button" && el.text === "Close")!, "onClick");
    expect(page.text()).not.toContain("988");
    expect(page.focused()?.props.name).toBe("left_off");
  });

  it("leaves them at the top of the form when they close it and no box was refused", async () => {
    const page = await send(429, { error: "limited", message: "Try again later." });
    expect(page.focused()?.text).toContain("988");

    page.fire(page.find((el) => el.tag === "button" && el.text === "Close")!, "onClick");
    expect(page.focused()?.tag).toBe("form");
    // What a screen reader calls it: the page's own heading (tests/import-door.test.ts).
    expect(page.focused()?.props["aria-labelledby"]).toBe("bring-title");
  });

  it("keeps the help above the notice when the page closes for somebody under 18: what comes after it is hidden", async () => {
    const page = await send(403, { error: "adults_only", message: "This is for adults." });
    expect(page.text()).toMatch(/988.*This is for adults\./);
    expect(page.focused()?.text).toContain("988");
    expect(page.find((el) => el.tag === "form")).toBeNull();
    expect(browser.tab.size).toBe(0);

    page.fire(page.find((el) => el.tag === "button" && el.text === "Close")!, "onClick");
    expect(page.focused()?.text).toBe("This is for adults.");
  });
});

it("puts the notice in front of somebody under 18 when it closes: the form they were at the end of is gone", async () => {
  answer = { status: 403, body: { error: "adults_only", message: "This is for adults." } };
  const page = open();
  page.type(WORDS);
  page.tick();
  page.press();
  await page.until(() => expect(page.text()).toBe("This is for adults."));
  expect(page.focused()?.text).toBe("This is for adults.");
});

it("closes at the first touch for somebody who has said they're under 18, and keeps nothing of an export", async () => {
  stop = { error: "adults_only", message: "This is for adults." };
  fromExport();
  const page = open();
  await page.until(() => expect(browser.tab.has("bz_bring")).toBe(true));
  page.fire(page.named("name"), "onFocusCapture");
  await page.until(() => expect(page.text()).toBe("This is for adults."));
  expect(browser.tab.size).toBe(0);
});
