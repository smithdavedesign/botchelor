import { createElement, type ComponentProps, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/** What a state starts as in place of what the page gives it: a part that's closed starts open, a call starts further on. */
const starts = vi.hoisted(() => ({ as: new Map<unknown, unknown>(), live: false }));

vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();

  return { ...react, useState: (first: unknown) => react.useState(starts.as.has(first) ? starts.as.get(first) : first) };
});
// A pop-up is drawn where it stands: there's no document to put it in.
vi.mock("react-dom", async (original) => ({ ...(await original<typeof import("react-dom")>()), createPortal: (children: ReactNode) => children }));
vi.stubGlobal("document", { body: {} });
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({}), usePathname: () => "/companion/t1" }));
vi.mock("@/app/companion/[id]/live-audio", async (original) => ({ ...(await original<typeof import("@/app/companion/[id]/live-audio")>()), liveSupported: () => starts.live }));

import CallNotice from "@/app/companion/[id]/CallNotice";
import CompanionCall from "@/app/companion/[id]/CompanionCall";
import CompanionChat from "@/app/companion/[id]/CompanionChat";
import { bondView } from "@/lib/bond";
import type { CompanionAllowance } from "@/lib/companion-plan";
import { PRACTICE_LANGS } from "@/lib/companion-practice";
import { sceneLine, type CompanionExtraState, type CompanionMessageView, type CompanionThreadView } from "@/lib/companion-shared";
import { CRISIS_RESOURCES } from "@/lib/crisis";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { drawnTexts, inBrackets, outsideBrackets } from "./brackets";

/**
 * Nothing on the chat page is in English for somebody reading in another language (2026-12-29: refusals, places, the
 * call's notices, prices and the crisis lines still were, though the scanner had every page of it at zero).
 *
 * Every kind of message, wall, menu and call the page has is drawn in a language that puts each text in brackets
 * (./brackets.ts). What people and characters wrote is a number here, so a word outside a bracket is one of ours.
 */
type Chat = ComponentProps<typeof CompanionChat>;

const NAMES = ["Zed", "Yan"];
/** The languages to practise, each in its own words on purpose. */
const OWN_WORDS = [...NAMES, ...Object.values(PRACTICE_LANGS)];

function message(id: string, role: CompanionMessageView["role"], text: string, more: Partial<CompanionMessageView> = {}): CompanionMessageView {
  return { id, role, text, at: "2026-12-29T10:00:00Z", reported: false, scene: null, action: null, marker: null, roleplay: null, voice: null, ...more };
}

const NOTICE = message("m0", "system", "The notice, written by the page.");
const TEXTING: CompanionThreadView = {
  id: "t1",
  character: { id: "c1", name: "Zed", portrait: null, hue: 200, house: true, yours: true, pronouns: "they/them" },
  messages: [
    NOTICE,
    message("m1", "character", "1", { photo: { src: "/a.webp", href: "/episodes/e1", partner: "Yan" }, about: { href: "/episodes/e1", partner: "Yan", episode: "e1" } }),
    message("m2", "character", "2", { link: { href: "/watch", label: "See tonight's show" } }),
    message("m3", "character", "3", { locked: { episode: "e9" } }),
    message("m4", "user", "4", { painful: true }),
    message("m5", "character", "5", { painful: true }),
    message("m6", "user", "6", { call: true }),
    message("m7", "character", "7", { call: true, reported: true, voice: "/v" }),
    message("m8", "character", "8", {
      offers: { episode_id: "e1", partner_id: "p1", partner: "Yan", kinds: ["overnight", "second_date", "someone_new", "advice"] },
      question: { field: "occupation", label: "Their job", placeholder: "Lighthouse keeper", max: 80 },
    }),
  ],
  reply_length: "normal",
  practice: { lang: "fr", level: "some", from: "es" },
  texts: true,
  follow_ups: { on: true, quiet_from: 22, quiet_to: 8, time_zone: "Europe/Madrid" },
  text_me: { state: "ask", evening: "tomorrow", reaches: ["email", "telegram", "discord", "push"], can_email: true, own_email: null, sent_to: null, extra_given: false },
  scene: null,
  roleplay: null,
  paused: false,
  facts: 3,
  bond: bondView(100, 0, { days: 1, lines: 2, scenes: 3, stories: 1, calls: 2, pictures: 1, facts: 4, voices: 2, showDays: 1 }, true),
  pictures: { can: true, pictures: { m8: "p8" }, drawing: ["m7"], beside: "m8", newest: true },
  next_time: { episode_id: "e1", partner_id: "p1", partner: "Yan", note: "9" },
};
const SCENE: CompanionThreadView = {
  ...TEXTING,
  scene: "rooftop_bar",
  messages: [
    message("s0", "system", sceneLine("rooftop_bar"), { marker: "scene", scene: "rooftop_bar" }),
    message("s1", "system", sceneLine(null), { marker: "texting" }),
    message("s2", "character", "11", { scene: "rooftop_bar", action: "12" }),
    message("s3", "user", "13", { scene: "rooftop_bar" }),
    message("s4", "character", "14", { scene: "rooftop_bar", form: "story" }),
  ],
  roleplay: { id: "custom", title: "15", icon: "🎲", premise: "16", you_play: "17", they_play: "18" },
  story: { goal: "19", beats: 4, done: 4, complete: true, due: false },
  draws: { count: 3, showing: 2 },
  narrated_taste: { left: 1, per_day: 3 },
};

const FREE: CompanionAllowance = { unlimited: false, admin: false, plan: "none", plan_ends: null, per_day: 15, left: 12, resets_at: "2026-12-30T00:00:00Z", price: "$9", on_sale: true, manage: null };
const PLAN: CompanionAllowance = { ...FREE, unlimited: true, left: null, plan: "active", plan_ends: "2027-01-29T00:00:00Z", manage: "/billing" };
const GUEST: CompanionAllowance = { ...FREE, guest: true, left: 3, way_back: { open: true, more: 5, sent_to: null } };

/** Nothing bought: the button says what a bundle costs. `with`: what's different about this one. */
const extra = (more: Partial<CompanionExtraState> = {}): CompanionExtraState => ({ free: false, included_left: null, credits: 0, tokens: 1, bundle: 5, tokens_left: 3, ...more });
const EXTRAS: Chat["initialExtras"] = { voice: extra(), picture: extra({ tokens: 2 }), minute: extra() };
const OUT_OF_DATES: Chat["initialExtras"] = { voice: extra({ tokens_left: 0 }), picture: extra({ tokens_left: 0 }), minute: extra({ tokens_left: 0 }) };

const PAGES: Record<string, Partial<Chat>> = {
  "a chat with every kind of message": {},
  "everything the site can switch on": {
    liveCalls: true,
    liveFace: "plan",
    callVoice: true,
    messageDelete: true,
    ideas: true,
    quoteOffer: true,
    telegram: true,
    followUps: true,
    pushKey: "k",
    discord: { back: "linked" },
    lockedDoors: { e9: { state: "way_in", href: "/after-dark", invite_only: false, asked: false } },
  },
  "a locked picture while After Dark is invite only": { lockedDoors: { e9: { state: "way_in", href: "/after-dark", invite_only: true, asked: false } }, discord: { back: "refused" } },
  "a locked picture they may open": { lockedDoors: { e9: { state: "open", href: "/after-dark" } }, discord: { back: "failed" } },
  "no replies left": { initialAllowance: { ...FREE, left: 0 } },
  "no replies left, and no plan on sale": { initialAllowance: { ...FREE, left: 0, on_sale: false } },
  "extras only the plan pays for": { initialExtras: OUT_OF_DATES },
  "extras with some left": { initialExtras: { voice: extra({ credits: 1 }), picture: extra({ included_left: 4, included: 60 }), minute: extra({ free: true }) } },
  "the plan": { initialAllowance: PLAN },
  "a plan that ends": { initialAllowance: { ...PLAN, plan: "cancelled" } },
  "a text they asked for": { initial: { ...TEXTING, text_me: { state: "set", evening: "this", reaches: ["email"], can_email: true, own_email: "a•••@x", sent_to: null, extra_given: false } } },
  "a guest": { signedIn: false, initialExtras: null, google: "/google", initialAllowance: GUEST },
  "a guest at the wall": { signedIn: false, initialExtras: null, google: "/google", initialAllowance: { ...GUEST, left: 0 } },
  "a guest whose link was sent": { signedIn: false, initialExtras: null, initialAllowance: { ...GUEST, left: 0, way_back: { open: true, more: 0, sent_to: "a•••@x" } } },
  "the help lines": { initial: { ...TEXTING, paused: true }, initialCrisis: CRISIS_RESOURCES },
  "closed for somebody under 18": { initial: { ...TEXTING, paused: true, adults_only: UNDER_18_MESSAGE } },
  "a character they just brought": { initial: { ...TEXTING, messages: [NOTICE], hello: "due", brought: "back" } },
  "a scene": { initial: SCENE },
  "a scene on the plan": { initial: { ...SCENE, narrated_taste: undefined, story: { goal: "19", beats: 4, done: 1, complete: false, due: false } }, initialAllowance: PLAN },
};
const chat = (page: Partial<Chat>) =>
  createElement(CompanionChat, { initial: TEXTING, initialCrisis: null, initialAllowance: FREE, initialExtras: EXTRAS, signedIn: true, about: { job: "20", hook: "21", week: "22" }, locale: "es", ...page });

describe("the chat page in another language", () => {
  it.each(Object.entries(PAGES))("%s: nothing in English, as it opens and with every part of it open", (_, page) => {
    starts.as = new Map();
    expect(outsideBrackets(inBrackets(chat(page)), OWN_WORDS)).toEqual([]);
    starts.as = new Map([[false, true]]);
    expect(outsideBrackets(inBrackets(chat(page)), OWN_WORDS)).toEqual([]);
  });

  it.each(["ready", "connecting", "listening", "thinking", "speaking", "paused"])("a call that is %s: nothing in English, live or taking turns", (phase) => {
    for (const live of [true, false]) {
      starts.live = live;

      for (const open of [false, true]) {
        starts.as = new Map<unknown, unknown>([["ready", phase], [false, open]]);
        const call = createElement(CompanionCall, {
          character: TEXTING.character,
          left: 3,
          voicePrice: "",
          onSay: vi.fn(),
          onVoice: vi.fn(),
          onStart: vi.fn(),
          onEnd: vi.fn(),
          live: live ? { url: "/live", minutes: extra(), face: open ? "plan" : "yours" } : null,
        });
        expect(outsideBrackets(inBrackets(call), OWN_WORDS)).toEqual([]);
      }
    }
  });

  it("the call's notice: nothing in English", () => {
    for (const mode of ["live", "classic"] as const) expect(outsideBrackets(inBrackets(createElement(CallNotice, { mode })), OWN_WORDS)).toEqual([]);
  });

  it("the check itself: a word nobody translated is found, and the cases draw most of what the page can say", () => {
    expect(outsideBrackets(inBrackets(createElement("p", { title: "Yes, delete" }, "Zed ", createElement("b", null, "is typing"))), OWN_WORDS)).toEqual(["Yes, delete", "is typing"]);
    expect(drawnTexts().size).toBeGreaterThan(200);
  });

  it("everything drawn above is in the half of the catalog the browser is sent, so it isn't English once the page runs", () => {
    expect([...drawnTexts()].filter((text) => !(text in CATALOGS.es.client))).toEqual([]);
  });
});
