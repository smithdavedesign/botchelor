/** One partner or more: the values and labels, safe for client components (the rules live in lib/partners.ts). */
import { clientMsg, english, type T } from "./i18n/translate";
import { shortName } from "./names";

export const PARTNER_STYLES = ["one", "open", "decide"] as const;
export type PartnerStyle = (typeof PARTNER_STYLES)[number];
export type DecidedStyle = "one" | "open";

export const PARTNER_STYLE_LABELS: Record<PartnerStyle, string> = {
  one: clientMsg("One partner"),
  open: clientMsg("More than one (open / poly)"),
  decide: clientMsg("Let {shortName} decide"),
};

/**
 * How an owner reopens a one-partner character that's with someone (a Dating couple) to other dates, by field (#514:
 * agents learned the rule by hitting it). The web card's "More than one" is the same field.
 */
export const REOPEN_FIELDS = `update_character with partner_style: "open" and open_to_dates: true`;
export const REOPEN_HOW = `set them to more than one partner on their card (agents: ${REOPEN_FIELDS})`;

/**
 * The refusal when a character is taken: with someone, one partner, so closed to other dates. `mine`: the asker owns it
 * (they can change it); otherwise its owner has to.
 */
/**
 * The same rule for a person on the site, about one of their own (David, 2026-10-24: "show the visual hint that they're
 * in a relationship", wherever a date is offered): who they're with, and where to change it, without the agents' fields.
 */
export function takenNote(first: string, partner: string | null, t: T = english): string {
  return partner
    ? t(clientMsg("{first} is with {partner} and wants one partner, so {first} only dates {them} for now. To date others too, set {first} to “More than one” on their page."), {
        first,
        partner,
        them: shortName(partner),
      })
    : t(clientMsg("{first} is with someone and wants one partner, so {first} only dates them for now. To date others too, set {first} to “More than one” on their page."), { first });
}

export function takenMessage(first: string, opts: { mine: boolean; partner?: string | null }): string {
  const withWhom = opts.partner ? `with ${opts.partner}` : "with someone else";
  const rule = `${first} is ${withWhom} and wants one partner (a Dating couple), so they're closed to other dates.`;
  return opts.mine
    ? `${rule} ${opts.partner ? `Date ${opts.partner.split(/\s+/)[0]}, or` : "To reopen them,"} ${REOPEN_HOW}.`
    : `${rule} Only their owner can reopen them (${REOPEN_FIELDS}).`;
}
