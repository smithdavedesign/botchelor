// The town's chat when a message tells a character that somebody was hurt and can't go in as it's written
// (lib/hurt.ts): the refusal's words come with who to call or text, as on the chat's own page, and not as a bare line.
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import I18nProvider from "@/app/I18nProvider";
import TownChat from "@/app/town/TownChat";
import type { CrisisResources } from "@/lib/crisis";
import { lookFor } from "@/lib/town-looks";
import type { TownFigure } from "@/lib/town-now";
import { aBrowser, inUse } from "./in-use";

afterEach(() => void vi.unstubAllGlobals());

const HELP: CrisisResources = {
  message: "You don't have to carry this by yourself. These people listen, free and in confidence:",
  lines: [{ region: "United States", how: "Call 800-656-4673 (RAINN)", href: "tel:8006564673" }],
  protocol: "/safety",
};

const FIGURE: TownFigure = {
  id: "cast-1",
  kind: "cast",
  name: "Juniper Vale",
  short: "Juniper",
  portrait: null,
  figure: null,
  hue: 20,
  look: lookFor({ id: "cast-1", hue: 20 }),
  place: "pier",
  x: 0.4,
  doing: "watching the boats",
  bubble: null,
  marker: null,
  talk: true,
  inside: false,
  apart_from: null,
  greets: false,
  href: "/characters/cast-1",
};

const VIEW = { id: "t1", messages: [], paused: false, adults_only: null, closed: false };

/** What the companion routes answer with, as far as the town's chat reads it. */
type Answered = { thread_id?: string; view?: typeof VIEW; allowance?: { left: number }; error?: string; message?: string; hurt_resources?: CrisisResources };

const answer = (status: number, body: Answered) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The chat, opened on a thread, with the thread's route answering each message from `replies` in turn. */
function chat(replies: Response[]) {
  aBrowser();

  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (url === "/api/companion") return answer(200, { thread_id: "t1" });

    if (url === "/api/companion/t1" && init.method !== "POST") return answer(200, { view: VIEW, allowance: { left: 3 } });

    if (url === "/api/companion/t1") return replies.shift() ?? answer(500, {});

    return answer(204, {});
  });

  const page = inUse(
    createElement(I18nProvider, {
      locale: "en",
      words: null,
      children: createElement(TownChat, { figure: FIGURE, place: "pier", phase: "evening", slug: "pier-street", walkingAs: null, fromStory: false, help: HELP, helpAgain: HELP, onFirstReply: () => {} }),
    }),
  );

  const say = (words: string) => {
    const box = page.find((el) => el.tag === "input")!;
    box.value = words;
    page.fire(box, "onChange");
    page.fire(page.find((el) => el.tag === "form")!, "onSubmit");
  };

  return { ...page, say, box: () => page.find((el) => el.tag === "input") };
}

describe("the town's chat, told that somebody was hurt", () => {
  it("shows who can help under the refusal's own words, and goes on when it's closed", async () => {
    const REFUSED = "I can't take that in as it's written. Say it in your own words and I'm here.";
    const page = chat([answer(422, { error: "refused", message: REFUSED, hurt_resources: HELP }), answer(422, { error: "refused", message: "Not that one." })]);
    await page.until(() => expect(page.box()).not.toBeNull());

    page.say("something that happened to me");
    await page.until(() => expect(page.text()).toContain(REFUSED));
    // The card, with the line to call, and not the bare red note under the box.
    expect(page.text()).toContain(HELP.message);
    expect(page.text()).toContain("United States");
    expect(page.find((el) => el.props.className === "error small")).toBeNull();
    // Nothing is paused by it: the box is still there to say it another way.
    expect(page.box()).not.toBeNull();

    // Closed by hand, it's gone, and the box is still there.
    page.fire(page.find((el) => el.tag === "button" && el.text === "Close")!, "onClick");
    await page.until(() => expect(page.text()).not.toContain(HELP.message));
    expect(page.box()).not.toBeNull();

    // An ordinary refusal is the plain line it always was.
    page.say("another thing");
    await page.until(() => expect(page.text()).toContain("Not that one."));
    expect(page.find((el) => el.props.className === "error small")?.text).toBe("Not that one.");
    expect(page.text()).not.toContain(HELP.message);
  });

  it("takes the card away when the next message goes", async () => {
    const page = chat([answer(422, { error: "refused", message: "Not as written.", hurt_resources: HELP }), answer(200, { view: { ...VIEW, messages: [] }, allowance: { left: 2 } })]);
    await page.until(() => expect(page.box()).not.toBeNull());
    page.say("first");
    await page.until(() => expect(page.text()).toContain(HELP.message));
    page.say("second");
    await page.until(() => expect(page.text()).not.toContain(HELP.message));
  });
});
