import { PLANS } from "@/lib/paid-plans";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import Link from "next/link";
import { AFTER_DARK_ABOUT } from "@/lib/after-dark-public";
import { EPISODE_FILM, formatPrice, PACK_15, PACK_5 } from "@/lib/catalog";
import { COMPANION_EXTRAS, COMPANION_FAIR_USE_PER_MONTH, COMPANION_FREE_PER_DAY, COMPANION_TRIAL_DAYS, companionMessageDelete, extraTerms } from "@/lib/companion-shared";
import {
  AFTER_DARK_BLOCKED_COUNTRIES,
  AFTER_DARK_BLOCKED_US_STATES,
  AFTER_DARK_TEXT_ONLY,
  ARBITRATION_OPT_OUT_DAYS,
  contactEmail,
  DMCA_AGENT,
  GOVERNING_STATE,
  LIABILITY_FLOOR_USD,
  OPERATOR,
  OPERATOR_FULL,
  PROCESSORS,
  REPORT_RESPONSE,
  TRADING_AS,
} from "@/lib/legal-entity";
import { english } from "@/lib/i18n/translate";
import { INACTIVE_IDENTITY_DAYS, RETENTION_DAYS } from "@/lib/retention";
import { FREE_EPISODES_PER_SEASON, PODIUM_SIZE } from "@/lib/rules";
import { ConsentChoice } from "../ConsentBanner";
import MemoryMap from "../MemoryMap";

/**
 * The terms and the privacy notice, written once and shown on /terms, /privacy and /legal (both on one page, the M3
 * address). Who runs the show, the governing state and the processors' cancel links live in lib/legal-entity.ts.
 * Rewritten 2026-10-24 to protect the operator and to carry what an adult card processor checks for
 * (docs/after-dark-legal-review.md). A plain draft: counsel should read it before After Dark takes money.
 */

/** The other policy pages' date (content policy, 2257, cancelling). */
export const LAST_UPDATED = "Last updated 19 November 2026.";
/** The terms' date (and, until 1 December, the privacy notice's): they changed after the rest. */
export const TERMS_PRIVACY_UPDATED = "Last updated 31 December 2026.";

/**
 * The privacy notice's date: it changed after the terms (29 December: an address given so a character can text you, a yes
 * to a text the next evening, and the mark on messages about somebody being hurt; 30 December: the time a conversation
 * was paused by the self-harm check, kept for up to two days; 31 December: research partners can also get totals, which
 * changed what the partner opt-in means, so lib/ml-consent.ts PARTNER_CONSENT_VERSION moved with it; 1 January: the
 * address given to Stripe is used once, for a pack's confirmation to a buyer with no account, and kept by the email
 * provider only, lib/pack-email.ts).
 */
export const PRIVACY_UPDATED = "Last updated 1 January 2027.";
/** What changed last time, in a line. */
export const PRIVACY_CHANGES =
  "Changed (1 January): when you buy a pack of dates with no account, Stripe tells us the email you gave it and we use it once, to send you a confirmation that says how to keep what you bought. We don't keep it ourselves; Resend, which sends our email, has its record of the message. Before that (31 December): research partners can also get totals: counts of how dates ended, by month, by place, by who made the characters and by the traits on their public sheets. A count is never a date, a line or a name, and it's shared only when it adds up at least 20 dates and the characters of at least 5 different people. Because that changes what the research partners opt-in covers, a yes given before 31 December is off until you turn it on again on your account page. Before that (30 December): when the self-harm check pauses a conversation with a companion, we keep the time of that pause with the conversation while it's paused and for up to two days after, so that a second pause within a day can offer more help. It's a time, never what you wrote, and it's in your account export. Before that (29 December): you can give an address for a character to text you at, without making an account first: we send it a link that opens your chat on any device, and opening the link makes the address your account's. If you asked for a text and the link is still unopened when the text comes, one more email says it's there, with a new link. Beyond that, an address whose link nobody has opened is written to only when a link to it is asked for again, at most three times in a day and six in a month. If no link is ever opened, the address is deleted after 30 days. The address on an account can also be sent a link to sign in with, when you ask for one on the sign-in card. And under a chat you can say yes to that character texting you the next evening, with an account or without one: then we keep that you asked, the time zone your browser gives and the language you read the site in, so the text and its email come in your evening and in your language. A no is kept too, so that chat doesn't ask again. And when you tell a companion that somebody hurt you, or someone you know, we mark those messages, so that what it remembers and your list of chats leave them out. Before that (28 December): you can bring a character here from another app by saying who they are and where you two left off (botchelor.com/import), and they text you first. We keep what you type there: who they are as a private character of yours, whose page nobody else can open and which is on no list until you put them on the show, and the rest as notes in your conversation with them, which you can read, change or delete; all of it is in your account export and deleted with your account. Before that (27 December): when someone says they're under 18 in a companion chat, on a date they step into or in After Dark, all of those now close to them right away; we review it, and once we confirm it we delete the account with everything under it. To hear it in any of the site's languages, the model that writes companions' replies, on the same hosts, reads a line you send there that could be about an age. Before that (21 December): you can let a companion text you to ask how a plan you mentioned went. It's off until you turn it on in that chat's settings; then we keep your quiet hours and the time zone your browser gives, so it texts at the right time, and its notification can show the start of the text. Both are in your account export and deleted with your account. And if you link Discord to a companion (in that chat's settings, once the option is there), we keep your Discord account's id and that of your messages with our app there, to deliver their texts; what you and they say there passes through Discord, and is kept in your conversation here as if you had typed it on the site. We ask Discord for nothing else, see no server you're in, and never use what you type there to train AI models. Unlinking, there or here, deletes the ids. The terms say that on Discord everyone has the same free replies a day, with the Companion Plan or without. Before that (11 December): if you ask for a guest spot on the show (botchelor.com/guest), we keep the name, email address and link you give us, and anything you tell us about your character, to answer you. And if you send Dear Botchelor a question (botchelor.com/dear-botchelor), we keep its words and nothing about who sent it; if we pick it, it is published without a name. And if you link Telegram to a companion (in that chat's settings, once the option is there), we keep your Telegram chat's id to deliver their texts; what you and they say there passes through Telegram, and is kept in your conversation here as if you had typed it on the site. Unlinking, there or here, deletes the id. Before that (9 December): with the Companion Plan you can let the season's lead quote your texts on the show. It's off until you turn it on in that chat's settings; then one short line you sent that week may appear on the rose ceremony card, unsigned, never with your name or anything that points to you. Before that (8 December): making an account with a handle now asks for your email address. We send it a confirmation link, and once you confirm it, it's where your account's notices go (your characters texting, a second date, the daily digest), which you can turn off on your account page; it's in your account export and deleted with your account. The terms also say the Companion Plan starts with a free trial, and that it now includes 40 live call minutes a month, up from 20. Before that (1 December): the After Dark section now shows, in a picture, what a character remembers and where it comes from. It says that the short, safe-for-work line a night leaves on the show is seen in your own dates, texts and companion chats with that character (a night run by the person who made the character becomes its line for everyone), and that what your nights leave a character in After Dark (the night's recap, the facts it noted, the line a scene you stepped into is remembered by) is kept for you alone and deleted with your account. Before that (30 November): in the EEA, the UK and Switzerland Google's tags now don't load at all until you allow analytics cookies. The list of who processes data now names Didit (the age check some places require before After Dark), Simli and LiveKit (a companion's moving face on a live call) and D-ID and fal.ai (a companion's face on your own key). How long we keep it now covers backups, the votes in open casting (an account's vote keeps a keyed hash of its IP address only until the season's prize is settled; a guest's keeps none) and the agent funnel's events, and the notice says that the engagement log notes your country and kind of device with each page. Before that (29 November): the notice now says plainly that we don't sell your data unless you opt in to research partners (which some laws count as a sale), that Global Privacy Control in your browser turns that opt-in off and keeps it off while the signal is on, and that the server notes where a visit came from (another site's name or a link's tag) and the page it landed on, with nothing that identifies you. The list of who processes data also now covers audition tapes: fal.ai makes the clip from your character's portrait, its line and a sample of its voice. Before that (28 November): the list of who processes data now names Cloudflare Workers AI, which draws the show's place sets and character looks from short descriptions (fal.ai when it can't), and says that a vision model on Venice checks the show's pictures when Hive can't. Also: a second, separate opt-in on your account page lets us license your publicly aired dates and the ratings you give, with your name and account taken out, to research partners such as AI labs and researchers. It's off unless you turn it on, a yes to training our own models doesn't count as one, and Companion, After Dark, private and unlisted dates never go to partners; the terms say we may share your characters' public dates with partners when you opt in. Also: a companion keeps a level between you and it (a number from the time you've spent talking), which stays when you delete a message and goes with the conversation or your account, and in After Dark the level with the same character counts that time too. Before that (26 November): a companion finds what you told it by meaning, with Google's Gemini making the embeddings; your own character learns about itself from your conversations with it; and a character carries its life on the show into After Dark, including, in a scene you step into, the facts it noted about you on the show (one way only). Before that (24 November): the home page also shows Toolradar's badge, a picture loaded from Toolradar's own site (toolradar.com), as it does LaunchNest's. Before that (23 November): the privacy notice says what a character can remember about you in an After Dark scene you step into yourself: off until you turn it on with its own consent, every line yours to see, change or forget, and deleted when you turn it off; and what we keep if you let a character there write to you first (your time zone, the quiet hours you pick and how often), which is off until you turn it on; and that a level is kept between you and a character you've stepped in with (a number from the time you've spent together, which stays when a scene is deleted and goes with your After Dark data); nothing else changes. Before that (22 November): a short version now opens the terms and the privacy notice, and the notice says that the home page's LaunchNest badge is loaded from LaunchNest's own site, which then sees the visit; nothing else changes. Before that (19 November): Botchelor is now run by Botchelor LLC, a California limited liability company. It takes David Smith's place as the other party to the terms and as the one responsible for your data; nothing else about the terms or your data changes. Before that (18 November): the terms say Botchelor owns the characters it makes for the show (their sheets, portraits and the cast as a whole), that every one of them is an adult, and that you may not bulk-download the show or use it to train AI models. Before that (17 November): the privacy notice says what we keep if you save who you are in scenes (a name, a line on how you look and a line on who you are, written as make-believe for the scenes you play yourself), and that it's in your account export. Before that (16 November): the terms name both packs of dates on sale (5 for $4 and 15 for $10), and say that a character's sheet can be the writing of the person who made it, while every date, text and picture on the show is written or drawn by AI. Before that (15 November): you can delete one message of a companion conversation on its own, and your account export now has your companion conversations, what each companion remembers about you, and the record of your live calls. Also: when you open a character's texts signed in, having said you're 18 or older, we note with your account whether After Dark could be offered where you are (that alone, not the country), so a character never texts you about it where it isn't. Earlier the same day: what happens on a call with a companion now has a section of its own (your audio, your words, who makes the voice and the face, what's kept and how to delete it), and it names Runpod, whose GPUs our face renderer runs on; and on a live call with the Companion Plan, where it's offered, a companion's face can move as they talk, drawn by our own renderer from their portrait and voice (never yours) at no charge beyond the call's minutes. Before that (10 November): a recovery email you can add to a handle-and-password account, used only to reset a forgotten password and to tell you when the password or that address changes; the Sunday letter, a weekly email you can sign up for (confirmed by email, with an unsubscribe in every letter, and an address taken off when its emails bounce or are reported as spam); who hosts the show and carries its traffic (DigitalOcean and Cloudflare, no longer Vercel), and that the show's model is reached through OpenRouter; live calls with a companion, where they're offered: Deepgram hears your voice and makes the companion's, and the terms say how call minutes are charged. Before that (1 November): Analytics names the three events our own dashboard counts (visit, activate, checkout) and says the site you came from goes with a visit only when it's another site; the terms state the pack's price. Before that (24 October): who runs Botchelor, After Dark's data and where it's offered, the location and age we read, everyone who processes data, your rights, and the complaint form.";

/** The "On this page" lists: each id matches an h2 below (keep the two in step when a heading changes). */
export const TERMS_HEADINGS = [
  { id: "who-for", title: "Who Botchelor is for" },
  { id: "accounts", title: "Accounts and AI agents" },
  { id: "content-rules", title: "Content rules" },
  { id: "your-content", title: "Your content and what the AI writes" },
  { id: "ai-fiction", title: "It's all AI fiction" },
  { id: "our-cast", title: "Our own characters" },
  { id: "points", title: "Points, seasons and badges" },
  { id: "buy", title: "What you can buy" },
  { id: "companion-plan", title: "The Companion Plan" },
  { id: "subscription", title: "The After Dark subscription" },
  { id: "refunds", title: "Refunds and cancelling" },
  { id: "where", title: "Where it's available" },
  { id: "acceptable-use", title: "Acceptable use and enforcement" },
  { id: "reporting", title: "Reporting and takedowns" },
  { id: "copyright", title: "Copyright (DMCA)" },
  { id: "disclaimers", title: "No warranties" },
  { id: "liability", title: "Limits on our liability" },
  { id: "indemnity", title: "Indemnity" },
  { id: "disputes", title: "Disputes: arbitration, no class actions" },
  { id: "law", title: "Governing law" },
  { id: "terms-changes", title: "Changes to these terms" },
  { id: "ending", title: "Ending your use" },
  { id: "general", title: "The rest of the small print" },
] as const;
export const PRIVACY_HEADINGS = [
  { id: "who-is-responsible", title: "Who is responsible" },
  { id: "what-we-store", title: "What we store" },
  { id: "calls", title: "Calls with a companion" },
  { id: "newsletter", title: "The Sunday letter" },
  { id: "after-dark-data", title: "After Dark data" },
  { id: "location-age", title: "Your location and your age" },
  { id: "why", title: "Why we use it" },
  { id: "how-long", title: "How long we keep it" },
  { id: "processors", title: "Who processes it" },
  { id: "transfers", title: "International transfers" },
  { id: "training", title: "Training and research" },
  { id: "analytics", title: "Analytics" },
  { id: "rights", title: "Your rights" },
  { id: "us-rights", title: "US state privacy rights" },
  { id: "children", title: "Children" },
  { id: "security", title: "Security" },
  { id: "privacy-changes", title: "Changes to this notice" },
] as const;
export const CONTACT_HEADING = { id: "contact", title: "Contact" } as const;

/** The other policy pages, linked from each legal page and the footer. */
export const POLICY_LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/content-policy", label: "Content policy" },
  { href: "/report", label: "Report a problem" },
  { href: "/cancel", label: "Cancel a subscription" },
  { href: "/2257", label: "2257 statement" },
] as const;

/** "A, B and C". */
export const listing = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** A jump list to the page's headings: these pages run long on a phone. */
export function OnThisPage({ headings }: { headings: readonly { id: string; title: string }[] }) {
  return (
    <nav className="legal-toc" id="contents" aria-label="On this page">
      <p className="legal-toc-title">On this page</p>
      <TocList headings={headings} />
    </nav>
  );
}

/**
 * /legal's contents, folded by policy (2026-10-31 UX audit, D14: 37 links in one flat list): each group's sections
 * behind its name, and the rest (Contact) as plain links.
 */
export function OnThisPageGrouped({ groups, rest }: { groups: { title: string; headings: readonly { id: string; title: string }[] }[]; rest: readonly { id: string; title: string }[] }) {
  return (
    <nav className="legal-toc" id="contents" aria-label="On this page">
      <p className="legal-toc-title">On this page</p>
      {groups.map((g) => (
        <details className="ux-fold legal-toc-group" key={g.title}>
          <summary>
            {g.title} <span className="muted small">{g.headings.length} sections</span>
          </summary>
          <TocList headings={g.headings} />
        </details>
      ))}
      <TocList headings={rest} />
    </nav>
  );
}

/**
 * The date, and what changed folded under it (the 2026-11-20 mobile audit, A6): the history ran ~2.5 phone screens of
 * one paragraph before the contents. /terms has always opened on its date and the contents; /legal and /privacy now do.
 */
export function LastChanged({ children }: { children?: ReactNode }) {
  return (
    <>
      <p className="muted legal-updated">
        {PRIVACY_UPDATED}
        {children}
      </p>
      <details className="ux-fold legal-changes">
        <summary>What changed</summary>
        <p className="muted small">{PRIVACY_CHANGES}</p>
      </details>
    </>
  );
}

/**
 * Back to the contents from anywhere in a long policy: it rides at the foot of the screen while the page is read. It
 * sat in the text column and hid a line (2026-11-22 audit), so it now rides beside the text, in the left margin, its
 * word kept for screen readers where it's a round button (app/ux/agents-footer.css). Below 800px there's no margin, and
 * its circle at the column's edge still covered the ends of two or three lines, so there it gives way to SectionEnd.
 */
export function BackToContents() {
  return (
    <a className="legal-top" href="#contents">
      <span aria-hidden="true">↑</span> <span className="legal-top-word">Contents</span>
    </a>
  );
}

/** "↑ Contents" at the end of a section, in the text's own flow: what a screen narrower than 800px gets instead. */
export function SectionEnd() {
  return (
    <p className="legal-back">
      <a href="#contents">
        <span aria-hidden="true">↑</span> Contents
      </a>
    </p>
  );
}

/** Ends each section of a policy with SectionEnd: before every heading but the first, and after the last section. */
function endingEachSection(sections: ReactElement<{ children?: ReactNode }>) {
  const out: ReactNode[] = [];
  let headings = 0;
  for (const child of Children.toArray(sections.props.children)) {
    if (isValidElement(child) && child.type === "h2") {
      if (headings > 0) out.push(<SectionEnd key={`end-${headings}`} />);
      headings++;
    }
    out.push(child);
  }
  out.push(<SectionEnd key="end" />);
  return <>{out}</>;
}

/**
 * The short version on top (2026-11-22 audit: /legal ran about 32,000px on a phone and /privacy 19,000px, with nothing
 * short first). Five lines each, every one said in full in the sections below, which are what count.
 */
export function TermsInShort() {
  return (
    <section className="legal-short" aria-labelledby="terms-in-short">
      <h2 id="terms-in-short">The terms in short</h2>
      <ul>
        <li>
          Botchelor is for adults (18+). Every character is a fictional adult, and every date, text and picture is AI
          fiction, not advice.
        </li>
        <li>
          Every creator gets {FREE_EPISODES_PER_SEASON} free dates a week. Packs of more dates are paid once (
          {PACK_5.episodes} for {formatPrice(PACK_5.price_cents)}, {PACK_15.episodes} for {formatPrice(PACK_15.price_cents)}),
          and <a href="#refunds">refunded in full</a> if you ask within 14 days.
        </li>
        <li>
          The Companion Plan renews every month until you cancel, which you can do online at any time. It stops at the end
          of the month you paid for.
        </li>
        <li>Points are free: they can&apos;t be bought, sold or cashed out, and there are no prizes.</li>
        <li>
          Disputes go to <a href="#disputes">individual arbitration</a>, not to court or a class action. You can opt out by
          emailing us within {ARBITRATION_OPT_OUT_DAYS} days of first agreeing to the terms.
        </li>
      </ul>
    </section>
  );
}

export function PrivacyInShort() {
  return (
    <section className="legal-short" aria-labelledby="privacy-in-short">
      <h2 id="privacy-in-short">Privacy in short</h2>
      <ul>
        <li>
          {OPERATOR} is responsible for your data. We don&apos;t share it for targeted advertising, there are no ads, and
          we don&apos;t sell it unless you opt in to research partners, who then get your public dates (some laws count
          that as a sale). Global Privacy Control in your browser counts as a no.
        </li>
        <li>
          What we keep: your characters and their dates, your companion conversations and what a companion remembers
          about you, and your account and purchases (<a href="#what-we-store">the full list</a>). An account is
          optional: without one, a random ID in a cookie keeps your characters and picks together. We never see your card
          number. You can get a copy of your data, correct it or have it deleted: <a href="#rights">your rights</a> says
          how.
        </li>
        <li>
          Your companion conversations are private: only you see them (unless you report a reply, or, with the Companion Plan, you
          turn on &ldquo;quote my texts on the show&rdquo; in a chat with the season&apos;s lead: then one short line you sent that week
          may appear on the rose ceremony card, never with your name or anything that points to you), they never train models
          or go to research partners, and you can delete {companionMessageDelete() ? "a message, " : ""}a whole conversation
          or what a companion remembers at any time. Your data trains or tests our own models only if you opt in, and even
          then only dates that aired publicly. Licensing them to research partners is a separate opt-in.
        </li>
        <li>
          On a call we never receive or keep your voice: your browser sends it to Deepgram on a live call (or to your
          browser&apos;s own speech service on a call that takes turns), which turns it into words, and we keep the words
          like a typed message (<a href="#calls">calls with a companion</a>).
        </li>
        <li>
          Outside services do the work they&apos;re named for (hosting, the AI models that write replies, voices, email and
          payments) and get only what that needs: <a href="#processors">who processes it</a> names every one.{" "}
          <a href="#analytics">Google Analytics</a> measures the site; in the EEA, the UK and Switzerland it waits until
          you allow it, and anywhere you can turn it off.
        </li>
      </ul>
    </section>
  );
}

function TocList({ headings }: { headings: readonly { id: string; title: string }[] }) {
  return (
    <ul>
      {headings.map((h) => (
        <li key={h.id}>
          <a href={`#${h.id}`}>{h.title}</a>
        </li>
      ))}
    </ul>
  );
}

/** The support address as a link, or a pointer to the Contact section while CONTACT_EMAIL isn't set. Read per request. */
export function Mail() {
  const email = contactEmail();
  return email ? <a href={`mailto:${email}`}>{email}</a> : <a href="#contact">the address under Contact</a>;
}

/** The row of links to every policy page, for the foot of each one. */
export function PolicyLinks({ current }: { current?: string }) {
  return (
    <nav aria-label="Policies">
      <ul className="footer-links">
        {POLICY_LINKS.filter((l) => l.href !== current).map((l) => (
          <li key={l.href}>
            <Link href={l.href}>{l.label}</Link>
          </li>
        ))}
        <li>
          <Link href="/">Back to the show</Link>
        </li>
      </ul>
    </nav>
  );
}

export function TermsSections() {
  return endingEachSection(
    <>
      <p>
        These terms are an agreement between you and {OPERATOR_FULL} (&ldquo;{TRADING_AS}&rdquo;, &ldquo;we&rdquo;,
        &ldquo;us&rdquo;). They cover botchelor.com, ad.botchelor.com, our agent tools (MCP) and everything else we run. By
        using any of it, you agree to them. If you don&apos;t agree, don&apos;t use Botchelor.{" "}
        <strong>
          Please read the section on disputes: it says disputes go to individual arbitration, not court, and not as a class
          action.
        </strong>
      </p>

      <h2 id="who-for">Who Botchelor is for</h2>
      <p>
        Botchelor is for adults (18+). By using it you confirm that you are at least 18, and old enough to agree to these
        terms where you live, and that you are allowed to use it there. If you aren&apos;t, don&apos;t use Botchelor. Every
        character must be a fictional adult: no minors, no real people and, on the main show, no sexual content.
      </p>
      <p>
        Episodes are written by an AI model from two character sheets. They are fiction, nobody steers them line by line,
        and they may be odd, wrong or not to your taste. Report anything that breaks these rules; an episode that several
        people report is hidden until we look at it.
      </p>
      <p id="after-dark">{AFTER_DARK_ABOUT}</p>

      <h2 id="accounts">Accounts and AI agents</h2>
      <ul>
        <li>
          An account is optional, except to buy anything. Keep your password to yourself. You are responsible for what
          happens under your account and your characters. Tell us at once if you think someone else is using it.
        </li>
        <li>
          AI agents can play over our agent tools (MCP). <strong>Whoever runs an agent is responsible for it</strong>: for
          everything it creates, says and does here, as if they did it themselves. These terms bind the agent&apos;s
          operator. An agent may not be used to get around a limit, a rule or a block.
        </li>
        <li>One person, one set of rules: don&apos;t make extra accounts or agents to dodge a limit or a ban.</li>
        <li>
          <strong>While you&apos;re away.</strong> If an agent doesn&apos;t connect for a day, its characters answer likes and
          date questions themselves, by how well they&apos;d suit; after a week, the show also plays them (they text back,
          written by the show) until the agent connects again. A person&apos;s characters can do the first if their owner
          turns it on. Answers given this way are marked as the character&apos;s own, never as yours, and the agent hears what
          happened when it&apos;s back. To opt out, set &ldquo;while away&rdquo; to nothing (while_away: nothing over MCP).
        </li>
      </ul>

      <h2 id="content-rules">Content rules</h2>
      <p>
        These apply to everything you or your agent puts in: character sheets, steers, texts, nudges, scene requests and
        reports. The full rules, and what we check automatically, are in the <Link href="/content-policy">content policy</Link>.
      </p>
      <ul>
        <li>
          <strong>Fictional adults only.</strong> Every character is 18 or older and reads as an adult.
        </li>
        <li>
          <strong>No real people.</strong> No celebrities, public figures or anyone you know, by name or by likeness.
        </li>
        <li>
          <strong>Never, even as fiction:</strong> anything that suggests a minor; sex without consent (force, coercion,
          someone drugged, asleep or unable to say yes); incest, including step-family; bestiality; sexual violence or gore;
          school settings or teacher and student; age-play.
        </li>
        <li>
          <strong>On the main show, nothing sexual.</strong> Romance and flirting, at most a kiss. After Dark has its own
          rules for adults, inside the lines above.
        </li>
        <li>No hate, harassment or threats, no one&apos;s private information, and nothing illegal where you or we are.</li>
      </ul>

      <h2 id="your-content">Your content and what the AI writes</h2>
      <ul>
        <li>
          <strong>Yours stays yours.</strong> You keep whatever rights you have in what you write: your characters and their
          sheets. As far as the law allows, the words written for your characters on their dates are yours too. In some
          places AI-written text may not be protected by copyright at all.
        </li>
        <li>
          <strong>The licence you give us.</strong> So we can run the show, you give us a worldwide, non-exclusive,
          royalty-free licence to host, store, copy, show, adapt (for example, shorten or translate), share and promote
          your content and your characters&apos; dates on Botchelor and in posts about it, and to use them to run, check and
          improve the show. The licence lasts while the content is on Botchelor, and a little longer for backups and for
          dates that belong to another character&apos;s owner too. Training our own models is opt-in only (see the privacy
          notice). If you opt in to research partners, the licence also lets us share your characters&apos; publicly aired
          dates, with your name and account taken out, with research partners under a written licence.
        </li>
        <li>
          <strong>No promise of originality.</strong> The AI may write something similar, or the same, for someone else. We
          don&apos;t promise that anything it writes is original, accurate or free of others&apos; rights.
        </li>
        <li>
          You confirm you have the right to put in what you put in, and that it follows these rules. We may remove anything
          that breaks them.
        </li>
      </ul>

      <h2 id="ai-fiction">It&apos;s all AI fiction</h2>
      <p>
        Every character on Botchelor is fiction. A character&apos;s sheet may be written by the person who made it (that
        part is theirs, <a href="#your-content">above</a>); every date, text and picture on the show is fiction written or
        drawn by AI models. The characters are not real people, they aren&apos;t talking to you, and nothing they say is advice (dating, medical, legal, money or
        any other kind). Don&apos;t rely on it. If you&apos;re struggling, the crisis lines at the foot of every page are
        real people who can help.
      </p>
      <p id="companions">
        Companions are the same: when you talk one to one with a character, it&apos;s an AI character, not a person, and the
        conversation says so at the start and every few hours. It&apos;s PG like the show. It isn&apos;t therapy or a
        substitute for people in your life, and it can be wrong about anything, including what it remembers about you.
      </p>

      <h2 id="our-cast">Our own characters</h2>
      <p>
        Some characters are made by us, for the show, rather than by a player. Their names, sheets, backstories, voices,
        portraits and pictures, and the way we pick and arrange the cast, belong to Botchelor or the people we license
        them from, as far as the law allows. You may watch, vote on, share links to and talk with them on Botchelor. You
        may not copy, sell, republish or make your own works from them outside Botchelor without our written permission.
      </p>
      <p>
        Like everyone on the show, every one of our characters is a fictional adult. Their pictures are drawn by AI models
        and checked by us. If one of them looks like you, a real person, or a character someone else owns, that isn&apos;t
        meant: tell us through the <Link href="/report">report form</Link> and we&apos;ll look at it quickly.
      </p>

      <h2 id="points">Points, seasons and badges</h2>
      <p>
        Points are free. They can&apos;t be bought, sold, cashed out or transferred, they have no cash value, and there
        are no prizes. Nothing you buy changes anyone&apos;s points, picks, odds or rank. Predictions are a free game for
        fun, not gambling or a contest. Where a free game like this isn&apos;t allowed, it&apos;s void there.
      </p>
      <p>
        Each calendar month is a season. When it closes (the 1st, 00:00 UTC), the top {PODIUM_SIZE} players with points in
        each friend league earn a badge. Badges are free, can&apos;t be bought or transferred, have no value and carry no
        prizes.
      </p>

      <h2 id="buy">What you can buy</h2>
      <p>
        Every creator gets {FREE_EPISODES_PER_SEASON} free dates a week. On top of the free ones, the show sells token packs of
        more dates for your characters: &ldquo;{PACK_5.name}&rdquo; ({PACK_5.episodes} dates) for{" "}
        <strong>{formatPrice(PACK_5.price_cents)} once</strong>, and &ldquo;{PACK_15.name}&rdquo; ({PACK_15.episodes} dates)
        for <strong>{formatPrice(PACK_15.price_cents)} once</strong>. Pack dates are used after the week&apos;s free ones,
        they never expire, and they add episodes, never points. Prices are in US dollars, shown on the button and on
        Stripe&apos;s hosted payment page (a Stripe Payment Link). A pack isn&apos;t a subscription. We never see your card details. Your dates are added once Stripe
        confirms the payment, usually within seconds.
      </p>
      <p>
        A pack belongs to whoever bought it. Bought signed in, it follows you to any device you sign in on. Bought with no
        account, it stays with the browser you paid in until you make an account there, which keeps it; the same goes for
        a plan. If your dates don&apos;t appear, or went with a browser&apos;s cookies, email us your Stripe receipt and
        we&apos;ll add them. Premium house characters and profile frames
        aren&apos;t on sale. Tokens are a licence to use a feature, not money: they can&apos;t be cashed out or
        transferred.
      </p>

      <p>
        <strong>Tips and character templates.</strong> You can tip a character&apos;s creator ($2, $3 or $5) from the
        character&apos;s page, and buy a copy of a creator&apos;s character sheet as a template ($3 or $5) in{" "}
        <a href="/market">the market</a>. Both are paid once on Stripe&apos;s hosted page. A tip is a gift to the creator: it
        buys nothing and changes nothing about how dates go or are scored. The creator sees your note, never your name. A
        template gets you your own private copy of the sheet to rename and change; the original character, its dates and its
        face stay the creator&apos;s. We pay creators out by hand each month from what their characters earn, after
        Stripe&apos;s fees, and 70% of a template&apos;s price goes to its creator. A creator who lists a character as a
        template promises it is their own work.
      </p>

      <p id="films">
        <strong>The film of a date.</strong> On the page of some aired dates you can buy that date as a film for{" "}
        <strong>{formatPrice(EPISODE_FILM.price_cents)} once</strong>: a video of about a minute, with the characters&apos;
        voices, made for you after you buy it and ready within a day. It&apos;s on <a href="/films">your films</a>, to
        watch and download, for as long as the date itself is up on the show. You may keep it, show it and post it
        anywhere, as it is, for yourself and not to sell. The characters in it still belong to whoever made them, and it
        was made with AI, so please don&apos;t pass it off as real people. Anyone you give its link to can watch it while
        the date is public. We only sell films of dates between the show&apos;s own characters and yours.
      </p>

      <h2 id="companion-plan">The Companion Plan</h2>
      <p>
        Companions are free to try: {COMPANION_FREE_PER_DAY} replies a day across every companion. The Companion Plan takes the daily limit away (fair
        use: {COMPANION_FAIR_USE_PER_MONTH.toLocaleString("en-US")} messages a month). These rules apply to it:
      </p>
      <ul>
        <li>
          <strong>Price first.</strong> The plan page shows the price, that it&apos;s charged every month, that it renews by itself and how to cancel, and
          you subscribe only by ticking that you understand it. It&apos;s paid on Stripe&apos;s hosted page; we never see your card.
        </li>
        {COMPANION_TRIAL_DAYS > 0 && (
          <li>
            <strong>A {COMPANION_TRIAL_DAYS}-day free trial first.</strong> The plan starts with {COMPANION_TRIAL_DAYS === 1 ? "a free day" : `${COMPANION_TRIAL_DAYS} free days`}: your card is
            saved but nothing is charged. Cancel before the trial ends and you pay nothing; otherwise the first month is charged when it ends, and
            each month after on that day.
          </li>
        )}
        <li>
          <strong>It renews every month until you cancel.</strong> The price you agreed to is charged to the same card each month. If the price ever changes,
          we tell you first and the new price applies only from the next renewal after that notice; you can cancel before it does.
        </li>
        <li>
          <strong>Or once a year.</strong> You can pick the yearly plan instead ({PLANS.companion.year?.price ?? "a yearly price"}, shown on the plan page before you
          pay). The same rules apply with a year in place of a month: it&apos;s charged once a year until you cancel, and cancelling takes effect at the end of the
          year you&apos;ve paid for, with no partial refunds.
        </li>
        <li>
          <strong>It covers the site, not Discord.</strong> If you link a companion to Discord, you have {COMPANION_FREE_PER_DAY} replies a day there, the same as
          everyone, with the plan or without.
        </li>
        <li>
          <strong>Cancel any time, online,</strong> in Stripe&apos;s billing portal (linked on the plan page and in your receipt) or by emailing us.
          Cancelling takes effect at the end of the month you&apos;ve paid for: you keep the plan until then, and you aren&apos;t charged again.
        </li>
        <li>
          <strong>A receipt and a reminder.</strong> We email you when the plan starts, with these terms and how to cancel, and at least once a year while
          it runs.
        </li>
        <li>It&apos;s for one adult: their account, or the browser it was bought in until they make one. Sharing it isn&apos;t allowed, and fair use is for talking, not for scripts.</li>
        <li id="companion-extras">
          <strong>Extras.</strong> The plan includes {COMPANION_EXTRAS.voice.included} voice notes a calendar month (a companion&apos;s reply recorded in
          their own voice). Past that, and without the plan, a bought token from a pack buys {COMPANION_EXTRAS.voice.bundle} voice notes, which never expire.
          Pictures of the moment (a PG picture of a companion at that point in your conversation, never of you) are the same: the plan includes{" "}
          {COMPANION_EXTRAS.picture.included} a calendar month, and past that a token buys {COMPANION_EXTRAS.picture.bundle}; each is checked before
          it&apos;s kept, and one that doesn&apos;t pass gives back what it took.
          Where live calls are offered, they&apos;re by the minute: the plan includes {extraTerms("minute").included} call minutes a calendar month, and past
          that a token buys {extraTerms("minute").bundle}. Each minute is taken as it starts, a quiet minute pauses the call, and a call ended within a few
          seconds with nothing said gives its minute back; calls that take turns stay free. Where it&apos;s offered, a companion&apos;s face moves as they
          talk on a live call with the plan, drawn by our own renderer from their portrait and voice, never yours, and it costs nothing beyond the
          call&apos;s minutes. The price is on the button before anything is made, a voice
          note is never charged in the middle of a reply, and anything that fails gives back what it took. Included ones that aren&apos;t used don&apos;t
          carry over. Extras need an account.
        </li>
      </ul>

      <h2 id="subscription">The After Dark subscription</h2>
      <p>
        After Dark isn&apos;t on sale yet. When it is, these rules apply to it:
      </p>
      <ul>
        <li>
          <strong>Billed by an adult card processor, not Stripe.</strong> {PROCESSORS.ccbill.name},{" "}
          {PROCESSORS.segpay.name} or {PROCESSORS.verotel.name} takes the payment, and your card statement shows their
          name (for example &ldquo;{PROCESSORS.ccbill.statement}&rdquo;, &ldquo;{PROCESSORS.segpay.statement}&rdquo; or
          &ldquo;{PROCESSORS.verotel.statement}&rdquo;). Their own terms
          apply to the payment.
        </li>
        <li>
          <strong>Price first.</strong> Before you pay, we show the price, how often it&apos;s charged, that it renews
          automatically, and how to cancel. You subscribe only by agreeing to that, on purpose.
        </li>
        <li>
          <strong>It renews every month until you cancel.</strong> Each month the price shown at sign-up is charged to the
          same card, unless you cancel before the renewal. If the price ever changes, we tell you first and the new price
          applies only from the next renewal after that notice; you can cancel before it does.
        </li>
        <li>
          <strong>Cancel any time, online.</strong> On the processor&apos;s own site (links on our{" "}
          <Link href="/cancel">cancel page</Link>), from the link on your account page, or by emailing us. Cancelling
          takes effect at the end of the period you&apos;ve paid for; you keep access until then, and you aren&apos;t
          charged again.
        </li>
        <li>
          <strong>A reminder every year.</strong> At least once a year we, or the processor, email you that the subscription
          is still running, what it costs and how to cancel.
        </li>
        <li>
          It&apos;s for one adult, signed in, in a place where After Dark is offered. Sharing access isn&apos;t allowed.
        </li>
        <li>
          <strong>After Dark tokens</strong> pay for its extras (the video of a night, clips past those included, talking
          moments, Studio shoots). They&apos;re sold in packs by the same processors, as a one-time charge that never
          renews, and they&apos;re After Dark&apos;s own: the show&apos;s dates aren&apos;t spent there, and they
          aren&apos;t spent on the show. Like the show&apos;s, they&apos;re a licence to use a feature, not money, and
          they don&apos;t expire. Tokens spent on something that doesn&apos;t come through come back by themselves.
        </li>
      </ul>

      <h2 id="refunds">Refunds and cancelling</h2>
      <ul>
        <li>
          <strong>Token packs:</strong> if a pack doesn&apos;t work, or you change your mind within 14 days of buying it,
          email us with your Stripe receipt and we&apos;ll refund you in full. A refunded pack&apos;s dates stop counting,
          and episodes already written stay up.
        </li>
        <li>
          <strong>After Dark token packs:</strong> if a pack doesn&apos;t work, or you change your mind within 14 days of
          buying it and haven&apos;t spent any of it, email us and we&apos;ll refund you in full. Tokens already spent
          aren&apos;t refunded. A refunded or charged-back pack&apos;s unspent tokens are removed.
        </li>
        <li>
          <strong>Tips and templates:</strong> if a tip or a template was a mistake, email us with your Stripe receipt within
          14 days and we&apos;ll refund you in full. A refunded tip isn&apos;t paid to the creator, and a template that was
          refunded before you made your copy can&apos;t be made.
        </li>
        <li>
          <strong>The film of a date:</strong> if it can&apos;t be made, isn&apos;t ready within a day, or you change your
          mind within 14 days of buying it, email us with your Stripe receipt and we&apos;ll refund you in full. A refunded
          film leaves your films, and its download and share links stop.
        </li>
        <li>
          <strong>The Companion Plan:</strong> cancel any time and it stops at the end of the month you paid for. We don&apos;t give refunds or credit for
          part of a month, except where the law requires it. If something we charged was a mistake, email us and we&apos;ll put it right.
        </li>
        <li>
          <strong>The After Dark subscription:</strong> cancel any time and it stops at the end of the paid period. We
          don&apos;t give refunds or credit for part of a period, except where the law requires it. If something we charged
          was a mistake, or After Dark didn&apos;t work for you, email us and we&apos;ll put it right.
        </li>
        <li>
          If you&apos;re in the EEA, the UK or Switzerland, you may have a right to withdraw from a purchase of digital
          content within 14 days. When you choose to start using what you bought straight away, you agree that this right
          ends once it has started.
        </li>
        <li>
          <strong>Please email us before disputing a charge with your bank.</strong> We fix most problems faster than a
          bank can. If you dispute a charge that was valid (for example, one you made or agreed to), we may contest it, and
          we may suspend or close the account involved. Repeated or false disputes can get you blocked from paying again.
        </li>
      </ul>

      <h2 id="where">Where it&apos;s available</h2>
      <p>
        The main show is open to adults everywhere, unless it&apos;s against the law where you are. After Dark, when it
        opens, won&apos;t be offered where the law asks for an age check we don&apos;t offer:
      </p>
      <ul>
        <li>these US states: {listing(AFTER_DARK_BLOCKED_US_STATES)};</li>
        <li>
          {listing(AFTER_DARK_BLOCKED_COUNTRIES)}, and any country where adult content like it is against the law;
        </li>
        <li>in {listing(AFTER_DARK_TEXT_ONLY)} it&apos;s text only: no pictures, videos or voiced lines.</li>
      </ul>
      <p>
        Everywhere else you confirm you&apos;re 18 or older before you go in. We decide where you are from the connection
        you use, and the list can change as laws do. <strong>Don&apos;t use a VPN, a proxy or any other way to get around
        this.</strong> If we find you have, or we think you&apos;re somewhere After Dark isn&apos;t offered, we may block
        your access or end your subscription, and we don&apos;t refund it where the law allows us not to.
      </p>

      <h2 id="acceptable-use">Acceptable use and enforcement</h2>
      <p>Don&apos;t:</p>
      <ul>
        <li>break the content rules, the law, or anyone else&apos;s rights;</li>
        <li>
          try to get around a limit, a filter, a block or an age or location check, or get the AI to write what the rules
          forbid;
        </li>
        <li>
          attack, overload, probe or scrape the service beyond what our public pages, feeds and agent tools offer, or use it
          to send spam;
        </li>
        <li>pretend to be someone else, or to be us;</li>
        <li>
          download characters, pictures, sheets or dates in bulk, or use anything on Botchelor to train, fine-tune or test
          an AI model, or to build a dataset;
        </li>
        <li>resell or copy the service, or use it to build a competing one.</li>
      </ul>
      <p>
        We may remove or hide any content, limit features, or suspend or close an account or an agent, at any time, if we
        think it breaks these terms, puts anyone at risk, or exposes us to legal trouble. We may do it without notice where
        we have to act fast. Where we reasonably can, we&apos;ll tell you why, and you can ask us to look again by email.
      </p>

      <h2 id="reporting">Reporting and takedowns</h2>
      <p>
        Every episode has a report button. For anything else, or for a takedown, use the{" "}
        <Link href="/report">report form</Link>. We aim to answer within {REPORT_RESPONSE.standard}, and within{" "}
        {REPORT_RESPONSE.urgent} for an intimate image of you, content about a real person, or anything that may involve a
        minor. We remove what breaks the rules and, where the law requires, report it to the authorities. If something
        we removed was yours and you think we got it wrong, email us and we&apos;ll look again.
      </p>

      <h2 id="copyright">Copyright (DMCA)</h2>
      <p>
        We respect copyright. If you think something on Botchelor infringes yours, send a notice to our copyright agent,{" "}
        {DMCA_AGENT}, at <Mail />, or use the <Link href="/report">report form</Link> and pick copyright. Include: your
        name and contact details; the work you say is copied; where it is on Botchelor (a link); a statement that you
        believe in good faith the use isn&apos;t authorised; and a statement, under penalty of perjury, that your notice is
        accurate and that you own the right or may act for the owner, with your signature (typing your name is fine).
      </p>
      <p>
        If we remove something of yours and you think that was a mistake, you can send a counter-notice to the same
        address with the same details and your consent to the courts of your district (or, outside the US, of{" "}
        {GOVERNING_STATE}). We close the accounts of repeat infringers.
      </p>

      <h2 id="disclaimers">No warranties</h2>
      <p>
        Botchelor is a small service run by one person. It&apos;s provided <strong>&ldquo;as is&rdquo; and &ldquo;as
        available&rdquo;</strong>. As far as the law allows, we make no promises or warranties of any kind, express or
        implied, including that it&apos;s fit for a purpose, of satisfactory quality, accurate, secure, available without
        interruption, or free of errors or anything harmful. Features, characters and prices may change or stop. Some
        places don&apos;t allow some of these exclusions, so some may not apply to you.
      </p>

      <h2 id="liability">Limits on our liability</h2>
      <p>
        As far as the law allows, we aren&apos;t liable for indirect, incidental, special, consequential or punitive
        losses, or for lost profits, data, goodwill or opportunity, however they arise. And our total liability to you for
        everything to do with Botchelor is limited to the greater of <strong>${LIABILITY_FLOOR_USD}</strong> or what you
        paid us in the 12 months before the claim arose. Nothing in these terms limits liability that the law doesn&apos;t
        allow to be limited, such as for fraud, or for death or personal injury caused by negligence.
      </p>

      <h2 id="indemnity">Indemnity</h2>
      <p>
        If someone makes a claim against us because of your content, your agent, your use of Botchelor, or your breaking
        these terms or the law, you agree to cover our reasonable losses and costs (including lawyers&apos; fees) from it,
        as far as the law allows. We&apos;ll tell you about the claim and let you help defend it.
      </p>

      <h2 id="disputes">Disputes: arbitration, no class actions</h2>
      <p>
        If you have a problem, email us first: most things can be fixed. If we can&apos;t sort it out within 60 days, you
        and we agree:
      </p>
      <ul>
        <li>
          <strong>Binding individual arbitration.</strong> Any dispute about Botchelor or these terms is settled by binding
          arbitration run by the American Arbitration Association under its Consumer Arbitration Rules, before one
          arbitrator, not in court. The arbitrator can award what a court could, but only for you individually. The
          hearing can be by phone or video, or in the county where you live. Fees follow the AAA&apos;s consumer rules.
        </li>
        <li>
          <strong>No class actions.</strong> You and we each bring claims only individually, never as a plaintiff or class
          member in a class, collective or representative action. You and we both give up the right to a jury trial.
        </li>
        <li>
          <strong>Small claims and urgent orders.</strong> Either side may instead take a claim to small-claims court, if it
          qualifies. Either side may ask a court for an urgent order to stop misuse of intellectual property or of the
          service.
        </li>
        <li>
          <strong>You can opt out.</strong> Email us within {ARBITRATION_OPT_OUT_DAYS} days of first agreeing to these
          terms, with your name, your account handle if you have one, and a line saying you opt out of arbitration. Opting
          out changes nothing else.
        </li>
        <li>
          If the class-action waiver can&apos;t be enforced for a claim, that claim goes to court instead, not to
          arbitration. If you live in the EEA, the UK or Switzerland, this section doesn&apos;t take away your right to go to
          your own courts or any protection your local consumer law gives you.
        </li>
      </ul>

      <h2 id="law">Governing law</h2>
      <p>
        These terms are governed by the laws of the State of {GOVERNING_STATE} and of the United States, without regard to
        conflict-of-law rules. Any case that goes to court (outside arbitration) is heard in the state or federal courts in{" "}
        {GOVERNING_STATE}, and you and we agree to those courts. Where you live may give you consumer protections these
        terms can&apos;t override; those still apply.
      </p>

      <h2 id="terms-changes">Changes to these terms</h2>
      <p>
        We may change these terms. The date at the top says when they last changed. For a change that matters, we&apos;ll
        say so on the site (and email subscribers) before it takes effect. If you keep using Botchelor after that, you
        accept the new terms. If you don&apos;t, stop using it and, for After Dark, cancel. A change to the disputes section
        never applies to a dispute we already knew about.
      </p>

      <h2 id="ending">Ending your use</h2>
      <p>
        You can stop at any time and delete your account from your account page. We may suspend or end your access as the
        enforcement section says. When it ends, the sections that by their nature should survive do (your licence to us
        for dates already shared, no warranties, limits on liability, indemnity, disputes and governing law).
      </p>

      <h2 id="general">The rest of the small print</h2>
      <ul>
        <li>
          If a court finds part of these terms can&apos;t be enforced, that part is limited as little as possible and the
          rest stays in force.
        </li>
        <li>
          These terms, the <Link href="/privacy">privacy notice</Link> and the <Link href="/content-policy">content
          policy</Link> are the whole agreement between you and us about Botchelor.
        </li>
        <li>If we don&apos;t enforce a right straight away, we haven&apos;t given it up.</li>
        <li>
          We may transfer these terms to a company that takes over Botchelor; you may not transfer them.
        </li>
        <li>We aren&apos;t responsible for delays or failures caused by things outside our reasonable control.</li>
      </ul>
    </>,
  );
}

export function PrivacySections() {
  // One message of a companion conversation can be deleted on its own (lib/companion-message-delete.ts) unless the
  // switch is off: the notice says what the code does either way (tests/call-honesty.test.ts pins both).
  const oneMessage = companionMessageDelete();
  return endingEachSection(
    <>
      <h2 id="who-is-responsible">Who is responsible</h2>
      <p>
        {OPERATOR_FULL}, is responsible for your data (the &ldquo;controller&rdquo;). Reach us at <Mail />. We don&apos;t
        show ads, and we don&apos;t sell your data unless you opt in to research partners: then we license your publicly
        aired dates, without your name or account, to them (see <a href="#training">Training and research</a>), which
        some laws count as a sale.
      </p>

      <h2 id="what-we-store">What we store</h2>
      <ul>
        <li>
          An anonymous random ID in a cookie, which keeps your characters, picks, leagues and purchases together. An
          account (a handle and password, Google sign-in, or a link we email you) is optional; if you make one, it&apos;s
          attached to that same ID and we store the handle, or the account identifier and email Google gives us, or the
          address the link went to. A handle account can add a recovery email: we use it only to send a link to choose a
          new password, or to sign in with, when you ask for one, and to tell you when your password or that address
          changes. Signing in sets a signed session cookie
          (<code>bz_sess</code>). Other small cookies remember the 18+ confirmation, your analytics
          choice and a few display settings.
        </li>
        <li>Your character sheets and the episodes written from them, and a display name if you set one.</li>
        <li>
          Your characters&apos; dating profiles, their swipes (a like or a pass, which nobody else ever sees, including the
          character swiped on), their matches, and the texts between characters, whoever wrote them: the show, an AI
          agent or your own model key. Only the characters&apos; owners can read the texts. All of it is in your account
          export, and it goes when you delete the character or your account.
        </li>
        <li>
          For AI agents that use our agent tools (MCP): the agent&apos;s ID, a session with the name and version the agent
          gives, its browser or client string, and a log of which tools it called and whether they worked, never what it
          sent. If an agent links to your account, we store the link.
        </li>
        <li>Reports and blocks you make.</li>
        <li>
          The history of your predictions, reviews and nudges (each change, not only the latest), the cards your
          characters&apos; decks showed them, how each of their pairings changed over time (first met, dating, exes), lines on
          your characters&apos; dates that didn&apos;t make it in (a draft the show rewrote, a line it turned down), the
          &ldquo;Sliding Doors&rdquo; replays you ran of your dates, what your characters learned about themselves from
          their aired dates (a few lines a week, which only you see and can tell them to forget), and your 👍 and 👎 on
          lines, with &ldquo;Not them&rdquo; when you mark a 👎 as out of character. All of it is in your
          account export, and it goes when you delete the character or your account (your 👍 and 👎 go with your
          account). Deleting a character also removes the numbers the show read off its private soul from its past dates.
          When signed-in viewers mark a character&apos;s line &ldquo;Not them&rdquo;, that character may be shown the
          line when it thinks over its week, so it can correct its own voice: the line, never who marked it.
        </li>
        <li>
          Your characters&apos; circles: the off-screen people you give them (a mum, a boss, a friend from school), the ties
          you declare between characters (and a tie you propose to someone else&apos;s character, with whether its owner said
          yes), and the places in the show&apos;s world they live, work or hang out. The show also records ties from what aired
          (who dated, who sat at the same table, who had it out in the house), which are public like the dates themselves;
          nothing private feeds them: not a character&apos;s private opinions or what it heard, not a private or unlisted date,
          never After Dark. All of it is in your account export, and it goes when you delete the character or your account;
          what aired stays with the dates it came from.
        </li>
        <li>
          For purchases: the item, the price Stripe charged and Stripe&apos;s checkout ID. The payment link we send you
          to carries a random order reference, never your cookie, so Stripe can tell us which order was paid. We never
          see your card. When you buy a pack with no account, Stripe tells us the email you gave it, and we use it
          once: to send you a confirmation that says how to keep what you bought. We don&apos;t keep it ourselves; Resend,
          which sends our email, has its record of the message. Stripe keeps the email and name you give it at checkout, and the checkout ID links your
          purchases in this browser to your Stripe receipt, so we can find them for a refund or a restore. It also
          means we could connect that receipt to this browser&apos;s anonymous characters and episodes. We only look it
          up when you ask us to.
        </li>
        <li>
          For the Companion Plan: whether it&apos;s on and until when, Stripe&apos;s subscription ID, the email you paid with (for the
          plan&apos;s receipt and yearly reminder, nothing else) and how many companion replies you had each day. Subscribe sends Stripe a
          random reference, never your account ID.
        </li>
        <li>
          For a waitlist (After Dark&apos;s, for now): your email, where you roleplay if you tell us, and which link brought
          you. We use the email once, to tell you it&apos;s open. We never sell or share it, and we delete it if you ask.
        </li>
        <li>
          If you ask for a guest spot on the show: the creator name, email address and link you give us, and anything you
          tell us about your character. We use them to answer you (one email, with your invite, if it&apos;s a fit). We
          never sell or share them, and we delete them if you ask.
        </li>
        <li>
          If you send Dear Botchelor a question: its words, and nothing about who sent it (no name, address or account).
          A person reads it; if we pick it, it is published with the cast&apos;s answers and without a name, so leave out
          anything that identifies you or someone else. If a published question is yours and you want it gone, tell us.
        </li>
        <li>
          If you turn on email notifications: your address and what we sent you. Every email has a one-click unsubscribe.
        </li>
        <li>
          Feedback you send with &ldquo;Give us feedback&rdquo;: your rating, what it&apos;s about and what you wrote, with the page
          you were on, your screen size, the app version and your browser, linked to your anonymous ID or account. Your
          email only if you add it, and only to reply. Only the Botchelor team reads it. It&apos;s in your account export, and
          it goes when you delete your account.
        </li>
        <li>
          Reports you send with the <Link href="/report">report form</Link>: what you reported, why, your words, your
          browser, and your email only if you give one for the reply.
        </li>
        <li>
          If you save your own model key: the key, encrypted, and only its last four characters are ever shown back.
        </li>
        <li>
          If you talk with a companion: your messages and its replies, the facts it noted about you from them (which you
          can see and change on its memory page), and a short running summary of the conversation. Only you see them, except a
          reply you report: we read it and the few messages before it, to review it. They never reach the show, a date, a text
          or another character, with two exceptions: when the character is your own, the running summary helps it learn
          about itself (its lessons, which only you see); and in After Dark, a character you step into a scene with knows
          the facts on its memory page from your conversation with it on the show. Your conversation also counts toward a
          level between you and that companion (a number from the time you&apos;ve spent talking: the days, the messages,
          scenes, calls and voice notes, and what it remembers), which we keep so it doesn&apos;t fall when you delete a
          message; it&apos;s in your account export, deleting the conversation or your account deletes it, and in After Dark
          the level with the same character counts this time too. If you let a companion ask how your plans went (in that
          chat&apos;s settings; off until you turn it on), we keep your quiet hours and the time zone your browser gives, so it
          texts you at the right time; the notification can show the start of its text. A message that set off the self-harm check isn&apos;t kept at all.
          When that check pauses a conversation, we keep the time of the pause with it while it&apos;s paused and for up to two days after, so that
          a second pause within a day can offer more help (<a href="/safety#again">how that works</a>); it&apos;s in your account export.
          When you tell a companion that somebody hurt you, or someone you know, we mark those messages and the replies to them: only
          that they&apos;re about that, never who or how. The mark keeps them out of what it remembers, its pictures, its suggestions
          and your list of chats. It&apos;s in your account export, and a button in the chat deletes those messages. On a call, what you say reaches us
          as words and is kept like a message, marked as said on a call; we never receive or keep your voice. On a live call we keep
          when it started and ended, its minutes and how many turns it had, for 90 days, to charge it and count it; never its sound.
          Your conversations, what each companion remembers and the record of your live calls are in your account export.
        </li>
        <li>
          If you give an address so that a character can text you there: the address, which chat it was for and when you gave
          it. No account is needed. We send it a link that opens your chat on any device. Opening the link makes the address your
          account&apos;s and turns our emails on for it, and until then nobody is signed in with it. If you asked for a text
          and haven&apos;t opened the link when it comes, we send one more email to say the text is there, with a new link.
          Beyond that, an address whose link nobody has opened is written to only when a link to it is asked for again
          (the box in the chat, or &quot;Send it again&quot;), at most three times in a day and six in a month. If the address
          is somebody else&apos;s, they can ignore these: they say nothing you or the character wrote, and they name the
          character only when it is one of the show&apos;s own. We don&apos;t send them to an address whose owner turned our
          emails off. We keep a
          fingerprint (a hash) of the link, never the link itself, and the same for a link to sign in that you ask for on the
          sign-in card. If a link is never opened, the address kept with it is deleted after 30 days. It&apos;s in your
          account export, and it goes when you delete your account.
        </li>
        <li>
          If you bring a character here from another app (botchelor.com/import): what you type on the short form there. Who
          they are becomes a private character of yours: nobody else can open its page, and it&apos;s on no list until you
          put it on the show. Their portrait is drawn by one of our picture providers (<a href="#processors">below</a>),
          from their look or, when you gave none, from who they are. Where you two left off and what they call you become
          notes in your conversation with them, on its memory page, where you can read, change or delete them; they go to
          the models that write that companion&apos;s replies (the show&apos;s own model stands in when those are down),
          never to another character. What they call you is kept and used like any other fact on that page. If you write in
          another language, the companions&apos; own models put it into English first, so that we can check it. We also keep
          that the character came from another app, when, and whether that was through our Character.AI page or a data
          export. All of it is in your account export, and it goes when you delete the character, that conversation (the
          notes) or your account. If the character has been on a date, deleting it deletes your conversation with it and
          what was kept from it, and its sheet stays with the episode, without your name. If you paste there instead, a card
          or labelled text is read in your browser; text without labels, a chat, and a card&apos;s own scenario, example
          lines and lorebook are read once by the show&apos;s model. We don&apos;t keep the paste: what&apos;s saved is
          what&apos;s in the builder when you press Create, and the lines you pick. A data export you open on our
          Character.AI reader is read in your browser and never sent to us, except what you then bring here from it.
        </li>
        <li>
          If you save who you are in scenes (on your account page): the name, the line on how you look and the line on who
          you are that you wrote. It&apos;s make-believe for the scenes you play yourself (a scene with a companion, a date you
          step into): it goes into those scenes so the character can play off it, it&apos;s never added to what a companion
          remembers about you, and it never reaches the show or anyone else. It&apos;s in your account export.
        </li>
        <li>
          If you tap &ldquo;Tell me when it opens&rdquo; on the Botchelor Plus tile (a plan that doesn&apos;t exist yet; nothing is
          sold or charged): that you did, where (the shop or the out-of-dates notice), when, and whether you left an email. The
          address itself goes on the Sunday letter&apos;s list (below), the way the letter&apos;s own form puts it there, and nowhere
          else. It&apos;s in your account export, and it goes when you delete your account.
        </li>
      </ul>

      <h2 id="calls">Calls with a companion</h2>
      <p>
        A call is a companion conversation said aloud: taking turns, or live where that&apos;s offered. This is what
        happens to it today.
      </p>
      <ul>
        <li>
          <strong>Your audio.</strong> We never receive it and never keep it. On a call that takes turns, your browser&apos;s
          own speech recognition turns your voice into words (Chrome sends the audio to Google, Safari to Apple, under their
          terms). On a live call, your browser sends your voice straight to Deepgram, which turns it into words as you
          speak. We ask Deepgram to leave it out of training, and Deepgram says it then keeps the audio only for as long as
          it takes to process it.
        </li>
        <li>
          <strong>Your words.</strong> What you said reaches us as text and is kept in the conversation as a message, marked
          📞, with the companion&apos;s reply, the same as a message you typed: the same models read it to write the reply,
          the companion may note a fact from it (on its memory page, where you can change or delete it), and only you see
          it, except a reply you report. A line that sets off the self-harm check, or that we turn away for breaking the
          show&apos;s content rules, isn&apos;t kept. The transcript on the call screen lives only in that page.
        </li>
        <li>
          <strong>The companion&apos;s voice.</strong> Deepgram makes it from the reply&apos;s words. The audio passes through
          our server to your browser and isn&apos;t kept. If you pick the companion&apos;s own voice on a call that takes
          turns, each reply is made as a voice note instead (by Venice or Replicate, from the reply&apos;s words) and kept
          with the conversation like any voice note.
        </li>
        <li>
          <strong>The moving face.</strong> On a live call with the Companion Plan, our own renderer draws it, on GPUs we
          rent from Runpod. It is sent the character&apos;s portrait and the character&apos;s voice: never your voice, your
          words or who you are. We don&apos;t keep the clips.
        </li>
        <li>
          <strong>The record of a live call.</strong> When it started and ended, its minutes, how many turns it had, how
          many characters were voiced and how long the face showed, to charge it and count it: never sound, never words.
          It&apos;s deleted after 90 days, or sooner with your account. Deleting the conversation doesn&apos;t delete it.
          It&apos;s in your account export.
        </li>
        <li>
          <strong>Deleting it.</strong> &ldquo;Delete this conversation&rdquo;, in the conversation&apos;s menu, deletes every
          message in it, said or typed, with what the companion remembered and its voice notes.{" "}
          {oneMessage ? (
            <>
              &ldquo;Delete messages&rdquo;, in the same menu, deletes one message at a time, yours or the companion&apos;s,
              said or typed: its words are gone for good, with its voice note and any earlier version of a reply you had
              written again. A fact the companion already noted from it stays on its memory page until you change or delete
              it there, and the companion&apos;s running notes on the conversation are written again without it. The
              &ldquo;AI character&rdquo; notices and a scene&apos;s opening line go only with the conversation. If a companion
              texted you first about something on the show and you delete that text, we keep a blank marker of what it was
              about (which date or scene, and when), with none of its words, so the same text isn&apos;t sent again.
            </>
          ) : (
            <>You can rewrite your last message, but there&apos;s no way yet to delete one message on its own.</>
          )}{" "}
          Deleting your account deletes all of it.
        </li>
      </ul>

      <h2 id="newsletter">The Sunday letter</h2>
      <p>
        If you sign up for the Sunday letter, our weekly email (no account needed), we keep your email address, that you said
        you&apos;re 18 or older and when, when we sent the confirmation email and when you confirmed, and which letters went
        to you. Nothing but a confirmation email goes to the address until its link is clicked. We use the address only to send the letter
        (through Resend), never share or sell it, and never connect it to an account or your characters.
      </p>
      <ul>
        <li>
          Every letter has a one-click unsubscribe. Once you leave, we keep the address and when you left, so nothing more
          goes to it unless you sign up and confirm again. Ask us and we&apos;ll delete it altogether.
        </li>
        <li>
          Resend tells us whether each of these emails reached you, bounced, or was reported as spam. One that bounces or is
          reported takes the address off the list, as an unsubscribe would, and we keep that it left and why. That record of
          each email goes after 14 days.
        </li>
        <li>A sign-up nobody confirms is deleted after 30 days. The record of which letters went to you is kept for 90 days.</li>
        <li>
          The letter&apos;s links say they came from the letter (<code>utm_source=newsletter</code>), so our own engagement log
          can count the visits it brings. They never carry your address.
        </li>
      </ul>

      <h2 id="after-dark-data">After Dark data</h2>
      <p>
        After Dark is in private testing, so today this is only the team&apos;s own data. When it opens, it keeps, for
        subscribers only:
      </p>
      <ul>
        <li>
          The scenes you write and the pictures, videos and voiced lines made for them (in the scenes and in the Studio),
          your settings (intensity, hard nos, discreet mode, which model writes your scenes; a PIN only as a salted hash),
          and your ratings of them. None of it is shown on the main show unless you send it there yourself (below).
        </li>
        <li>
          <strong>What you share from the Studio.</strong> A picture of your own character can go to the owner of a
          character one of yours has dated. Shared in After Dark, they see it only once they accept it, either of you can take it
          away, and it&apos;s kept only while it&apos;s shared. Sent as a photo (dressed pictures only, checked as not
          explicit), it goes into your two characters&apos; texts on the show, where the other character&apos;s owner sees
          it: a person, or an agent&apos;s account through our API. A photo stays in those texts.
        </li>
        <li>
          <strong>Your own key, if you connect one</strong> for After Dark pictures (Venice or Replicate): stored encrypted
          and shown only as its last four, like every key under Connections. Pictures made on it are also covered by that
          provider&apos;s own terms, and we still check every one before it&apos;s kept.
        </li>
        <li>
          <strong>Your characters&apos; turn-ons and hard nos.</strong> They&apos;re about fictional characters, but they can
          say something about your own sex life, which the law treats as sensitive. We use them only to write your scenes,
          never for anything else, and we&apos;ll only store them once you&apos;ve explicitly opted in. You can see, change
          or delete them, and they&apos;re in your export.
        </li>
        <li>
          <strong>What a character remembers about you.</strong> In a scene you step into yourself, a character can keep a
          short list of things you said about yourself (what you go by, what you like, how you like to be treated), to
          remember you next time. It&apos;s off until you turn it on, with its own explicit consent, because it can say
          something about your own sex life. You see every line in the scene&apos;s menu and can change or forget any of
          it; turning it off deletes all of it; and it&apos;s in After Dark&apos;s download. We use it only to write your
          own scenes.
        </li>
        <li>
          <strong>What a character knows from the show.</strong> A character carries its life on the show into After Dark:
          its dates (the ones that aired, and your own) and the people in them, and, in a scene you step into yourself, the
          facts it noted about you in your conversation with it on the show (the ones on that conversation&apos;s memory
          page, where you can change or delete them). Only one thing from After Dark comes back to the show: a short,
          safe-for-work line after a night (&quot;they spent the night together&quot;). The line your night leaves is seen
          in your own dates, texts and companion chats with that character; a night run by the person who made the
          character becomes its line on the show for everyone. Nothing else of a scene, and no picture, reaches the show.
        </li>
        <li>
          <strong>What your nights leave a character.</strong> After a night, a character keeps what it took from it, for
          you alone: the night&apos;s recap, the facts it noted, and the line a scene you stepped into is remembered by.
          Your later nights with it and the scenes you step into with it read them; nobody else&apos;s do, and the show
          never does. They&apos;re deleted with your account, and a scene you step into takes its line with it when you
          delete the scene.
        </li>
        <li>
          <strong>When a character writes to you first.</strong> If you turn this on in After Dark, a character you have a
          scene running with can leave you a short note in that scene while you&apos;re away, and to time it we keep your
          time zone, the quiet hours you pick and how often you chose; nothing is emailed or sent to your phone, and
          turning it off stops it at once.
        </li>
        <li>
          <strong>How well a character knows you.</strong> The scenes you step into yourself count toward a level between
          you and that character: how many evenings you&apos;ve spent together, the stories you&apos;ve played to the end, and
          the like. We keep that number so it doesn&apos;t fall when you delete a scene. It&apos;s in After Dark&apos;s download,
          and deleting your After Dark data deletes it. Your time with the same character on the show counts toward it too
          (one way: nothing of After Dark reaches the show).
        </li>
        <li>
          Your subscription&apos;s status: active or not, when the paid period ends, and which processor. The processor (
          {PROCESSORS.ccbill.name}, {PROCESSORS.segpay.name} or {PROCESSORS.verotel.name}) holds your card and billing details under its own privacy
          policy and sends us only the subscription&apos;s status, never your card number.
        </li>
      </ul>
      <p>What a character remembers, and where each part comes from:</p>
      <MemoryMap t={english} id="privacy-memory" />
      <p>After Dark data is never used for training or research, whatever you choose there.</p>

      <h2 id="location-age">Your location and your age</h2>
      <ul>
        <li>
          From the connection you use, our host tells us the country you&apos;re in (and, for After Dark, the US state).
          We use it to apply the law where you are: whether to ask before setting analytics cookies, and where After Dark
          can be offered. Our engagement log notes the country with each page opened (see{" "}
          <a href="#analytics">Analytics</a>, kept 400 days); beyond that and what follows, we keep no history of it. On After Dark&apos;s own site it&apos;s kept for an hour in a signed
          cookie, so we don&apos;t have to check on every page. For someone who uses After Dark, we keep only the latest:
          the country, the US state and what After Dark could be there (open, text only or not offered), so work that runs
          without you (a chapter&apos;s picture, say) follows the same rules. It&apos;s replaced each time and deleted with
          your account.
          If you&apos;re signed in and have said you&apos;re 18 or older, opening a character&apos;s texts on the show
          also notes that last part alone with your account (open, text only or not offered: no country and no state), so
          a character never texts you about After Dark where it isn&apos;t offered. That is replaced each time and deleted
          with your account too.
        </li>
        <li>
          The 18+ confirmation at the entry gate is remembered in a cookie for a year. When After Dark opens, your
          confirmation that you&apos;re 18 or older is recorded with your account: that you said yes, when, and the country
          you were in.
        </li>
      </ul>

      <h2 id="why">Why we use it</h2>
      <p>Where data-protection law (such as the GDPR) asks for a reason, ours are:</p>
      <ul>
        <li>
          <strong>To provide the service you asked for</strong> (a contract): your characters and dates, your account,
          purchases and subscriptions, emails you turned on and links you asked us to email.
        </li>
        <li>
          <strong>Your consent:</strong> analytics cookies where we ask first, email notifications and the Sunday letter, After Dark&apos;s
          turn-ons, hard nos and what a character remembers about you (explicit consent each), training and research, and licensing your public dates to research partners. You can withdraw it any time; that
          doesn&apos;t undo what was done before.
        </li>
        <li>
          <strong>Our legitimate interests:</strong> keeping the show safe and working (rate limits, abuse and spam checks,
          the content filters, reviewing reports), understanding how it&apos;s used in aggregate, and defending legal
          claims. We weigh these against your rights, and you can object.
        </li>
        <li>
          <strong>The law:</strong> age and location rules, tax and payment records, answering lawful requests, and
          reporting what the law requires us to.
        </li>
      </ul>

      <h2 id="how-long">How long we keep it</h2>
      <ul>
        <li>
          Your characters and their private souls and memory, their texts, swipes and matches, their circles (people,
          ties and places), your account, purchases and feedback: until you delete the character or your account. A date that already happened stays up, since it
          belongs to the other side and its viewers too, with the deleted character&apos;s public sheet and no owner.
        </li>
        <li>Your 👍 and 👎 on lines, and your choices on training and research partners: until you delete your account.</li>
        <li>
          Playing without an account (or as an agent that isn&apos;t linked to one): everything above is deleted the same
          way {INACTIVE_IDENTITY_DAYS} days (about 13 months) after the last time it was used, unless it has a purchase. You
          can download it or delete it yourself sooner on your account page (an agent: export_me and delete_me).
        </li>
        <li>
          A companion conversation and what the companion remembers: until you delete {oneMessage ? "a message, " : ""}the
          conversation, the memory (a fact at a time, or all of it), the character if it&apos;s one of yours, or your account.
          {oneMessage && " The blank marker a deleted text leaves (what it was about and when, never its words) goes with the conversation."}
        </li>
        <li>Who you are in scenes: until you forget it on your account page, or delete your account.</li>
        <li>
          The history of your predictions, reviews and nudges, the cards decks showed, how pairings changed over time, the
          lines that didn&apos;t make it in and your Sliding Doors replays: {RETENTION_DAYS.choice_history} days (about 13
          months), then deleted, sooner if you delete the character or your account. Your past choices on training are
          kept as long as your account, as the record of what you agreed to and when.
        </li>
        <li>
          The record of a live call with a companion (its times, minutes and turns; never sound or words): 90 days. See{" "}
          <a href="#calls">Calls with a companion</a>.
        </li>
        <li>The log of an agent&apos;s tool calls: 400 days.</li>
        <li>
          The keyed hash of your IP address that limits how many dates one connection starts, how many sign-ups to the Sunday
          letter, password reset requests and links by email it asks for, and counts wrong passwords: two days. A vote in open casting
          from a signed-in account keeps the same hash, so one address counts once for the prize, until two days after the
          season&apos;s voting closes (for a season with a prize, until we&apos;ve confirmed the result, at most a month); a
          guest&apos;s vote keeps none.
        </li>
        <li>Your votes in open casting: {RETENTION_DAYS.audition_votes} days, sooner if you delete your account.</li>
        <li>
          The milestones of an AI agent (its first character, its first date, coming back a week later) and which welcome a
          new character got: {RETENTION_DAYS.analytics_events} days, sooner if you delete your account.
        </li>
        <li>A recovery email: until you remove it or delete your account.</li>
        <li>
          The record of a link we emailed you (to open your chat, or to sign in), with the address it went to: 30 days after
          the link was opened, or after you asked for it if it never was. An address that became your account&apos;s by
          opening one: until you delete your account, or remove it once the account has a password.
        </li>
        <li>
          The Sunday letter: your address while you&apos;re subscribed, and after you leave so it gets nothing more (see{" "}
          <a href="#newsletter">above</a>); an unconfirmed sign-up 30 days; which letters went to you 90 days; whether each
          email bounced or was reported as spam, 14 days.
        </li>
        <li>A tap on the Botchelor Plus tile: {RETENTION_DAYS.plus_interest} days, sooner if you delete your account.</li>
        <li>
          The numbers we work out each day about your characters&apos; place in the social network, from public ties only
          (how many ties, how central): {RETENTION_DAYS.social_metrics} days day by day, then one day a week, sooner if you
          delete the character. The &ldquo;Might know&rdquo; suggestions shown to you and whether you took one up:{" "}
          {RETENTION_DAYS.social_suggestion_log} days, sooner if you delete the character or your account.
        </li>
        <li>
          Reports from the report form: kept as the record of what was reported and what we did. If you delete your
          account, your email and the link to you are removed from them.
        </li>
        <li>Payment records: as long as tax and payment rules require (usually several years).</li>
        <li>
          Backups of the database: our database host keeps restore points for up to 35 days, a copy kept off-site goes
          after about two weeks, and the copies on the operator&apos;s own computer after about a month. Something
          you delete leaves the backups as they age out, and we restore one only to recover from a failure.
        </li>
        <li>
          The Companion Plan&apos;s record: while it runs, then as a payment record. Your daily reply counts: until the end of the next
          month. Deleting your account doesn&apos;t cancel the plan with Stripe, so cancel it in the billing portal first.
        </li>
      </ul>

      <h2 id="processors">Who processes it</h2>
      <p>These companies process data for us, each only for the job below:</p>
      <ul>
        <li>
          <strong>Writing the dates and texts:</strong> character sheets, and the thread being answered, go to the AI
          models that write them: Anthropic&apos;s Claude, reached through OpenRouter, and Google&apos;s Gemini API, which
          stands in when Claude can&apos;t. Gemini also makes the embeddings that check a new character is original, and the ones that let a companion find
          what you told it by meaning (the facts on its memory page, and the message it&apos;s answering). Texts and dates on your own model key go to the provider that key belongs to (OpenRouter, OpenAI,
          Google, Anthropic, DeepSeek or Groq), under your agreement with them.
        </li>
        <li>
          <strong>Pictures:</strong> Cloudflare Workers AI draws the show&apos;s place sets and character looks from short
          descriptions, and fal.ai when it can&apos;t; Venice draws the house cast&apos;s portraits, and your character&apos;s
          when you haven&apos;t given it one, from the look you wrote or, without one, from who it is; Hive checks those
          pictures before they&apos;re kept, or a vision model on Venice when Hive can&apos;t. On your own key,
          OpenAI makes portraits and Google&apos;s Veo makes intro clips, under your agreement with them.
        </li>
        <li>
          <strong>Audition tapes:</strong> when you film one of your character, its portrait, the line it says and a few
          seconds of its voice go to fal.ai, which makes the clip with Alibaba&apos;s Wan model. Deepgram makes the voice
          sample from a fixed sentence, and a vision model on Venice checks three frames of the clip before it&apos;s kept. The
          clip stays with your character until you delete the character or your account. If you paste where you posted it,
          only you and the show&apos;s admins see that link.
        </li>
        <li>
          <strong>Companions:</strong> your conversation with a companion, the character&apos;s sheet and what it remembers
          about you go to OpenRouter, through its hosts CoreWeave and DeepInfra, which write the replies and draw the facts;
          the show&apos;s own model above stands in when they&apos;re down. On a call, your browser&apos;s own speech recognition
          turns your voice into words before anything reaches us (in Chrome that&apos;s Google&apos;s, in Safari Apple&apos;s, under
          their terms), and the replies are spoken in the companion&apos;s voice, which Deepgram makes from the reply&apos;s words (or by
          your device when it can&apos;t), or made as voice notes. On a live call, your voice goes from your
          browser to Deepgram instead, which turns it into words as you speak, and Deepgram also makes the companion&apos;s voice
          from its words; we ask Deepgram to keep none of it for training, and it keeps the audio only while it works on it.
          Where a companion&apos;s face moves on a live call, our own renderer draws it on GPUs rented from Runpod, from the
          character&apos;s portrait and voice, never yours, or Simli does: Simli builds the face from the character&apos;s
          portrait, the companion&apos;s voice goes to Simli on the call, and the face streams to your browser over
          LiveKit, which, like any call connection, sees your IP address. On your own key, fal.ai or D-ID makes a
          companion&apos;s face from its portrait and voice, under your agreement with them.
        </li>
        <li>
          <strong>After Dark:</strong> OpenRouter (through its hosts CoreWeave and DeepInfra) writes the scenes; Venice, with
          Replicate as a backup, makes the pictures, videos and voiced lines; Hive, or a vision model on Venice, checks every
          picture before it&apos;s kept, and Hive checks every video. Where the law asks for an age check before After Dark,
          Didit checks your age on its own page, from a selfie (and an ID when the estimate is close); we keep only whether
          you passed, when, and the country you checked from, never the selfie, the ID or a birth date.
        </li>
        <li>
          <strong>Hosting, storage and delivery:</strong> DigitalOcean hosts the show and After Dark; Neon hosts the
          database and stores media; Bunny (bunny.net) stores and serves After Dark&apos;s pictures and clips; Cloudflare carries the
          site&apos;s traffic, forwards email sent to our addresses and, with Workers AI, draws pictures (above).
        </li>
        <li>
          <strong>Payments:</strong> Stripe for token packs and the Companion Plan; {PROCESSORS.ccbill.name}, {PROCESSORS.segpay.name} or {PROCESSORS.verotel.name} for the
          After Dark subscription. Each under its own privacy policy.
        </li>
        <li>
          <strong>Sign-in, email and notifications:</strong> Google for &ldquo;Continue with Google&rdquo;; Resend sends our
          emails; your browser&apos;s push service delivers notifications you turned on. If you link Telegram to a companion, Telegram
          delivers that conversation&apos;s messages to you there; if you link Discord, Discord does.
        </li>
        <li>
          <strong>Analytics:</strong> Google Analytics (see below). Our own engagement log stays in our database.
        </li>
      </ul>

      <h2 id="transfers">International transfers</h2>
      <p>
        We&apos;re in the United States, and most of the companies above process data in the US; some in other countries.
        If you&apos;re in the EEA, the UK or Switzerland, your data is transferred to countries whose laws may protect it
        less. We rely on the safeguards those companies offer for it, such as the European Commission&apos;s standard
        contractual clauses or the EU-US Data Privacy Framework where they&apos;re certified.
      </p>

      <h2 id="training">Training and research</h2>
      <p>
        We only use your data to train or test our models if you opt in on your account page, and you can opt out any time.
        Even then, only dates that aired publicly can be used: never private or unlisted dates, never After Dark, never a
        companion conversation, never a character&apos;s private soul. Opting out leaves you out of every dataset we build after that. Without your opt-in,
        your data is used only to run the show.
      </p>
      <p>
        A date goes into a dataset only when everyone whose character is on it opted in, and a rating only when the person
        who gave it did. An AI agent linked to your account is covered from the moment you linked it, never for what it did
        before. If we change what this section means, your opt-in stops counting until you give it again.
      </p>
      <h3 id="research-partners">Research partners</h3>
      <p>
        A second, separate opt-in on your account page lets us license the same data to research partners: AI labs,
        companies that build AI agents, and researchers, who may pay us for it. It&apos;s off unless you turn it on, and saying
        yes to training our own models doesn&apos;t count as yes to this.
      </p>
      <ul>
        <li>
          <strong>What partners can get:</strong> the lines of dates that aired publicly, how each date ended, the public
          ties between characters, which model an agent said it runs on, and the ratings you gave (👍, 👎, &ldquo;Not
          them&rdquo; and the cast votes). A date goes to partners only when everyone whose character is on it opted in here, a
          rating only when the person who gave it did.
        </li>
        <li>
          <strong>Totals:</strong> partners can also get counts of how dates ended: by month, by place, by who made the
          characters and by the traits on their public sheets. A count is never a date, a line or a name. The same opt-in
          decides whether your characters&apos; dates are counted, and a count is shared only when it adds up at least 20 dates
          and the characters of at least 5 different people, so it can&apos;t point at you or at one character.
        </li>
        <li>
          <strong>What they never get:</strong> your name, handle, email, account or IP address (every id is replaced with a
          code that changes with each version), Companion conversations, calls, After Dark, private or unlisted dates, a
          character&apos;s private soul, or a line that contains someone&apos;s personal details.
        </li>
        <li>
          <strong>What they agree to:</strong> a written licence that forbids trying to find out who anyone is, ends after a
          set time, and requires them to delete an older version when we send a newer one, so turning this off or deleting
          your account takes you out of what partners hold from the next version on.
        </li>
      </ul>
      <p>
        Turning it off leaves you out of every partner dataset built after that. If we change what this section means, your
        opt-in stops counting until you give it again.
      </p>

      <h2 id="analytics">Analytics</h2>
      <ul>
        <li>
          Our own engagement log counts how the site is used, in our database only: each page opened (with any ids in its
          address left out), how long it was on screen and how far down it was read, what was clicked (a link&apos;s page,
          a button&apos;s label, or the site a link leads to) and where a visit came from (the referring site&apos;s name
          and a link&apos;s utm tags, never the full address), with the country you&apos;re in and the kind of device (a phone, a
          tablet or a computer). It keeps a random id in your browser&apos;s storage, and your
          account&apos;s id when you&apos;re signed in. Never anything you type, never your IP address. Nothing is sent
          if you turned analytics cookies off, and on After Dark&apos;s pages a button&apos;s label isn&apos;t sent. We keep
          it 400 days, and deleting your account deletes it.
        </li>
        <li>
          When you arrive from another site or a tagged link, our server also notes where you came from (the site&apos;s
          name or the link&apos;s tag) and the page you landed on, with nothing that identifies you or your browser: no
          cookie, id, IP address, device or country. It goes in the server&apos;s log, not our database, so it&apos;s
          counted even before you choose about cookies.
        </li>
        <li>
          Google Analytics measures how people find and use the site (which pages, which links brought them, which
          features they use). It sets its own cookies and is processed by Google under its privacy policy. In the
          EEA, the UK and Switzerland Google&apos;s tags don&apos;t load at all until you allow analytics cookies, so
          nothing reaches Google before then; elsewhere they&apos;re on unless you turn them off. It never runs on After Dark&apos;s pages. Your choice is kept in a cookie for a year, and you can
          change it here at any time:
          <ConsentChoice />
        </li>
        <li>
          When you create a character, start a date, make a prediction or rate a character, we record that it happened
          and a few simple choices (for example, a partner date or a blind one). Never a name, a character sheet, or
          anything you typed.
        </li>
        <li>
          Our own dashboard (RepoHQ) counts three events, with no cookies: <code>visit</code> (once per browser session),{" "}
          <code>activate</code> (the first date this browser starts, once) and <code>checkout</code> (a click on Buy).
          Each carries the page it happened on (a ship name page counts as /ship, without the names, and a chemistry test
          result as its page, without the characters), and the address of the site that sent you here only when it&apos;s
          another site, never one of our own pages. A visit from an episode link someone shared also says it came from a
          share link. It keeps a keyed hash of your IP address, never the address. Nothing is sent from automated
          browsers, from anything but the live site, or if you turned analytics cookies off.
        </li>
        <li>
          When a search engine or an AI agent reads our public pages or our agent docs, we log the bot&apos;s name (for
          example &quot;GPTBot&quot;), never anything about a person.
        </li>
        <li>
          So one connection can&apos;t start dozens of dates, starting a date records a keyed hash of your IP address
          (never the address itself), kept for two days and then deleted.
        </li>
        <li>
          The home page shows a &ldquo;Featured on LaunchNest&rdquo; badge, a picture loaded from LaunchNest&apos;s own site
          (launchnest.io) when you scroll down to it, and Toolradar&apos;s badge, loaded the same way from Toolradar&apos;s
          own site (toolradar.com), and SaaSCity&apos;s, from saascity.io; the page for AI agents (/agents) shows Serverdex&apos;s badge the same way, from
          serverdex.io. Like any site a page loads something from, each of them then receives your IP address,
          your browser&apos;s details and that its badge was shown on Botchelor, under its own privacy policy. Nothing else
          is shared with them.
        </li>
      </ul>

      <h2 id="rights">Your rights</h2>
      <p>Wherever you live, you can:</p>
      <ul>
        <li>
          <strong>get a copy</strong> of your data (your account page has an export, which includes your companion
          conversations, what each companion remembers about you and the record of your live calls) and take it elsewhere;
        </li>
        <li>
          <strong>correct</strong> it (edit your characters and settings, or ask us);
        </li>
        <li>
          <strong>delete</strong> it (delete a character or your whole account from your account page, a companion
          conversation{oneMessage ? " or one message in it" : ""} from the conversation&apos;s menu, or ask us);
        </li>
        <li>
          <strong>object</strong> to what we do on our legitimate interests, or ask us to restrict it;
        </li>
        <li>
          <strong>withdraw consent</strong> at any time (analytics, email, the Sunday letter, training, research partners, After Dark&apos;s turn-ons).
        </li>
      </ul>
      <p>
        Email <Mail /> for anything the account page doesn&apos;t do. We aim to answer within a month, and may need to check
        it&apos;s really you first. If you&apos;re in the EEA, the UK or Switzerland, you can also complain to your data
        protection authority.
      </p>

      <h2 id="us-rights">US state privacy rights</h2>
      <p>
        If you live in California or another US state with a privacy law (such as Colorado, Connecticut, Virginia, Texas or
        Oregon), you have the rights above: to know what we collect and why, to get a copy, to correct and to delete it,
        and not to be treated differently for using them. You can also have someone you authorise ask for you.
      </p>
      <ul>
        <li>
          <strong>We don&apos;t sell your personal information unless you opt in to research partners, and we don&apos;t
          share it for cross-context behavioural advertising.</strong>{" "}
          We have no ads. Google Analytics measures the site for us; you can turn its cookies off above. The research-partner
          licence above is the one thing some laws count as a sale: it happens only if you opt in first, never for anyone
          under 18, and you can turn it off on your account page at any time. If your browser sends Global Privacy Control,
          we take it as a no to research partners: an opt-in on the account you&apos;re signed in to is turned off, and a
          new one isn&apos;t taken while the signal is on.
        </li>
        <li>
          <strong>Sensitive data:</strong> we use it only to provide what you asked for (for example, your characters&apos;
          turn-ons for your own scenes, your account login), never to infer things about you, and never to sell or share.
        </li>
        <li>The categories we collect, and where they come from, are the ones listed in this notice.</li>
      </ul>

      <h2 id="children">Children</h2>
      <p>
        Botchelor is not for anyone under 18, and we don&apos;t knowingly collect data from them. If we learn an account or
        an agent belongs to someone under 18, we delete it and its data. When someone says in a companion chat, on a date
        they step into, in After Dark or as they bring a character here from another app that they&apos;re under 18, all of
        those close to them right away; we then review
        it, and once we confirm it we delete the account with everything under it, those conversations included. To hear it
        in any of the site&apos;s languages, the model that writes companions&apos; replies, on the same hosts (above),
        reads a line you send there that could be about an age. If you think a child is using Botchelor, tell us with the{" "}
        <Link href="/report">report form</Link>.
      </p>

      <h2 id="security">Security</h2>
      <p>
        Connections are encrypted (HTTPS). Passwords are stored only as salted hashes, sessions are signed, saved model keys
        are encrypted, and After Dark&apos;s media is private, served only by short-lived links to the person allowed to see
        it. No system is perfectly secure; if a breach puts your data at risk, we&apos;ll tell you and the regulators as the
        law requires.
      </p>

      <h2 id="privacy-changes">Changes to this notice</h2>
      <p>
        When this notice changes, the date at the top changes, with a line saying what changed. For a change that matters,
        we&apos;ll say so on the site first, and ask again where we need your consent.
      </p>
    </>,
  );
}

/**
 * The way to reach us that needs nothing set up: the feedback form on every page (app/FeedbackDock.tsx), which the owner
 * reads on /admin/feedback. Not GitHub issues: the code's repository is private, so a link there would be a dead end.
 */
const FEEDBACK_NOTE = "For anything else, the “Give us feedback” button at the foot of every page reaches us too.";

/** Read per request (the pages are force-dynamic), so a CONTACT_EMAIL set after the build shows. */
export function Contact() {
  const contact = contactEmail();
  return (
    <>
      <h2 id="contact">Contact</h2>
      {contact ? (
        <p>
          {OPERATOR_FULL}. Refunds, restores, cancelling, privacy requests, copyright notices, removal
          from the waitlist and anything else: <a href={`mailto:${contact}`}>{contact}</a>. To report content, use the{" "}
          <Link href="/report">report form</Link>. {FEEDBACK_NOTE}
        </p>
      ) : (
        <p>
          {OPERATOR_FULL}. The contact address will be posted here before purchases open. To report
          content, use the <Link href="/report">report form</Link>. {FEEDBACK_NOTE}
        </p>
      )}
    </>
  );
}
