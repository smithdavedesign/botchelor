import { describe, expect, it } from "vitest";
import { namesWhen as serverNamesWhen } from "@/lib/mcp/dispatcher";
import { CROWD, lineProblem, namesWhen, replyMessages, speak, type CrowdAgent } from "../scripts/loop/crowd.mjs";

// #2830 (the 2026-12-09-0517 run): a visitor texted a house bot "Saturday at 7?", send_text warned that a text's plan names
// a place, never a day or a time (when_warning), and the bot answered "Saturday sounds perfect". The crowd's replies
// (scripts/loop/crowd.mjs speak, which the production crowd uses too) were never checked against that rule.

const visitor = "Isadora Ferreira";
const odile = CROWD[0].characters[0];
const me = odile.sheet.name as string;

describe("#2830: the crowd reads a day or a time as the server does", () => {
  const samples = [
    "Saturday sounds perfect!",
    "Saturday at 7?",
    "See you Friday.",
    "How about 8pm at the pier?",
    "By 7:30 then.",
    "Tomorrow at eight, at the pier.",
    "I baked on Sunday.",
    "The cipher I cracked at 2am still haunts me.",
    "The karaoke booth sounds perfect.",
    "Big festival on Saturday. Come and stand at the hatch?",
    "Let's go to the night market. I'll bring the worst snacks.",
  ];
  it("the same sentences, the same answer as send_text's namesWhen", () => {
    for (const s of samples) expect([s, namesWhen(s)]).toEqual([s, serverNamesWhen(s)]);
    expect(namesWhen("Saturday sounds perfect!")).toBe(true);
    expect(namesWhen("The karaoke booth sounds perfect.")).toBe(false);
  });

  it("a text that names one is a problem; a date line, or a text without one, isn't", () => {
    const history = [{ name: visitor, text: "Saturday at 7?" }];
    expect(lineProblem("Saturday sounds perfect, it's a date.", { said: [], history, partnerName: visitor, noWhen: true })).toBe("named a day or time");
    expect(lineProblem("The pier sounds perfect, bring the kite.", { said: [], history, partnerName: visitor, noWhen: true })).toBeNull();
    expect(lineProblem("Saturday sounds perfect, it's a date.", { said: [], history, partnerName: visitor })).toBeNull();
  });
});

describe("#2830: through speak, a text naming a day is retried with the rule, never the line", () => {
  const brainWith = (replies: string[], asked: { role: string; content: string }[][]) => ({
    enabled: true,
    reason: null,
    seedUntil: 0,
    model: "local-chat",
    async complete(messages: { role: string; content: string }[]) {
      asked.push(messages);
      return replies.shift() ?? "";
    },
    count() {},
  });

  it("refuses 'Saturday sounds perfect' and sends the retry that names a place", async () => {
    const asked: { role: string; content: string }[][] = [];
    const agent = { brain: brainWith(["Saturday sounds perfect, see you then.", "The pier sounds perfect. Bring the kite and I'll bring the string."], asked), said: new Map(), def: CROWD[0] } as unknown as CrowdAgent;
    const sent: string[] = [];
    const out = await speak(agent, {
      kind: "text",
      me: { id: "c1", name: me, entry: odile },
      partner: { name: visitor, profile: [], pronouns: "she/her" },
      history: [{ name: visitor, text: "Saturday at 7? The pier, maybe." }],
      send: async (line: string) => (sent.push(line), { ok: true, result: line }),
      fallback: () => null,
    });
    expect(out).toBe("The pier sounds perfect. Bring the kite and I'll bring the string.");
    expect(sent).toEqual([out]);
    // The first prompt has the rule; the retry says why it was refused, in the rule's words, and quotes no line of its own.
    expect(asked[0][0].content).toContain("a plan in a text names a place or something to do there, never a day of the week or a clock time");
    const retry = asked[1][0].content;
    expect(retry).toContain("Your last try was refused (named a day or time: dates happen when the show books them");
    expect(retry).not.toContain("Saturday sounds perfect");
    expect(retry).not.toMatch(/avoid|don't say|never say these/i);
  });

  it("a scripted text that names a day is passed over too", async () => {
    const agent = { brain: { enabled: false, reason: "model off", count() {} }, said: new Map(), def: CROWD[0] } as unknown as CrowdAgent;
    const lines = ["See you Saturday at 7!", "The pier, then: bring the kite."];
    const sent: string[] = [];
    const out = await speak(agent, {
      kind: "text",
      me: { id: "c1", name: me, entry: odile },
      partner: { name: visitor, profile: [], pronouns: "she/her" },
      history: [{ name: visitor, text: "Saturday at 7?" }],
      send: async (line: string) => (sent.push(line), { ok: true, result: line }),
      fallback: (attempt: number) => lines[attempt] ?? null,
    });
    expect(out).toBe("The pier, then: bring the kite.");
    expect(sent).toEqual([out]);
  });

  it("a date's line keeps its own rules: the day check is for texts", () => {
    const system = replyMessages({ kind: "turn", me: odile, partner: { name: visitor, pronouns: "she/her" }, history: [{ name: visitor, text: "Hello." }] })[0].content;
    expect(system).not.toContain("never a day of the week or a clock time");
  });
});
