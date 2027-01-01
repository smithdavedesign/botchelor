// The policy pages of 2026-10-24 (docs/after-dark-legal-review.md "What David prepares to apply"): the rewritten terms and
// privacy notice, /content-policy, /2257, /cancel and /report, the footer links to them, the 18+ gate letting them through,
// and the complaint and takedown form's API (lib/content-reports.ts, /api/content-reports, /api/admin/content-reports).
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Statement2257Page from "@/app/2257/page";
import { GET as adminList, POST as adminDecide } from "@/app/api/admin/content-reports/route";
import { POST as postReport } from "@/app/api/content-reports/route";
import CancelPage from "@/app/cancel/page";
import ContentPolicyPage from "@/app/content-policy/page";
import LegalPage from "@/app/legal/page";
import { CONTACT_HEADING, PRIVACY_HEADINGS, TERMS_HEADINGS } from "@/app/legal/sections";
import PrivacyPage from "@/app/privacy/page";
import ReportPage from "@/app/report/page";
import TermsPage from "@/app/terms/page";
import { proxy as middleware } from "@/proxy";
import { deleteAccount, exportAccount } from "@/lib/account";
import { MCP_CALLS_KEEP_DAYS } from "@/lib/agent-analytics";
import { CONTENT_REPORT_LIMITS, dueAt, reportRecipients } from "@/lib/content-reports";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { AFTER_DARK_BLOCKED_US_STATES, GOVERNING_STATE, PROCESSORS } from "@/lib/legal-entity";
import { PARTNER_CONSENT_VERSION } from "@/lib/ml-consent";
import { MIN_DATES, MIN_PEOPLE } from "../scripts/data/export-totals.mjs";
import { BASE_URL, startTestDb } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const PW = ["legal", "pages", "pass"].join("-");
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  await t.db.query("delete from content_reports");
  await t.db.query("delete from rate_hits");
  await t.db.query("delete from admins");
  await t.db.query("delete from email_prefs");
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setEmailSenderForTests(null);
});

const render = (page: () => ReactElement) => renderToStaticMarkup(createElement(page));
const strip = (html: string) => html.replace(/&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

describe("the terms", () => {
  it("name the operator, hold 18+, make an agent's operator responsible, and keep the old promises", () => {
    const html = strip(render(TermsPage));
    expect(html).toMatch(/between you and Botchelor LLC, a California limited liability company/);
    expect(html).toMatch(/at least 18/);
    expect(html).toMatch(/Whoever runs an agent is responsible for it/);
    expect(html).toMatch(/refund you in full/);
    expect(html).toMatch(/Points are free/);
    expect(html).toMatch(/no prizes/);
    // The operator is already a company (Botchelor LLC since 19 November): the transfer line no longer imagines one.
    expect(html).toMatch(/We may transfer these terms to a company that takes over Botchelor; you may not transfer them/);
    expect(html).not.toMatch(/one the operator forms/);
  });

  it("list the banned themes, the licence, AI disclosure and no originality promise", () => {
    const html = strip(render(TermsPage));
    for (const theme of [/suggests a minor/, /without consent/, /incest, including step-family/, /bestiality/, /sexual violence or gore/, /teacher and student/, /age-play/]) {
      expect(html).toMatch(theme);
    }
    expect(html).toMatch(/non-exclusive,\s+royalty-free licence/);
    expect(html).toMatch(/No promise of originality/);
    expect(html).toMatch(/fiction written or drawn by AI models/);
    // A creator's own sheet is theirs; the dates are AI's (GPT review, 2026-11-16). Both packs are named with their prices.
    expect(html).toMatch(/sheet may be written by the person who made it/);
    expect(html).toMatch(/\(15 dates\)\s+for (?:<strong>)?\$10/);
  });

  it("explain the subscription: renews monthly, cancel online, access to the end of the period, a yearly reminder", () => {
    const html = strip(render(TermsPage));
    expect(html).toMatch(/isn't on sale yet/);
    expect(html).toMatch(/renews every month until you cancel/);
    expect(html).toContain('href="/cancel"');
    expect(html).toMatch(/keep access until then/);
    expect(html).toMatch(/at least once a year/i);
    expect(html).toMatch(/don't give refunds or credit for part of a period, except where the law requires it/);
    expect(html).toMatch(/before disputing a charge with your bank/);
  });

  it("say where After Dark isn't offered, text-only in the UK, and no VPNs", () => {
    const html = strip(render(TermsPage));
    for (const state of AFTER_DARK_BLOCKED_US_STATES) expect(html).toContain(state);
    expect(html).toMatch(/France, Italy, Germany, Australia and Brazil/);
    expect(html).toMatch(/the United Kingdom and Japan it's text only/);
    expect(html).toContain("France");
    expect(html).toMatch(/Don't use a VPN/);
  });

  it("carry the protections: as is, the liability cap, indemnity, arbitration with an opt-out, and the governing state", () => {
    const html = strip(render(TermsPage));
    expect(html).toMatch(/“as is” and “as available”/);
    expect(html).toMatch(/greater of <strong>\$50<\/strong> or what you\s+paid us in the 12 months/);
    expect(html).toMatch(/Indemnity/);
    expect(html).toMatch(/Consumer Arbitration Rules/);
    expect(html).toMatch(/No class actions/);
    expect(html).toMatch(/within 30 days/);
    expect(html).toMatch(/small-claims court/);
    expect(html).toContain(`laws of the State of ${GOVERNING_STATE}`);
    expect(html).toMatch(/copyright agent/);
    expect(html).toContain('href="/report"');
  });

  it("have an h2 for every entry in the jump list, and no id used twice on /legal", () => {
    const legal = render(LegalPage);
    const ids = [...legal.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const h of [...TERMS_HEADINGS, ...PRIVACY_HEADINGS]) expect(ids).toContain(h.id);
  });
});

describe("the privacy notice", () => {
  it("names who's responsible, the legal bases, every processor, and the rights", () => {
    const html = strip(render(PrivacyPage));
    expect(html).toMatch(/is responsible for your data/);
    for (const basis of [/To provide the service you asked for/, /Your consent/, /Our legitimate interests/, /The law/]) expect(html).toMatch(basis);
    for (const who of ["Gemini", "Anthropic", "OpenRouter", "fal.ai", "Venice", "Replicate", "Hive", "Vercel", "Neon", "DigitalOcean", "Bunny", "Stripe", "Segpay", "Verotel", "Resend", "Google Analytics"]) {
      expect(html).toContain(who);
    }
    expect(html).toMatch(/International transfers/);
    expect(html).toMatch(/get a copy/);
  });

  it("licenses public dates to research partners only on a separate opt-in, and never Companion or After Dark", () => {
    const html = strip(render(PrivacyPage)).replace(/<[^>]+>/g, "");
    expect(html).toContain("A second, separate opt-in on your account page lets us license the same data to research partners");
    expect(html).toMatch(/saying\s+yes to training our own models doesn't count as yes to this/);
    expect(html).toMatch(/Companion conversations, calls, After Dark, private or unlisted dates/);
    expect(html).toMatch(/forbids trying to find out who anyone is/);
    expect(html).toMatch(/the one thing some laws count as a sale: it happens only if you opt in first[\s\S]*Global Privacy Control,\s+we take it as a no to research partners/);
  });

  it("promises the totals builder's two floors: a count adds up at least 20 dates and 5 people's characters", () => {
    const html = strip(render(PrivacyPage)).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    expect(html).toContain("Totals: partners can also get counts of how dates ended: by month, by place, by who made the characters and by the traits on their public sheets.");
    expect(html).toContain("A count is never a date, a line or a name.");
    // scripts/data/export-totals.mjs refuses anything lower (tests/date-totals.test.ts holds it to these numbers).
    expect(html).toContain(`a count is shared only when it adds up at least ${MIN_DATES} dates and the characters of at least ${MIN_PEOPLE} different people`);
    // The wording changed what the partner opt-in means, so its version moved with the notice.
    expect(PARTNER_CONSENT_VERSION).toBe("2026-12-31");
  });

  it("treats turn-ons as sensitive, reads location only for the law, and says it doesn't sell or share", () => {
    const html = strip(render(PrivacyPage));
    expect(html).toMatch(/sex life/);
    expect(html).toMatch(/explicitly opted in/);
    expect(html).toMatch(/never your card number/);
    expect(html).toMatch(/country you're in \(and, for After Dark, the US state\)/);
    expect(html).toMatch(/We don't sell your personal information unless you opt in to research partners, and we don't\s+share it for cross-context behavioural advertising/);
    // The server-side landing line (where a visit came from) is named, and named as identifying nobody.
    expect(strip(html)).toMatch(/notes where you came from[\s\S]*no\s+cookie, id, IP address, device or country/);
    expect(html).toMatch(/under 18/);
    expect(html).toContain("bz_sess");
  });

  it("states the agent call log's real retention", () => {
    expect(strip(render(PrivacyPage))).toContain(`The log of an agent's tool calls: ${MCP_CALLS_KEEP_DAYS} days.`);
  });

  it("opens on the date and the contents: what changed is folded, and ↑ Contents rides along (2026-11-20 mobile audit, A6)", () => {
    const back = '<a class="legal-top" href="#contents"><span aria-hidden="true">↑</span> <span class="legal-top-word">Contents</span></a>';
    for (const [name, Page] of [["privacy", PrivacyPage], ["legal", LegalPage]] as const) {
      const html = render(Page);
      const fold = html.indexOf('<details class="ux-fold legal-changes"><summary>What changed</summary>');
      expect(fold, name).toBeGreaterThan(-1);
      expect(html.indexOf("Changed (1 January)"), name).toBeGreaterThan(fold);
      expect(html.indexOf('id="contents"'), name).toBeGreaterThan(fold);
      expect(html, name).toContain(back);
    }
    expect(render(TermsPage)).toContain(back);
  });

  // The 2026-11-22 audit: /legal ran about 32,000px on a phone and /privacy 19,000px, with nothing short first.
  it("puts a short version above the contents: five lines each, every one said in full below", () => {
    const shortOf = (html: string, id: string) => {
      const at = html.indexOf(`<section class="legal-short" aria-labelledby="${id}">`);
      return { at, items: html.slice(at, html.indexOf("</section>", at)).match(/<li>/g)?.length ?? 0 };
    };
    for (const [name, Page, ids] of [
      ["terms", TermsPage, ["terms-in-short"]],
      ["privacy", PrivacyPage, ["privacy-in-short"]],
      ["legal", LegalPage, ["terms-in-short", "privacy-in-short"]],
    ] as const) {
      const html = render(Page);
      for (const id of ids) {
        const s = shortOf(html, id);
        expect(s.at, `${name} ${id}`).toBeGreaterThan(-1);
        expect(s.at, `${name} ${id}`).toBeLessThan(html.indexOf('id="contents"'));
        expect(s.items, `${name} ${id}`).toBe(5);
      }
    }
    const terms = strip(render(TermsPage)).replace(/<[^>]+>/g, "");
    expect(terms).toContain("Every creator gets 3 free dates a week.");
    expect(terms).toContain("(5 for $4, 15 for $10)");
    expect(terms).toContain("refunded in full if you ask within 14 days");
    expect(terms).toContain("within 30 days of first agreeing to the terms");
    const privacy = strip(render(PrivacyPage)).replace(/<[^>]+>/g, "");
    expect(privacy).toContain("Botchelor LLC is responsible for your data. We don't share it for targeted advertising, there are no ads, and we don't sell it unless you opt in to research partners");
    expect(privacy).toContain("only if you opt in, and even then only dates that aired publicly");
  });

  it("keeps ↑ Contents beside the text in the left margin from 800px, and in the text's flow below that", () => {
    const css = readFileSync("app/ux/agents-footer.css", "utf8");
    expect(css).toMatch(/\.legal-top \{[^}]*position: sticky;[^}]*display: none;[^}]*width: 2\.75rem;[^}]*margin: var\(--space-4\) 0 0 auto;/);
    expect(css).toMatch(/@media \(min-width: 1024px\) \{\s*\.legal-top \{[^}]*translate: calc\(-100% - var\(--space-4\)\) 0;/);
    expect(css).toMatch(/@media \(min-width: 800px\) and \(max-width: 1023px\) \{\s*\.legal-top \{\s*margin-left: 0;\s*translate: calc\(-100% - var\(--space-1\)\) 0;/);
    // Below 800px the floating circle covered the ends of two or three lines: one width rule shows it or the links.
    expect(css).toMatch(/@media \(min-width: 800px\) \{\s*\.legal-top \{\s*display: flex;\s*\}\s*\.legal-back \{\s*display: none;/);
    expect(css).toMatch(/\.legal-back a \{[^}]*min-height: 2\.75rem;/);
    expect(css).not.toMatch(/max-width: 799px\) \{\s*\.legal-top/);
    // /safety's helplines keep the card's edge on a phone: the legal lists' indent leaves them out.
    expect(css).toContain(".legal-page ul:not(.legal-toc ul, .safety-help-lines) {");
  });

  it("ends every section with ↑ Contents, for screens too narrow for the floating one", () => {
    const end = '<p class="legal-back"><a href="#contents"><span aria-hidden="true">↑</span> Contents</a></p>';
    for (const [name, Page, headings] of [
      ["terms", TermsPage, [...TERMS_HEADINGS, CONTACT_HEADING]],
      ["privacy", PrivacyPage, [...PRIVACY_HEADINGS, CONTACT_HEADING]],
      ["legal", LegalPage, [...TERMS_HEADINGS, ...PRIVACY_HEADINGS, CONTACT_HEADING]],
    ] as const) {
      const html = render(Page);
      expect(html.split(end).length - 1, name).toBe(headings.length);
      // Each one closes a section: right before the next section's heading, and after the last, before the policy links.
      headings.slice(1).forEach((h) => expect(html, `${name} ${h.id}`).toContain(`${end}<h2 id="${h.id}">`));
      expect(html, name).toContain(`${end}<nav aria-label="Policies">`);
      expect(html.indexOf(end), name).toBeGreaterThan(html.indexOf(`<h2 id="${headings[0].id}">`));
    }
  });

  it("is dated 1 January 2027, with what changed (and the earlier changes kept under it)", () => {
    expect(render(PrivacyPage)).toMatch(/Last updated 1 January 2027\./);
    // A pack's confirmation to a buyer with no account (lib/pack-email.ts): the address is used once and kept by the
    // email provider only, said in the change line and where purchases are listed.
    expect(strip(render(PrivacyPage))).toMatch(/Changed \(1 January\): when you buy a pack of dates with no account, Stripe tells us the email you gave it and we use it once/);
    expect(strip(render(PrivacyPage))).toMatch(/When you buy a pack with no account, Stripe tells us the email you gave it, and we use it once: to send you a confirmation that says how to keep what you bought\. We don't keep it ourselves; Resend, which sends our email, has its record of the message\./);
    // Totals for research partners (scripts/data/export-totals.mjs): the notice promises the script's two floors.
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(31 December\): research partners can also get totals: counts of how dates ended/);
    expect(strip(render(PrivacyPage))).toMatch(/a yes given before 31 December is off until you turn it on again on your account page/);
    // The time of a crisis pause (lib/companion.ts pauseForCrisis; lib/retention.ts forgetOldPauses), which Oregon's "additional intervention" needs.
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(30 December\): when the self-harm check pauses a conversation with a companion, we keep the time of that pause with the conversation while it's paused and for up to two days after/);
    expect(strip(render(PrivacyPage))).toMatch(/When that check pauses a conversation, we keep the time of the pause with it while it's paused and for up to two days after/);
    // The way back (lib/way-back.ts, lib/text-me.ts): an address without an account, and a yes to a text the next evening.
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(29 December\): you can give an address for a character to text you at, without making an account first/);
    expect(strip(render(PrivacyPage))).toMatch(/you can say yes to that character texting you the next evening, with an account or without one: then we keep that you asked, the time zone your browser gives and the language you read the site in/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(28 December\): you can bring a character here from another app by saying who they are and where you two left off/);
    // Where what they type goes, and what's left of it after a date (lib/bring-check.ts, lib/agent-portraits.ts, lib/account.ts deleteCharacter).
    const brought = strip(render(PrivacyPage)).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    // Its owner opens its page from the chat: it's everybody else who can't.
    expect(brought).toContain("who they are as a private character of yours, whose page nobody else can open and which is on no list until you put them on the show");
    expect(brought).toContain("Who they are becomes a private character of yours: nobody else can open its page, and it's on no list until you put it on the show");
    expect(brought).not.toContain("it has no page");
    // The replies fall back to the show's model (lib/companion.ts companionModel); the first text, the translation and the checks don't.
    expect(brought).toContain("they go to the models that write that companion's replies (the show's own model stands in when those are down), never to another character. What they call you is kept and used like any other fact on that page. If you write in another language, the companions' own models put it into English first");
    expect(brought).not.toContain("never to the show's model");
    expect(brought).toContain("We also keep that the character came from another app, when, and whether that was through our Character.AI page or a data export.");
    // The other box on that page (app/import/ImportForm.tsx): cards and labelled text never leave the browser.
    expect(brought).toContain("If you paste there instead, a card or labelled text is read in your browser; text without labels, a chat, and a card's own scenario, example lines and lorebook are read once by the show's model. We don't keep the paste: what's saved is what's in the builder when you press Create, and the lines you pick.");
    // Deleting one of your characters deletes your conversation with it, whether or not it has been on a date (lib/account.ts deleteCharacter).
    expect(brought).toMatch(/A companion conversation and what the companion remembers: until you delete (a message, )?the conversation, the memory \(a fact at a time, or all of it\), the character if it's one of yours, or your account\./);
    expect(brought).toContain("drawn by one of our picture providers (below), from their look or, when you gave none, from who they are");
    expect(brought).toContain("Venice draws the house cast's portraits, and your character's when you haven't given it one");
    expect(brought).toContain("deleting it deletes your conversation with it and what was kept from it, and its sheet stays with the episode, without your name");
    expect(brought).toContain("never sent to us, except what you then bring here from it");
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(27 December\): when someone says they're under 18 in a companion chat, on a date they step into or in After Dark/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(21 December\): you can let a companion text you to ask how a plan you mentioned went/);
    expect(strip(render(PrivacyPage))).toMatch(/And if you link Discord to a companion/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(11 December\): if you ask for a guest spot on the show/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(9 December\): with the Companion Plan you can let the season's lead quote your texts/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(8 December\): making an account with a handle now asks for your email address/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(1 December\): the After Dark section now shows, in a picture, what a character remembers/);
    // What a character remembers, mapped (app/MemoryMap.tsx), and what crosses between the show and After Dark.
    expect(render(PrivacyPage)).toContain('id="privacy-memory-a"');
    expect(render(PrivacyPage)).toContain("<strong>What your nights leave a character.</strong>");
    expect(strip(render(PrivacyPage))).toMatch(/a night run by the person who made the\s+character becomes its line on the show for everyone/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(30 November\): in the EEA, the UK and Switzerland Google's tags now don't load at all[\s\S]*Before that \(29 November\): the notice now says plainly that we don't sell your data unless you opt in[\s\S]*Before that \(28 November\): the list of who processes data now names Cloudflare Workers AI[\s\S]*Also: a second, separate opt-in on your account page lets us license your publicly aired dates/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(26 November\): a companion finds what you told it by meaning/);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(24 November\): the home page also shows Toolradar's badge, a picture loaded from Toolradar's own site \(toolradar\.com\), as it does LaunchNest's\./);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(23 November\): the privacy notice says what a character can remember about you in an After Dark scene you step into yourself: off until you turn it on with its own consent/);
    // What a character remembers (lib/adult/step-in-memory.ts): opt-in, visible, deleted when it's turned off.
    expect(render(PrivacyPage)).toContain("<strong>What a character remembers about you.</strong>");
    expect(strip(render(PrivacyPage))).toMatch(/In a scene you step into yourself, a character can keep a\s+short list of things you said about yourself/);
    expect(strip(render(PrivacyPage))).toMatch(/turning it off deletes all of it; and it's in After Dark's download/);
    // A character writing first (lib/adult/step-in-notes.ts): opt-in, what's kept to time it, nothing leaves the site.
    expect(strip(render(PrivacyPage))).toMatch(/and deleted when you turn it off; and what we keep if you let a character there write to you first \(your time zone, the quiet hours you pick and how often\), which is off until you turn it on; and that a level is kept between you and a character you've stepped in with \(a number from the time you've spent together, which stays when a scene is deleted and goes with your After Dark data\); nothing else changes\./);
    expect(render(PrivacyPage)).toContain("<strong>When a character writes to you first.</strong>");
    // The level between a person and a character (lib/adult/step-in-bond.ts): a kept number, said plainly.
    expect(render(PrivacyPage)).toContain("<strong>How well a character knows you.</strong>");
    expect(strip(render(PrivacyPage))).toMatch(/We keep that number so it doesn't fall when you delete a scene\. It's in After Dark's download,\s+and deleting your After Dark data deletes it\./);
    expect(strip(render(PrivacyPage))).toMatch(/If you turn this on in After Dark, a character you have a\s+scene running with can leave you a short note in that scene while you're away, and to time it we keep your\s+time zone, the quiet hours you pick and how often you chose; nothing is emailed or sent to your phone, and\s+turning it off stops it at once\./);
    expect(strip(render(PrivacyPage))).toMatch(/Before that \(22 November\): a short version now opens the terms and the privacy notice, and the notice says that the home page's LaunchNest badge is loaded from LaunchNest's own site/);
    expect(render(PrivacyPage)).toMatch(/Before that \(19 November\): Botchelor is now run by Botchelor LLC/);
    expect(render(PrivacyPage)).toMatch(/Before that \(18 November\): the terms say Botchelor owns the characters it makes for the show/);
    expect(render(PrivacyPage)).toMatch(/Before that \(17 November\): the privacy notice says what we keep if you save who you are in scenes/);
    // Who you are in scenes (lib/persona.ts): what's kept, where it goes, and until when.
    expect(strip(render(PrivacyPage))).toMatch(/If you save who you are in scenes \(on your account page\): the name, the line on how you look and the line on who\s+you are that you wrote\./);
    expect(strip(render(PrivacyPage))).toMatch(/Who you are in scenes: until you forget it on your account page, or delete your account\./);
    expect(render(PrivacyPage)).toMatch(/Before that \(16 November\): the terms name both packs of dates on sale \(5 for \$4 and 15 for \$10\)/);
    expect(render(PrivacyPage)).toMatch(/Before that \(15 November\): you can delete one message of a companion conversation on its own, and your account export now has your companion conversations/);
    expect(render(PrivacyPage)).toMatch(/Earlier the same day: what happens on a call with a companion now has a section of its own/);
    expect(render(PrivacyPage)).toMatch(/; and on a live call with the Companion Plan/);
    expect(render(PrivacyPage)).toMatch(/Before that \(10 November\): a recovery email you can add to a handle-and-password account/);
    expect(render(PrivacyPage)).toMatch(/; who hosts the show and carries its traffic/);
    expect(render(PrivacyPage)).toMatch(/live calls with a companion/);
    // Who processes it, as deployed (2026-11-10): DigitalOcean, not Vercel; Claude through OpenRouter.
    expect(render(PrivacyPage)).toMatch(/DigitalOcean hosts the show and After Dark/);
    expect(render(PrivacyPage)).toMatch(/Cloudflare carries the site/);
    expect(render(PrivacyPage)).toMatch(/Claude, reached through OpenRouter/);
    expect(render(PrivacyPage)).not.toMatch(/Vercel hosts|AI Gateway/);
    expect(render(PrivacyPage)).toMatch(/Before that \(1 November\): Analytics names the three events/);
    expect(render(TermsPage)).toMatch(/Last updated 21 December 2026\./);
    // The home page's third-party badge, named where the other measuring is (2026-11-22 audit).
    expect(strip(render(PrivacyPage))).toMatch(/a picture loaded from LaunchNest's own site\s+\(launchnest\.io\) when you scroll down to it/);
    // Drawn by HomeBadge (2026-11-27): the same link around a lazy img, hidden if the directory's site fails to load it.
    expect(readFileSync("app/page.tsx", "utf8")).toMatch(/<HomeBadge href="https:\/\/launchnest\.io\/p\/botchelor" src="https:\/\/launchnest\.io\/badge\/botchelor\.svg\?variant=featured"/);
    expect(readFileSync("app/HomeBadge.tsx", "utf8")).toMatch(/<a href=\{href\} target="_blank" rel="noopener">[\s\S]*<img src=\{src\}[^>]*loading="lazy"/);
    // Toolradar's badge (2026-11-24), loaded the same way and said in the same place.
    expect(strip(render(PrivacyPage))).toMatch(/and Toolradar's badge, loaded the same way from Toolradar's\s+own site \(toolradar\.com\)/);
    expect(readFileSync("app/page.tsx", "utf8")).toMatch(/<HomeBadge\s+href="https:\/\/toolradar\.com\/tools\/botchelor"\s+src="https:\/\/toolradar\.com\/api\/badge\/botchelor\?[^"]*"/);
    // Our own cast (2026-11-18): ownership, adults only, no bulk download or AI training.
    expect(strip(render(TermsPage))).toMatch(/<h2 id="our-cast">Our own characters<\/h2>/);
    expect(strip(render(TermsPage))).toMatch(/every one of our characters is a fictional adult/);
    expect(strip(render(TermsPage))).toMatch(/use anything on Botchelor to train, fine-tune or test\s+an AI model/);
  });
});

describe("the new policy pages", () => {
  it("/content-policy names the lines, the image check, and how to report", () => {
    const html = strip(render(ContentPolicyPage));
    expect(html).toMatch(/<h1>Content policy<\/h1>/);
    expect(html).toMatch(/Bestiality/);
    expect(html).toMatch(/Every After Dark picture and video/);
    expect(html).toMatch(/discarded/);
    expect(html).toMatch(/Nobody can upload pictures or video/);
    expect(html).toContain('href="/report"');
    // Every text-only country, from the same list the code checks (2026-11-22 audit: it said "the UK" and missed Japan).
    expect(html).toMatch(/text only in the United Kingdom and Japan/);
  });

  it("/2257 says every depiction is AI-generated, so no records are required", () => {
    const html = strip(render(Statement2257Page));
    expect(html).toMatch(/18 U\.S\.C\. 2257 statement/);
    expect(html).toMatch(/wholly generated by\s+artificial intelligence/);
    expect(html).toMatch(/no records are required/);
    expect(html).toMatch(/Operator: Botchelor LLC, a California limited liability company/);
  });

  it("/cancel links each processor's own cancel page and the email route", () => {
    vi.stubEnv("CONTACT_EMAIL", "help@botchelor.example");
    const html = render(CancelPage);
    expect(html).toContain(`href="${PROCESSORS.segpay.cancelUrl}"`);
    expect(html).toContain(`href="${PROCESSORS.ccbill.cancelUrl}"`);
    expect(html).toContain(`href="${PROCESSORS.verotel.cancelUrl}"`);
    expect(html).toContain('href="mailto:help@botchelor.example"');
    expect(strip(html)).toMatch(/until the end of the period you've already paid for/);
  });

  it("/cancel covers the Companion Plan first, the subscription on sale, with Stripe's billing portal, then After Dark", () => {
    vi.stubEnv("CONTACT_EMAIL", "help@botchelor.example");
    vi.stubEnv("STRIPE_PORTAL_LINK", "https://billing.stripe.com/p/login/test_botchelor");
    const html = render(CancelPage);
    const text = strip(html);
    // 2026-11-22 audit: the footer's "Cancel a subscription" landed on "nothing to cancel today" while the plan was on sale.
    expect(text).toMatch(/<h1>Cancel a subscription<\/h1>/);
    expect(text).not.toMatch(/nothing to cancel today/);
    expect(html.indexOf('id="companion-plan"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="companion-plan"')).toBeLessThan(html.indexOf('id="after-dark"'));
    // Online, in the portal, with the email route beside it; it runs to the end of the month paid for.
    expect(html).toContain('href="https://billing.stripe.com/p/login/test_botchelor"');
    const plan = text.slice(text.indexOf('id="companion-plan"'), text.indexOf('id="after-dark"'));
    expect(plan).toMatch(/billed by Stripe every month until you cancel/);
    expect(plan).toContain('href="mailto:help@botchelor.example"');
    expect(plan).toMatch(/runs to the end of the month you've already paid for/);
    expect(plan).toContain('href="/terms#refunds"');
    // After Dark after it, still not on sale.
    expect(text.slice(text.indexOf('id="after-dark"'))).toMatch(/After Dark isn't on sale yet, so there's nothing to cancel there today/);

    // No portal link set: the receipt's link, never a dead button.
    vi.stubEnv("STRIPE_PORTAL_LINK", "");
    const without = render(CancelPage);
    expect(without).not.toContain("data-cancel-portal");
    expect(strip(without)).toMatch(/use the link in Stripe's receipt email/);
  });

  it("/report shows the form, the promises, and prefills what's reported", async () => {
    const html = strip(renderToStaticMarkup(await ReportPage({ searchParams: Promise.resolve({ what: "/episodes/abc123" }) })));
    expect(html).toMatch(/<h1>Report a problem<\/h1>/);
    expect(html).toMatch(/Within 48 hours/);
    expect(html).toMatch(/Within 7 business days/);
    expect(html).toContain('value="/episodes/abc123"');
    expect(html).toMatch(/It's an intimate image of me/);
    expect(html).toMatch(/name="website"/); // the honeypot
  });

  it("every policy page renders per request and links the others", () => {
    for (const path of ["terms", "privacy", "legal", "content-policy", "2257", "cancel", "report"]) {
      expect(readFileSync(new URL(`../app/${path}/page.tsx`, import.meta.url), "utf8")).toContain('export const dynamic = "force-dynamic";');
    }
    const html = render(ContentPolicyPage);
    for (const href of ["/terms", "/privacy", "/report", "/cancel", "/2257"]) expect(html).toContain(`href="${href}"`);
  });

  // Since the 2026-11-14 design audit the footer is one row: the rules people open (terms, privacy, the content policy,
  // reporting) are in it, and the rest one tap away on /everything, which the row links on every page.
  it("every one is reachable from every page: in the footer's row, or on /everything, which the row links", () => {
    const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
    const everything = readFileSync(new URL("../app/everything/page.tsx", import.meta.url), "utf8");
    for (const href of ["/terms", "/privacy", "/content-policy", "/report", "/everything"]) expect(layout).toContain(`href="${href}"`);
    for (const href of ["/terms", "/privacy", "/legal", "/content-policy", "/report", "/cancel", "/2257"]) expect(everything).toContain(`href="${href}"`);
  });

  it("the 18+ gate lets a person through to the policy pages, and still stops them elsewhere", () => {
    const visit = (path: string) => middleware(new NextRequest(`${BASE_URL}${path}`, { headers: { "user-agent": BROWSER } }));
    // /safety too (2026-11-15): the open step-in start screen links to how a crisis is handled.
    for (const path of ["/terms", "/privacy", "/content-policy", "/safety", "/2257", "/report", "/cancel"]) expect(visit(path).headers.get("location")).toBeNull();
    // /watch is open since 2026-11-14 (the PG show pages); a dating surface still meets the gate.
    expect(visit("/swipe").headers.get("location")).toMatch(/\/gate/);
  });
});

/* -------------------------------------------------- the report API -------------------------------------------------- */

const send = (body: unknown, opts: { ip?: string; ua?: string; cookie?: string } = {}) =>
  postReport(
    new Request(`${BASE_URL}/api/content-reports`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": opts.ua ?? BROWSER,
        "x-forwarded-for": opts.ip ?? "203.0.113.7",
        ...(opts.cookie ? { cookie: opts.cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
const rows = async () => (await t.db.query<Any>("select * from content_reports")).rows;
const admin = (method: "GET" | "POST", body?: unknown, qs = "") => {
  const req = new Request(`${BASE_URL}/api/admin/content-reports${qs}`, {
    method,
    headers: { "content-type": "application/json", "x-frontier-key": PW },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return method === "GET" ? adminList(req) : adminDecide(req);
};

/** A public date between two fresh characters. */
async function episode(): Promise<string> {
  const [a, b, id] = [randomUUID(), randomUUID(), randomUUID()];
  for (const c of [a, b]) {
    await t.db.query(
      `insert into characters (id, owner_id, name, age, bio, traits, want, dealbreaker) values ($1, $2, 'Cass Vega', 33, 'A florist.', '["bold","gentle","precise"]'::jsonb, 'Quiet.', 'Fireworks.')`,
      [c, randomUUID()],
    );
  }
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, status, visibility, revealed_at)
     values ($1, $2, $3, $4, 'A lighthouse bar.', '[]'::jsonb, '[]'::jsonb, 'Twist.', 'Finale.', 'friends', 'ready', 'public', now())`,
    [id, randomUUID(), a, b],
  );
  return id;
}

describe("POST /api/content-reports", () => {
  it("stores a report, finds the date it names, and promises 48 hours for an intimate image", async () => {
    const ep = await episode();
    const res = await send({ category: "intimate_image", target: `https://botchelor.com/episodes/${ep}`, details: "This looks like me.", email: "Me@Example.com" });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, urgent: true, promise: "48 hours" });
    const [row] = await rows();
    expect(row).toMatchObject({ id: body.id, category: "intimate_image", episode_id: ep, details: "This looks like me.", contact_email: "me@example.com", status: "open", flagged: false });
  });

  it("promises 7 business days for the rest, and keeps a report with no email", async () => {
    const res = await send({ category: "copyright", details: "My poem is quoted in a date." });
    expect(await res.json()).toMatchObject({ urgent: false, promise: "7 business days" });
    expect((await rows())[0]).toMatchObject({ category: "copyright", target: null, contact_email: null, episode_id: null });
  });

  it("refuses an empty report, an unknown category and a bad email, and stores nothing", async () => {
    const empty = await send({ category: "other", target: "  ", details: "" });
    expect(empty.status).toBe(422);
    expect((await empty.json()).error).toBe("empty_report");
    expect((await send({ category: "spicy", details: "x" })).status).toBe(422);
    expect((await send({ category: "other", details: "x", email: "not an email" })).status).toBe(422);
    expect(await rows()).toHaveLength(0);
  });

  it("thanks a script that fills the honeypot, and stores nothing", async () => {
    const res = await send({ category: "other", details: "Buy now", website: "https://spam.example" });
    expect(res.status).toBe(201);
    expect(await rows()).toHaveLength(0);
  });

  it("rate-limits one connection, however many sessions it uses", async () => {
    for (let i = 0; i < CONTENT_REPORT_LIMITS.perHour; i++) expect((await send({ category: "other", details: `Report ${i}` })).status).toBe(201);
    const over = await send({ category: "other", details: "One more" });
    expect(over.status).toBe(429);
    expect((await over.json()).error).toBe("too_many_reports");
    expect(await rows()).toHaveLength(CONTENT_REPORT_LIMITS.perHour);
    expect((await send({ category: "other", details: "From elsewhere" }, { ip: "198.51.100.9" })).status).toBe(201);
  });

  it("keeps but flags words the content filter catches, and a pile of links", async () => {
    await send({ category: "minor", details: "A character says she is a teen." });
    await send({ category: "other", details: Array.from({ length: 6 }, (_, i) => `https://x.example/${i}`).join(" ") });
    const flagged = (await rows()).map((r) => [r.category, r.flagged, r.flag_reason]).sort();
    expect(flagged).toEqual([["minor", true, "minor"], ["other", true, "links"]]);
  });

  it("emails the contact address and confirmed admins, and our own checks email nobody", async () => {
    const sent: EmailMessage[] = [];
    setEmailSenderForTests(async (m) => void sent.push(m));
    vi.stubEnv("RESEND_API_KEY", "plain-words-not-a-key");
    vi.stubEnv("CONTACT_EMAIL", "help@botchelor.example");
    await t.db.query(`insert into admins (user_id) values ('admin-1'), ('admin-2')`);
    await t.db.query(`insert into email_prefs (user_id, email, status, confirmed_at) values ('admin-1', 'a1@botchelor.example', 'on', now()), ('admin-2', 'a2@botchelor.example', 'pending', null)`);
    expect((await reportRecipients(t.db)).map((r) => r.email)).toEqual(["help@botchelor.example", "a1@botchelor.example"]);

    await send({ category: "real_person", target: "/characters/xyz", details: "This is my neighbour." });
    expect(sent.map((m) => m.to).sort()).toEqual(["a1@botchelor.example", "help@botchelor.example"]);
    expect(sent[0].subject).toMatch(/^\[48 hours\] Report: It's about a real person/);
    expect(sent[0].text).toContain("This is my neighbour.");

    sent.length = 0;
    await send({ category: "other", details: "A check." }, { ua: "botchelor-live-check" });
    expect(sent).toHaveLength(0);
    expect(await rows()).toHaveLength(2);
  });
});

describe("the admin's list and decisions", () => {
  it("needs the admin password or an admin account", async () => {
    vi.stubEnv("FRONTIER_PASSWORD", PW);
    const res = await adminList(new Request(`${BASE_URL}/api/admin/content-reports`));
    expect(res.status).toBe(403);
  });

  it("lists open reports urgent first, hides the date one names, and resolves or dismisses the rest", async () => {
    vi.stubEnv("FRONTIER_PASSWORD", PW);
    const ep = await episode();
    await send({ category: "copyright", details: "Mine." });
    await send({ category: "minor", target: ep, details: "Reads young." });
    const listed = (await (await admin("GET")).json()).reports;
    expect(listed.map((r: Any) => r.category)).toEqual(["minor", "copyright"]);
    expect(listed[0]).toMatchObject({ urgent: true, episode_id: ep, status: "open" });

    // Hiding needs a date: the copyright report names none.
    expect((await admin("POST", { id: listed[1].id, decision: "hidden" })).status).toBe(422);
    expect((await admin("POST", { id: listed[0].id, decision: "hidden", note: "Taken down." })).status).toBe(200);
    expect((await t.db.query<Any>(`select visibility from episodes where id = $1`, [ep])).rows[0].visibility).toBe("private");
    expect((await admin("POST", { id: listed[1].id, decision: "dismissed" })).status).toBe(200);
    expect((await admin("POST", { id: "nope", decision: "resolved" })).status).toBe(404);

    expect((await (await admin("GET")).json()).reports).toEqual([]);
    const all = (await (await admin("GET", undefined, "?status=all")).json()).reports;
    expect(all.map((r: Any) => r.status).sort()).toEqual(["dismissed", "hidden"]);
    expect(all.find((r: Any) => r.status === "hidden").note).toBe("Taken down.");
  });
});

describe("a reporter's account", () => {
  it("exports their reports, and deleting the account forgets them but keeps the report", async () => {
    const me = randomUUID();
    await send({ category: "other", details: "Something odd.", email: "me@example.com" }, { cookie: `bz_uid=${me}` });
    expect((await exportAccount(t.db, me)).content_reports).toEqual([expect.objectContaining({ category: "other", details: "Something odd.", contact_email: "me@example.com" })]);
    await deleteAccount(t.db, me);
    const [row] = await rows();
    expect(row).toMatchObject({ reporter_id: null, contact_email: null, details: "Something odd." });
  });
});

describe("dueAt", () => {
  it("is 48 hours for the urgent kinds and 7 business days (weekends skipped) for the rest", () => {
    const friday = new Date("2026-10-23T12:00:00Z");
    expect(dueAt(friday, "intimate_image").toISOString()).toBe("2026-10-25T12:00:00.000Z");
    expect(dueAt(friday, "copyright").toISOString()).toBe("2026-11-03T12:00:00.000Z");
  });
});

// /about reads the page's language (lib/i18n/server.ts): no cookie and no Accept-Language is English.
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
import AboutPage from "@/app/about/page";
import { PUBLIC_PATHS } from "@/lib/site";

describe("/about, how it's built", () => {
  it("names the stack, links home, and is in the sitemap", async () => {
    const html = renderToStaticMarkup(await AboutPage());
    for (const name of ["Next.js 16", "DigitalOcean App Platform", "Cloudflare", "Neon Postgres", "Claude Haiku 5.5", "Hive", "Model Context Protocol", "Didit", "Deepgram", "Kokoro"]) expect(html).toContain(name);
    expect(html).toContain('href="/agents"');
    expect(PUBLIC_PATHS).toContain("/about");
  });
});
