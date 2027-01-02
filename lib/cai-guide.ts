/**
 * "How to save your Character.AI characters and chats" (app/guides/save-character-ai, 2026-11-23): Character.AI is in a
 * court-supervised sale, and its own help page says a data export takes weeks. The guide answers "how do I keep my
 * stuff" with Character.AI's own words, each quoted exactly beside the page that says it, and then brings the character
 * over (/import?from=cai).
 *
 * Every fact here was read on Character.AI's own pages, the steps on CAI_GUIDE_CHECKED and the sale box on
 * CAI_SALE_CHECKED; the box also quotes the court's order on the sale, which says what becomes of the chats there and
 * which its posts don't mention. Nothing else goes on the page: not what the export holds (it doesn't say; the reader it
 * links, app/tools/character-ai-export, does), no third-party reporting, and no browser extension by name. The sale box
 * hides itself from CAI_GUIDE_SALE_UNTIL; the steps stay true after that and stay up.
 *
 * CAI_GUIDE=0 takes the page away (it 404s and leaves the sitemap) and the links to it. On by default.
 */
import { beforeUntil } from "./alternative-apps";
import { english, msg, type T } from "./i18n/translate";
import { IMPORT_CAI_PATH } from "./import-paths";

type Env = Record<string, string | undefined>;

/** CAI_GUIDE=0 turns the guide and the links to it off. On by default. */
export const caiGuideOn = (env: Env = process.env): boolean => env.CAI_GUIDE?.trim() !== "0";

/** The day the steps and the FAQ were read on Character.AI's own pages. */
export const CAI_GUIDE_CHECKED = "2026-11-23";
/** The day the sale box's quotes were read, on its blog and in the court's order. */
export const CAI_SALE_CHECKED = "2026-12-27";

/** The pages the guide quotes: Character.AI's own, and its court case's. Every external link on the page is one of these. */
export const CAI_SOURCES = {
  export: "https://support.character.ai/hc/en-us/articles/56967715028891-How-do-I-download-my-data",
  fields: "https://support.character.ai/hc/en-us/articles/50608869548699",
  definition: "https://support.character.ai/hc/en-us/articles/50609183646875",
  chats: "https://support.character.ai/hc/en-us/articles/15063858453659",
  privacy: "https://character.ai/privacy",
  privacyRequest: "https://support.character.ai/hc/en-us/requests/new",
  approval: "https://blog.character.ai/character-ai-receives-court-approval-for-sales-to-smirks-and-pangs-and-disney/",
  closing: "https://blog.character.ai/character-ai-announces-successful-completion-of-section-363-sales-auction/",
  buyer: "https://blog.character.ai/answers-to-frequently-asked-questions-from-smirks-and-pangs/",
  // Its case's public docket, where the order approving the sale is number 405 (filed December 22, 2026).
  order: "https://cases.stretto.com/CharTech/court-docket/",
} as const;

/** The hosts those links may be on. */
export const CAI_HOSTS: readonly string[] = ["character.ai", "support.character.ai", "blog.character.ai", "cases.stretto.com"];

/** Character.AI's words, exactly as its pages say them, and the court's as its order does. */
export const CAI_QUOTES = {
  exportTime: "exports can take 3-4 weeks to process",
  exportLink: "The link will be valid for 7 days from the time the email is sent",
  privacyRequest: "To request access to and/or a copy of certain information we hold about you (including in a portable and/or machine-readable format)",
  fieldsVisible: "Tagline and Description are visible to users; the Character Definition is optionally visible.",
  definitionSpecs: "Specs: 0–32,000 characters",
  chatsPrivate: "Creators can never see the conversations that you have with their Characters.",
  accountsKept: "most users will be able to access their accounts, characters and chat histories without interruption.",
  closing: "the Company anticipates closing the transactions on or about December 31, 2026.",
  // The order: paragraph 36, and the privacy commitments attached to it (405-3).
  chatsNeedYes: "the Buyer shall make a user’s chat content available for use on the platform only after that user affirmatively elects to preserve it.",
  chatsDeleted: "Any chat content of a user who declines to preserve it, or who has not made an election within thirty-six (36) months after the Closing Date, shall be permanently deleted.",
  // What "the Buyer shall not acquire": 405-3 counts doctors, nurses, therapists, psychologists, lawyers and CPAs.
  chatsLeftOut: "conversations of any users with chatbot characters that hold themselves out as Licensed Professionals",
  // Its buyer's words, on its blog.
  licensedGone: "Characters that fall under the new licensed professional policy will not be supported on the platform.",
  readOnly: "You will need to complete age verification for your account to stay available.",
} as const;

/** The line at the foot of every page of ours that names Character.AI. */
export const CAI_TRADEMARK = msg("Character.AI is a trademark of its owner. Botchelor isn't affiliated with or endorsed by Character.AI.");

/** Where to find Export Data, in Character.AI's own menu names. */
export const CAI_EXPORT_WEB = ["Profile", "Profile Settings", "Account", "Manage Account & Data", "Export Data"] as const;
export const CAI_EXPORT_APP = ["Profile", "Settings icon", "Legal & Privacy", "Export Data"] as const;

/**
 * The sale box shows until the start of this day (UTC), then hides itself: the route revalidates hourly, so no deploy.
 * It's the day after the nearest deadline in the order (February 18, 2027, for an account nobody has shown to be an
 * adult's). Read the order and Character.AI's pages again before moving it.
 */
export const CAI_GUIDE_SALE_UNTIL = "2027-02-19";
/** The line on when the sale should close goes earlier: by this day it has closed, or it's late. */
export const CAI_CLOSING_UNTIL = "2027-01-08";

export const caiSaleShown = (now: Date = new Date()): boolean => beforeUntil(CAI_GUIDE_SALE_UNTIL, now);
export const caiClosingShown = (now: Date = new Date()): boolean => beforeUntil(CAI_CLOSING_UNTIL, now);

/**
 * The FAQ, word for word in the page and in its FAQPage structured data. Nothing dated: it stays true. `history` is
 * importMemoriesOn() (lib/import-history.ts): the chat box is mentioned only while /import has it. `short` is bringOn()
 * (lib/bring.ts): whether /import opens on the short form, with the chat box folded under it.
 */
export function caiGuideFaq({ history, short }: { history: boolean; short: boolean }, t: T = english): { q: string; a: string }[] {
  const move = short
    ? t("Yes. What you copied is plain text, and you can paste it into any app that imports characters. On Botchelor, say who they are and where you two left off at {path}, and they text you first. You can paste the whole character there too, and the builder opens with them filled in.", { path: IMPORT_CAI_PATH })
    : t("Yes. What you copied is plain text, and you can paste it into any app that imports characters. On Botchelor, paste it at {path} and the builder opens with your character filled in.", { path: IMPORT_CAI_PATH });

  const chat = short
    ? t("A whole chat can come too, as up to eight short lines you pick: open “{fold}” there.", { fold: t("Or open them in the builder, for a date on the show") })
    : t("Paste a chat in the second box and they remember what mattered in it.");

  return [
    {
      q: t("How do I export my Character.AI data?"),
      a: t("On the website: {web}. In the app: {app}. The download link goes to your account's email address, and Character.AI's help page says “{link}”. It doesn't say what the export holds, so copy what matters to you by hand too.", { web: CAI_EXPORT_WEB.join(" → "), app: CAI_EXPORT_APP.join(" → "), link: CAI_QUOTES.exportLink }),
    },
    {
      q: t("How long does a Character.AI export take?"),
      a: t("Character.AI's help page says “{time}”, so request it as early as you can, and copy the characters and chats you care about yourself while you wait.", { time: CAI_QUOTES.exportTime }),
    },
    {
      q: t("Can I copy a character's definition?"),
      a: t("Yes, for a character you made: open its edit page and copy the Definition (up to 32,000 characters) along with its Name, Tagline, Description and Greeting. Character.AI's help center says “{fields}” A character someone else made may not show its Definition.", { fields: CAI_QUOTES.fieldsVisible }),
    },
    {
      q: t("Can I move my Character.AI character to another app?"),
      a: history ? `${move} ${chat}` : move,
    },
  ];
}
