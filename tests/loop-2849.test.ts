import { describe, expect, it } from "vitest";
import { CROWD, lineProblem, placeElsewhere, replyMessages, scriptedRecap, scriptedText, scriptedTurn, speak, type CrowdAgent } from "../scripts/loop/crowd.mjs";

// #2849 (the 2026-12-09-0833 run): a house-run bot texted "Hey boss" (a scripted opener, in a voice told to call people
// boss), and Odile, on a haunted house tour, talked about "the sign outside the cafe". The crowd's scripted lines carried
// fixed places and a form of address, and its model only heard the place in passing. Now its date prompt says where
// tonight is as a fact, a line set at another kind of place is retried, and the scripted lines suit any set.

const HAUNTED = "A haunted house tour";
const chars = CROWD.flatMap((a) => a.characters);
const odile = chars.find((c) => c.sheet.name.startsWith("Odile"))!;
const visitor = "Isadora Ferreira";

describe("#2849: a date line set at another kind of place", () => {
  it("placeElsewhere names it, and lets the dealt place and stories about elsewhere through", () => {
    expect(placeElsewhere("I've already judged the sign outside the cafe.", HAUNTED)).toBe("cafe");
    expect(placeElsewhere("I love this café!", HAUNTED)).toBe("café");
    expect(placeElsewhere("Our little bar has the best stools.", HAUNTED)).toBe("bar");
    expect(placeElsewhere("I love this café!", "A corner café that closes in an hour")).toBeNull();
    expect(placeElsewhere("This restaurant is trying very hard.", "A too-fancy tasting menu")).toBeNull();
    expect(placeElsewhere("I once rewired a whole cinema front at three in the morning.", HAUNTED)).toBeNull();
    expect(placeElsewhere("I've already judged the sign outside the cafe.", null)).toBeNull();
    expect(lineProblem("Look at the sign outside the cafe, it's crooked.", { where: HAUNTED })).toBe("set somewhere else");
  });

  it("the date prompt says where tonight is, as the fact to keep", () => {
    const me = { ...odile, id: "c1" };
    const system = replyMessages({ kind: "turn", me, partner: { name: visitor }, history: [], extra: { where: HAUNTED } })[0].content;
    expect(system).toContain(`Tonight's date is at ${HAUNTED}. That's where you both are`);
    const opener = replyMessages({ kind: "turn", me, partner: { name: visitor }, history: [], extra: { where: HAUNTED } })[1].content;
    expect(opener).toContain(`at ${HAUNTED}`);
  });

  it("through speak: the line set elsewhere is refused, the retry says where they are and doesn't quote it", async () => {
    const replies = ["Did you see the sign outside the cafe? The second R flickers.", "Did you hear that floorboard? Someone's ghost needs oiling."];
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
      me: { id: "c1", name: odile.sheet.name, entry: odile },
      partner: { name: visitor, profile: [], pronouns: "she/her" },
      history: [{ name: visitor, text: "This place is creepier than I expected." }],
      extra: { where: HAUNTED },
      send: async (line: string) => (sent.push(line), { ok: true, result: line }),
      fallback: () => "Canned line.",
    });
    expect(out).toBe("Did you hear that floorboard? Someone's ghost needs oiling.");
    const system = asked[1][0].content;
    expect(system).toContain(`Your last try was refused (set somewhere else: tonight's date is at ${HAUNTED}`);
    expect(system).not.toMatch(/cafe|second R/i);
  });
});

describe("#2849: the scripted lines suit any set, and call nobody boss", () => {
  const endings = ["second_date", "friends", "disaster", "open"];
  it("no scripted date line, recap or text names a place the date isn't at, or says boss", () => {
    for (const c of chars) {
      for (const ending of endings) {
        for (let turn = 0; turn < 12; turn++) {
          for (let attempt = 0; attempt < 3; attempt++) {
            const step = { episode_id: `ep-${c.sheet.name}-${ending}`, turn, of: 12, act_index: Math.min(2, Math.floor(turn / 4)), ending, last_lines: [] };
            const line = scriptedTurn(step, c, { them: visitor, attempt }).dialogue;
            expect(placeElsewhere(line, HAUNTED), line).toBeNull();
            expect(line).not.toMatch(/\bboss\b/i);
          }
        }
      }
      for (const line of [...c.lines, ...c.texts]) {
        expect(line).not.toMatch(/\bboss\b|\b(?:table|window seat|round the corner|sign outside|on the house)\b/i);
      }
      expect(c.sheet.voice).not.toMatch(/\bboss\b/i);
      const first = scriptedText(c, { them: visitor });
      expect(first).not.toMatch(/\bboss\b/i);
    }
    for (const ending of endings) {
      const recap = scriptedRecap({ episode_id: "ep1", ending }, { a: "Odile Brannock", b: visitor, venue: null });
      expect(JSON.stringify(recap)).not.toMatch(/\b(?:waiter|next table|pavement|dessert menu|corner table|window|at the door|sit down)\b/i);
    }
  });
});
