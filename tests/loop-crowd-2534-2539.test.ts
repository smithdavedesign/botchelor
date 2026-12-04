import { describe, expect, it } from "vitest";
import { CROWD, inventsSharedPast, lastQuestion, replyMessages, speak, switchesLanguage, type CrowdAgent } from "../scripts/loop/crowd.mjs";

// The crowd's house bots on own dates (scripts/loop/crowd.mjs): #2534 (they asked the same thing three turns running,
// ignored direct questions, gave one character's things to the other, and never played the date's format) and #2539
// (a line on the local model switched into Chinese halfway).

/** A brain that answers from a list, counting what it was asked (no model, no server). */
function listBrain(replies: string[]) {
  const asked: { role: string; content: string }[][] = [];
  const counts: Record<string, number> = {};
  const brain = {
    enabled: true,
    reason: null,
    seedUntil: 0,
    model: "local-chat",
    async complete(messages: { role: string; content: string }[]) {
      asked.push(messages);
      return replies.shift() ?? "";
    },
    count(path: string, why?: string) {
      const k = path === "model" ? "model" : `fallback:${why}`;
      counts[k] = (counts[k] ?? 0) + 1;
    },
  };
  return { brain, asked, counts };
}

const odile = { id: "c1", name: "Odile Brannock", entry: CROWD[0].characters[0] };

describe("#2539: a line that switches script on an English date is retried", () => {
  it("catches the line from the run, and lets a date in another script be", () => {
    expect(switchesLanguage("Ready for a天文爱好者，我们把面包带到屋顶吧，看看星星。")).toBe(true);
    expect(switchesLanguage("Ready for a stargazing picnic on the roof?")).toBe(false);
    expect(switchesLanguage("Привет, how was the ferry?")).toBe(true);
    // Accents are Latin: never a switch.
    expect(switchesLanguage("Crème brûlée at the café, señor?")).toBe(false);
    // The partner writes in that script: answering in it isn't a slip.
    expect(switchesLanguage("今夜は星がきれいですね。", { heard: ["星を見に行きませんか？"] })).toBe(false);
    // A date in Japanese is never checked.
    expect(switchesLanguage("今夜は星がきれいですね。", { language: "ja" })).toBe(false);
  });

  it("through speak: the mixed line is refused, the retry goes out, and the reason is counted", async () => {
    // #2616: the retry answers her bread with its own star chart (bringing her bread would be taking her offer).
    const { brain, asked } = listBrain(["Ready for a天文爱好者，我们把面包带到屋顶吧。", "Ready for the roof? You bring the bread, I'll bring the star chart."]);
    const agent = { brain, said: new Map(), def: CROWD[0] } as unknown as CrowdAgent;
    const sent: string[] = [];
    const out = await speak(agent, {
      kind: "turn",
      me: odile,
      partner: { name: "Isadora Ferreira", profile: [], pronouns: "she/her" },
      history: [{ name: "Isadora Ferreira", text: "I brought bread. Where shall we eat it?" }],
      send: async (line: string) => (sent.push(line), { ok: true, result: line }),
      fallback: () => "Canned line.",
    });
    expect(out).toBe("Ready for the roof? You bring the bread, I'll bring the star chart.");
    expect(sent).toEqual(["Ready for the roof? You bring the bread, I'll bring the star chart."]);
    expect(asked[1][0].content).toContain("Your last try was refused (switched language)");
  });
});

describe("#2534: the bot answers their question, keeps whose is whose, and plays the format", () => {
  it("names the partner's last question, and never quotes its own past lines", () => {
    const history = [
      { name: odile.name, text: "Tell me the whole tomato story?" },
      { name: "Ottoline Brack", text: "Later. First: why do you fix neon signs at night?" },
    ];
    const system = replyMessages({ kind: "turn", me: odile.entry, partner: { name: "Ottoline Brack" }, history })[0].content;
    expect(system).toContain('Ottoline just asked you: "First: why do you fix neon signs at night?" Answer that first.');
    expect(system).not.toContain("tomato");
    expect(system).toContain("Keep whose is whose");
    expect(system).toContain("Never give Ottoline anything of yours, and never make up something Ottoline has, does or did.");
    // Their last line asks nothing: no question line.
    const plain = replyMessages({ kind: "turn", me: odile.entry, partner: { name: "Ottoline Brack" }, history: [{ name: "Ottoline Brack", text: "The gull is called Admiral." }] })[0].content;
    expect(plain).not.toContain("just asked you");
    expect(lastQuestion("Fine. And you? What's the worst sign you ever fixed?")).toBe("What's the worst sign you ever fixed?");
    expect(lastQuestion("No questions here.")).toBeNull();
  });

  it("carries a meet-the-parents or ex-returns date's format into the prompt", () => {
    const note = "A protective house regular, Mabel Fenn, has turned up to CHAPERONE this date.";
    const system = replyMessages({ kind: "turn", me: odile.entry, partner: { name: "Ottoline Brack" }, history: [], extra: { format: note } })[0].content;
    expect(system).toContain(`Tonight's format: ${note}`);
    expect(replyMessages({ kind: "turn", me: odile.entry, partner: { name: "Ottoline Brack" }, history: [] })[0].content).not.toContain("Tonight's format");
  });
});

// #2553 (the 2026-12-03-1828 run): a house bot said "just like the first time we met" on a first date, and told its
// date's jukebox story as its own.
describe("#2553: the bot knows which date this is, and whose stories are whose", () => {
  it("says a first date is a first meeting, a later date a later one, and that their stories are theirs", () => {
    const prompt = (dateNumber?: number) =>
      replyMessages({ kind: "turn", me: odile.entry, partner: { name: "Teodor Malm" }, history: [{ name: "Teodor Malm", text: "The jukebox at the ferry bar only plays one song." }], extra: dateNumber ? { dateNumber } : {} })[0].content;
    expect(prompt(1)).toContain("This is your first date with Teodor: you have never met in person before tonight");
    expect(prompt(2)).toContain("This is date number 2 with Teodor: you have met before");
    expect(prompt(2)).not.toContain("first date with");
    expect(prompt()).not.toMatch(/first date with|date number/);
    expect(prompt(1)).toContain("A story Teodor told is Teodor's: never tell it as your own");
  });

  it("retries a first-date line that recalls a shared past, and lets a later date's through", async () => {
    expect(inventsSharedPast("Just like the first time we met, you ordered two coffees.")).toBe(true);
    expect(inventsSharedPast("It's good to see you again.")).toBe(true);
    expect(inventsSharedPast("I'd love to see you again sometime.")).toBe(false);
    expect(inventsSharedPast("The last time I was here, the jukebox broke.")).toBe(false);
    const run = async (dateNumber: number) => {
      const { brain, asked } = listBrain(["Just like the first time we met, you're early.", "You're early, and I like that. Coffee?"]);
      const agent = { brain, said: new Map(), def: CROWD[0] } as unknown as CrowdAgent;
      const out = await speak(agent, {
        kind: "turn",
        me: odile,
        partner: { name: "Teodor Malm", profile: [], pronouns: "he/him" },
        history: [{ name: "Teodor Malm", text: "I got here twenty minutes early." }],
        extra: { dateNumber },
        send: async (line: string) => ({ ok: true, result: line }),
        fallback: () => "Canned line.",
      });
      return { out, asked };
    };
    const first = await run(1);
    expect(first.out).toBe("You're early, and I like that. Coffee?");
    expect(first.asked[1][0].content).toContain("Your last try was refused (a shared past on a first date)");
    expect((await run(3)).out).toBe("Just like the first time we met, you're early.");
  });
});
