/**
 * Where a couple's next date goes when they planned it: what they agreed (lib/plans.ts agreedPlan, read from their last
 * date's own lines and the texts since) and what their plans after that date name (lib/places.ts planPlace). One rule for
 * the booking (lib/simulation.ts buildDate) and for what plan_second_date's preview promises (lib/second-date.ts), so the
 * two never disagree (#2538, the 2026-12-03-1651 run: the preview's note said a café, and the second date was booked at
 * date 1's hot air balloon).
 */
import type { Db } from "./db";
import type { Turn } from "./conversation";
import { agreedPlan, type AgreedPlan, type PlanText, withoutPlaceTalk } from "./plans";
import { planPlace } from "./places";
import type { End, Plan } from "./relationships";
import { isText, type ChainItem } from "./text-chain-shared";
import type { PlaceId } from "./venues";

/**
 * The plan they agreed to since their last date (lib/plans.ts, David 2026-10-18: "their plan could be an agreement
 * earlier in the conversation… if one agrees to do something, make it the plan"): the whole of the last date's own
 * conversation, then its morning after, then the texts after it. With no date yet, their whole chat (a match's first
 * texts plan the first date). Read newest first, so a later agreement wins, but an agreement made ON the date counts —
 * two characters who agree in act one to go back to someone's place no longer land somewhere random next time.
 *
 * #2538: an agreement in the texts since the date comes first (the most recent plan), and one read off the date's own
 * lines that names a place that date was at is dropped: talking about where you are ("the balloon!") isn't a plan to go
 * back there. Agreed by text, it is.
 */
export async function planFromChain(db: Db, chain: ChainItem[], lo: string, names: Record<End, string>): Promise<AgreedPlan | null> {
  const last = chain.reduce((at, item, i) => (item.kind === "date" ? i : at), -1);
  const since = (last < 0 ? chain : chain.slice(last + 1)).filter(isText).map((t) => ({ who: t.who, text: t.text }));
  const date = last < 0 ? null : chain[last];
  const inTexts = agreedPlan(since, names, since.length);
  if (inTexts) return { ...inTexts, from: "their_texts" };
  let said: PlanText[] = [];
  let there: PlaceId[] = [];
  if (date?.kind === "date") {
    const row = (
      await db.query<{ transcript: Turn[] | null; character_a: string; venue: PlaceId | null }>(
        `select transcript, character_a, setup->>'venue' as venue from episodes where id = $1`,
        [date.episode_id],
      )
    ).rows[0];
    said = (row?.transcript ?? []).map((t) => ({ who: ((t.side === "a") === (row!.character_a === lo) ? "lo" : "hi") as End, text: t.dialogue }));
    there = [row?.venue ?? null, ...(row?.transcript ?? []).map((t) => t.moved_to ?? null)].filter((v): v is PlaceId => Boolean(v));
  }
  const conversation = [...said, ...since];
  // #2592: any plan this finds holds a line of the date's own (a plan in the texts alone was found above), so it's read
  // the strict way a date's lines need.
  const plan = agreedPlan(conversation, names, conversation.length, true);
  if (!plan) return null;
  // #2508 (the 2026-12-02-0810 run: "Where the two agreed in their texts: A corner café", but nothing was agreed by text):
  // whether the lines that set it were their texts, or their last date's own lines.
  const texts = new Set(since.map((t) => t.text.slice(0, 200)));
  const from = plan.texts.every((t) => texts.has(t.text)) ? "their_texts" : "last_date";
  if (from === "last_date" && there.includes(plan.place)) return null;
  return { ...plan, from };
}

/**
 * Where the plans after a date (`followupOf`) put the next one, or null: the texts sent since it first (the most recent
 * plan), else every plan from it (its morning after, or a self-performed date's closing lines).
 */
export function plannedFromPlans(plans: readonly Pick<Plan, "text" | "by" | "episode_id" | "from">[], followupOf: string, names: Record<End, string>): PlaceId | null {
  return plannedPlanOf(plans, followupOf, names)?.place ?? null;
}

/** #2615: the place plannedFromPlans reads, with the plan that names it (its words, who said it and where). */
export type PlannedPlan = { place: PlaceId; text: string; by: End; from?: Plan["from"]; /** Its words wait for the airing (lib/relationships.ts planHeld): a note names its place and never quotes it. */ held?: boolean };

/**
 * #2615 (the 2026-12-04-0210 run: the preview said "Their texts' plan puts it at A corner café…" when nothing was texted):
 * plannedFromPlans' place, and the plan it came from: the newest one of the plans read that names that place by itself,
 * else the newest of them. So a note can say whose words they were and where they were said.
 */
export function plannedPlanOf(plans: readonly Pick<Plan, "text" | "by" | "episode_id" | "from">[], followupOf: string, names: Record<End, string>): PlannedPlan | null {
  const of = plans.filter((p) => p.episode_id === followupOf);
  const one = (p: (typeof of)[number]) => ({ text: withoutPlaceTalk(p.text), from: names[p.by], to: names[p.by === "lo" ? "hi" : "lo"] });
  const read = (xs: typeof of) => planPlace(xs.map(one));
  const texts = of.filter((p) => p.from === "texts");
  const used = texts.length && read(texts) ? texts : of;
  const place = read(used);
  if (!place || !used.length) return null;
  const plan = [...used].reverse().find((p) => planPlace([one(p)]) === place) ?? used[used.length - 1];
  return { place, text: plan.text, by: plan.by, ...(plan.from ? { from: plan.from } : {}) };
}

/** Where their plans put the next date, and from which plan. */
export type NextDatePlace = {
  /** The agreed plan that sets it (null when it's the plans' place, or nothing). */
  agreed: AgreedPlan | null;
  place: PlaceId | null;
  from: "agreed" | "plans" | null;
  /** Their plans named only where their last date was: the show deals somewhere new. */
  repeat?: PlaceId;
};

/**
 * The one rule (#2538): a plan agreed in their texts goes where it says, even back to where they were (they asked). A
 * plan read off the last date's own lines gives way to the place their plans since then name (newer). The plans' place is
 * never where the last date was (a running joke about coffee kept Cass and Dex in the same café for 7 of 15 dates).
 */
export function nextDatePlace(p: { agreed: AgreedPlan | null; planned: PlaceId | null; lastVenue: PlaceId | string | null | undefined }): NextDatePlace {
  const planned = p.planned && p.planned !== p.lastVenue ? p.planned : null;
  if (p.agreed && !(p.agreed.from === "last_date" && planned)) return { agreed: p.agreed, place: p.agreed.place, from: "agreed" };
  if (planned) return { agreed: null, place: planned, from: "plans" };
  return { agreed: null, place: null, from: null, ...(p.planned ? { repeat: p.planned } : {}) };
}
