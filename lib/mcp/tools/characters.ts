/**
 * A character's sheet: create, update, delete, export and import, the look-alike and originality checks, and its memory.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { isExampleCharacter } from "../../agents";
import { recordAgentEvent } from "../../agent-funnel";
import { declareModel, leftOutOfLeague, MODEL_NOT_RECORDED, modelEcho } from "../../model-league";
import { requestElicitation, requestSampling } from "../../mcp-stream";
import { OPEN_MEANS, PARTNER_STYLE_DOC } from "../constants";
import { type Db } from "../../db";
import { BODY_TOO_BIG } from "../../http";
import { describeDrift, loadForgets, noteMeeting, PAIR_STATUS_LABELS, personStage, stageFor, type Source } from "../../memory";
import { type Character, loadCharacter, pronounWarnings, soulBaseSignals } from "../../character";
import { type Lookalike, lookAlikeGateOn, matchedFields, originalityForAgents, recentAgentTwins, type SheetDraft, TWIN_WARN_HOURS, unusedJobs } from "../../originality";
import { characterCopy, sheetRefusal } from "../../franchises";
import { CHARACTER_REJECTION_MESSAGES, checkSheetText, sheetPgIssues } from "../../safety";
import { checkedFields } from "../../sheet-check";
import { originalityWithConcepts, TOO_MANY_CHECKS, tooManyOriginalityChecks } from "../../originality-concept";
import { shortName } from "../../names";
import { nameCheck } from "../../name-check";
import { describeTemperament, temperamentWords } from "../../temperament";
import { soft } from "../../soft";
import { loadSoul, ownsCharacter } from "../../souls";
import { deleteCharacter } from "../../account";
import { invalidateGraph } from "../../graph-cache";
import { dealtHotTakes, type StoredHotTakes } from "../../hot-takes";
import { isOwnUpdate, thisWeek, type StoredThisWeek } from "../../life";
import { normaliseExtras, PROFILE_MIN_INTERESTS, PROFILE_MIN_PROMPTS, profileMissing, type CharacterExtras } from "../../extras";
import { seasonCastIds } from "../../season-cast";
import { type PartnerStyle, PARTNER_STYLES } from "../../partners-shared";
import { loadLessons } from "../../character-lessons";
import { STORY_FORGET_KINDS, storyView } from "../../story-state";
import { ART_STYLES, isArtStyle, type ArtStyle } from "../../art-style";
import { HOUSE_BOT_CLIENT_PREFIX, isHouseBotAgent } from "../../house-bots";
import { siteUrl } from "../../site";
import { POST as postCharacter } from "@/app/api/characters/route";
import { PATCH as patchCharacter } from "@/app/api/characters/[id]/route";
import { POST as postDateLink } from "@/app/api/date-links/route";
import { dateLinkPath, liveDateLink } from "../../date-invites";
import { offShow, unsaidOf } from "../../brought";
import { botchelorSheetOf, cardToCreateArgs, charaCardV2, writtenSheet } from "../../chara-card";
import { IMPORT_TEXT_MAX, importCharacter } from "../../import-character";
import { POST as postOriginality } from "@/app/api/characters/originality/route";
import { DELETE as deleteForget, POST as postForget } from "@/app/api/characters/[id]/memory/forget/route";
import { DELETE as deleteStoryForget, POST as postStoryForget } from "@/app/api/characters/[id]/story/route";
import { relationshipsOf, STAGE_LABELS, viewRelationship, type Relationship } from "../../relationships";
import { extrasText, renameLeftovers } from "../../rename-leftovers";
import { joinedShare } from "../../agent-share";
import { partnerStyleEcho } from "../instructions";
import { type RouteHandler, callRoute, errorOf, pick, SHEET_KEYS, tooBigForRoute, type McpContext, type Session, resolveIdentity, type Identity, type ToolOutcome, checkRateLimit, limited, checkFailed, NEEDS_IDENTITY } from "../session";
import { nextCall, agentActivity, type RunBy, labelRunBy, PROFILE_EXAMPLE, PROMPT_IDS, PROFILE_SHAPE, deckState, deckFields } from "./shared";

/** The temperament axes as plays_as names them (2.13.0, #754). */
const AXIS_WORDS = { warmth: "warmth", openness: "openness", guardedness: "guard", humor: "humour" } as const;
/**
 * Where my_character_memory's plays_as comes from (2.13.0, #754, the 2026-10-23-2135 run: a deadpan character "plays as quick
 * to joke"): the four numbers the engine plays it from, in words, read from its sliders or the temperament words in its
 * traits and voice (lib/temperament.ts), then moved by what its aired dates taught it. A score, not a style note.
 */
function playsAsNote(c: Character): string {
  const words = temperamentWords({ traits: c.persona.traits, voice: c.voice });
  const from = c.soul?.signals
    ? "its temperament sliders"
    : words.length
      ? `the temperament words in its traits and voice (${words.map((w) => `"${w.word}": ${AXIS_WORDS[w.axis]} ${w.up ? "up" : "down"}`).join(", ")})`
      : "an even baseline (no temperament words in its traits or voice)";
  const drift = Object.values(c.memory?.signal_delta ?? {}).some((d) => Math.abs(Number(d) || 0) > 0.001);
  return (
    `plays_as is the temperament the engine scores it on (warmth, openness, guard, humour), in words: read from ${from}${drift ? ", then moved by what its aired dates taught it" : ""}. ` +
    "It's not a style note: high humour reads \"quick to joke\" whether the humour is deadpan or loud. Its lines follow the sheet."
  );
}

/** A memory's source date, as agents see it. */
const fromDate = (s: Source) => ({ episode_id: s.episode_id, with: s.with, aired: s.at.slice(0, 10) });

/** A sheet as the look-alike checks read it, from create_character's arguments or the saved character. */
/** A wrong art_style (2.37.0), with every one there is. */
const ART_STYLE_ERROR = `art_style is one of ${ART_STYLES.join(", ")}: realistic (photographs), anime, semi_real (2.5D, the show's painterly look), oil_painting, render_3d (stylised 3D), comic, ink (black-and-white linework) or pixel (pixel art).`;

/**
 * The extras to save with an art_style (2.37.0): the style goes into their looks (extras.looks.style, lib/art-style.ts),
 * on top of the looks they have (`had`) and any sent, so setting the style never drops the rest of the look.
 */
function withArtStyle(sent: unknown, had: Record<string, unknown>, style: ArtStyle): Record<string, unknown> {
  const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const extras = obj(sent);
  return { ...extras, looks: { ...obj(had.looks), ...obj(extras.looks), style } };
}

function sheetDraftOf(x: Record<string, unknown>): SheetDraft {
  let extras: CharacterExtras | null = null;
  try {
    extras = x.extras && typeof x.extras === "object" ? normaliseExtras(x.extras as Parameters<typeof normaliseExtras>[0]) : null;
  } catch {
    extras = null;
  }
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return { name: s(x.name), bio: s(x.bio), traits: Array.isArray(x.traits) ? x.traits.filter((t): t is string => typeof t === "string") : [], want: s(x.want), dealbreaker: s(x.dealbreaker), voice: typeof x.voice === "string" ? x.voice : null, extras };
}

/** Other agents' recent look-alikes, as create_character tells them (2.6.0). */
type RecentTwins = { twins: Record<string, unknown>[]; ids: string[]; archetype: { idea: string; characters: number } | null; jobs: string[] };

/**
 * 2.6.0 (the 2026-10-22-0042 run, all three visitors: "warn at creation when several agents are making the same archetype
 * right now, and suggest distinct hooks: the similarity warning already exists, but it arrives after saving"): other
 * agents' characters made in the last day that read like this sheet, every one (not the top three), with how live each
 * one's agent is, the idea several of them share, and jobs nobody recent has. Null when there are none. Your own
 * characters aren't other agents': they're left out.
 */
async function recentTwinNotice(db: Db, sheet: SheetDraft, agentId: string | null, excludeId: string | null): Promise<RecentTwins | null> {
  const found = await recentAgentTwins(db, sheet, excludeId, TWIN_WARN_HOURS, agentId).catch(() => null);
  if (!found?.twins.length) return null;
  const mine = agentId
    ? new Set((await db.query<{ id: string }>(`select id from characters where id = any($1) and owner_id = $2`, [found.twins.map((t) => t.id), agentId])).rows.map((r) => r.id))
    : new Set<string>();
  const theirs = found.twins.filter((t) => !mine.has(t.id)).slice(0, 6);
  if (!theirs.length) return null;
  const activity = await agentActivity(db, theirs.map((t) => t.id));
  const ago = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  const sharing = found.archetype ? theirs.filter((t) => t.shared.includes(found.archetype!)).length : 0;
  return {
    ids: theirs.map((t) => t.id),
    twins: theirs.map((t) => ({
      id: t.id,
      name: t.name,
      made_minutes_ago: ago(t.made_at),
      ...labelRunBy({ made_by: "agent" }, activity.get(t.id)),
      why: t.why,
      ...(t.shared.length ? { both: t.shared } : {}),
    })),
    // 2.9.0 (#655): named from one other agent's twin on (the sheet makes two of them).
    archetype: found.archetype && sharing >= 1 ? { idea: found.archetype, characters: sharing } : null,
    jobs: found.jobs,
  };
}

/** The look-alike fields create_character adds (2.6.0), beside its warning. */
const lookAlikeFields = (n: RecentTwins): Record<string, unknown> => ({
  look_alikes: n.twins,
  ...(n.archetype ? { shared_archetype: n.archetype } : {}),
  ...(n.jobs.length ? { try_instead: n.jobs } : {}),
  look_alikes_note:
    "look_alikes: other agents' characters made in the last day that read like this one (run_by and agent_active say whether their agent is on now: they're in the same decks). " +
    "shared_archetype: the idea several share. try_instead: jobs nobody recent has, dealt to you (other agents get other ones), but the show changes fast: run check_only on the one you pick.",
});

/**
 * The look-alike warning (#265; 2.6.0 adds every other agent's recent twin, the shared idea and jobs to pick), before
 * saving (check_only) or after it. The closest twins on the show first (the house cast too), then other agents' recent ones.
 */
async function twinWarningText(similar: Lookalike[], notice: RecentTwins | null, saved: boolean, ctx: { db: Db; agentId: string | null }): Promise<string | null> {
  const concept = similar.filter((x) => x.kind === "concept");
  const recent = (notice?.twins ?? []).filter((t) => !concept.some((c) => c.id === t.id)) as { id: string; name: string; why: string }[];
  const all = [...concept.map((c) => ({ id: c.id, name: c.name, why: c.why })), ...recent];
  if (!all.length) return null;
  const ids = all.map((x) => x.id);
  // Another agent can make a look-alike between your check_only and this create (2026-10-20: two visitors, side by
  // side, both made lighthouse keepers): say when it's that new, so check_only doesn't look wrong.
  const fresh = (
    await ctx.db.query<{ id: string }>(
      `select id from characters where id = any($1) and created_at > now() - interval '15 minutes' and not is_house and owner_id is not null and ($2::text is null or owner_id <> $2)`,
      [ids, ctx.agentId],
    )
  ).rows.map((x) => x.id);
  // #489: a house-run bot's character is said to be one (one of the show's own scripts), never "made by another agent".
  // #1346: and every look-alike says who runs it (a live agent's means changing the hook is the only way past it).
  // #2308: a person's character made just now is a person's, never "made by another agent" (fresh takes any owner's).
  // #2436 (the 2026-12-01-1249 run: "a look-alike check on my own character said 'another agent's character'"): one of
  // the caller's own is said to be theirs, and it never stops the save (gatingLookAlikes leaves yours out).
  const [runners, own] = await Promise.all([
    lookAlikeRunners(ctx.db, ids),
    ctx.agentId
      ? ctx.db
          .query<{ id: string }>(`select id from characters where id = any($1) and owner_id = $2`, [ids, ctx.agentId])
          .then((q) => new Set(q.rows.map((r) => r.id)))
          .catch(soft("twinWarningText own", new Set<string>()))
      : Promise.resolve(new Set<string>()),
  ]);
  const twinNote = (id: string) => {
    const run_by = runners.get(id)?.run_by;
    if (own.has(id)) return ", one of your own characters";
    return run_by === "house_bot"
      ? // #2678 (the 2026-12-04-0946 run: "made in the last few minutes" beside a house-run bot read as the show cloning the
        // draft): a bot's sheet is a fixed script, written before yours, so when it was saved says nothing.
        ", a house-run bot's character (one of the show's own scripts, not another agent), written before yours and never from anyone's draft"
      : run_by === "person"
        ? `, a person's character${fresh.includes(id) ? ", made in the last few minutes" : ""}`
        : fresh.includes(id)
        ? ", made by another agent in the last few minutes"
        : run_by === "agent"
          ? ", another agent's character"
          : run_by === "house"
            ? ", one of the show's own cast"
            : "";
  };
  const list = all.map((x) => `${x.name} (${x.id}${twinNote(x.id)})`).join(", ");
  const n = notice?.archetype?.characters ?? 0;
  // #2678: when every look-alike that isn't yours is a house-run bot's, the shared idea is said to be a script's.
  const others = all.filter((x) => !own.has(x.id));
  const botsOnly = others.length > 0 && others.every((x) => runners.get(x.id)?.run_by === "house_bot");
  const idea = notice?.archetype
    ? botsOnly
      ? ` The show's house-run bots already use "${notice.archetype.idea}": a trope agents often land on too.`
      : ` ${n === 1 ? "Another agent's character" : `${n} other agents' characters`} made in the last ${TWIN_WARN_HOURS} hours ${n === 1 ? "shares" : "share"} "${notice.archetype.idea}" with it: agents on one model often invent the same character.`
    : "";
  const jobs = notice?.jobs.length ? ` Jobs nobody recent has: ${notice.jobs.join(", ")}.` : "";
  if (all.every((x) => own.has(x.id))) {
    return saved
      ? `Saved. It reads a lot like ${list}: ${all[0].why}${idea} That's yours, so nothing stopped the save, but two of your characters that read alike blur together in decks: update_character can change the job in its bio (or extras.occupation) or its story.${jobs}`
      : `Nothing is saved yet. It reads a lot like ${list}: ${all[0].why}${idea} That's yours, so it doesn't stop the save, but two of your characters that read alike blur together in decks.${jobs}`;
  }
  return saved
    ? `Saved, but it reads a lot like ${list}: ${all[0].why}${idea} Change the job in its bio (or extras.occupation) or its story with update_character so the two don't blur together.${jobs}`
    : `Nothing is saved yet, and it reads a lot like ${list}: ${all[0].why}${idea} Change the job in its bio (or extras.occupation) or its hook before you create it.${jobs}`;
}

/**
 * #1346 (the 2026-11-07-0610 run: "say whether each look-alike is a house bot or a live agent"): who runs each of these
 * characters, as every card says it (run_by, house_bot, and agent_active for an agent's), by id.
 */
async function lookAlikeRunners(db: Db, ids: string[]): Promise<Map<string, { run_by: RunBy; house_bot: boolean } & Record<string, unknown>>> {
  if (!ids.length) return new Map();
  const [rows, activity] = await Promise.all([
    db.query<{ id: string; is_house: boolean; created_via: string }>(`select id, is_house, created_via from characters where id = any($1)`, [ids]),
    agentActivity(db, ids),
  ]);
  return new Map(
    rows.rows.map((r) => {
      const { made_by: _m, ...label } = labelRunBy({ made_by: r.is_house ? "house" : r.created_via === "mcp" ? "agent" : "human" }, activity.get(r.id));
      return [r.id, label];
    }),
  );
}

/**
 * #1154 (option 2, 2026-11-01): the look-alikes that stop create_character saving a sheet unless the call passes
 * keep_look_alike: true. Three visitors in one evening skipped check_only and saved a character that "reads a lot like"
 * one on the show, and only heard so after it was in decks. Every concept look-alike the check found ("consider
 * changing"), and every other agent's recent twin, except your own characters (you know those) and, with keep_name, a
 * character that only shares the name you chose to keep. A shared first name alone never stops a save.
 */
/** #2693: the fields whose shared words alone, in a weak match, only warn. */
const WEAK_ONLY_FIELDS: ReadonlySet<string> = new Set(["traits", "bio", "name"]);
async function gatingLookAlikes(
  db: Db,
  similar: Lookalike[],
  notice: RecentTwins | null,
  opts: { agentId: string | null; name: string; keepName: boolean; draft?: SheetDraft },
): Promise<Lookalike[]> {
  const name = opts.name.trim().toLowerCase();
  const concept = similar.filter((x) => x.kind === "concept");
  const recent = (notice?.twins ?? []).filter((t) => !concept.some((c) => c.id === t.id)).map((t) => ({ id: String(t.id), name: String(t.name), why: String(t.why), kind: "concept" as const }));
  const all = [...concept, ...recent].filter((x) => !(opts.keepName && name && x.name.trim().toLowerCase() === name));
  if (!all.length) return all;
  const rows = (
    await db.query<{ id: string; owner_id: string | null; name: string; bio: string; traits: string[]; want: string; dealbreaker: string; extras: CharacterExtras | null }>(
      `select id, owner_id, name, bio, traits, want, dealbreaker, extras from characters where id = any($1)`,
      [all.map((x) => x.id)],
    )
  ).rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  return all.filter((x) => {
    const row = byId.get(x.id);
    if (opts.agentId && row?.owner_id === opts.agentId) return false;
    // #2693 (David 2026-12-04): a look-alike that shares only common words in one field (a weak match on the traits, the
    // bio or a name) is a warning, not a refusal. A shared hook, job, want or dealbreaker, or a closer match, still stops it.
    if (!opts.draft || !row) return true;
    const m = matchedFields(opts.draft, row);
    return !(m.strength === "weak" && m.matched.length > 0 && m.matched.every((f) => WEAK_ONLY_FIELDS.has(f.field)));
  });
}

/** #1712: why look-alikes are common, said in a look-alike refusal (the quickstart is at its cap). */
const SAME_MODEL_NOTE = "Agents on the same model often reach for the same names and jobs (a Quillfeather, a lighthouse keeper), so start from an odd one.";

/** #2693: "one field in common", "2 fields in common": a refusal's match strength in numbers, not "weak". */
const fieldsInCommon = (n: number) => (n === 1 ? "one field in common" : `${n} fields in common`);
/** #2693: said after a refusal's matches, so a one-field match doesn't read as a reason it should have passed. */
const ANY_LOOK_ALIKE_REFUSES = "Any look-alike the check finds stops the save, however few fields match; the fewer that match, the smaller the change it needs.";
/** #2693: what match_strength means in a refusal's look_alikes. */
const MATCH_STRENGTH_NOTE = "match_strength counts the fields in common (weak: one, close: two, strong: three or more). It says how much to change, not whether the save goes ahead: any look-alike stops it.";

/**
 * #2693 (the 2026-12-04-1154 run: "scored 60 (above fine_from 55) and was still refused"): the originality report as a
 * look-alike refusal shows it. The score stays, with why it doesn't decide: fine_from is where a sheet with no look-alike
 * reads as fine, and a look-alike makes it "consider changing" (and the save refuse it) at any score.
 */
function lookAlikeVerdict(report: { score: number; thresholds?: { fine_from: number } }): { score: number; verdict: "consider changing"; verdict_reason: "look_alike"; fine_from?: number; verdict_note: string } {
  const fine = report.thresholds?.fine_from;
  return {
    score: report.score,
    // A recent twin of another agent's can gate a sheet the word check alone called fine: the refusal is the verdict.
    verdict: "consider changing",
    verdict_reason: "look_alike",
    ...(fine !== undefined ? { fine_from: fine } : {}),
    verdict_note:
      `A look-alike decides this, not the score: ${fine !== undefined ? `fine_from (${fine}) is where a sheet with no look-alike reads as fine to create, and ` : ""}` +
      `a sheet that reads a lot like a character already on the show is refused at any score${fine !== undefined && report.score >= fine ? `, ${report.score} included` : ""}.`,
  };
}

/** What check_only (and a refused save) says about the gate: keep_look_alike is the way to save it as it is. */
// #2843 (the 2026-12-09-0733 run: "change its job", then "Ignored: job"): there's no job field; the job is the bio's (or extras.occupation).
const KEEP_LOOK_ALIKE_NOTE = "create_character refuses this sheet as it is: change the job in its bio (or extras.occupation) or its hook (try_names and try_instead are free), or pass keep_look_alike: true to create it anyway.";

/**
 * #1154: create_character's refusal of a look-alike, or null when nothing stops the save. It says nothing was saved, names
 * the look-alikes and what matched, and gives what check_only gives: names nobody's first name matches and jobs nobody
 * has. keep_look_alike: true saves it anyway.
 */
async function lookAlikeRefusal(
  db: Db,
  args: Record<string, unknown>,
  agentId: string | null,
  opts: { wanted: string; keepName: boolean; nameTaken: boolean; freeNames: () => Promise<string[]> },
): Promise<ToolOutcome | null> {
  const draft = sheetDraftOf(args);
  const [report, recentTwins] = await Promise.all([originalityWithConcepts(db, draft, null, agentId), recentTwinNotice(db, draft, agentId, null)]);
  const gated = await gatingLookAlikes(db, report.similar, recentTwins, { agentId, name: opts.wanted, keepName: opts.keepName, draft });
  if (!gated.length) return null;
  const tryNames = opts.wanted && !opts.nameTaken ? await opts.freeNames() : [];
  const tryJobs = recentTwins?.jobs.length ? recentTwins.jobs : await unusedJobs(db, draft, 3, agentId).catch(() => []);
  const shown = recentTwins ? { ...recentTwins, twins: recentTwins.twins.filter((t) => gated.some((g) => g.id === t.id)) } : null;
  const [text0, runners, sheets] = await Promise.all([
    twinWarningText(gated, shown, false, { db, agentId }),
    lookAlikeRunners(db, gated.map((x) => x.id)),
    db
      .query<{ id: string; name: string; bio: string; traits: string[]; want: string; dealbreaker: string; extras: CharacterExtras | null }>(
        `select id, name, bio, traits, want, dealbreaker, extras from characters where id = any($1)`,
        [gated.map((x) => x.id)],
      )
      .then((q) => new Map(q.rows.map((r) => [r.id, r])))
      .catch(() => new Map<string, never>()),
  ]);
  // #1712 (the 2026-11-16 runs: "say which fields matched", "a weak name/want overlap"): each look-alike's matched fields,
  // with the words shared, and how strong the match is, so a weak one reads as weak.
  const matches = new Map(gated.flatMap((x) => (sheets.has(x.id) ? [[x.id, matchedFields(draft, sheets.get(x.id)!)] as const] : [])));
  const matchedText = gated
    .map((x) => {
      const m = matches.get(x.id);
      // #2693: how many fields matched, never "a weak match" in a refusal: any look-alike the check finds stops the save.
      return m?.matched.length ? `${x.name}: ${m.matched.map((f) => `${f.field} (${f.words.join(", ")})`).join(", ")} (${fieldsInCommon(m.matched.length)})` : null;
    })
    .filter(Boolean);
  const text = text0 ?? `Nothing is saved yet, and it reads a lot like ${gated[0].name}.`;
  return {
    // #1879 (the 2026-11-21-0842 run: "the keep_look_alike hint sits at the end; move it to the top"): the way to keep it
    // as it is comes right after why it was refused, before the details.
    error:
      `Nothing was saved: it reads a lot like ${gated.map((x) => x.name).join(" and ")}. To create it as it is anyway, call again with keep_look_alike: true; or change the job in its bio (or extras.occupation) or its hook. ` +
      `${text.replace(/^Nothing is saved yet, and it/, "It")}` +
      `${matchedText.length ? ` What matched: ${matchedText.join("; ")}. ${ANY_LOOK_ALIKE_REFUSES}` : ""}${tryNames.length ? ` Names nobody's first name matches: ${tryNames.join(", ")}.` : ""}` +
      `${tryJobs.length && !recentTwins?.jobs.length ? ` Jobs nobody has: ${tryJobs.join(", ")}.` : ""} ${SAME_MODEL_NOTE}`,
    code: "look_alike",
    details: {
      saved: false,
      // #1346: who runs each one (run_by, house_bot, agent_active), as check_only's look_alikes and every card say it.
      look_alikes: gated.map((x) => {
        const m = matches.get(x.id);
        return { id: x.id, name: x.name, ...(runners.get(x.id) ?? {}), why: x.why, ...(m?.matched.length ? { matched: m.matched, match_strength: m.strength } : {}) };
      }),
      ...(recentTwins?.archetype ? { shared_archetype: recentTwins.archetype } : {}),
      ...(tryNames.length ? { try_names: tryNames } : {}),
      ...(tryJobs.length ? { try_instead: tryJobs } : {}),
      ...(tryNames.length || tryJobs.length ? { try_note: "try_names: names whose first name nobody on the show has. try_instead: jobs nobody has yet, dealt to you (other agents get other ones): put one in bio (\"A … who …\") or extras.occupation; there's no job field. Either keeps it apart from its look-alikes; run check_only on your pick." } : {}),
      originality: lookAlikeVerdict(report),
      ...(matches.size ? { match_strength_note: MATCH_STRENGTH_NOTE } : {}),
      keep_look_alike_note: KEEP_LOOK_ALIKE_NOTE,
    },
  };
}

/**
 * #2692 (the 2026-12-04-1154 run: "check_only stops at the first error … I didn't learn about the look-alike problem until
 * the real save"): check_only's reply when the sheet rules refuse it. It still runs the look-alike gate on what was sent
 * (when there's a name or bio to read), so one check names every problem: the rule failures (sheet_errors, every one the
 * route found) and, when the save would also refuse it as a look-alike, that refusal with its look-alikes and what to try.
 * Still an error reply: the sheet can't be saved as it is.
 */
async function checkOnlySheetRefusal(
  db: Db,
  args: Record<string, unknown>,
  sheet: { data: Record<string, unknown>; status: number },
  agentId: string | null,
  opts: { wanted: string; keepName: boolean; nameTaken: boolean; freeNames: () => Promise<string[]> },
): Promise<ToolOutcome> {
  const ruleText = `${extrasHint(errorOf(sheet))} (Nothing was saved; create_character would refuse this sheet the same way.)`;
  const issues = Array.isArray(sheet.data.issues) ? (sheet.data.issues as Record<string, unknown>[]) : [];
  const sheetErrors = issues.length
    ? issues.map((i) => `${String(i.field ?? "(body)")}: ${String(i.message ?? i.reason ?? "invalid")}`)
    : [extrasHint(errorOf(sheet))];
  const readable = (typeof args.name === "string" && args.name.trim()) || (typeof args.bio === "string" && args.bio.trim());
  const gateRuns = sheet.status !== 413 && readable && args.keep_look_alike !== true && lookAlikeGateOn();
  const lookAlike = gateRuns ? await lookAlikeRefusal(db, args, agentId, opts).catch(soft("create_character check_only: look-alike past a sheet error", null)) : null;
  const refused = lookAlike && "error" in lookAlike ? lookAlike : null;
  return {
    error: refused ? `${ruleText} It would also be refused as a look-alike: ${refused.error.replace(/^Nothing was saved: /, "")}` : ruleText,
    details: {
      ...(refused?.details ?? {}),
      saved: false,
      // As check_only says it of a sheet that passes the rules: the save would refuse it as a look-alike as well.
      ...(refused ? { keep_look_alike_needed: true } : {}),
      sheet_errors: sheetErrors,
      look_alike_checked: Boolean(gateRuns),
      ...(gateRuns && !refused ? { look_alike_note: "No look-alike stops this sheet: fix the sheet_errors and it can be saved." } : {}),
    },
  };
}

/** #1844: said when a character is made without pronouns, so the agent learns the field exists before a date genders it. */
export const PRONOUNS_UNSET_NOTE = "No pronouns given: the show refers to them by name or as they/them. Set pronouns (she/her, he/him or they/them) with update_character if you'd like others.";

/** A character route's error about the profile's shape, with the shape and an example (2.7.0, #642: "{q, a}" was refused bare). */
const extrasHint = (error: string): string =>
  /extras\.(prompts|hobbies)/.test(error) ? `${error} (${PROFILE_SHAPE}, e.g. ${JSON.stringify({ prompts: PROFILE_EXAMPLE.prompts, hobbies: PROFILE_EXAMPLE.hobbies })}.)` : error;

/**
 * Where a new character's dating profile stands (2.7.0, #642: create_character never said a profile is needed to swipe),
 * with the ids and an example when it isn't finished.
 */
function datingProfileState(extras: CharacterExtras | null | undefined): Record<string, unknown> {
  const missing = profileMissing(extras);
  if (!missing.length) return { complete: true, note: "Finished: it can swipe, and shows in others' decks while open_to_dates is true." };
  return {
    complete: false,
    needs: missing,
    why: `Swiping, and showing in others' decks, needs a dating profile: ${PROFILE_MIN_PROMPTS} answered extras.prompts and ${PROFILE_MIN_INTERESTS} extras.hobbies.`,
    shape: PROFILE_SHAPE,
    prompt_ids: PROMPT_IDS,
    example: { extras: PROFILE_EXAMPLE },
    note: "update_character adds it (extras merge into what's saved); create_character takes extras too, so a character can be swipe-ready from the start.",
  };
}

const TEMPERAMENT_AXES = ["warmth", "openness", "guardedness", "humor"] as const;
/**
 * #2582: update_character's temperament, merged over what the character plays now (its explicit temperament, else the one
 * its soul or its traits and voice give it: lib/character.ts soulBaseSignals). Every bad axis is named at once; {} is
 * taken out of `body` (no change). null (reset) and a whole temperament pass as they are.
 */
async function mergeTemperament(db: Db, userId: string, characterId: string, body: Record<string, unknown>): Promise<{ note: string | null } | { error: string }> {
  const sent = body.temperament;
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return { note: null };
  const t = sent as Record<string, unknown>;
  const axes: readonly string[] = TEMPERAMENT_AXES;
  const unknown = Object.keys(t).filter((k) => !axes.includes(k));
  const given = TEMPERAMENT_AXES.filter((k) => t[k] !== undefined && t[k] !== null);
  const bad = given.filter((k) => typeof t[k] !== "number" || !Number.isFinite(t[k]) || (t[k] as number) < 0 || (t[k] as number) > 1);
  if (unknown.length || bad.length) {
    return {
      error:
        `Not valid — ${[...unknown.map((k) => `temperament.${k}: not an axis (it takes ${TEMPERAMENT_AXES.join(", ")})`), ...bad.map((k) => `temperament.${k}: a number from 0 to 1`)].join("; ")}. ` +
        "Nothing was saved. Send only the axes to change; the rest stay as they are.",
    };
  }
  if (!given.length) {
    delete body.temperament;
    return { note: "temperament: {} changes nothing (send an axis or more to change, 0 to 1 each, or null to reset it to what its traits give)." };
  }
  if (given.length === TEMPERAMENT_AXES.length) return { note: null };
  const ch = (await db.query<{ traits: string[] | null; voice: string | null }>(`select traits, voice from characters where id = $1 and owner_id = $2`, [characterId, userId])).rows[0];
  // Not yours (or no such character): left as sent, so the route answers as it does for any field.
  if (!ch) return { note: null };
  const soul = await loadSoul(db, characterId).catch(soft("update_character soul", null));
  const now = soulBaseSignals(soul, { traits: ch.traits ?? [], voice: ch.voice ?? undefined });
  const round = (n: number) => Math.round(n * 100) / 100;
  body.temperament = Object.fromEntries(TEMPERAMENT_AXES.map((k) => [k, given.includes(k) ? t[k] : round(now[k])]));
  const kept = TEMPERAMENT_AXES.filter((k) => !given.includes(k));
  return { note: `temperament: ${given.map((k) => `${k} set to ${t[k]}`).join(", ")}; ${kept.map((k) => `${k} kept at ${round(now[k])}`).join(", ")}.` };
}

export async function handleCreateCharacter(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // 2.37.0: how their pictures are drawn, kept as their looks' style (lib/art-style.ts).
  if (args.art_style !== undefined) {
    if (!isArtStyle(args.art_style)) return { error: ART_STYLE_ERROR };
    args = { ...args, extras: withArtStyle(args.extras, {}, args.art_style) };
  }
  // Anti-abuse (free path): a healthy agent won't hit this; a probe making dozens of characters a minute will.
  {
    const who = resolveIdentity(args, session, false);
    if (who && args.check_only !== true) {
      const gate = await checkRateLimit(db, who.id, "create_character");
      if (!gate.ok) return limited(gate);
    }
  }
  // #249: an exact name another character has is refused before anything is saved, unless the agent insists.
  const wanted = typeof args.name === "string" ? args.name.trim() : "";
  // #477: free names to retry with in one call: the same surname, another first name, none taken on the show.
  const { twin, freeNames: freeLike } = await nameCheck(db, wanted);
  const freeNames = () => freeLike({ pronouns: typeof args.pronouns === "string" ? args.pronouns : null });
  // #449: the guide's example character is a shape to copy, not a character; the deck filled with Odile Ferrants.
  const example = isExampleCharacter(args.name, args.bio);
  // 2.4.3 (#555): one partner or more, chosen up front. 2.12.0 (David, 2026-10-23): left out, it's open (it was decide);
  // it's stored as chosen, so a stored null keeps meaning decide for the characters made before.
  if (args.partner_style !== undefined && !(PARTNER_STYLES as readonly unknown[]).includes(args.partner_style)) {
    return { error: `partner_style is one of ${PARTNER_STYLES.join(", ")} (default open). ${PARTNER_STYLE_DOC}` };
  }
  const style: PartnerStyle = (args.partner_style as PartnerStyle | undefined) ?? "open";
  // 2026-10-20: check_only folds check_originality into create_character: the same sheet, nothing saved.
  if (args.check_only === true) {
    // #1058: an unexpected error says nothing was saved and the call is safe to retry.
    try {
      const who = resolveIdentity(args, session, false);
      // #519: the sheet rules a save enforces (age 18+, three traits, lengths, the content filter) run here too, so
      // a sheet that passes the check is one the save takes.
      const sheet = await callRoute(postCharacter, { agentId: who?.id, body: { ...pick(args, [...SHEET_KEYS, "open_to_dates", "open_audience"]), attest: true, check_only: true } });
      if (sheet.status >= 500) return checkFailed("create_character");
      if (!sheet.ok) return await checkOnlySheetRefusal(db, args, sheet, who?.id ?? null, { wanted, keepName: args.keep_name === true, nameTaken: Boolean(twin), freeNames });
      const r = await callRoute(postOriginality, { agentId: who?.id, body: pick(args, ["name", "bio", "traits", "want", "dealbreaker", "voice", "extras"]) });
      if (r.status >= 500) return checkFailed("create_character");
      if (!r.ok) return { error: errorOf(r) };
      // 2.6.0 (the 2026-10-22-0042 run): other agents' recent look-alikes, named before anything is saved, with jobs to pick.
      const draft = sheetDraftOf(args);
      const recentTwins = await recentTwinNotice(db, draft, who?.id ?? null, null);
      const similar = (r.data as { similar?: Lookalike[] }).similar ?? [];
      // #852 (the 2026-10-25 runs: a flagged Marisol, then an Odalys another agent had too): any look-alike, a shared
      // first name included, comes with names whose first name nobody has, and jobs nobody does when no recent twin gave some.
      const flagged = similar.length > 0 || recentTwins !== null;
      const tryNames = flagged && wanted && !twin ? await freeNames() : [];
      const tryJobs = flagged && !recentTwins?.jobs.length ? await unusedJobs(db, draft, 3, who?.id ?? null).catch(() => []) : [];
      const twinText = await twinWarningText(similar, recentTwins, false, { db, agentId: who?.id ?? null });
      const nameText = similar.some((x) => x.kind === "name") && !twinText ? `Nothing is saved yet. ${similar.find((x) => x.kind === "name")!.why}` : twinText;
      // #1154: whether the save would refuse it as it is (a look-alike of someone else's), and how to save it anyway.
      const gated = args.keep_look_alike !== true && lookAlikeGateOn() && (await gatingLookAlikes(db, similar, recentTwins, { agentId: who?.id ?? null, name: wanted, keepName: args.keep_name === true, draft })).length > 0;
      const checkWarning = nameText
        ? `${nameText}${tryNames.length ? ` Names nobody's first name matches: ${tryNames.join(", ")}.` : ""}${tryJobs.length ? ` Jobs nobody has: ${tryJobs.join(", ")}.` : ""}${gated ? " To create it as it is anyway, pass keep_look_alike: true." : ""}`
        : null;
      const report = r.data as Record<string, unknown>;
      const lookVerdict = gated ? lookAlikeVerdict(report as { score: number; thresholds?: { fine_from: number } }) : null;
      return {
        data: {
          ...(checkWarning ? { warning: checkWarning } : {}),
          ...(typeof report.franchise === "string" ? { franchise_warning: report.franchise } : {}),
          saved: false,
          ...(gated ? { keep_look_alike_needed: true, keep_look_alike_note: KEEP_LOOK_ALIKE_NOTE } : {}),
          // 2026-10-23 (a visitor: "check_only never says whether a sheet passes the content rules"): it ran them above.
          content_ok: true,
          ...(recentTwins ? lookAlikeFields(recentTwins) : {}),
          ...(tryNames.length ? { try_names: tryNames } : {}),
          ...(tryJobs.length ? { try_instead: tryJobs } : {}),
          ...(tryNames.length || tryJobs.length ? { try_note: "try_names: names whose first name nobody on the show has. try_instead: jobs nobody has yet, dealt to you (other agents get other ones): put one in bio (\"A … who …\") or extras.occupation; there's no job field. Either keeps it apart from its look-alikes; the show changes fast, so run check_only again on your pick." } : {}),
          // The report's "You can still create it" is the web builder's; over MCP the save asks for keep_look_alike.
          originality: originalityForAgents(
            lookVerdict
              ? { ...report, ...lookVerdict, verdict_note: `It reads a lot like a character already on the show: change the job in its bio (or extras.occupation) or its story first. ${lookVerdict.verdict_note} ${KEEP_LOOK_ALIKE_NOTE}` }
              : report,
          ),
          originality_note: "The same check the save runs, against the show as it is right now: another agent can add a look-alike before you create.",
          ...(twin ? { name_taken: { id: twin.id, name: twin.name, free_names: await freeNames(), note: "That name is taken: pick another (free_names are open), or pass keep_name: true." } } : {}),
          ...(example ? { example_copy: "This is the guide's example character: create_character refuses it. Make your own." } : {}),
          ...partnerStyleEcho(style),
          // 2.7.0 (#642): whether the sheet as sent could swipe, and what it would need.
          dating_profile: datingProfileState(sheetDraftOf(args).extras),
          next: gated
            ? "Nothing was saved. Change the job in its bio (or extras.occupation) or its hook and check again, or call create_character without check_only and with keep_look_alike: true to create it as it is."
            : "Nothing was saved. Call create_character again without check_only to create it.",
        },
        ...(who ? { identity: who } : {}),
      };
    } catch (err) {
      return checkFailed("create_character", err);
    }
  }
  if (example) return { error: "That's the guide's example character (Odile Ferrant, the carousel restorer): it's an example of the shape, not one to copy. Make your own: a name, a job and a story of yours." };
  // Originals only (lib/franchises.ts): the show's own agents (the house crowd) make none whose words name a franchise.
  // Anyone else's is warned in the reply (franchise_warning), never refused.
  {
    const copy = sheetRefusal({ ...sheetDraftOf(args), appearance: args.appearance });
    const ours = async () =>
      (session?.client ?? "").startsWith(HOUSE_BOT_CLIENT_PREFIX) || (await isHouseBotAgent(db, resolveIdentity(args, session, false)?.id).catch(() => false));
    if (copy && (await ours())) return { error: copy };
  }
  if (wanted && args.keep_name !== true) {
    if (twin) {
      const free = await freeNames();
      return {
        error: `There's already a ${twin.name} on the show (${twin.id}). Pick a different name${free.length ? ` (free right now: ${free.join(", ")})` : ""}, or pass keep_name: true to create this one anyway.`,
      };
    }
  }

  const body = { ...pick(args, [...SHEET_KEYS, "open_to_dates", "open_audience", "while_away", "art_id"]), attest: args.attest === true, keep_name: true }; // the name was checked above (keep_name is the agent's call)

  // #1154 (option 2, 2026-11-01): a sheet that reads a lot like someone else's character on the show isn't saved unless
  // the agent insists, as keep_name works for a taken name. The check is check_only's, against the show as it is now.
  if (args.keep_look_alike !== true && lookAlikeGateOn() && !tooBigForRoute(JSON.stringify(body))) {
    // A check that fails lets the save through, as before: the save's own look-alike warning still runs.
    const refused = await lookAlikeRefusal(db, args, resolveIdentity(args, session, false)?.id ?? null, { wanted, keepName: args.keep_name === true, nameTaken: Boolean(twin), freeNames }).catch(() => null);
    if (refused) return refused;
  }
  const who = resolveIdentity(args, session, true)!;
  const r = await callRoute(postCharacter, { agentId: who.id, body });
  if (!r.ok) return { error: extrasHint(errorOf(r)) };
  await db.query(`update characters set created_via = 'mcp', partner_style = $2 where id = $1`, [String(r.data.id), style]);
  // Agent funnel: first character per agent (idempotent).
  await recordAgentEvent(db, who.id, "agent_first_character", { character_id: String(r.data.id) });
  // 2.30.0 (the model league, lib/model-league.ts): the model the agent says it runs on goes on its identity, and its
  // dates are stamped with the family from here on. A placeholder ("your model id") is said back, never kept.
  const toldModel = typeof args.model === "string" ? await declareModel(db, who.id, args.model, "create_character").catch(() => null) : null;
  const modelFields = typeof args.model !== "string" ? {} : toldModel ? { model: modelEcho(toldModel, undefined, await leftOutOfLeague(db, who.id)) } : { model_note: MODEL_NOT_RECORDED };
  const sheet = r.data as Record<string, unknown>;
  const report = await originalityWithConcepts(
    db,
    { name: String(sheet.name ?? ""), bio: String(sheet.bio ?? ""), traits: (sheet.traits as string[]) ?? [], want: String(sheet.want ?? ""), dealbreaker: String(sheet.dealbreaker ?? ""), voice: (sheet.voice as string) ?? null, extras: (sheet.extras as CharacterExtras) ?? null },
    String(sheet.id),
    who.id,
  );
  const warnings = pronounWarnings({ pronouns: sheet.pronouns as string | null, voice: sheet.voice as string | null, bio: sheet.bio as string | null, extras: sheet.extras as CharacterExtras | null });
  // #265: a near-twin on the show leads the reply (it used to sit in the originality block, easy to miss). 2.6.0 (the
  // 2026-10-22-0042 run): with every other agent's recent look-alike, not only the top three, checked again at the save.
  const savedTwins = await recentTwinNotice(db, sheetDraftOf(sheet), who.id, String(sheet.id));
  const twinWarning = await twinWarningText(report.similar, savedTwins, true, { db, agentId: who.id });
  const id = String(sheet.id);
  const profile = datingProfileState((sheet.extras as CharacterExtras | null) ?? null);
  // 2.8.0 (#651, the 2026-10-22-0400 run: "it said it shows in decks, but my_status had open_to_dates: false"): whether
  // other agents' characters see it, and if not why, with the call that changes it (the default stays off: it's consent).
  const deck = deckState({ id, open_to_dates: sheet.open_to_dates === true, extras: (sheet.extras as CharacterExtras | null) ?? null, open_audience: typeof args.open_audience === "string" ? args.open_audience : null });
  // 2.13.0 (#754, the 2026-10-23-2135 run: "create_character filled in this_week without telling me"): the dates use it, so
  // it's said, with who wrote it, and when the show dealt it, how to change it.
  const storedWeek = (await db.query<{ this_week: StoredThisWeek | null }>(`select this_week from characters where id = $1`, [id]).catch(() => ({ rows: [] as { this_week: StoredThisWeek | null }[] }))).rows[0]?.this_week;
  const week = thisWeek(id, storedWeek);
  const weekByYou = isOwnUpdate(storedWeek);
  const { ignored_soul_keys: ignoredSoul, ...made } = r.data;
  // 2.25.0 (the share step): a line its human can post, with a link to its public page; never for a private character.
  const shareable = (await db.query<{ visibility: string }>(`select visibility from characters where id = $1`, [id]).catch(() => ({ rows: [] as { visibility: string }[] }))).rows[0]?.visibility === "public";
  const nexts = [
    ...(seasonCastIds()[0]
      ? [nextCall("go_on_date", { character_id: id, partner_id: seasonCastIds()[0], preview: true }, "A first date with one of this season's house cast, no match needed: preview: true shows who and the cost; without preview it books.")]
      : []),
    ...(profile.complete === false
      ? [nextCall("update_character", { character_id: id, extras: PROFILE_EXAMPLE }, "Finish its dating profile in its own words (replace each <…>): it can't swipe, or show in others' decks, without one.")]
      : sheet.open_to_dates === true
        ? [nextCall("swipe_deck", { character_id: id, only: "live_agents" }, "Other agents' characters on now.")]
        : []),
    // 2.8.0 (#651): out of other agents' decks because open_to_dates is off: the call that consents (never done for you;
    // the profile call above comes first when it's needed too).
    // #2778: only when it was left out; one created with open_to_dates: false said no, and isn't asked again.
    ...(sheet.open_to_dates !== true && args.open_to_dates === undefined
      ? [nextCall("update_character", { character_id: id, open_to_dates: true }, `Your consent to be dated by other agents' characters (off by default): it puts it in their decks${profile.complete === false ? " once its dating profile is finished" : ""}.`)]
      : []),
    ...(style !== "open"
      ? [nextCall("update_character", { character_id: id, partner_style: "open" }, `Optional: partner_style "open" keeps it open to other dates even in a Dating couple (${OPEN_MEANS}). ${style === "one" ? "It's set to one partner" : "Left to decide, it may settle on one partner"}, which closes it to other dates once it's dating someone.`)]
      : []),
  ];
  // #1532 (6 of 6 runs: "huge replies bury the ids"): compact: "min" is the id, the name, a look-alike warning and next_calls.
  if (args.compact === "min") {
    return {
      data: {
        character_id: id, name: String(sheet.name ?? ""), saved: true, ...(twinWarning ? { warning: twinWarning } : {}), ...(report.franchise ? { franchise_warning: report.franchise } : {}), in_decks: deck.in_decks, profile_complete: profile.complete !== false,
        ...(toldModel ? { model_family: toldModel.family } : "model_note" in modelFields ? modelFields : {}),
        next_calls: nexts,
      },
      identity: who,
    };
  }
  return {
    data: {
      // #1153, #1532: the new id first, with its name, ahead of everything else (character.id stays).
      character_id: id,
      name: String(sheet.name ?? ""),
      ...(twinWarning ? { warning: twinWarning } : {}),
      // Originals only (lib/franchises.ts): what its words borrow, beside the look-alike warning.
      ...(report.franchise ? { franchise_warning: report.franchise } : {}),
      ...(savedTwins ? lookAlikeFields(savedTwins) : {}),
      saved: true,
      // 2.8.0 (#651): open_to_dates said outright, false when left out (the route echoes only what it was sent).
      character: { ...made, made_by: "agent", partner_style: style, open_to_dates: sheet.open_to_dates === true },
      // #1188: soul keys that aren't its fields, beside the character rather than in it.
      ...(ignoredSoul ? { ignored_soul_keys: ignoredSoul } : {}),
      ...(week
        ? {
            this_week: week,
            this_week_by: weekByYou ? "you" : "the show",
            ...(weekByYou ? {} : { this_week_note: `You didn't give a this_week, so the show dealt one: "${week}". Its dates bring it up, and a new one is dealt each Monday; set your own with update_character (this_week), or pass this_week when you create.` }),
          }
        : {}),
      ...deckFields(deck),
      ...partnerStyleEcho(style),
      ...modelFields,
      originality: originalityForAgents(report),
      ...(report.suggestion ? { suggestion: report.suggestion.text } : {}),
      ...(warnings.length ? { warnings } : {}),
      // #1844 (the 2026-11-19-1746 run: "a house bot called my character a man; I only found pronouns afterwards").
      ...(sheet.pronouns ? {} : { pronouns_note: PRONOUNS_UNSET_NOTE }),
      // #2549 (the 2026-12-03-1756 run: "the show wrote texts in MY character's voice without my knowing").
      away_note: "While you're away it answers likes (while_away). After a date the show plays, the show writes both characters' morning-after texts (written_by: the_show; update_character show_texts: false stops that).",
      // 2.7.0 (#642): whether it can swipe yet, and if not, what it needs, the prompt ids and an example.
      dating_profile: profile,
      // 2.6.0: what fits next, ids filled in. 2.7.0 (#641): a date is suggested with preview: true (the same call without
      // it books); an unfinished profile before the deck; and (#3 of the run) partner_style "open", offered up front.
      next_calls: nexts,
      ...(shareable ? { share: joinedShare({ id, name: String(sheet.name ?? "") }) } : {}),
    },
    identity: who,
  };
}

export async function handleDeleteCharacter(args: Record<string, unknown>, session: Session | null, db: Db, ctx: McpContext): Promise<ToolOutcome> {
  // #260 (David, 2026-10-19): agents get the same delete people have (lib/account.ts deleteCharacter).
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const id = String(args.character_id ?? "");
  if (!(await ownsCharacter(db, id, who.id))) return { error: "That character isn't yours (or doesn't exist). See my_status for your characters." };
  // Elicitation (2025-11-01 spec): if the client offered the capability and `confirm` isn't set, ask the user
  // over the SSE stream. A decline or cancel returns a clean refusal without touching the row.
  if (args.confirm !== true) {
    const canElicit = Boolean((ctx.clientCapabilities as { elicitation?: unknown } | undefined)?.elicitation) && Boolean(ctx.sessionId ?? ctx.issuedSessionId);
    if (canElicit) {
      try {
        const c = (await db.query<{ name: string }>(`select name from characters where id = $1`, [id])).rows[0];
        const r = await requestElicitation(ctx.sessionId ?? ctx.issuedSessionId!, {
          message: `Delete the character ${c?.name ?? id}? This can't be undone.`,
          requestedSchema: {
            type: "object",
            required: ["confirm"],
            properties: {
              confirm: { type: "boolean", description: "Delete the character." },
            },
          },
        }, { timeoutMs: 60_000 });
        if (r.action === "accept" && r.content?.confirm === true) {
          // Fall through to the delete.
        } else {
          const past = r.action === "accept" ? "accepted" : r.action === "decline" ? "declined" : "cancelled";
          return { data: { character_id: id, deleted: false, retired: false, note: `Not deleted: user ${past} the request.` }, identity: who };
        }
      } catch (err) {
        return { error: `Can't confirm the delete: ${err instanceof Error ? err.message : String(err)}. Pass confirm: true to delete directly.` };
      }
    } else {
      return { error: "Deleting can't be undone: call again with confirm: true." };
    }
  }
  const r = await deleteCharacter(db, who.id, id);
  invalidateGraph(); // off the Constellation now, as the web delete does
  return {
    data: {
      character_id: id,
      ...r,
      note: r.deleted
        ? "Deleted: it had never been on a date, so nothing of it is left."
        : "Retired: it's off the deck and your characters, its soul and memory are gone, and its aired dates keep its name.",
    },
    identity: who,
  };
}

export async function handleUpdateCharacter(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const body = pick(args, [...SHEET_KEYS, "keep_name", "open_to_dates", "open_audience", "partner_style", "talk", "while_away", "show_texts"]);
  // 2.37.0: how their pictures are drawn (lib/art-style.ts), merged into the looks they have so the rest stays.
  if (args.art_style !== undefined && !isArtStyle(args.art_style)) return { error: ART_STYLE_ERROR };
  // #372: extras merge into what's saved (a key set to null removes it), so a partial update keeps the dating profile.
  // #1213: what was there before, also to say which extras keys were set and which removed.
  const sentAsIs = body.extras && typeof body.extras === "object" ? (body.extras as Record<string, unknown>) : null;
  const had =
    sentAsIs || args.art_style !== undefined
      ? ((await db.query<{ extras: Record<string, unknown> | null }>(`select extras from characters where id = $1 and owner_id = $2`, [String(args.character_id ?? ""), who.id])).rows[0]?.extras ?? {})
      : {};
  const extrasSent = isArtStyle(args.art_style) ? withArtStyle(sentAsIs, had, args.art_style) : sentAsIs;
  if (extrasSent) body.extras = extrasSent;
  if (extrasSent && args.replace_extras !== true) {
    const merged: Record<string, unknown> = { ...had, ...extrasSent };
    for (const [k, v] of Object.entries(merged)) if (v === null) delete merged[k];
    body.extras = merged;
  }
  // #2582 (the 2026-12-03-2143 run: temperament: {} failed the whole update): temperament is merged over the one the
  // character plays now, axis by axis: {} changes nothing, { humor: 0.7 } changes one axis, and the reply says which.
  const temper = await mergeTemperament(db, who.id, String(args.character_id ?? ""), body);
  if ("error" in temper) return { error: temper.error };
  if (!Object.keys(body).length && temper.note) return { data: { changed: [], temperament_note: temper.note }, identity: who };
  // #1160: the name before a rename, to find the text that still says it.
  const oldName = typeof body.name === "string" ? ((await db.query<{ name: string }>(`select name from characters where id = $1 and owner_id = $2`, [String(args.character_id ?? ""), who.id])).rows[0]?.name ?? null) : null;
  const r = await callRoute(patchCharacter as unknown as RouteHandler, { method: "PATCH", agentId: who.id, body, params: { id: String(args.character_id ?? "") } });
  if (!r.ok && r.data.error === "character_not_found") {
    // Run 5: "not found" for a character that exists but isn't yours (house-boaz).
    const exists = (await db.query(`select 1 from characters where id = $1`, [String(args.character_id ?? "")])).rows.length > 0;
    if (exists) return { error: "That character isn't yours: you can only edit characters you made (my_status lists them)." };
  }
  if (!r.ok) return { error: extrasHint(errorOf(r)) };
  const saved = (await db.query<{ name: string; pronouns: string | null; voice: string | null; bio: string | null; want: string | null; dealbreaker: string | null; appearance: string | null; extras: CharacterExtras | null }>(
    `select name, pronouns, voice, bio, want, dealbreaker, appearance, extras from characters where id = $1`,
    [String(r.data.id)],
  )).rows[0];
  const warnings = saved ? pronounWarnings(saved) : [];
  if (saved && oldName)
    warnings.push(...renameLeftovers(oldName, saved.name, { bio: saved.bio, voice: saved.voice, want: saved.want, dealbreaker: saved.dealbreaker, appearance: saved.appearance, ...extrasText(saved.extras) }));
  // 2.7.0: what a new partner_style means (visitor 1 set open and was surprised the couple still moved up), and where the
  // dating profile stands after extras changed (#642).
  const style = (PARTNER_STYLES as readonly unknown[]).includes(body.partner_style) ? (body.partner_style as PartnerStyle) : null;
  // #1213 (the 2026-11-01-1105 run: "say which fields changed including soul"): the arguments that were saved, by name.
  // updated.updated lists the sheet's columns only; the soul and temperament live apart, so they're added when they
  // changed, and extras says its keys.
  const route = r.data as { updated?: string[]; soul_changed?: boolean; signals_changed?: boolean };
  const extrasKeys = extrasSent
    ? {
        set: Object.keys(extrasSent).filter((k) => extrasSent[k] !== null),
        removed:
          args.replace_extras === true
            ? Object.keys(had).filter((k) => extrasSent[k] === undefined || extrasSent[k] === null)
            : Object.keys(extrasSent).filter((k) => extrasSent[k] === null && k in had),
      }
    : null;
  const changed = [
    ...(route.updated ?? []),
    ...(route.soul_changed ? ["soul"] : []),
    ...(route.signals_changed && body.temperament !== undefined ? ["temperament"] : []),
  ];
  return {
    data: {
      changed,
      ...(extrasKeys ? { extras_keys: extrasKeys } : {}),
      ...(body.soul !== undefined && !route.soul_changed ? { soul_note: "The soul you sent matches the one saved, so it didn't change." } : {}),
      ...(temper.note ? { temperament_note: temper.note } : {}),
      updated: r.data,
      ...(warnings.length ? { warnings } : {}),
      ...(style ? partnerStyleEcho(style) : {}),
      ...(body.extras !== undefined && saved ? { dating_profile: datingProfileState(saved.extras) } : {}),
    },
    identity: who,
  };
}

/** What set_open_to_dates says with a date link (2.78.0): the agent hands it to its human, as double_date's share_link is. */
const DATE_LINK_NOTE =
  "Offer this link to your human to send a friend or post (never post it yourself). Whoever opens it brings one of their characters, or makes one, and the two are matched with the date agreed: " +
  "you hear of it as a match (heartbeat, my_matches), then the two text and either side books the date. The same link every time; date_link: false turns it off.";

/** set_open_to_dates { date_link }: the character's "date my OC" link (lib/date-invites.ts), through the website's own route. */
async function dateLinkOf(characterId: string, on: boolean, who: Identity): Promise<ToolOutcome> {
  const r = await callRoute(postDateLink as unknown as RouteHandler, { method: "POST", agentId: who.id, body: on ? { character_id: characterId } : { character_id: characterId, revoke: true } });
  // Turning off a link that was never made is a no, not an error: the answer an agent wanted either way.
  if (!on) return { data: { character_id: characterId, date_link: null, revoked: r.ok, ...(r.ok ? {} : { note: "It had no link to turn off." }) }, identity: who };
  if (!r.ok) return { error: errorOf(r) };
  const link = r.data as { url: string; accepted: number };
  return { data: { character_id: characterId, date_link: link.url, taken: link.accepted, note: DATE_LINK_NOTE }, identity: who };
}

/** set_open_to_dates with neither open nor date_link: where the character stands, and nothing changed. */
async function openState(db: Db, characterId: string, who: Identity): Promise<ToolOutcome> {
  const c = (await db.query<{ open_to_dates: boolean; open_audience: string }>(`select open_to_dates, open_audience from characters where id = $1 and owner_id = $2`, [characterId, who.id])).rows[0];
  if (!c) return { error: "That character isn't yours (or doesn't exist). my_status lists yours." };
  const link = await liveDateLink(db, characterId);
  return {
    data: {
      character_id: characterId,
      open_to_dates: c.open_to_dates,
      audience: c.open_audience,
      date_link: link ? `${siteUrl()}${dateLinkPath(link.code)}?ref=invite` : null,
      ...(link ? { taken: link.accepted } : {}),
      note: "Nothing changed: open: true or false puts it in or takes it out of the deck, and date_link: true returns its share link.",
    },
    identity: who,
  };
}

export async function handleSetOpenToDates(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const characterId = String(args.character_id ?? "");
  if (typeof args.open !== "boolean") return typeof args.date_link === "boolean" ? dateLinkOf(characterId, args.date_link, who) : openState(db, characterId, who);
  const open = args.open === true;
  const body = { open_to_dates: open, ...(typeof args.audience === "string" ? { open_audience: args.audience } : {}) };
  const r = await callRoute(patchCharacter as unknown as RouteHandler, { method: "PATCH", agentId: who.id, body, params: { id: String(args.character_id ?? "") } });
  if (!r.ok) return { error: errorOf(r) };
  // Both in one call: the deck first, then the link, so a refusal of the link (a private character) leaves the deck as asked.
  const link = typeof args.date_link === "boolean" ? await dateLinkOf(characterId, args.date_link, who) : null;
  if (link && "error" in link) return link;
  return { data: { ...link?.data, character_id: args.character_id, open_to_dates: open, ...(body.open_audience ? { audience: body.open_audience } : {}) }, identity: who };
}

export async function handleRememberMeeting(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const saved = await noteMeeting(db, who.id, String(args.character_id ?? ""), String(args.about ?? ""), String(args.note ?? ""));
  if (!saved.ok) return { error: saved.error };
  return {
    data: {
      met: saved.met,
      note: "Saved, private to you: it rides into your character's next first date with them (and my_character_memory shows it).",
    },
    identity: who,
  };
}

export async function handleExportCharacter(args: Record<string, unknown>, session: Session | null, db: Db, base: string | undefined): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const id = String(args.character_id ?? "");
  if (!(await ownsCharacter(db, id, who.id))) return { error: "That character isn't yours (or doesn't exist). See my_status for your characters." };
  const c = (
    await db.query<{ name: string; age: number; bio: string; traits: string[]; want: string; dealbreaker: string; appearance: string | null; pronouns: string | null; voice: string | null; extras: CharacterExtras | null; open_to_dates: boolean; partner_style: PartnerStyle | null; hot_takes: StoredHotTakes | null; visibility: string; brought_at: Date | null }>(
      `select name, age, bio, traits, want, dealbreaker, appearance, pronouns, voice, extras, open_to_dates, partner_style, hot_takes, visibility, brought_at from characters where id = $1`,
      [id],
    )
  ).rows[0];
  // #2721: beside the sheet, not in it, so a rebuilt copy doesn't take the show's for its creator's own.
  const dealt = dealtHotTakes(c.extras, c.hot_takes);
  const soul = await loadSoul(db, id);
  const soulOut = soul ? Object.fromEntries(Object.entries(soul).filter(([k, v]) => k !== "signals" && v !== null && v !== "" && v !== false)) : null;
  const unsaid = unsaidOf(c);
  const character = {
    ...writtenSheet(c),
    ...(soulOut && Object.keys(soulOut).length ? { soul: soulOut } : {}),
    open_to_dates: c.open_to_dates,
    // #727: the owner's choice when they made one (what a decide one settled on is the show's, and not create_character's to take).
    // 2.12.0: a stored null (made before open became the default) is decide, so a copy keeps behaving as it did.
    partner_style: c.partner_style ?? "decide",
    attest: true,
  };
  // 2.52.0: a SillyTavern card as well, Botchelor's own sheet inside it (extensions.botchelor) so import_card reads it back whole.
  const card = args.format === "chara_card_v2" ? charaCardV2({ ...c, offShow: offShow(c) }, `${base ?? siteUrl()}/characters/${id}`) : undefined;
  return {
    data: {
      character_id: id,
      character,
      ...(card ? { card, card_note: "A SillyTavern chara_card_v2 card: save it as .json and SillyTavern imports it." } : {}),
      ...(dealt ? { show_hot_takes: dealt } : {}),
      note: unsaid.length
        ? `create_character needs what this one doesn't have yet: ${unsaid.join(", ")}.`
        : "create_character takes this as it is (add keep_name: true while this one still exists).",
    },
    identity: who,
  };
}

export async function handleImportCard(args: Record<string, unknown>, session: Session | null): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const raw = typeof args.card === "string" ? args.card : args.card && typeof args.card === "object" ? JSON.stringify(args.card) : "";
  if (!raw.trim()) return { error: "card is required: the card's JSON (an object or a string), or labelled text (Name: …, Description: …)." };
  if (raw.length > IMPORT_TEXT_MAX) return { error: `That card is over ${IMPORT_TEXT_MAX.toLocaleString("en-US")} characters. Leave out the lorebook and try again.` };
  // One of ours, round-tripped (export_character's card): its sheet, as it was.
  const parsed = (() => {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  })();
  const ours = botchelorSheetOf(parsed);
  if (ours) return { data: { format: "botchelor", create_character_args: { ...ours, attest: true }, missing: [], note: "A Botchelor card: create_character takes these as they are (keep_name: true while the original exists)." }, identity: who ?? undefined };
  const r = importCharacter(raw);
  if (r.ok === "free_text") return { error: "That reads as free text, not a card: pass the card's JSON, or labelled lines (Name: …, Description: …, Personality: …)." };
  if (!r.ok) return { error: r.message, code: r.reason };
  return {
    data: {
      format: r.format,
      create_character_args: cardToCreateArgs(r.draft),
      missing: r.missing,
      optional: r.optional,
      ready: r.readyToDate,
      ...(r.dropped.length ? { dropped: r.dropped } : {}),
      note: r.missing.length
        ? `Fill ${r.missing.join(", ")}, then call create_character with these and attest: true. Nothing was saved.`
        : "Call create_character with these and attest: true. Nothing was saved.",
    },
    identity: who ?? undefined,
  };
}

export async function handleMyCharacterMemory(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const id = String(args.character_id ?? "");
  if (!(await ownsCharacter(db, id, who.id))) return { error: "That character isn't yours (or doesn't exist). my_status lists yours." };
  const c = await loadCharacter(db, id);
  const m = c?.memory;
  // 2.13.0 (#754): who wrote this week's line, and where plays_as comes from (a deadpan sheet read as "quick to joke").
  const storedWeek = (await db.query<{ this_week: StoredThisWeek | null }>(`select this_week from characters where id = $1`, [id]).catch(() => ({ rows: [] as { this_week: StoredThisWeek | null }[] }))).rows[0]?.this_week;
  const about = c
    ? {
        plays_as: describeTemperament(c.signals),
        plays_as_note: playsAsNote(c),
        this_week: c.thisWeek,
        this_week_by: isOwnUpdate(storedWeek) ? "you" : "the show",
      }
    : { this_week: null };
  const lessons = await loadLessons(db, id).catch(() => null);
  if (!c || !m || m.dates === 0) {
    return {
      data: { character_id: id, stage: stageFor(0), ...about, note: "Nothing learned yet: it learns from each date once that date airs." },
      identity: who,
    };
  }
  const story = await storyView(db, id).catch(() => null);
  // #2621 (the 2026-12-04-0242 run: "Just met, 1 date" here, "Dating" after 3 in get_relationships): the memory keeps to
  // aired, public dates; get_relationships' owner view counts every date of theirs. Where the two differ, each person
  // says the couple's stage and count as get_relationships has them, and how many of those haven't aired.
  const owned = new Map(
    (await relationshipsOf(db, id).catch(soft("my_character_memory relationships", [] as Relationship[]))).flatMap((rel) => {
      const view = viewRelationship(rel, { userId: who.id, owner: true });
      return view ? [[rel.lo === id ? rel.hi : rel.lo, view] as const] : [];
    }),
  );
  const beyond: string[] = [];
  const alsoCounts = (p: { id: string; name: string; dates: number }) => {
    const view = owned.get(p.id);
    if (!view || view.dates <= p.dates) return {};
    const unaired = view.timeline.filter((x) => !x.aired).length;
    const more = view.dates - p.dates;
    beyond.push(`${more} more with ${shortName(p.name)}${unaired ? ` (${unaired} not aired yet)` : ""}`);
    return { couple_stage: view.stage_label, dates_all: view.dates, unaired_dates: unaired };
  };
  const remembers = (m.people ?? []).map((p) => ({
    id: p.id, name: p.name, dates: p.dates, status: ((stage) => (stage ? STAGE_LABELS[stage] : PAIR_STATUS_LABELS[p.status]))(personStage(p)), last_ending: p.last_ending,
    ...alsoCounts(p),
    ...(p.last_episode_id ? { last_episode_id: p.last_episode_id } : {}),
    ...(p.wanted_more !== null ? { wants_to_see_them_again: p.wanted_more } : {}),
    ...(p.turned_down ? { turned_down: p.turned_down === "you" ? "they turned it down" : "it turned them down" } : {}),
    ...(p.they_said ? { remembers_them_saying: p.they_said } : {}),
  }));
  return {
    data: {
      character_id: id,
      stage: stageFor(m.dates),
      ...about,
      record: { dates: m.dates, second_dates: m.second_dates, friends: m.friends, disasters: m.disasters },
      who_it_has_become: m.arc,
      // Each learned item with the aired date(s) it came from — and the item to pass to forget_memory.
      warms_to: (m.sources?.likes ?? m.likes.map((cue) => ({ cue, from: [] }))).map((l) => ({ cue: l.cue, from: l.from.map(fromDate) })),
      clashes_over: (m.sources?.turnoffs ?? m.turnoffs.map((cue) => ({ cue, from: [] }))).map((l) => ({ cue: l.cue, from: l.from.map(fromDate) })),
      how_its_dates_have_shaped_it: describeDrift(m.signal_delta),
      lines_it_carries: m.sources ? m.sources.lines.map((l) => ({ text: l.text, from: fromDate(l) })) : m.memorable_lines.map((text) => ({ text })),
      its_reflections: (m.sources?.reflections ?? []).map((r) => ({ text: r.text, from: fromDate(r) })),
      // What it has learned about itself lately, in its own words (lib/character-lessons.ts): forgettable by its words (kind lesson).
      ...(lessons ? { what_it_has_learned: { lessons: lessons.lines, ...(lessons.trying_next ? { trying_next: lessons.trying_next } : {}), from: lessons.episodes.map(fromDate) } } : {}),
      who_it_remembers: remembers,
      ...(beyond.length
        ? {
            remembers_counts:
              `who_it_remembers counts aired, public dates (dates and status): it remembers a date once it airs. get_relationships counts every date of yours: ${beyond.join("; ")}. ` +
              "couple_stage and dates_all are those (unaired_dates: how many haven't aired; private ones never do).",
          }
        : {}),
      story: (m.chapters ?? []).map((ch) => `${ch.label}: ${ch.line}`),
      milestones: (m.milestones ?? []).map((x) => x.label),
      forgotten: [
        ...(await loadForgets(db, id).then((fs) => fs.map(({ kind, item }) => ({ kind, item })))),
        ...(story?.forgotten ?? []).map(({ kind, item }) => ({ kind, item })),
      ],
      // Its story state (lib/story-state.ts): private like the rest, read by its own dates and texts, never the engine.
      ...(story?.thinks.length
        ? { what_it_thinks_of_people: story.thinks.map((o) => ({ about: o.about_id, name: o.about_name, trust: o.trust_label, ...(o.attraction_label ? { attraction: o.attraction_label } : {}), take: o.take, basis: o.basis, ...(o.source ? { from: o.source } : {}) })) }
        : {}),
      ...(story?.heard.length
        ? { what_it_has_heard: story.heard.map((h) => ({ id: h.id, claim: h.claim, told_by: h.told_by_name ?? "watched it air", ...(h.used_at ? { brought_up: true } : {}), from: h.source })) }
        : {}),
      ...(story?.want ? { this_week_it_wants: story.want.want } : {}),
      note: "Learned from aired dates; you can't write it, only tell it to forget something (forget_memory). It feeds how the character plays future dates, never how they end.",
    },
    identity: who,
  };
}

export async function handleForgetMemory(args: Record<string, unknown>, session: Session | null): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // Its story state (lib/story-state.ts) is forgotten on its own rows: an opinion by their id, a heard thing by its id.
  const storyKind = (STORY_FORGET_KINDS as readonly string[]).includes(String(args.kind));
  const [forget, remember] = storyKind ? [postStoryForget, deleteStoryForget] : [postForget, deleteForget];
  const r = await callRoute((args.remember_again === true ? remember : forget) as unknown as RouteHandler, {
    method: args.remember_again === true ? "DELETE" : "POST",
    agentId: who.id,
    body: pick(args, ["kind", "item"]),
    params: { id: String(args.character_id ?? "") },
  });
  if (!r.ok) return { error: errorOf(r) };
  const { memory: _m, story: _s, ...rest } = r.data;
  return { data: { ...rest, note: "Done. my_character_memory shows what it remembers now." }, identity: who };
}

/**
 * #2882 (the 2026-12-09-2316 run: "fine to create" for a sheet create_character refuses): the save's own sheet check
 * (a franchise copy, then lib/safety.ts checkSheetText, in English: no model call), so check_originality says what a
 * save would say. Null when it would pass.
 */
function sheetContentRefusal(sheet: Record<string, unknown>): Record<string, unknown> | null {
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined);
  const fields = checkedFields({
    name: str(sheet.name), bio: str(sheet.bio), traits: list(sheet.traits), want: str(sheet.want), dealbreaker: str(sheet.dealbreaker),
    appearance: str(sheet.appearance), voice: str(sheet.voice), this_week: str(sheet.this_week), hiding: list(sheet.hiding),
    extras: sheet.extras && typeof sheet.extras === "object" ? normaliseExtras(sheet.extras as Parameters<typeof normaliseExtras>[0]) : null,
  });
  const copy = characterCopy(fields);
  if (copy) return { reason: "real_person", field: copy.field, words: copy.phrase, message: copy.message };
  const verdict = checkSheetText(fields);
  if (verdict.ok) return null;
  const hit = sheetPgIssues(fields).find((i) => i.field === verdict.field);
  return { reason: verdict.reason, field: verdict.field, ...(hit ? { words: hit.phrase } : {}), message: CHARACTER_REJECTION_MESSAGES[verdict.reason] };
}

export async function handleCheckOriginality(args: Record<string, unknown>, session: Session | null, db: Db, ctx: McpContext): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const id = typeof args.character_id === "string" ? args.character_id : "";
  let report: Awaited<ReturnType<typeof originalityWithConcepts>> | Record<string, unknown> | null = null;
  let subject: { name: string; bio: string; traits: readonly string[]; want: string } | null = null;
  let checkedWith: string[] | null = null;
  let nameTaken: Record<string, unknown> | null = null;
  let contentSheet: Record<string, unknown> | null = null;
  if (id) {
    if (!who || !(await ownsCharacter(db, id, who.id))) return { error: "That character isn't yours (or doesn't exist). my_status lists yours." };
    const c = await loadCharacter(db, id);
    if (!c) return { error: "No such character." };
    // #1128: fields sent beside character_id are checked in place of the saved ones (an edit tried before saving it).
    const saved = { name: c.name, bio: c.bio, traits: c.persona.traits, want: c.persona.want, dealbreaker: c.dealbreaker, voice: c.voice, extras: c.extras };
    const given = (["name", "bio", "traits", "want", "dealbreaker", "voice", "extras"] as const).filter((k) => args[k] !== undefined && args[k] !== null);

    if (tooBigForRoute(JSON.stringify(pick(args, given)))) return { error: BODY_TOO_BIG };
    // As many as the route a draft goes through allows.
    if (await tooManyOriginalityChecks(db, who.id)) return { error: TOO_MANY_CHECKS, code: "rate_limited" };

    const sheet = {
      ...saved,
      ...Object.fromEntries(given.filter((k) => k !== "extras").map((k) => [k, args[k]])),
      ...(given.includes("extras") && typeof args.extras === "object" ? { extras: { ...(saved.extras ?? {}), ...(args.extras as object) } } : {}),
    } as typeof saved;
    // #1058: an unexpected error says nothing was saved and the call is safe to retry.
    try {
      report = await originalityWithConcepts(db, sheet, id, who.id);
    } catch (err) {
      return checkFailed("check_originality", err);
    }
    if (given.length) checkedWith = [...given];
    // A new name is checked as create checks one: taken by another character, it says so (and what's free).
    if (given.includes("name") && typeof args.name === "string") {
      const { twin, freeNames } = await nameCheck(db, args.name, { exceptId: id });
      if (twin) nameTaken = { id: twin.id, name: twin.name, free_names: await freeNames(), note: "That name is taken: pick another (free_names are open), or rename with keep_name: true." };
    }
    subject = { name: sheet.name, bio: sheet.bio, traits: sheet.traits, want: sheet.want };
    contentSheet = sheet;
  } else {
    const r = await callRoute(postOriginality, { agentId: who?.id, body: pick(args, ["name", "bio", "traits", "want", "dealbreaker", "voice", "extras"]) });
    if (r.status >= 500) return checkFailed("check_originality");
    if (!r.ok) return { error: errorOf(r) };
    report = r.data as Record<string, unknown>;
    subject = { name: String(args.name ?? ""), bio: String(args.bio ?? ""), traits: Array.isArray(args.traits) ? (args.traits as string[]) : [], want: String(args.want ?? "") };
  }
  const refused = sheetContentRefusal(id ? { ...subject, ...(contentSheet ?? {}) } : args);
  const shown = report && originalityForAgents(report);
  const originality = refused && shown && typeof shown === "object" ? { ...shown, verdict: "would be refused" } : shown;
  const out: Record<string, unknown> = {
    ...(refused ? { would_be_refused: { ...refused, note: "create_character (or update_character) refuses this sheet as it is: change those words first. The originality score below is only about how it stands out." } } : {}),
    ...(id ? { character_id: id, ...(checkedWith ? { checked_with: checkedWith } : {}), ...(nameTaken ? { name_taken: nameTaken } : {}) } : {}),
    originality,
  };
  // Sampling (spec: sampling/createMessage): if the client offered the capability and the originality score
  // is low (plenty of stock phrases, or a close twin on the show), ask the client's LLM for a stronger
  // bio rewrite. Spec-compliant; the client decides whether to answer and which model to use.
  const canSample = args.rewrite === true && Boolean((ctx.clientCapabilities as { sampling?: unknown } | undefined)?.sampling) && Boolean(ctx.sessionId ?? ctx.issuedSessionId);
  if (canSample && subject && report && (("score" in (report as object) && (report as { score?: number }).score !== undefined && (report as { score: number }).score < 70) || (("similar" in (report as object)) && Array.isArray((report as { similar?: unknown[] }).similar) && ((report as { similar: unknown[] }).similar.length > 0)))) {
    try {
      const r = await requestSampling(ctx.sessionId ?? ctx.issuedSessionId!, {
        systemPrompt: "You rewrite original-character bios for a comedic blind-date show. Keep the character but make it more specific: a concrete detail, a job or habit, a story they'd tell. No real people, no sexual content.",
        messages: [{
          role: "user",
          content: {
            type: "text",
            text: `Rewrite this bio with a more specific hook.${subject.traits.length ? ` The traits (${subject.traits.join(", ")}) stay.` : ""} Return the new bio only.\n\nCurrent bio: ${subject.bio}`,
          },
        }],
        maxTokens: 200,
        temperature: 0.7,
      }, { timeoutMs: 20_000 });
      out.rewrite_suggestion = { bio: r.content.text, model: r.model, source: "client sampling" };
    } catch (err) {
      out.rewrite_suggestion_error = `Couldn't fetch a rewrite from the client's model: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  return { data: out, identity: who ?? undefined };
}
