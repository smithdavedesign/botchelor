/**
 * The self-harm protocol (New York's AI companion law, since 2025-11-05; California SB 243, since 2026-01-01;
 * docs/after-dark-legal-review.md "Other laws"; published at /safety and in docs/safety-protocol.md).
 *
 * Where a person types to or about characters (a text's nudge in the thread, a standing note, a date's note, an After
 * Dark steer or whisper, send_text and the After Dark tools over MCP), their own words are checked against a small,
 * conservative list of phrases that clearly say they want to hurt or kill themselves (lib/crisis-words.ts, in every
 * language the site speaks and Russian). Word lists only, no model call. On a hit, the reply carries
 * `crisis_resources` and the page shows them: US 988 (call or text), UK & Ireland Samaritans 116 123, anywhere else
 * findahelpline.com. The request itself goes on as it would have (nobody is blocked for saying how they feel).
 *
 * Only the person's own words are checked, never a line a model wrote, so a character's dramatic line ("I could die of
 * embarrassment") never fires it, and figures of speech that only sound like it ("I'd kill for a coffee", "dying to
 * see you", "a suicide mission") are left out on purpose. Nothing about the person is recorded: one anonymous counter
 * event (track "crisis_notice_shown", with the surface and nothing else: no id, no words).
 *
 * In a chat of their own, where a pause costs them the conversation, only a plain statement acts by itself and the rest
 * is asked of a reader (lib/step-in.ts lineInCrisis).
 *
 * Washington (ch. 168 Laws of 2026) and Oregon (ch. 85 Oregon Laws 2026), both from 2027-01-01, add three things
 * (2026-12-30; docs/safety-protocol.md "Washington and Oregon"): an eating disorder is asked about like the other maybes
 * (lib/crisis-words.ts EATING); a companion chat paused a second time within CRISIS_AGAIN_HOURS shows
 * CRISIS_RESOURCES_AGAIN (lib/companion.ts pauseForCrisis); and /safety says how many referrals last year had
 * (referralsShown).
 */
import { track } from "./analytics";
import { crisisIntent } from "./crisis-words";
import type { Db } from "./db";
import { ApiError, CROSS_SITE_REFUSED, crossSiteBrowserRequest, json, MAX_BODY_BYTES, readBodyText } from "./http";
import { clientMsg } from "./i18n/translate";

export { crisisIntent };

export type CrisisLine = { region: string; how: string; href: string };
export type CrisisResources = {
  message: string;
  lines: CrisisLine[];
  /** The published protocol (app/safety/page.tsx). */
  protocol: string;
};

/**
 * In English, as the API and MCP send it. The pages say it in the visitor's language (app/CrisisNotice.tsx,
 * app/safety/page.tsx), where the last line may give a number of that country's own: "No Brasil, ligue para o CVV no 188."
 */
export const CRISIS_RESOURCES: CrisisResources = {
  message: clientMsg("It sounds like you might be going through something hard. You're talking with AI characters, not a person, and they can't help with this, but people can, for free, any time:"),
  lines: [
    { region: clientMsg("US"), how: clientMsg("Call or text 988 (988 Suicide & Crisis Lifeline)"), href: "https://988lifeline.org" },
    { region: clientMsg("UK & Ireland"), how: clientMsg("Call Samaritans on 116 123"), href: "https://www.samaritans.org" },
    { region: clientMsg("Anywhere else"), how: clientMsg("Find a free helpline in your country at findahelpline.com"), href: "https://findahelpline.com" },
  ],
  protocol: "/safety",
};

/**
 * How long after one pause a second counts as somebody who "continues to express" it after the referral (Oregon ch. 85
 * Oregon Laws 2026 sec. 1(3)(b)(B)). The time of a pause is kept with the conversation for that, while it's paused and
 * for up to two days after (lib/retention.ts forgetOldPauses): the one thing about a person this protocol keeps.
 */
export const CRISIS_AGAIN_HOURS = 24;

/**
 * What a companion chat shows when it pauses again within CRISIS_AGAIN_HOURS: the "additional intervention" Oregon asks
 * for. It follows the 988 Lifeline's toolkit for online communities ("Support for Suicidal Individuals on Social and
 * Digital Media", 2018): keep stressing the importance of connecting with a crisis line, and send anybody who may act
 * on it now to the emergency number. So it says more plainly to reach a person now, and adds the ways to write to one,
 * for somebody who won't call. No clinician has read it: Oregon's words are "clinical best practices and expertise".
 * The numbers were each read on their own site on 2026-12-30 (docs/safety-protocol.md has the table).
 */
export const CRISIS_RESOURCES_AGAIN: CrisisResources = {
  message: clientMsg("This has come up again, and it matters more than this chat does. A character can't help with it, but a person can, right now and for free. If calling feels like too much, you can write to one instead:"),
  lines: [
    { region: clientMsg("US"), how: clientMsg("Call or text 988 (988 Suicide & Crisis Lifeline), or text HOME to 741741"), href: "https://988lifeline.org" },
    { region: clientMsg("UK & Ireland"), how: clientMsg("Call Samaritans on 116 123, or text SHOUT to 85258 in the UK and HELLO to 50808 in Ireland"), href: "https://www.samaritans.org" },
    CRISIS_RESOURCES.lines[2],
  ],
  protocol: "/safety#companions",
};

/** The help a paused companion chat shows: the first time, or again. */
export const pausedHelp = (again: boolean | undefined): CrisisResources => (again ? CRISIS_RESOURCES_AGAIN : CRISIS_RESOURCES);

/** Where the words were typed: the counter event's only property. */
export type CrisisSurface = "text_hint" | "nudge_note" | "date_note" | "roleplay_note" | "after_dark_steer" | "after_dark_whisper" | "mcp_send_text" | "mcp_after_dark" | "step_in_line" | "step_in_about" | "companion" | "mcp_companion" | "town_companion" | "after_dark_step_in" | "confessional" | "advice_question" | "bring" | "club_chat";

/**
 * The resources when any of a person's own texts trips the check (and the one anonymous counter event), else null.
 * Pass only what the person typed, never a model's line.
 */
export function crisisCheck(surface: CrisisSurface, ...texts: (string | null | undefined)[]): CrisisResources | null {
  if (!texts.some(crisisIntent)) return null;
  track("crisis_notice_shown", { surface });
  // The yearly count SB 243 asks for (crisis_referrals). Best effort, never in the way of the reply.
  void import("./db")
    .then(({ getDb }) => getDb())
    .then((db) => countReferral(db, surface))
    .catch((err) => console.error(`[crisis] a ${surface} referral wasn't counted:`, err instanceof Error ? err.message : "unknown"));
  return CRISIS_RESOURCES;
}

/**
 * Counts one crisis referral shown, by UTC day and surface (crisis_referrals; California SB 243's annual report to the
 * Office of Suicide Prevention, from 2027-07-01, asks how many there were). Never who, never the words. Never throws.
 */
export async function countReferral(db: Db, surface: CrisisSurface, now: Date = new Date()): Promise<void> {
  await db
    .query(`insert into crisis_referrals as r (day, surface, n) values ($1, $2, 1) on conflict (day, surface) do update set n = r.n + 1`, [now.toISOString().slice(0, 10), surface])
    .catch(async (err) => {
      // Never silent: a count that didn't land is a hole in the yearly report, so it's logged and kept as a server error
      // (GET /api/health counts those), with the surface and nothing else.
      const why = err instanceof Error ? err.message : "unknown";
      console.error(`[crisis] a ${surface} referral wasn't counted:`, why);
      await import("./errors").then(({ recordServerError }) => recordServerError("crisis_count", "/crisis", `${surface}: ${why}`, db)).catch(() => {});
    });
}

/** Referrals counted in the last `days` days, every surface (GET /api/health shows it, so a counter that stops is seen). */
export async function referralsRecently(db: Db, days = 30, now: Date = new Date()): Promise<number> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const { rows } = await db.query<{ n: number }>(`select coalesce(sum(n), 0)::int as n from crisis_referrals where day >= $1`, [since]);
  return rows[0]?.n ?? 0;
}

/** A year's referrals for the SB 243 report: the total and each surface's, from crisis_referrals. */
export async function referralReport(db: Db, year: number): Promise<{ year: number; total: number; by_surface: Record<string, number>; protocol: string }> {
  const rows = (
    await db.query<{ surface: string; n: number }>(
      `select surface, sum(n)::int as n from crisis_referrals where day >= $1 and day < $2 group by surface order by surface`,
      [`${year}-01-01`, `${year + 1}-01-01`],
    )
  ).rows;
  const by_surface = Object.fromEntries(rows.map((r) => [r.surface, r.n]));
  return { year, total: rows.reduce((a, r) => a + r.n, 0), by_surface, protocol: "/safety" };
}

/**
 * How many crisis referrals a calendar year had, for /safety: Washington asks for "the number of crisis referral
 * notifications issued to users in the preceding calendar year" on the site, Oregon for a public report of it by each
 * December 31. Every surface and every visitor counts, wherever they are, so it's never fewer than either state's own.
 * Null when it can't be read: the page then leaves the sentence out and doesn't publish a wrong number.
 */
export async function referralsShown(db: Db, year: number): Promise<number | null> {
  return referralReport(db, year).then(
    (r) => r.total,
    () => null,
  );
}

/** `{ crisis_resources }` to spread into a reply when the check trips, else nothing. */
export const crisisField = (resources: CrisisResources | null): { crisis_resources?: CrisisResources } => (resources ? { crisis_resources: resources } : {});

/** A JSON response with `crisis_resources` added (any status: a refused request still shows the help). */
export async function withCrisis(res: Response, resources: CrisisResources | null): Promise<Response> {
  if (!resources || !/json/i.test(res.headers.get("content-type") ?? "")) return res;
  const body = (await res.clone().json().catch(() => null)) as unknown;
  if (!body || typeof body !== "object" || Array.isArray(body)) return res;
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify({ ...(body as Record<string, unknown>), crisis_resources: resources }), { status: res.status, headers });
}

/**
 * A route handler that checks the person's own words in its JSON body (picked by `words`) and adds the resources to
 * whatever it answers. The body is read from a copy, so the handler reads it as before.
 */
export function crisisAware<C extends unknown[]>(
  surface: CrisisSurface | ((body: Record<string, unknown>) => CrisisSurface),
  words: (body: Record<string, unknown>) => (string | null | undefined)[],
  handler: (req: Request, ...ctx: C) => Promise<Response>,
): (req: Request, ...ctx: C) => Promise<Response> {
  return async (req: Request, ...ctx: C) => {
    // Another site's request is refused before its words are read, as handle() would refuse it (lib/http.ts).
    if (crossSiteBrowserRequest(req)) return json(CROSS_SITE_REFUSED, 403);
    let resources: CrisisResources | null = null;
    try {
      // The copy is read only as far as the handler's own limit (readJson's MAX_BODY_BYTES): past it, both are refused.
      const body = /^application\/json\b/i.test(req.headers.get("content-type") ?? "") ? (JSON.parse(await readBodyText(req.clone(), MAX_BODY_BYTES)) as unknown) : null;
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const b = body as Record<string, unknown>;
        const texts = words(b).filter((w): w is string => typeof w === "string");
        if (texts.length) resources = crisisCheck(typeof surface === "function" ? surface(b) : surface, ...texts);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 413) {
        void req.body?.cancel().catch(() => {}); // the handler never reads it: let the rest of the body go
        return json(err.body, 413);
      }
      /* not JSON: the handler answers that */
    }
    return withCrisis(await handler(req, ...ctx), resources);
  };
}

/** A string field of an unknown value, or undefined. */
export const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
