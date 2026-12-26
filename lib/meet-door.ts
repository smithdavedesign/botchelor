/**
 * The /meet front door (docs/PRDs/walkable-heartsease.md, "How we'll know"): the one answer behind botchelor.com/meet and
 * botchelor.com/meet/<who> (app/meet/route.ts, app/meet/[who]/route.ts), the address the daily clips end on. It sends a
 * visitor through one of two doors, the walkable street or the plain page that opens on someone's texts: each new
 * visitor is dealt one at random and keeps it for good (a cookie, lib/town-meet-split.ts), and every visit is counted
 * with no consent needed, numbers only, by door, channel and person (lib/landing-counts.ts), so the doors can be
 * compared fairly.
 *
 * - /meet/<who> names the person, by the tail /text/<who> takes. The plain door lands where /text/<who> lands; the town
 *   door lands on the street they are on, and the page walks straight up to them (?find=). Both are tagged with the
 *   channel (?s=) and utm_content=meet-text or meet-town, so the engagement log tells the doors apart on every later event.
 * - Bare /meet is /meet/<the season's lead> when a stranger can text the lead; with no such lead it deals the two doors
 *   as it always did: the first street, or the cast.
 * - Kept out of the test, and sent exactly where /text/<who> sends them: an address naming someone nobody can text or
 *   find in town (a premium character, a name that is nobody), or a read that failed. Counted as /meet/out.
 * - With the town closed (TOWN=0), everyone goes where /text/<who> sends them, with no tag of the test's. Counted as
 *   /meet/off.
 * - A link unfurler, a crawler, a prefetch or a HEAD isn't a visitor: it is never dealt, counted or given a cookie. It
 *   gets the door its cookie names, or else where /text/<who> sends it (so a clip's link preview is the person's page).
 */
import { track } from "./analytics";
import { detectBot } from "./bots";
import { clipLead, clipSeason, clipSource, cleanWho, resolveMeetTarget, textLanding, textSlug, type MeetTarget } from "./clip-text";
import { getDb, type Db } from "./db";
import { prefetchOnly } from "./landing";
import { countMeetArrival, meetArrivalPath } from "./landing-counts";
import { logSoft } from "./soft";
import { townOn } from "./town-map";
import { sharedTownFacts, type TownFacts } from "./town-now";
import { meetArm, meetArmOf, meetCookie, meetLanding, meetStop, meetWho, type MeetArm, type MeetStop } from "./town-meet-split";

/** What the door reads, each swappable in tests: the database, the town as it is, the roll, the switches and the clock. */
export type MeetDeps = {
  db?: () => Promise<Db>;
  facts?: (db: Db, now: Date) => Promise<TownFacts>;
  roll?: () => number;
  env?: Record<string, string | undefined>;
  now?: Date;
};

/** The answer to a GET of /meet (`rawWho` null) or /meet/<who> (the tail as it came): always a 307, never kept. */
export async function meetDoor(req: Request, rawWho: string | null, deps: MeetDeps = {}): Promise<Response> {
  const env = deps.env ?? process.env;
  const now = deps.now ?? new Date();
  const url = new URL(req.url);
  const source = clipSource(url.searchParams.get("s") ?? url.searchParams.get("utm_source"));
  const season = clipSeason(now);
  const had = meetArmOf(req.headers.get("cookie"));
  const visit = req.method === "GET" && !prefetchOnly(req.headers) && !detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"));
  const open = townOn(env);
  const bare = rawWho === null;
  const who = rawWho === null ? null : cleanWho(rawWho);

  // Who the address is about, and where in town they can be walked up to.
  let target: MeetTarget | null = null;
  let stop: MeetStop | null = null;
  let failed = false;

  try {
    const db = await (deps.db ?? getDb)();

    if (!bare) target = who ? await resolveMeetTarget(db, who, env) : null;
    else {
      const lead = await clipLead(db, now, env);
      target = lead ? { id: lead.id, textable: lead.textable } : null;
    }

    if (open && target?.textable) stop = meetStop(await (deps.facts ?? sharedTownFacts)(db, now), target.id);
  } catch (err) {
    logSoft("meet: door", err);
    failed = true;
  }

  // Where /text/<who> sends the same address: the person's page tagged with the tail, or the cast.
  const plainId = bare ? (target?.textable ? target.id : null) : (target?.id ?? null);
  const plain = textLanding(plainId, { who: plainId ? (bare ? textSlug(plainId) : who) : null, source, season });
  /** Counted under: a house character's short name, anyone else "other"; bare /meet under none. */
  const whoTag = !bare && target ? meetWho(target.id) : null;
  // In the test: someone textable with a place in town to find them, or bare /meet with no such lead to send them to.
  const inTest = open && !failed && (target?.textable ? stop !== null : bare);

  const door = (arm: MeetArm): string =>
    arm === "town"
      ? meetLanding(source, season, stop && target ? { id: target.id, stop } : null)
      : textLanding(target?.textable ? target.id : null, { who: null, source, season, content: "meet-text" });

  const answer = (location: string, cookie: string | null = null): Response => {
    const headers = new Headers({ location, "cache-control": "no-store" });

    if (cookie) headers.append("set-cookie", cookie);

    return new Response(null, { status: 307, headers });
  };

  if (!inTest) {
    if (visit) countMeetArrival(source, meetArrivalPath({ door: open ? "out" : "off" }, whoTag), now.getTime());

    return answer(plain);
  }

  if (!visit) return answer(had ? door(had) : plain);
  const arm = had ?? meetArm((deps.roll ?? Math.random)());
  countMeetArrival(source, meetArrivalPath({ door: arm, state: had ? "again" : "new" }, whoTag), now.getTime());

  if (had) return answer(door(arm));
  const split: Record<string, string> = { arm, source };

  if (whoTag) split.who = whoTag;
  track("meet_split", split);

  return answer(door(arm), meetCookie(arm, env.NODE_ENV === "production"));
}
