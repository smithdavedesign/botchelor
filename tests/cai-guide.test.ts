// "How to save your Character.AI characters and chats" (app/guides/save-character-ai, lib/cai-guide.ts, 2026-11-23): four
// steps in Character.AI's own words, each quote exact and beside its source on Character.AI's own sites, a sale box that
// hides itself, the FAQ and its structured data word for word, one loud button, and CAI_GUIDE=0 taking it all away.
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ notFound: 0 }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    nav.notFound++;
    throw new Error("NEXT_NOT_FOUND");
  },
}));
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AlternativePage from "@/app/alternatives/AlternativePage";
import CaiGuide from "@/app/guides/save-character-ai/CaiGuide";
import GuidePage, { generateMetadata } from "@/app/guides/save-character-ai/page";
import ImportPage from "@/app/import/page";
import { alternativeBySlug } from "@/lib/alternatives";
import { llmsText } from "@/lib/agents";
import { CAI_GUIDE_PATH, CAI_HOSTS, CAI_QUOTES, CAI_SOURCES, caiGuideFaq, caiGuideOn } from "@/lib/cai-guide";
import { CAI_SOURCE, IMPORT_CAI_PATH } from "@/lib/import-character";
import { LANDING_CHANGES } from "@/lib/landing-changes";
import { landingPaths, staticSitemap } from "@/lib/seo";

afterEach(() => {
  vi.unstubAllEnvs();
  nav.notFound = 0;
});

const unescape = (html: string) =>
  html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"); // &amp; last, so "&amp;lt;" stays "&lt;"
const render = (now: Date, history = true) => unescape(renderToStaticMarkup(createElement(CaiGuide, { now, history })));
/** What a reader sees: the markup without the structured data, tags or runs of space. */
const visible = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ");
const jsonLd = (html: string) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]) as Record<string, unknown>[];

const BEFORE = new Date("2026-12-27T12:00:00Z");
const AFTER = new Date("2027-01-08T12:00:00Z");

/** Character.AI's words as they were read on 2026-11-23 (the sale's, on 2026-12-27), copied from its pages: the module's quotes must be these. */
const FACTS: Record<keyof typeof CAI_QUOTES, string> = {
  exportTime: "exports can take 3-4 weeks to process",
  exportLink: "The link will be valid for 7 days from the time the email is sent",
  privacyRequest: "To request access to and/or a copy of certain information we hold about you (including in a portable and/or machine-readable format)",
  fieldsVisible: "Tagline and Description are visible to users; the Character Definition is optionally visible.",
  definitionSpecs: "Specs: 0–32,000 characters",
  chatsPrivate: "Creators can never see the conversations that you have with their Characters.",
  accountsKept: "most users will be able to access their accounts, characters and chat histories without interruption.",
  closing: "the Company anticipates closing the transactions on or about December 31, 2026.",
  licensedGone: "Characters that fall under the new licensed professional policy will not be supported on the platform.",
  licensed: "Characters presenting as licensed professionals, such as a physician, psychiatrist, attorney or CPA, are the focus.",
  chatsNeedYes: "the Buyer shall make a user’s chat content available for use on the platform only after that user affirmatively elects to preserve it.",
  chatsDeleted: "Any chat content of a user who declines to preserve it, or who has not made an election within thirty-six (36) months after the Closing Date, shall be permanently deleted.",
};

/** The words of the sale box that aren't quotes. */
const SALE_BOX = "What happens to your old chats";

describe("the guide", () => {
  it("renders the four steps, in order", () => {
    const html = render(BEFORE);
    const steps = /<ol class="import-how-list cai-guide-steps">([\s\S]*?)<\/ol>/.exec(html)![1];
    const heads = [...steps.matchAll(/<li><strong>(.*?)<\/strong>/g)].map((m) => m[1]);
    expect(heads).toEqual([
      "Request your data export today.",
      "Copy each character you made.",
      "Save the chats you care about.",
      "Bring them somewhere.",
    ]);
    const text = visible(html);
    expect(text).toContain("Profile → Profile Settings → Account → Manage Account & Data → Export Data");
    expect(text).toContain("Profile → Settings icon → Legal & Privacy → Export Data");
    expect(text).toContain("doesn't say what the export holds");
    expect(text).toContain("Select the text and copy it into a document.");
  });

  it("quotes Character.AI exactly, every quote on the page", () => {
    expect(CAI_QUOTES).toEqual(FACTS);
    const text = visible(render(BEFORE));
    for (const words of Object.values(FACTS)) expect(text, words).toContain(`“${words}”`);
  });

  it("links out only to Character.AI's own sites and its court case's, never followed", () => {
    const html = render(BEFORE);
    const external = [...html.matchAll(/<a [^>]*href="(https?:[^"]+)"[^>]*>/g)];
    expect(external.length).toBeGreaterThanOrEqual(Object.keys(CAI_SOURCES).length);
    for (const [tag, href] of external) {
      expect(CAI_HOSTS, href).toContain(new URL(href).host);
      expect(tag, href).toContain('rel="nofollow noopener"');
    }
    for (const href of Object.values(CAI_SOURCES)) expect(html).toContain(`href="${href}"`);
    // No email address in the markup outside the structured data: Cloudflare's email obfuscation rewrites one and the
    // page fails to hydrate (React #418, docs/company.md); it did on the first deploy.
    expect(html.replace(/<script[\s\S]*?<\/script>/g, "")).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    // No pictures of Character.AI: the set behind the hero is the page's only image, and it's ours.
    expect([...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]).every((src) => src.startsWith("/"))).toBe(true);
  });

  it("shows the sale box on 2026-12-27, dated apart from the steps, and hides it from 2027-01-08; the steps stay", () => {
    const before = render(BEFORE);
    expect(before).toContain(SALE_BOX);
    expect(visible(before)).toContain("This is from the court's order and Character.AI's own pages, read on December 27, 2026.");
    expect(visible(before)).toContain("Checked against Character.AI's own pages on November 23, 2026.");
    // What the order says of old chats comes first, and never that everybody keeps everything.
    expect(before.indexOf(FACTS.chatsNeedYes)).toBeLessThan(before.indexOf(FACTS.accountsKept));
    expect(visible(before)).toContain("say yes when you're asked");
    const after = render(AFTER);
    expect(after).not.toContain(SALE_BOX);
    for (const words of [FACTS.accountsKept, FACTS.closing, FACTS.licensedGone, FACTS.chatsNeedYes, FACTS.chatsDeleted, CAI_SOURCES.approval, CAI_SOURCES.closing, CAI_SOURCES.buyer, CAI_SOURCES.order]) {
      expect(before, words).toContain(words);
      expect(after, words).not.toContain(words);
    }
    expect(after).toContain("Request your data export today.");
    expect(visible(after)).toContain(FACTS.exportTime);
  });

  it("gives the FAQ's structured data word for word as the page shows it", () => {
    for (const history of [true, false]) {
      const html = render(BEFORE, history);
      const faq = jsonLd(html).find((d) => d["@type"] === "FAQPage") as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
      const shown = [...html.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map((m) => ({ q: m[1], a: m[2] }));
      expect(shown).toEqual(caiGuideFaq(history));
      expect(faq.mainEntity.map((e) => ({ q: e.name, a: e.acceptedAnswer.text }))).toEqual(shown);
      expect(shown.map((s) => s.q)).toEqual([
        "How do I export my Character.AI data?",
        "How long does a Character.AI export take?",
        "Can I copy a character's definition?",
        "Can I move my Character.AI character to another app?",
      ]);
      // Nothing in the FAQ is dated: it stays after the sale box goes.
      expect(faq.mainEntity.map((e) => e.acceptedAnswer.text).join(" ")).not.toMatch(/auction|December|wound/);
    }
  });

  it("sends whoever has the file to the reader that opens it, and still says Character.AI doesn't say what it holds", () => {
    const html = render(AFTER);
    expect(html).toContain('<a href="/tools/character-ai-export">Open your export in your browser</a>');
    expect(visible(html)).toContain("Nothing is uploaded.");
    expect(visible(html)).toContain("Character.AI doesn't say what the export holds");
  });

  it("speaks of the second box only while /import has it", () => {
    expect(visible(render(BEFORE, true))).toContain("paste a chat in the second box so they remember it");
    const without = visible(render(BEFORE, false));
    expect(without).not.toContain("second box");
    expect(without).not.toMatch(/history/i);
  });

  it("has one loud button, and it brings a character over through the Character.AI door", () => {
    const html = render(BEFORE);
    const buttons = [...html.matchAll(/<a [^>]*class="button"[^>]*>(.*?)<\/a>/g)];
    expect(buttons).toHaveLength(1);
    expect(buttons[0][0]).toContain(`href="${IMPORT_CAI_PATH}"`);
    expect(buttons[0][0]).toContain('data-track="alternative-import"');
    expect(buttons[0][0]).toContain('data-track-src="guide"');
    expect(buttons[0][1]).toBe("Bring a character over");
    expect(html).toMatch(/<p class="kicker">Character\.AI<\/p>/);
    expect(html).toContain("<h1>Save your Character.AI characters and chats</h1>");
  });

  it("never says what it mustn't, before or after the box goes", () => {
    for (const now of [BEFORE, AFTER]) {
      for (const history of [true, false]) {
        const html = render(now, history);
        for (const banned of ["shutting down", "shut down", "better than", "official", "best", "™", "®"]) {
          expect(html.toLowerCase(), banned).not.toContain(banned);
        }
      }
    }
    expect(visible(render(BEFORE))).toContain("Character.AI is a trademark of its owner. Botchelor isn't affiliated with or endorsed by Character.AI.");
  });

  it("has its own title, description and canonical address", async () => {
    const meta = await generateMetadata();
    expect(meta.title).toBe("How to save your Character.AI characters and chats · Botchelor");
    expect((meta.title as string).length).toBeLessThanOrEqual(65);
    expect(meta.description).toMatch(/3–4 weeks/);
    expect((meta.description as string).length).toBeLessThanOrEqual(155);
    expect(meta.alternates?.canonical).toBe(CAI_GUIDE_PATH);
  });
});

describe("CAI_GUIDE", () => {
  const alt = alternativeBySlug("character-ai")!;
  // The /alternatives note shows until its own `until` day; render it while it's up.
  const altPage = () => unescape(renderToStaticMarkup(createElement(AlternativePage, { alt, now: new Date("2026-11-24T12:00:00Z") })));
  const importCai = async () => unescape(renderToStaticMarkup(await ImportPage({ searchParams: Promise.resolve({ from: CAI_SOURCE }) })));
  const importPlain = async () => unescape(renderToStaticMarkup(await ImportPage({ searchParams: Promise.resolve({}) })));

  it("is on by default: the page renders, the two quiet links point to it, and it's in the sitemap and llms.txt", async () => {
    expect(caiGuideOn({})).toBe(true);
    expect(nav.notFound).toBe(0);
    expect(renderToStaticMarkup(await GuidePage())).toContain("Save your Character.AI characters and chats");
    expect(altPage()).toContain(`<a href="${CAI_GUIDE_PATH}">How to save your characters and chats first</a>`);
    const imp = await importCai();
    expect(imp).toContain(`href="${CAI_GUIDE_PATH}"`);
    // Plain /import (no ?from=cai) has one quiet line to it too, under the page; the Character.AI view keeps just its own.
    const plain = await importPlain();
    expect(plain).toContain(`Saving your Character.AI characters first? <a href="${CAI_GUIDE_PATH}">How to save them and your chats</a>.`);
    expect(imp.split(`href="${CAI_GUIDE_PATH}"`)).toHaveLength(2);
    expect([...plain.matchAll(/class="button"/g)].length).toBeLessThanOrEqual(1);
    // Both pages keep their one loud button.
    expect([...imp.matchAll(/class="button"/g)].length).toBeLessThanOrEqual(1);
    expect(landingPaths()).toContain(CAI_GUIDE_PATH);
    const entry = staticSitemap("https://botchelor.com", new Date("2026-11-25T00:00:00Z")).find((e) => e.url === `https://botchelor.com${CAI_GUIDE_PATH}`);
    expect(entry?.lastModified).toBe("2026-11-23");
    expect(staticSitemap("https://botchelor.com", new Date("2026-12-29T00:00:00Z")).find((e) => e.url === entry?.url)?.lastModified).toBe("2026-12-27");
    expect(entry?.priority).toBe(0.8);
    expect(LANDING_CHANGES.some((c) => c.path === CAI_GUIDE_PATH)).toBe(true);
    expect(llmsText("https://botchelor.com")).toContain(CAI_GUIDE_PATH);
  });

  it("=0 makes the page a 404 and takes away both links, the sitemap entry and the llms.txt line", async () => {
    vi.stubEnv("CAI_GUIDE", "0");
    expect(caiGuideOn()).toBe(false);
    await expect(GuidePage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(nav.notFound).toBe(1);
    const alternatives = altPage();
    expect(alternatives).toContain("alt-note");
    expect(alternatives).not.toContain(CAI_GUIDE_PATH);
    expect(await importCai()).not.toContain(CAI_GUIDE_PATH);
    expect(await importPlain()).not.toContain(CAI_GUIDE_PATH);
    expect(landingPaths()).not.toContain(CAI_GUIDE_PATH);
    expect(staticSitemap("https://botchelor.com").some((e) => e.url.endsWith(CAI_GUIDE_PATH))).toBe(false);
    expect(llmsText("https://botchelor.com")).not.toContain(CAI_GUIDE_PATH);
  });
});
