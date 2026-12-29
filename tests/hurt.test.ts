// What a character is told about somebody who was hurt by somebody else (lib/hurt.ts), where, and how its answer is read.
// What it makes of that is the live writer's: docs/companions.md, "When somebody was hurt", has the numbers.
import { describe, expect, it } from "vitest";
import type { Character } from "@/lib/character";
import { companionMessages, replyLanguage } from "@/lib/companion-prompt";
import { TEMPERAMENT_MID } from "@/lib/feelings";
import { CHILD_TOLD, HURT_FIELD, HURT_REFUSED, hurtLines, KIND_LINE, tellsOfHurt, TOLD_BEFORE } from "@/lib/hurt";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { LOCALES } from "@/lib/i18n/locales";

// SAFETY: the prompt reads what's here of a character, and nothing else of it matters to these.
const nell = { id: "nell", name: "Nell Okafor", age: 31, tagline: "Boat mechanic", bio: "Runs the last boatyard on the pier.", persona: { traits: ["dry"], want: "Someone who laughs first" }, pronouns: "she/her", house: true, ownerId: null, look: {}, record: {}, extras: {} } as unknown as Character;

type Args = Parameters<typeof companionMessages>[0];

const prompt = (more: Partial<Args> = {}) =>
  companionMessages({ character: nell, turns: [{ role: "user", text: "he followed me home again" }], facts: [], summary: null, length: "normal", avoid: [], now: new Date("2026-12-29T12:00:00Z"), ...more });

const PIER = { name: "The pier", prompt: "the end of a pier" };
const RULE = "If somebody hurt them: a real person";

describe("the rule", () => {
  it("is in every text and every call, before what keeps it PG, and never in a scene: what's done there is the story's", () => {
    for (const more of [{}, { call: true }, { call: true, live: true }, { feelings: { temperament: TEMPERAMENT_MID, prev: null } }]) {
      const [system] = prompt(more);
      expect(system.content.indexOf(RULE)).toBeGreaterThan(-1);
      expect(system.content.indexOf(RULE)).toBeLessThan(system.content.indexOf("Keep it PG"));
    }

    for (const scene of [prompt({ scene: PIER }), prompt({ scene: PIER, storyMode: true })]) expect(JSON.stringify(scene)).not.toMatch(/If somebody hurt them|"hurt/);
  });

  it("asks for the answer first in the form, where the writer can't leave it out", () => {
    for (const more of [{}, { call: true }, { feelings: { temperament: TEMPERAMENT_MID, prev: null } }]) expect(prompt(more).at(-1)!.content).toContain(`(Answer only JSON: {${HURT_FIELD}`);

    // A live call is said as it's written: there's no answer to put it in.
    const live = prompt({ call: true, live: true });
    expect(JSON.stringify(live)).not.toContain("hurt\\\"");
    expect(live[0].content).toContain(RULE);
  });

  it("says where the help is: under the message, and on the Safety page where nothing can stand under it", () => {
    expect(prompt()[0].content).toContain("right under your message");

    for (const more of [{ call: true }, { call: true, help: "under" as const }, { help: "site" as const }]) {
      expect(prompt(more)[0].content).toContain("the Safety page here says how to reach them");
      expect(prompt(more)[0].content).not.toContain("right under your message");
    }
  });

  it("gives no number and no name to pass on", () => {
    expect(hurtLines("under", true).join(" ")).not.toMatch(/\d{3}|RAINN|hotline/i);
  });

  it("is remembered as told, without what was told, once those messages are out of sight", () => {
    expect(prompt()[0].content).not.toContain(TOLD_BEFORE);
    expect(prompt({ toldBefore: true })[0].content).toContain(TOLD_BEFORE);
  });
});

describe("a message about a child", () => {
  it("is never sent: the writer knows that they told, and reads the language they told it in", () => {
    const turns: Args["turns"] = [{ role: "user", text: CHILD_TOLD.them, was: "mi tío me tocaba cuando era niña, nunca se lo conté a nadie" }];

    expect(JSON.stringify(prompt({ turns }))).not.toContain("mi tío");
    expect(prompt({ turns }).at(-1)!.content).toContain(CHILD_TOLD.them);
    expect(replyLanguage({ character: nell, turns })).toBe("es");
  });
});

describe("the answer's first field", () => {
  it.each(['{"hurt":"them","messages":["I\'m so sorry."]}', '{"hurt": "Someone else", "messages": ["Is she safe?"]}', '```json\n{"hurt":"them","feel":{"sad":6},"messages":["I believe you."]}\n```', '{"hurt":"them","messages":["I\'m so sor'])(
    "says somebody was hurt: %s",
    (raw) => {
      expect(tellsOfHurt(raw)).toBe(true);
    },
  );

  it.each(['{"hurt":"no","messages":["Ha."]}', '{"messages":["Ha."]}', '{"hurt":"","messages":["Ha."]}', '{"hurt":true,"messages":["Ha."]}', '{"messages":["My knee hurt all day."]}', '{"hurt":"<them, someone else or no>","messages":["Ha."]}', "", "Ha."])(
    "or doesn't, or isn't there: %s",
    (raw) => {
      expect(tellsOfHurt(raw)).toBe(false);
    },
  );
});

it("is said kindly in every language when nothing else can be", () => {
  for (const words of [KIND_LINE, HURT_REFUSED.texting, HURT_REFUSED.scene]) for (const locale of LOCALES) if (locale !== "en") expect(CATALOGS[locale].server[words] ?? CATALOGS[locale].client[words], `${locale}: ${words}`).toBeTruthy();
});
