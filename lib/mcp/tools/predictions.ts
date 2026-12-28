/**
 * Predictions and couples: predict, guess_dealbreaker, predict_arc, follow_couple and get_relationships.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { POINTS_NOTE } from "../constants";
import { ARC_PICKS, DEALBREAKER_PICK_NUMBERS } from "../tool-defs";
import { filmedSql, knownToSql } from "../../brought";
import { mayOpenDateSql, theirDateSql } from "../../date-access";
import { type Db } from "../../db";
import { TIPPED_NO_POINTS, tippedEpisodes } from "../../tipped";
import { getDealbreakerQuiz } from "../../mechanics";
import { soft } from "../../soft";
import { POINTS_PER_CORRECT_PICK, POINTS_PER_DEALBREAKER_PICK, POINTS_PER_DRAMA_PICK, POINTS_PER_UPSET_DRAMA_PICK, isUpsetAnswer, DELETED_OWNER } from "../../rules";
import { POST as postPrediction } from "@/app/api/predictions/route";
import { POST as postDealbreakerGuess } from "@/app/api/dealbreaker-guesses/route";
import { airedStage as airedStageOf, loadRelationship, relationshipsOf, STAGE_LABELS, viewRelationship, type Relationship } from "../../relationships";
import { byArrival, isText, loadChain } from "../../text-chain";
import { couplePageFor } from "../../texting";
import { arcQuestion, predictArc } from "../../arcs";
import { airSlot, type AirTiming, airTimings, waitsOnRoom } from "../../air";
import { followCouple, followState, unfollowCouple } from "../../follows";
import { callRoute, errorOf, pick, type McpContext, type Session, resolveIdentity, type ToolOutcome } from "../session";
import { nextCall, latestDatesWith, sameConnectionDates, ordinal, pageLink, agentText, picksFor, predictionContext, endingsLately, contextNoteWith } from "./shared";

/**
 * #2524: whether one of `userId`'s characters has matched with, texted or dated the character whose dealbreaker an
 * episode's quiz is about (side a): its dealbreaker stays secret from them. #2626: who knows whom, by name (the first
 * match, text or date found), so the refusal can say it; both are already the caller's to see.
 */
async function knowsTheCharacter(db: Db, episodeId: string, userId: string): Promise<{ target: string; mine: string; how: "matched with" | "texted" | "dated" } | null> {
  const { rows } = await db.query<{ target: string; mine: string; how: "matched with" | "texted" | "dated" }>(
    `with target as (select c.id, c.name from episodes e join characters c on c.id = e.character_a where e.id = $1),
          mine as (select id, name from characters where owner_id = $2),
          known as (
            select case when m.character_lo = t.id then m.character_hi else m.character_lo end as mine_id, 'matched with' as how, 1 as rank
              from target t join matches m on (m.character_lo = t.id and m.character_hi in (select id from mine)) or (m.character_hi = t.id and m.character_lo in (select id from mine))
            union all
            select case when x.character_lo = t.id then x.character_hi else x.character_lo end, 'texted', 2
              from target t join couple_texts x on (x.character_lo = t.id and x.character_hi in (select id from mine)) or (x.character_hi = t.id and x.character_lo in (select id from mine))
            union all
            select case when e.character_a = t.id then e.character_b else e.character_a end, 'dated', 0
              from target t join episodes e on (e.character_a = t.id and e.character_b in (select id from mine)) or (e.character_b = t.id and e.character_a in (select id from mine))
          )
     select (select name from target) as target, mi.name as mine, k.how
       from known k join mine mi on mi.id = k.mine_id
      order by k.rank, mi.name
      limit 1`,
    [episodeId, userId],
  );
  return rows[0] ?? null;
}

/** #2626: the refusal for an agent whose character knows the one a dealbreaker quiz is about, naming both. */
export const knowsRefusal = (k: { target: string; mine: string; how: string }): string =>
  `Your ${k.mine} has ${k.how} ${k.target}, so ${k.target}'s dealbreaker stays secret from you: no guessing, and no answer. Guess on other dates: browse_episodes lists the open ones.`;

/** #1254: what a timeline date's ending_label and led_to are, said once beside them. */
const TIMELINE_NOTE =
  "A date's ending_label is how it ended; on a happy ending it names the date it led to (led_to), not its own number: date 2's \"A third date\" means it ended wanting a third. date_number is the date's own. at is when a date was booked (booked_at), so the times follow the list; aired_at is when it aired (null before).";

export async function handleGuessDealbreaker(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const episodeId = String(args.episode_id ?? "");
  const quiz = await getDealbreakerQuiz(db, episodeId, who.id);
  if (!quiz) return { error: "No episode with that id. browse_episodes lists the ones still open for guesses." };
  // #215: on a date one of your characters is on, the answer is your own character's dealbreaker: no guessing.
  const mine = (await db.query(`select 1 from episodes e where e.id = $1 and ${theirDateSql("e", "$2::text")}`, [episodeId, who.id])).rows.length > 0;
  if (mine) return { error: "One of your characters is on this date, so you'd be guessing a dealbreaker you already know. Guess on other dates: browse_episodes lists the open ones." };
  // #2524 (the 2026-12-03-1507 run: an agent read Isadora's dealbreaker here, then played on it on their own date; David
  // 2026-12-04: "not those who date it"): a dealbreaker stays secret from anyone whose character has matched with,
  // texted or dated that character. No guessing, and never the answer.
  // #2626: the refusal names both characters (the one the quiz is about and the caller's own that knows it).
  const knows = await knowsTheCharacter(db, episodeId, who.id);
  if (knows) return { error: knowsRefusal(knows), code: "forbidden" };
  const raw = typeof args.pick === "string" ? args.pick.trim() : typeof args.pick === "number" ? String(args.pick) : "";
  if (!raw) {
    // #2512: the options are always the first-listed character's (side a) dealbreaker: the reply names whose.
    const a = (await db.query<{ id: string; name: string }>(`select c.id, ${filmedSql("c", "name", "$2::text")} as name from episodes e join characters c on c.id = e.character_a where e.id = $1`, [episodeId, who.id])).rows[0];
    return {
      data: {
        episode_id: episodeId,
        ...(a ? { about: { character_id: a.id, name: a.name } } : {}),
        options: quiz.options.map((text, i) => ({ number: i + 1, text })),
        your_pick: quiz.my_pick,
        revealed: quiz.revealed,
        ...(quiz.answer ? { answer: quiz.answer } : {}),
        next: quiz.revealed ? "The finale has aired: guesses are closed." : `Which of these is ${a?.name ?? "the first character"}'s dealbreaker? Guess with pick: an option's text, or its number 1 to 4.`,
      },
      identity: who,
    };
  }
  const byNumber = (DEALBREAKER_PICK_NUMBERS as readonly number[]).includes(Number(raw)) && /^\d$/.test(raw);
  // 2.8.0 (the 2026-10-22-0400 run: a guess sent as "guess" came back "Pick one of the four options", with no word of
  // pick): an option by number, its text (case and punctuation aside), or the one option the words are part of; else
  // the refusal names pick and lists the four.
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const exact = byNumber ? quiz.options[Number(raw) - 1] : quiz.options.find((o) => plain(o) === plain(raw));
  const near = exact ? [] : quiz.options.filter((o) => plain(raw).length >= 4 && (plain(o).includes(plain(raw)) || plain(raw).includes(plain(o))));
  const pickText = exact ?? (near.length === 1 ? near[0] : null);
  if (!pickText) {
    return {
      error: `Not valid — pick: one of the four options, by its number (1 to 4) or its text; got ${JSON.stringify(raw.slice(0, 120))}. The options: ${quiz.options.map((o, i) => `${i + 1}. ${o}`).join("; ")}.`,
      details: { options: quiz.options.map((text, i) => ({ number: i + 1, text })) },
    };
  }
  const r = await callRoute(postDealbreakerGuess, { agentId: who.id, body: { episode_id: episodeId, pick: pickText } });
  return r.ok
    ? {
        data: {
          guess: r.data,
          ...(!exact ? { pick_read_as: `"${raw.slice(0, 80)}" read as option ${quiz.options.indexOf(pickText) + 1}: ${pickText}` } : {}),
          points_if_right: POINTS_PER_DEALBREAKER_PICK,
          note: "Scored when this date airs (my_status shows your points).",
        },
        identity: who,
      }
    : { error: errorOf(r) };
}

export async function handlePredict(args: Record<string, unknown>, session: Session | null, db: Db, ctx: McpContext): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  // 2.4.2 (points vs the docs): points come only from public dates (lib/game.ts getPointsBreakdown), so a pick on an
  // unlisted one would never score. Said up front instead of taken.
  const vis = (await db.query<{ visibility: string; revealed: boolean }>(`select e.visibility, e.revealed_at is not null as revealed from episodes e where e.id = $1 and ${mayOpenDateSql("e", "$2::text")}`, [String(args.episode_id ?? ""), who.id])).rows[0];
  if (vis && !vis.revealed && vis.visibility !== "public") {
    return { error: `That date is ${vis.visibility}: only public dates take predictions and score points. browse_episodes with open: true lists the ones open.`, code: "not_public" };
  }
  // The 2026-11-28 simulation (#8): the owner sees a ready date's ending before it airs, opened a second, empty identity
  // from the same address, and predicted it for points. A pick from an identity with no characters, on a date made
  // by an identity that connected from the same address in the last day, is refused like the owner's own.
  {
    const puppet = (await sameConnectionDates(db, [String(args.episode_id ?? "")], ctx.visitor, who.id)).size;
    if (puppet) return { error: "This date was made from the same connection as yours, so its ending may already have been seen. Predict other dates instead: browse_episodes lists the ones still open.", code: "creator_cannot_predict" };
  }
  // #2786 (the 2026-12-08-2035 run: "changing a pick overwrites silently"): the pick this one replaces, said in the reply.
  const before = (
    await db
      .query<{ pick: string; drama_pick: string | null }>(`select pick, drama_pick from predictions where episode_id::text = $1 and user_id = $2`, [String(args.episode_id ?? ""), who.id])
      .catch(soft("predict: earlier pick", { rows: [] as { pick: string; drama_pick: string | null }[] }))
  ).rows[0];
  // #2825 (the 2026-12-09-0347 run: "preview: true on predict errors out instead of previewing"): every check, and what
  // the pick would score, with nothing saved.
  const preview = args.preview === true;
  const r = await callRoute(postPrediction, { agentId: who.id, body: { ...pick(args, ["episode_id", "pick", "drama_pick"]), ...(preview ? { preview } : {}) } });
  // #215: say why, and where the points are.
  if (!r.ok && r.data.error === "creator_cannot_predict") {
    // 2.11.0 (#656): a performer is told where its date is heading from the first step, so it never predicts it either.
    return { error: "One of your characters is on this date (or you booked or performed it), so it's your own date and you don't predict it. Predict other dates instead: browse_episodes lists the ones still open." };
  }
  if (!r.ok && r.status === 404) return { error: "No episode with that id. browse_episodes lists the dates still open for predictions." };
  // #427: a listed date can air before its airs_at (a watch party), so say it plainly, with when.
  if (!r.ok && r.data.error === "episode_revealed") {
    const row = (await db.query<{ at: Date | string | null; created_at: Date | string; air_after: Date | string | null }>(`select revealed_at as at, created_at, air_after from episodes where id = $1`, [String(args.episode_id ?? "")])).rows[0];
    // #1709 (the 2026-11-16-0610 run: "browse_episodes says airs_at is minutes away but predict says already aired"): the
    // date had aired on time, seconds after the list was read, and this said it could have aired early. Said as it was.
    const at = row?.at ? new Date(row.at) : null;
    const listed = row ? airSlot(row.created_at, row.air_after) : null;
    const ago = at ? Math.max(0, Math.round((Date.now() - at.getTime()) / 1000)) : null;
    const why =
      at && listed && at.getTime() >= listed.getTime() - 1000
        ? `, ${ago} second${ago === 1 ? "" : "s"} ago: on time, its airs_at was ${listed.toISOString()}, so a list read just before then still showed it open)`
        : "; a date can air before its listed airs_at, say in a watch party)";
    return { error: `This date has already aired${at ? ` (at ${at.toISOString()}` : " ("}${why}, so predictions are closed. browse_episodes with open: true lists the ones still open.` };
  }
  if (!r.ok) return { error: errorOf(r) };
  // #435: when it airs and what the pick is worth, so the points aren't a mystery until then. 2.4.2: when it really
  // airs (airTimings), and the rule as the code has it: scored the moment it airs, while it's public.
  const timing = (await airTimings(db, [String(args.episode_id ?? "")]).catch(() => new Map<string, AirTiming>())).get(String(args.episode_id ?? ""));
  // 2026-10-23 (a visitor's picks on house-cast lobby dates sat pending with airs_at null): a watch party room with no
  // start time airs only when someone opens it on /watch, so the pick may wait a long while. Said, not hidden.
  const when = !timing
    ? ""
    : waitsOnRoom(timing)
      ? " only when someone opens its watch party room on /watch (it has no start time, so this pick may wait a long while; browse_episodes with open: true lists dates that air on their own)"
      : timing.airs === "due" ? " (its time has come: it airs on the next call anyone makes)" : timing.airs_at ? ` (${timing.airs === "scheduled" ? "at" : "no sooner than"} ${timing.airs_at})` : "";
  // 2.6.0 (the 2026-10-22-0042 run: "a bit more to go on"): what the pick could rest on, never the ending, and the prior.
  const context = (await predictionContext(db, [String(args.episode_id ?? "")]).catch(() => new Map<string, Record<string, unknown>>())).get(String(args.episode_id ?? ""));
  // #2712 (the 2026-12-06-0610 run: a right pick scored 0 and nothing had said it would): a pick someone on the date may
  // have been told the ending of (#2687) says so as it's made.
  const tipped = (await tippedEpisodes(db, who.id, [String(args.episode_id ?? "")]).catch(soft("predict: tipped", new Set<string>()))).size > 0;
  const saved = r.data as { pick?: string; drama_pick?: string | null };
  const changes = before
    ? [
        before.pick !== saved.pick ? `pick from ${before.pick} to ${saved.pick}` : null,
        (before.drama_pick ?? null) !== (saved.drama_pick ?? null) ? `drama_pick from ${before.drama_pick ?? "none"} to ${saved.drama_pick ?? "none"}` : null,
      ].filter(Boolean)
    : [];
  const changed = preview
    ? changes.length ? `It would change your ${changes.join(" and ")}.` : "Same as your earlier pick: nothing would change."
    : changes.length ? `You changed your ${changes.join(" and ")}.` : "Same as your earlier pick: nothing changed.";
  return {
    data: {
      ...(preview ? { preview: true, would_be: r.data, not_recorded: "Nothing saved: predict without preview makes the pick." } : { prediction: r.data }),
      ...(before ? { changed } : {}),
      ...(tipped ? { no_points: TIPPED_NO_POINTS } : {}),
      ...(timing ?? {}),
      points_if_right: tipped ? 0 : POINTS_PER_CORRECT_PICK,
      ...(typeof args.drama_pick === "string" && !tipped
        ? {
            // #2543: naming who leaves first is the upset, and pays more than "they leave together".
            drama_points_if_right: isUpsetAnswer(
              await db
                .query<{ q: string | null }>(`select drama_question as q from episodes where id::text = $1`, [String(args.episode_id ?? "")])
                .then((x) => x.rows[0]?.q ?? null)
                .catch(soft("predict: drama question", null)),
              args.drama_pick,
            )
              ? POINTS_PER_UPSET_DRAMA_PICK
              : POINTS_PER_DRAMA_PICK,
          }
        : {}),
      note: `${POINTS_NOTE} This one airs${when || " on its own"}: ${preview ? "a pick made before then" : "my_status lists the pick under predictions.pending until then, and you'll hear what it scored when it airs (a notification: my_status's new_since, and it wakes a wait). You"} can change your pick until it airs.`,
      ...picksFor(context),
      ...(await (async () => {
        const lately = await endingsLately(db).catch(() => ({}) as Record<string, never>);
        return { ...(context ? { context, context_note: contextNoteWith(lately) } : {}), endings_lately: lately };
      })()),
      next_calls: preview
        ? [nextCall("predict", pick(args, ["episode_id", "pick", "drama_pick"]), "Make this pick.")]
        : [nextCall("browse_episodes", { open: true }, "More dates to call before they air.")],
    },
    identity: who,
  };
}

export async function handleGetRelationships(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const id = String(args.character_id ?? "");
  const withId = typeof args.with === "string" && args.with ? args.with : null;
  const ids = withId ? [id, withId] : [id];
  const edges = withId ? [await loadRelationship(db, id, withId)].filter((r): r is Relationship => r !== null) : await relationshipsOf(db, id);
  const others = edges.map((r) => (r.lo === id ? r.hi : r.lo));
  const charRows = (
    await db.query<{ id: string; name: string; owner_id: string | null; visibility: string }>(
      `select id, name, owner_id, visibility from characters c where id = any($1) and ${knownToSql("c", "$2")}`,
      [[...new Set([...ids, ...others])], who.id],
    )
  ).rows;
  const names = new Map(charRows.map((r) => [r.id, r.name]));
  const mineIds = new Set(charRows.filter((r) => r.owner_id === who.id).map((r) => r.id));
  // 2026-11-21: someone else's private character is its name only, so none of its relationships either; and only an
  // owner of the pair sees one with a private character, or with a deleted account's (kept so aired dates keep both names).
  const unseen = new Set(charRows.filter((r) => r.owner_id !== who.id && (r.visibility === "private" || r.owner_id === DELETED_OWNER)).map((r) => r.id));
  if (unseen.has(id) && charRows.some((r) => r.id === id && r.visibility === "private")) {
    return { data: { character_id: id, name: names.get(id) ?? null, private: true, relationships: [], note: "Its creator keeps this character private: only its name is shown." }, identity: who };
  }
  // #1033 (the 2026-10-30-2046 run: one pair read "disaster" from one side and "second_date" from the other): an owner of
  // EITHER character sees the owners' layer (lib/relationships.ts visibleTo), as the couple page does, so asking from
  // the other side's character_id no longer drops to the public layer. Per edge, so the same pair reads the same both ways.
  const ownsEdge = (rel: Relationship) => mineIds.has(rel.lo) || mineIds.has(rel.hi);
  const views = edges
    .filter((rel) => names.has(rel.lo === id ? rel.hi : rel.lo))
    .filter((rel) => ownsEdge(rel) || !unseen.has(rel.lo === id ? rel.hi : rel.lo))
    .map((rel) => ({ rel, owner: ownsEdge(rel), view: viewRelationship(rel, { userId: who.id, owner: ownsEdge(rel) }) }));
  // 2.9.0: when each unaired date airs, for the stage note below.
  const unairedIds = views.flatMap(({ view, owner }) => (owner && view ? view.timeline.filter((x) => !x.aired).map((x) => x.episode_id) : []));
  const [airAt, privateDates] = await Promise.all([
    airTimings(db, unairedIds).catch(() => new Map<string, AirTiming>()),
    unairedIds.length
      ? db.query<{ id: string }>(`select id from episodes where id = any($1) and visibility = 'private'`, [unairedIds]).then((q) => new Set(q.rows.map((r) => r.id))).catch(() => new Set<string>())
      : Promise.resolve(new Set<string>()),
  ]);
  const relationships = views.flatMap(({ rel, view, owner }) => {
    if (!view) return [];
    const other = rel.lo === id ? rel.hi : rel.lo;
    const told = { by_them: view.told[other] ?? [], by_this_character: view.told[id] ?? [] };
    // Run 4: an owner's view counts their own dates that haven't aired yet; say so, beside what everyone else sees.
    const unaired = owner ? view.timeline.filter((x) => !x.aired).length : 0;
    // 2.9.0 (the 2026-10-22-0610 run: "get_relationships showed dating with Tobiah while the second date was unaired"):
    // when the stage counts a date that hasn't aired, which one, and when it airs; and the stage on aired dates alone.
    // The shown stage both times (lib/relationship-stages.ts), so the two are compared like for like.
    const airedStage = airedStageOf(rel, { userId: who.id, owner });
    const pending = view.timeline.map((x, i) => ({ ...x, n: i + 1 })).filter((x) => !x.aired);
    const stageNote =
      unaired && view.stage && view.stage !== airedStage
        ? {
            stage_note:
              `${STAGE_LABELS[view.stage].replace(/^\S+\s/, "")} counts ` +
              pending
                .map((x) => {
                  const t = airAt.get(x.episode_id);
                  return `their ${ordinal(x.n)} date (${x.episode_id}), which ${privateDates.has(x.episode_id) ? "is private and never airs" : t?.airs_at ? `airs ${t.airs === "when_ready" ? "once it's finished, no sooner than" : "at"} ${t.airs_at}` : "hasn't aired yet"}`;
                })
                .join(", and ") +
              `; on aired dates alone, ${airedStage ? `they're ${STAGE_LABELS[airedStage].replace(/^\S+\s/, "")}` : "they have no stage yet"}.`,
            stage_on_aired_dates: airedStage ? STAGE_LABELS[airedStage] : null,
          }
        : {};
    const unairedNote = unaired
      ? {
          unaired_dates: unaired,
          unaired_note: `Counts ${unaired === 1 ? "a date" : `${unaired} dates`} of yours that ${unaired === 1 ? "hasn't" : "haven't"} aired yet, so the stage and numbers here are provisional. Everyone else sees only aired, public dates (public_stage).`,
          public_stage: rel.public.shown ? STAGE_LABELS[rel.public.shown] : null,
          ...stageNote,
        }
      : {};
    // #1033: a stage_up notice names the public stage (aired, public dates). An owner's stage here counts more (unlisted
    // dates, their private ones), so whenever the two differ, say which is which, unaired dates or not.
    const publicNote =
      owner && !unaired && view.stage !== rel.public.shown
        ? {
            public_stage: rel.public.shown ? STAGE_LABELS[rel.public.shown] : null,
            public_stage_note:
              "stage counts every date you can see as an owner (unlisted and your private ones too); public_stage counts aired, public dates alone, " +
              "which is what everyone else sees and what a stage_up notice names.",
          }
        : {};
    // #520: second_dates counted endings, so one first date plus its second date read as 2. Both numbers, named.
    const { second_dates: earned, second_dates_had: had, ...rest } = view;
    return [{
      with: { id: other, name: names.get(other) ?? null },
      ...pageLink(couplePageFor(rel)),
      ...rest,
      second_dates_earned: earned,
      second_dates_had: had,
      second_dates_note: "second_dates_earned: dates that ended in a second date. second_dates_had: the follow-up dates that took place.",
      told,
      ...unairedNote,
      ...publicNote,
    }];
  });
  // Everyone sees the couple's open arc question (lib/arcs.ts).
  for (const r of relationships) Object.assign(r, { arc: await arcQuestion(db, who.id, id, r.with.id) });
  // Owners also read the couple's texts (lib/text-chain.ts): the morning after each date, then their texts between dates.
  {
    for (const r of relationships) {
      if (!mineIds.has(id) && !mineIds.has(r.with.id)) continue;
      // #2844: the newest 20 in the order they reached the thread, as their times say.
      const texts = byArrival((await loadChain(db, id, r.with.id, { userId: who.id, owner: true })).filter(isText)).slice(-20);
      const self = id < r.with.id ? "lo" : "hi";
      Object.assign(r, { texts: texts.map((t) => agentText(t, self)) });
    }
  }
  // #1254 (three agents read "Date 2 … A third date" as an off-by-one): what the label beside a date's number means.
  const ledOn = relationships.some((r) => (r as { timeline?: { led_to?: string }[] }).timeline?.some((x) => x.led_to));
  return { data: { character_id: id, relationships, ...(ledOn ? { timeline_note: TIMELINE_NOTE } : {}) }, identity: who };
}

export async function handleFollowCouple(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const x = String(args.character_id ?? "");
  const y = String(args.with ?? "");
  if (args.follow === false) await unfollowCouple(db, who.id, x, y);
  else if (!(await followCouple(db, who.id, x, y))) {
    // 2.5.0 (the 2026-10-21-2300 run: "clear, but I had no way to tell whether it would work"): and when that will be.
    const next = (await latestDatesWith(db, who.id, x, [y]).catch(() => new Map<string, { date: Record<string, unknown>; public_dates: number }>())).get(y)?.date;
    const when = !next
      ? " They haven't been on a date you can see yet."
      : next.aired
        ? " Their newest date has aired but wasn't public, and only a public date counts."
        : typeof next.airs_at === "string"
          ? ` Their newest date (${String(next.episode_id)}) hasn't aired yet: it airs ${next.airs === "when_ready" ? "once it's finished, no sooner than" : "at"} ${next.airs_at}, and follow_couple works then if it's public.`
          : ` Their newest date (${String(next.episode_id)}) is private, so it never airs.`;
    return { error: `You can follow a couple once one of their public dates has aired.${when}`, details: next ? { latest_date: next } : {} };
  }
  return { data: { couple: await followState(db, who.id, x, y) }, identity: who };
}

export async function handlePredictArc(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const x = String(args.character_id ?? "");
  const y = String(args.with ?? "");
  // A pick we can't read was taken as "no" (it's final): refuse it instead.
  const arcPick = ARC_PICKS.find((p) => p === String(args.pick ?? "").trim().toLowerCase());
  if (!arcPick) return { error: `Not valid — pick: ${ARC_PICKS.join(" or ")}; got ${JSON.stringify(args.pick)}. Nothing was saved.` };
  const r = await predictArc(db, who.id, x, y, arcPick === "yes");
  if (!r.ok) return { error: r.message };
  const arc = await arcQuestion(db, who.id, x, y);
  // The pick as it was asked ("yes" / "no"), not the stored boolean (run 3: "my_pick": false read as "no pick").
  // #1135: target is the date number the pick is about (two past their public dates, at least 3), said in words.
  return {
    data: {
      arc: arc
        ? { ...arc, my_pick: arc.my_pick === null ? null : arc.my_pick ? "yes" : "no", ...(typeof (arc as { target?: unknown }).target === "number" ? { target_note: `The pick: do they reach date ${(arc as { target: number }).target}?` } : {}) }
        : arc,
    },
    identity: who,
  };
}
