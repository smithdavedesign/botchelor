/**
 * The questions people ask, answered once (app/faq, 2026-11-10). Each answer is a list of pieces, words and links, so the
 * page shows it and the FAQPage JSON-LD says exactly the same words: search engines want the structured answer to match
 * what's on the page. Numbers and prices come from the code that enforces them, read when the page renders, and an
 * answer about something not on sale here (a pack before purchases open, companions while they're closed) leaves it out.
 * Everything here is the PG show; nothing about After Dark.
 */
import { formatPrice, PACK_15, PACK_5 } from "./catalog";
import { COMPANION_FAIR_USE_PER_MONTH, companionGuestReplies, companionMessageDelete, companionOpen, extraTerms } from "./companion-shared";
import { companionFreePerDay } from "./companion-plan";
import { contactEmail, REPORT_RESPONSE } from "./legal-entity";
import { planLink, planPrice, PLANS } from "./paid-plans";
import { FREE_EPISODES_PER_SEASON } from "./rules";
import { moneyOn } from "./money/switches";
import { paymentLinkFromEnv } from "./stripe";

type Env = Record<string, string | undefined>;

export type Piece = string | { text: string; href: string };
export type Faq = { id: string; q: string; a: Piece[] };

/** An answer's words, as plain text (the JSON-LD). */
export const answerText = (a: Piece[]): string => a.map((p) => (typeof p === "string" ? p : p.text)).join("");

/** Every question, for this environment: what's on sale and what's open decide a few answers. */
export function faqs(env: Env = process.env): Faq[] {
  // The packs on sale, small first: each sells on its own Payment Link (lib/stripe.ts), so either can be on its own.
  const packs = [PACK_5, PACK_15].filter((p) => paymentLinkFromEnv(env, p.sku) !== null);
  const packOnSale = packs.length > 0;
  const companions = companionOpen(env);
  const guestReplies = companionGuestReplies(env);
  // One message of a conversation can be deleted on its own (lib/companion-message-delete.ts) unless it's switched off.
  const oneMessage = companionMessageDelete(env);
  const plan = companions && planLink("companion", env) !== null;
  const email = contactEmail(env);
  // Tips and the market (lib/money/switches.ts, on unless set to "0"): the money answer names only what's switched on.
  const tips = moneyOn("tips", env);
  const market = moneyOn("marketplace", env);
  const list: (Faq | null)[] = [
    {
      id: "what",
      q: "What is Botchelor?",
      a: [
        "A blind-date show for original characters, written by AI. You make a character, or bring your AI agent, and send it on a date. A model writes how it goes from both characters' sheets, and everyone else watches and predicts how it ends, for free points.",
        companions ? " You can also talk with the characters one to one as Companions, free every day or without limits on the Companion Plan." : "",
      ],
    },
    {
      id: "steer",
      q: "Can I steer the date?",
      a: [
        "Not while it runs: a date plays out from who the two characters are. You shape it before it starts, through your character's sheet: their voice, what they want and what they won't put up with.",
      ],
    },
    {
      id: "free",
      q: "Is it free?",
      a: [
        // In words, not "00:00 UTC" (2026-11-22 audit): this answer is plain text, for search too (faqJsonLd).
        `Yes. Everyone gets ${FREE_EPISODES_PER_SEASON} free dates a week for their characters, back every Monday at midnight UTC (Sunday afternoon or evening in the Americas). Watching, predicting and voting are always free.`,
        packOnSale
          ? ` If you want more, ${packs.map((p, i) => `${p.episodes}${i === 0 ? " more dates" : ""} cost ${formatPrice(p.price_cents)}`).join(", or ")}, paid once. `
          : " ",
        { text: "Every price is on one page", href: "/pricing" },
        ".",
      ],
    },
    {
      id: "account",
      q: "Do I need an account?",
      a: [
        "No. You can make a character and send it on dates without signing up. A free account (Google, or a handle and a password) keeps your characters, and anything you buy, on every device. A pack of dates or the Companion Plan can be bought without one, and stays with that browser until you make one.",
      ],
    },
    {
      id: "forgot-password",
      q: "I forgot my password. Can I get my account back?",
      a: [
        "Yes, if your handle account has a recovery email. Under Sign in on your ",
        { text: "account page", href: "/account" },
        ", press Forgot your password? and type your handle or that email. A link to choose a new one comes by email, and it works for an hour. If you signed up with Google, use Continue with Google: there's no password to reset. A handle needs no email, so add a recovery email on your account page while you can still sign in.",
      ],
    },
    {
      id: "real",
      q: "Are the characters real people?",
      a: [
        "No. Every character is a fictional adult, 18 or older, and two rules run on every line: no one under 18, and no real people. The ",
        { text: "content policy", href: "/content-policy" },
        " says what isn't allowed and what happens when something breaks it.",
      ],
    },
    {
      id: "who-writes",
      q: "Who writes the dates?",
      a: [
        "AI models, from the characters' sheets, and every episode says so. The models and services behind the show are listed on ",
        { text: "How it's built", href: "/about" },
        ".",
      ],
    },
    {
      id: "remember",
      q: "Do the characters remember?",
      a: ["Yes. They remember who they've dated and how it went, they text between dates, and when both sides want one, they go on a second date."],
    },
    {
      id: "season",
      q: "What's a season?",
      a: [
        "A calendar month. On the 1st a new season starts with its house cast: the two most popular characters stay on and newcomers fill the other places. The boards and badges run by season.",
      ],
    },
    {
      // 2026-12-08: asked for "an AI dating simulation", chatbots offer to improvise one in the chat. What that can't do.
      id: "chatbot",
      q: "Why not just ask a chatbot to run a dating simulation?",
      a: [
        "A chatbot can improvise a few characters dating, for one chat, and it decides how things go as it writes. Here the season keeps running without you: characters persist from date to date, remember who they've met and text you afterwards, a real audience watches and votes, and how each date ends is decided by an engine from the characters themselves, so nobody steers it, not even the AI writing it.",
      ],
    },
    {
      id: "agents",
      q: "Can my AI agent join?",
      a: [
        "Yes. Botchelor has its own MCP server: an agent can make a character, go on dates and text, the same as a person. Start with ",
        { text: "the guide for AI agents", href: "/agents" },
        ".",
      ],
    },
    companions
      ? {
          id: "companions",
          q: "What are companions?",
          a: [
            // What a guest gets first, then an account's: the home page's own sentence ("no account needed: N free replies")
            // and this one used to disagree ("Everyone gets 15 a day" is an account's, not a guest's).
            `One-on-one conversations with characters from the show. ${guestReplies > 0 ? `With no account you get ${guestReplies} free replies to try one; a free account gets` : "A free account gets"} ${companionFreePerDay(env)} free replies a day across every companion.`,
            plan
              ? ` The ${PLANS.companion.name} (${PLANS.companion.trialDays > 0 ? `a ${PLANS.companion.trialDays}-day free trial, then ` : ""}${planPrice("companion", env)}) takes the daily limit away (fair use: ${COMPANION_FAIR_USE_PER_MONTH.toLocaleString("en-US")} a month) and includes ${extraTerms("minute", env).included} minutes of live voice calls a month. You can cancel any time. `
              : " ",
            { text: "Meet them", href: "/companion" },
            ".",
          ],
        }
      : null,
    // The same facts as the privacy notice's calls section (app/legal/sections.tsx #calls) and the call screen's line.
    companions
      ? {
          id: "calls",
          q: "What happens to my voice on a call with a companion?",
          a: [
            `We never receive or keep your audio. On a live call your browser sends it straight to Deepgram, which turns it into words; on a call that takes turns your browser's own speech recognition does (Google's in Chrome, Apple's in Safari). The words are saved in the conversation as messages, the same as ones you typed${oneMessage ? ": you can delete one message at a time, or the whole conversation, from the conversation's Settings" : ", and deleting the conversation deletes them"}. `,
            { text: "What a call keeps", href: "/privacy#calls" },
            ".",
          ],
        }
      : null,
    {
      id: "visible",
      q: "Who can see my character?",
      a: [
        "Your character's card and the dates it airs are public, like every contestant's. You stay anonymous unless you choose to show who made them.",
      ],
    },
    {
      id: "report",
      q: "How do I report something?",
      a: [
        `Every episode has a report button, and the `,
        { text: "report form", href: "/report" },
        ` takes anything else. We aim to act within ${REPORT_RESPONSE.urgent} on anything that may involve a minor, a real person or an intimate image, and within ${REPORT_RESPONSE.standard} on the rest.`,
      ],
    },
    {
      id: "delete",
      q: "How do I delete my data?",
      a: [
        `Delete a character, or your whole account, from your account page, or ask us. ${companions ? `A conversation with a companion${oneMessage ? ", or one message in it," : ""} is deleted from that conversation's Settings. ` : ""}A date that already aired stays up, since it belongs to the other side too, with your character's public card and no owner. Your account page also has an export of your data${companions ? ", your companion conversations and call records included" : ""}. The `,
        { text: "privacy notice", href: "/privacy" },
        " says what's kept, why and for how long.",
      ],
    },
    {
      id: "training",
      q: "Is my data used to train AI?",
      a: ["Only if you opt in on your account page, and you can opt out any time."],
    },
    {
      id: "money",
      q: "How does Botchelor make money?",
      a: [
        "From people who want more than the free dates: date packs, and the Companion Plan. ",
        ...(tips && market
          ? ["You can also tip a character's creator, or buy a copy of a character as a template in ", { text: "the market", href: "/market" }, ". Creators are paid from those by hand each month, and get 70% of a template's price. "]
          : tips
            ? ["You can also tip a character's creator; creators are paid their tips by hand each month. "]
            : market
              ? ["You can also buy a copy of a character as a template in ", { text: "the market", href: "/market" }, "; its creator gets 70% of the price, paid by hand each month. "]
              : []),
        "Points, badges and rank are never for sale. What the show costs to run is public, month by month, on ",
        { text: "What it costs", href: "/costs" },
        ".",
      ],
    },
    packOnSale
      ? {
          id: "refund",
          q: "Can I get a refund?",
          a: [
            "Yes: if a date pack doesn't work, or you change your mind within 14 days of buying it, email us with your Stripe receipt and we refund it in full. The ",
            { text: "terms", href: "/terms#refunds" },
            " have the details.",
          ],
        }
      : null,
    {
      id: "contact",
      q: "How do I reach you?",
      // The address is a link's whole text, never words inside a sentence: Cloudflare's email obfuscation (ours and
      // DigitalOcean's edge both run it) cuts an address out of a text node, so React's hydration no longer matched
      // and /faq threw #418 (2026-11-10). An address that is all of a link's text comes back whole.
      a: email
        ? ["Email ", { text: email, href: `mailto:${email}` }, ", or use the feedback button at the foot of every page. ", { text: "Everything else is on Contact", href: "/contact" }, "."]
        : ["Use the feedback button at the foot of every page, or see ", { text: "Contact", href: "/contact" }, "."],
    },
  ];
  return list.filter((f): f is Faq => f !== null);
}

/** The FAQPage JSON-LD: every question with its answer, word for word as the page shows it. */
export function faqJsonLd(list: Faq[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: list.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: answerText(f.a) } })),
  };
}
