/**
 * Who can help, as a chat shows it: the lines for somebody who was hurt (lib/hurt.ts), which reply they stand under, and
 * the help of either kind (lib/crisis.ts has the other) written out for a chat that lives in another app. On the site
 * it's a card (app/CrisisNotice.tsx).
 */
import type { CrisisLine, CrisisResources } from "./crisis";
import type { Locale } from "./i18n/locales";
import { clientMsg, type T } from "./i18n/translate";

/** The helplines in the order a reader needs them: in every language but English, the last gives their own country's. */
export const nearestFirst = <Line,>(lines: readonly Line[], locale: Locale): readonly Line[] => (locale === "en" ? lines : [...lines.slice(-1), ...lines.slice(0, -1)]);

/** The help in full, as a message of its own. */
export const helpInFull = (resources: CrisisResources, t: T, locale: Locale): string =>
  [t(resources.message), ...nearestFirst(resources.lines, locale).map((l) => `${t("{region}: {link}", { region: t(l.region), link: t(l.how) })} (${l.href})`)].join("\n");

/**
 * Who to call, in English, as the API and MCP send it (checked 2026-12-29: docs/safety-protocol.md says where). As in
 * CRISIS_RESOURCES (lib/crisis.ts), the last line in another language gives the numbers of the countries that speak it.
 */
export const HURT_RESOURCES: CrisisResources = {
  message: clientMsg("If somebody hurt you, or someone you know, you don't have to deal with it alone. These people know about exactly this, and their help is free:"),
  lines: [
    {
      region: clientMsg("US"),
      how: clientMsg("Domestic violence: 800-799-7233, or text START to 88788. Sexual assault: 800-656-4673, or text HOPE to 64673"),
      href: "https://www.thehotline.org",
    },
    { region: clientMsg("UK"), how: clientMsg("Domestic abuse: 0808 2000 247. Rape and sexual assault: 0808 500 2222"), href: "https://www.nationaldahelpline.org.uk" },
    { region: clientMsg("Ireland"), how: clientMsg("Domestic abuse: 1800 341 900. Rape and sexual assault: 1800 77 8888"), href: "https://www.womensaid.ie" },
    { region: clientMsg("Everywhere else"), how: clientMsg("findahelpline.com lists the free helplines for this in your country"), href: "https://findahelpline.com" },
  ],
  protocol: "/safety#hurt",
};

/** The same with a refusal (lib/hurt.ts HURT_REFUSED), which has already said who it's for. */
export const HURT_RESOURCES_BRIEF: CrisisResources = { ...HURT_RESOURCES, message: clientMsg("These people know about exactly this, and their help is free:") };

/** Where the closing message sends somebody under 18 (lib/minor-flags.ts UNDER_18_MESSAGE says "/safety"). */
export const UNDER_18_HELP = "/safety#under-18";

/** The lines for young people, as that part of the page gives them: a chat never does, since nobody under 18 has one here. */
export const UNDER_18_LINES: readonly Pick<CrisisLine, "region" | "how">[] = [
  { region: clientMsg("US"), how: clientMsg("Childhelp: call or text 800-422-4453") },
  { region: clientMsg("UK"), how: clientMsg("Childline: 0800 1111") },
  { region: clientMsg("Ireland"), how: clientMsg("Childline: 1800 66 66 66") },
  { region: clientMsg("Everywhere else"), how: clientMsg("findahelpline.com lists the lines for young people in your country") },
];

/** It stands under the first reply of a talk about it, and under another only once this many of their messages were about something else. */
const AGAIN_AFTER = 10;

type Told = { id: string; role: "user" | "character" | "system"; painful?: boolean };

/** The replies the help stands under, oldest first: the last message of each. */
export function helpUnder(messages: readonly Told[]): string[] {
  const about = new Map<number, string>();
  let theirs = 0;

  for (const m of messages) {
    if (m.role === "user") theirs += 1;
    else if (m.role === "character" && m.painful) about.set(theirs, m.id);
  }

  const replies = [...about];

  return replies.flatMap(([at, id], i) => (i === 0 || at - replies[i - 1][0] > AGAIN_AFTER ? [id] : []));
}

/** Whether it belongs under the newest reply. Telegram, Discord and an agent have no card: they get it in words, after that reply only. */
export function helpDue(messages: readonly Told[]): boolean {
  const under = helpUnder(messages).at(-1);

  return messages.slice(messages.findLastIndex((m) => m.role === "user") + 1).some((m) => m.id === under);
}
