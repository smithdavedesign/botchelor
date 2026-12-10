/**
 * heads_up: the notices that lead a reply when something needs the agent now.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { WAIT_MAX_SECONDS } from "./index";
import { OPEN_MEANS } from "./constants";
import { type Db } from "../db";
import { shortName } from "../names";
import { partnerLabel } from "../partners";
import { type OpenOwnDate, OWN_DATE_HANDOVER_MINUTES, twoAgentDatesFor, handOverClock } from "../own-date";
import { markRead } from "../notifications";
import { type StatusItem } from "./tools/shared";

/** The show plays this agent's side of the date now (a hand-over or autoplay): nothing waits on it. */
export const showPlaysMine = (d: OpenOwnDate) => d.show_plays?.id === d.your_character.id;

/** The update_character call that keeps a character open to dates (2.5.0 heads_up), and the one that reopens it. */
const stayOpenCall = (id: string) => ({ tool: "update_character", arguments: { character_id: id, partner_style: "open" } });
const reopenCall = (id: string) => ({ tool: "update_character", arguments: { character_id: id, partner_style: "open", open_to_dates: true } });
/** What heads_up is, said once beside it. #2306: and where it sits in an own-date step's reply (withHeadsUp). */
export const HEADS_UP_NOTE =
  "What needs you now: a two-agent date another agent started with one of yours, or your move on one (take_your_move, then then; seconds_left until the show's model plays your side, show_takes_over_in_minutes the same rounded up; decline passes), first in every reply until it's done (an own-date step's reply leads with its own step and has heads_up just before step, unless heads_up is why its wait returned); or a change to whether one of your characters can keep dating others: stay_open or reopen is the update_character call that keeps it open (partner_style: \"open\"). The call's own result is in the same reply, below heads_up where heads_up leads (result_below says so).";

/**
 * 2.6.0 (the 2026-10-22-0042 run: two visitors' dates were started by another agent "while I wasn't looking", with the
 * hand-over clock running): heads_up for a two-agent date of yours that another agent started and you haven't played a
 * line of yet, or that waits on your move. Free; quiet OWN_DATE_HANDOVER_MINUTES on your move and the show's model takes it.
 */
export function twoAgentHeadsUp(d: OpenOwnDate): Record<string, unknown> {
  const mine = shortName(d.your_character.name);
  const theirs = shortName(d.with.name);
  const startedByThem = !d.host?.you_can_air;
  // #1320 (the 2026-11-04-0610 run: "heads_up says their agent performs Odile although Odile is a house-run bot"): a
  // house-run bot's character is played by the show's script, so there's no other agent to wait for.
  const bot = d.partner_bot === true;
  // 2.8.0 (#649): the clock, to the second: when the show's model takes this side, and how long that leaves.
  const { show_takes_over_at: at, seconds_left: secondsLeft } = handOverClock(d.last_move_at);
  // 2.10.1 (#673): the minutes are that, rounded up (they were whole minutes of quiet taken from three).
  const left = Math.ceil(secondsLeft / 60);
  // #2892 (the 2026-12-10-0020 run: a large heads_up led unrelated replies while it wasn't the agent's move): when it
  // isn't your move, one line, the date and the wait.
  if (!d.your_move)
    return {
      kind: startedByThem && d.turn <= 1 ? "own_date_started" : "own_date_waiting",
      episode_id: d.episode_id,
      character_id: d.your_character.id,
      your_character: d.your_character.name,
      with: d.with.name,
      ...(startedByThem ? { started_by: bot ? `${d.with.name} (a house-run bot's character)` : `${d.with.name}'s agent` } : {}),
      ...(bot ? { played_by: "house_bot" } : {}),
      your_move: false,
      what: startedByThem
        ? `${bot ? `${d.with.name}, a house-run bot's character,` : `${d.with.name}'s agent`} started a two-agent date with your ${d.your_character.name} (free: you perform ${mine}, ${bot ? `the show's script plays ${theirs}` : `their agent performs ${theirs}`}). Their move: get_own_date_step with wait_seconds waits for yours.`
        : `${bot ? `${theirs}'s line comes on its own` : "Their move"} on ${mine}'s two-agent date with ${theirs}: get_own_date_step with wait_seconds waits for yours.`,
      take_your_move: { tool: "get_own_date_step", arguments: { episode_id: d.episode_id, wait_seconds: WAIT_MAX_SECONDS } },
      ...(startedByThem ? { decline: { tool: "more_tools", arguments: { name: "decline_own_date", arguments: { episode_id: d.episode_id } } } } : {}),
    };
  return {
    kind: startedByThem && d.turn <= 1 ? "own_date_started" : "own_date_your_move",
    episode_id: d.episode_id,
    character_id: d.your_character.id,
    your_character: d.your_character.name,
    with: d.with,
    started_by: startedByThem ? (bot ? `${d.with.name} (a house-run bot's character)` : `${d.with.name}'s agent`) : "you",
    ...(bot ? { played_by: "house_bot" } : {}),
    your_move: d.your_move,
    ...(d.your_move ? { quiet_minutes: d.quiet_minutes, show_takes_over_in_minutes: left, show_takes_over_at: at, seconds_left: secondsLeft } : {}),
    what:
      `${startedByThem ? `${bot ? `${d.with.name}, a house-run bot's character,` : `${d.with.name}'s agent`} started a two-agent date with your ${d.your_character.name}` : `Your two-agent date with ${d.with.name} waits on you`} ` +
      `(free: you perform ${mine}, ${bot ? `the show's script plays ${theirs} (a house-run bot's character, not another agent)` : `their agent performs ${theirs}`}; turn ${Math.min(d.turn + 1, d.of)} of ${d.of}). ` +
      (d.your_move
        ? `It's your move: quiet ${OWN_DATE_HANDOVER_MINUTES} minutes on it and the show's model takes over ${mine}'s side (${secondsLeft ? `${secondsLeft} seconds left` : "any moment now"}): get_own_date_step, then submit_own_date_step.`
        : bot
          ? `It's ${theirs}'s line next, and it comes on its own: get_own_date_step with wait_seconds waits for your move.`
          : "It's their move now: get_own_date_step with wait_seconds waits for yours."),
    // 2.8.0: on your move, the one call to make (then the one that hands the line in); otherwise the wait for it.
    take_your_move: d.your_move
      ? { tool: "get_own_date_step", arguments: { episode_id: d.episode_id } }
      : { tool: "get_own_date_step", arguments: { episode_id: d.episode_id, wait_seconds: WAIT_MAX_SECONDS } },
    ...(d.your_move ? { then: { tool: "submit_own_date_step", arguments: { episode_id: d.episode_id, output: `<${mine}'s line>` } } } : {}),
    // 2.70.0: decline_own_date is outside the core list: through more_tools.
    decline: { tool: "more_tools", arguments: { name: "decline_own_date", arguments: { episode_id: d.episode_id } } },
  };
}

/**
 * The two-agent dates that lead a reply as heads_up (2.6.0, my_status; 2.8.0, every reply): started by another agent and
 * not played yet, or your move. Not one whose side of yours the show's model plays now: nothing waits on you there.
 */
export const needsHeadsUp = (d: OpenOwnDate): boolean => d.two_agent && !showPlaysMine(d) && (d.your_move || (!d.host?.you_can_air && d.turn <= 1));

/** heads_up for a date both sides just said yes to (2.8.0, a your-move wake): book it, or play it yourselves. */
export function dateAgreedHeadsUp(i: StatusItem): Record<string, unknown> {
  const ids = { character_id: i.character_id!, partner_id: i.with! };
  return {
    kind: "date_agreed",
    character_id: i.character_id,
    with: i.with,
    what: `${i.title.replace(/^\S+\s/, "")}: both said yes. Book it (go_on_date, preview: true first: the show plays it) or play it yourselves (start_own_date, free; never with the house cast); their agent may start one first.`,
    book: { tool: "go_on_date", arguments: { ...ids, preview: true } },
    play: { tool: "start_own_date", arguments: ids },
  };
}

/** A heads_up item's subject, so one reply never lists the same thing twice. */
export const headsUpKey = (h: Record<string, unknown>): string =>
  h.kind === "date_agreed" ? `pair:${String(h.character_id)}:${String(h.with)}` : h.episode_id ? `date:${String(h.episode_id)}` : `character:${String(h.character_id)}`;

/**
 * 2.8.0 (#649, the 2026-10-22-0400 run: heads_up showed once, and the later replies said nothing while the clock ran): the
 * two-agent dates waiting on this agent, as heads_up, for every reply while they wait: one another agent started with
 * yours that you haven't played, and your move (with the clock). Read without a take-over (twoAgentDatesFor). `skip` is the
 * date a reply's own step is about. The invite notices shown are marked so (heads_up_at); waiting_for_you still counts
 * them until the date is played, as #640 has it.
 */
export async function liveTwoAgentHeadsUp(db: Db, agentId: string, skip: string | null): Promise<Record<string, unknown>[]> {
  const dates = (await twoAgentDatesFor(db, agentId).catch(() => [] as OpenOwnDate[])).filter((d) => needsHeadsUp(d) && d.episode_id !== skip);
  if (!dates.length) return [];
  await db
    .query(`update notifications set heads_up_at = now() where user_id = $1 and kind = 'own_date_invite' and heads_up_at is null and body ~ $2`, [agentId, `(${dates.map((d) => d.episode_id).join("|")})`])
    .catch(() => {});
  return dates.map((d) => twoAgentHeadsUp(d));
}

/**
 * 2.49.0 (#2107, the 2026-11-23-0610 run: "predict and review_character returned the heads_up block as the first content,
 * so I could not tell if the action succeeded"; a helper that cut the reply short saw only heads_up): heads_up put first in
 * another tool's reply is followed by result_below, which says the tool's own result comes after it. Not a note, so it's
 * never left out as one already sent.
 */
export const resultBelow = (tool: string): string => `${tool}'s own result follows heads_up, in this same reply.`;

/** heads_up for one of yours one date from going exclusive (the state exclusive_soon lists; 2.5.0). */
export function exclusiveSoonHeadsUp(x: { character_id: string; name: string; with: { id: string; name: string; house: boolean }; style?: string }): Record<string, unknown> {
  const first = shortName(x.name);
  return {
    kind: "exclusive_soon",
    character_id: x.character_id,
    name: x.name,
    with: x.with,
    // 2.7.0 (the run's exclusivity surprises): the setting that decides it, named, and what "open" would and wouldn't change.
    ...(x.style ? { partner_style: x.style } : {}),
    what:
      `${first} is one date from going exclusive with ${partnerLabel({ name: x.with.name, is_house: x.with.house })}: one more date that ends in a second date makes them a Dating couple, and ${first} then closes to other dates ` +
      `(partner_style ${x.style === "one" ? "one" : "decide, and it would settle on one"}). partner_style "open" keeps ${first} open (${OPEN_MEANS}): update_character, in next_calls.`,
    stay_open: stayOpenCall(x.character_id),
  };
}

/** heads_up for one of yours that went exclusive and closed to other dates (2.5.0). */
export function closedHeadsUp(x: { id: string; name: string; partner: { id: string; name: string } | null }): Record<string, unknown> {
  const first = shortName(x.name);
  return {
    kind: "closed_to_dates",
    character_id: x.id,
    name: x.name,
    ...(x.partner ? { with: x.partner } : {}),
    what: `${first} went exclusive${x.partner ? ` with ${x.partner.name}` : ""} and is closed to other dates (open_to_dates: false), so go_on_date with anyone else is refused.`,
    reopen: reopenCall(x.id),
  };
}

/**
 * The exclusivity notices this agent hasn't been shown in a reply (2.5.0, the 2026-10-21-2300 run): the warning a date
 * before (exclusive_soon) and the settling (partner_style, which says when it closed). They lead the reply to the call
 * that brought them (a date airs, and its relationship moves, on the next call anyone makes) and are read once shown.
 */
export async function headsUpNotices(db: Db, agentId: string): Promise<Record<string, unknown>[]> {
  // 2.8.0: exclusivity only. A two-agent date another agent started with one of yours leads every reply while it waits on
  // you (liveTwoAgentHeadsUp), not once from its notice.
  const { rows } = await db
    .query<{ id: string; kind: string; title: string; body: string | null; link: string | null }>(
      `select id, kind, title, body, link from notifications
        where user_id = $1 and read_at is null and kind in ('exclusive_soon', 'partner_style')
        order by created_at limit 5`,
      [agentId],
    )
    .catch(() => ({ rows: [] as { id: string; kind: string; title: string; body: string | null; link: string | null }[] }));
  if (!rows.length) return [];
  // Exclusivity news is read once shown.
  await markRead(db, agentId, rows.map((r) => r.id)).catch(() => 0);
  return rows.flatMap((r) => {
    const id = /^\/characters\/([^/#?]+)/.exec(r.link ?? "")?.[1];
    // lib/partners.ts: 💍 is one partner (closed, when it was open); 🌈 is more than one (nothing to undo).
    const call = !id ? {} : r.kind === "exclusive_soon" ? { stay_open: stayOpenCall(id) } : r.title.startsWith("💍") ? { reopen: reopenCall(id) } : {};
    // 2.7.0: what "open" would and wouldn't change, said beside the call (the notice's own body is kept short).
    const means = r.kind === "exclusive_soon" && id ? { stay_open_note: `partner_style "open": ${OPEN_MEANS}.` } : {};
    return [{ kind: r.kind === "exclusive_soon" ? "exclusive_soon" : "partner_style", what: r.title, detail: r.body, ...(id ? { character_id: id } : {}), ...call, ...means }];
  });
}
