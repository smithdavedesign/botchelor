import { describe, expect, it } from "vitest";
import { CROWD, answersAboutItself, echoesPartner, lineProblem, replyMessages, speak, type CrowdAgent } from "../scripts/loop/crowd.mjs";

// #2584 (the 2026-12-03-2219 run): house-run bots said the partner's plan back as their own ("Saturday at your arch, I
// will have the schematics and a thermos") and, asked to guess the visitor's book, talked about their own. Both lines
// came from the model and passed lineProblem.

const visitor = "Isadora Ferreira";
const plan = "Saturday at my arch? I'll bring the schematics and a thermos.";

describe("#2584: a line that restates the partner's last line is retried", () => {
  it("catches the plan said back, inside a longer line too", () => {
    expect(echoesPartner("Saturday at your arch, I will have the schematics and a thermos.", plan)).not.toBeNull();
    expect(echoesPartner("Oh lovely. Saturday at your arch, I will have the schematics and a thermos, and we can count the bricks.", plan)).not.toBeNull();
    // Five words in a row of theirs with someone's part in it: their plan taken as its own.
    expect(echoesPartner("Sure, I'll bring the schematics and a flask of tea, and a rug for the cold.", plan)).not.toBeNull();
  });

  it("lets an answer through: a yes, a change, a question, a word or two of theirs", () => {
    expect(echoesPartner("Saturday works. Can we make it cocoa instead of coffee?", plan)).toBeNull();
    expect(echoesPartner("I'd rather go Sunday, the market is on Saturday and I promised my aunt.", plan)).toBeNull();
    expect(echoesPartner("I have never been to the lighthouse, but the north cliff sounds windy.", "I love the old lighthouse on the north cliff, have you been?")).toBeNull();
    expect(echoesPartner("Yes.", plan)).toBeNull();
    // A thing they named, asked back about: an answer.
    expect(echoesPartner("A fossil shaped like a teapot? Bring it next time, I want to see it under good light.", "I found a fossil shaped like a teapot on the beach today.")).toBeNull();
  });

  it("lineProblem names it, after the older checks", () => {
    const history = [{ name: visitor, text: plan }];
    expect(lineProblem("Saturday at your arch, I will have the schematics and a thermos.", { said: [], history, partnerName: visitor })).toBe("restated the partner's line");
    expect(lineProblem("Saturday works. Can we make it cocoa instead of coffee?", { said: [], history, partnerName: visitor })).toBeNull();
    // The whole line said back is still "parroted".
    expect(lineProblem(plan, { said: [], history, partnerName: visitor })).toBe("parroted the partner");
  });
});

describe("#2584: a reply about its own thing when asked about the partner's is retried", () => {
  const ask = "I wrote a book last year. Can you guess what my book is about?";
  it("catches 'my book' answered as its own", () => {
    expect(answersAboutItself("My book is about a lighthouse keeper and her cat.", ask)).toBe("book");
    expect(answersAboutItself("Ha, my old book was about tides.", "Can you guess what my new book is about?")).toBe("book");
    expect(lineProblem("My book is about a lighthouse keeper and her cat.", { said: [], history: [{ name: visitor, text: ask }], partnerName: visitor })).toBe("answered about itself");
  });

  it("lets a guess about theirs through, and reads only a question", () => {
    expect(answersAboutItself("Is your book about bears? My guess is bears.", ask)).toBeNull();
    expect(answersAboutItself("A heist on a houseboat, I bet.", ask)).toBeNull();
    expect(answersAboutItself("My book is about tides.", "I finished my book last night.")).toBeNull();
  });
});

describe("#2584: the prompt asks for an answer to the plan, without quoting its own lines", () => {
  const odile = CROWD[0].characters[0];
  const me = odile.sheet.name as string;

  it("has the rules, and none of its own past lines outside the turns", () => {
    const own = "The arch has two hundred bricks and I have counted every one.";
    const msgs = replyMessages({
      kind: "turn",
      me: odile,
      partner: { name: visitor, pronouns: "she/her" },
      history: [
        { name: me, text: own },
        { name: visitor, text: plan },
      ],
      said: [own],
    });
    const system = msgs[0].content;
    expect(system).toContain("If Isadora suggests a plan, respond to it in your own words");
    expect(system).toContain("Never say their plan or their words back to them");
    expect(system).toContain("answer about theirs, not yours");
    expect(system).not.toContain(own);
  });

  it("through speak: the restated plan is refused, the retry goes out, and the refusal quotes neither line", async () => {
    const replies = ["Saturday at your arch, I will have the schematics and a thermos.", "Saturday works. Can we make it cocoa instead of coffee?"];
    const asked: { role: string; content: string }[][] = [];
    const brain = {
      enabled: true,
      reason: null,
      seedUntil: 0,
      model: "local-chat",
      async complete(messages: { role: string; content: string }[]) {
        asked.push(messages);
        return replies.shift() ?? "";
      },
      count() {},
    };
    const agent = { brain, said: new Map(), def: CROWD[0] } as unknown as CrowdAgent;
    const sent: string[] = [];
    const out = await speak(agent, {
      kind: "turn",
      me: { id: "c1", name: me, entry: odile },
      partner: { name: visitor, profile: [], pronouns: "she/her" },
      history: [{ name: visitor, text: plan }],
      send: async (line: string) => (sent.push(line), { ok: true, result: line }),
      fallback: () => "Canned line.",
    });
    expect(out).toBe("Saturday works. Can we make it cocoa instead of coffee?");
    expect(sent).toEqual(["Saturday works. Can we make it cocoa instead of coffee?"]);
    const system = asked[1][0].content;
    expect(system).toContain("Your last try was refused (restated the partner's line");
    expect(system).not.toContain("I will have the schematics");
  });
});
