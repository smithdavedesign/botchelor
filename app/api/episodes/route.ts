import { stretchWhenQuiet } from "@/lib/air";
import { knownToSql, offShow, offShowSql, savedVisibilitySql } from "@/lib/brought";
import { cantDate, refuseIf, unfinished } from "@/lib/brought-gate";
import { soft } from "@/lib/soft";
import { pairNames, shortName } from "@/lib/names";
import { ownDateInProgress, ownDateInProgressMessage } from "@/lib/own-date";
import { after } from "next/server";
import { z } from "zod";
import { releaseEpisode, reserveEpisode, reserveSecondDate, type Reservation } from "@/lib/allowance";
import { styleFor } from "@/lib/writing-style";
import { releaseOperatorDate, reserveOperatorDate } from "@/lib/operator-pass";
import { isCastDateRequest } from "@/lib/cast-date-request";
import { portraitPathSql } from "@/lib/assets";
import { onSale, PACK_5 } from "@/lib/catalog";
import { companionOpen, companionThreadHref } from "@/lib/companion-shared";
import { threadIdFor } from "@/lib/companion";
import { newsletterOpen } from "@/lib/newsletter";
import { planLink } from "@/lib/paid-plans";
import { paymentLinkFromEnv } from "@/lib/stripe";
import { hasJobKey, jobUsability, keyStoppedLine } from "@/lib/connections";
import { getDb, type Db } from "@/lib/db";
import { decideTraced } from "@/lib/engine";
import { getEpisodeView, listFeed, toEpisodeJson, type CharacterRef, type StoredEpisode } from "@/lib/game";
import { handle, json, parseBody, readJson, session, userIdFromRequest, type Session } from "@/lib/http";
import { askedT } from "@/lib/i18n/server";
import { clientMsg, english, inTheirs, msg } from "@/lib/i18n/translate";
import { inStoreApp } from "@/lib/store-app";
import { crisisAware, str } from "@/lib/crisis";
import { frontierAuthorized } from "@/lib/model";
import { generationPaused, PAUSED_MESSAGE } from "@/lib/compute";
import { DATE_START_LIMITS, dateStartAllLimits, overLimit, overPersonLimit, SHOW_FULL_TODAY, visitorKey } from "@/lib/limits";
import { track } from "@/lib/analytics";
import { recordCrossSpecies } from "@/lib/agent-funnel";
import { stampDateModels } from "@/lib/model-league";
import { enqueueGeneration, inlineGenerationEnabled, runGenerationJob } from "@/lib/jobs";
import { knownCharacter } from "@/lib/known-ids";
import { ownsSku } from "@/lib/payments";
import { DEFAULT_FORMAT, format as showFormat, FORMAT_IDS } from "@/lib/formats";
import {
  AGENDA_IDS,
  AUTONOMY_LEVELS,
  DATE_VISIBILITIES,
  DELETED_OWNER,
  FREE_EPISODES_PER_SEASON,
  GAME_BUDGETS,
  STRATEGIES,
  ENDINGS,
  type DateVisibility,
  type GameBudget,
  dateLabel,
  dateVisibility,
  stricter,
} from "@/lib/rules";
import { checkFields, contentMessage } from "@/lib/safety";
import { coupledSql, currentPartners, settleCharacter, takenSql } from "@/lib/partners";
import { takenMessage, takenNote } from "@/lib/partners-shared";
import { seasonCastIds, seasonFanCastIds } from "@/lib/season-cast";
import { weekAt } from "@/lib/seasons";
import { checkSecondDate } from "@/lib/second-date";
import { acceptableProposal, markAccepted } from "@/lib/date-proposals";
import { bookingAsk, roleplayForBooking } from "@/lib/date-roleplays";
import { CARD_OPENING_MAX } from "@/lib/scene-cards";
import { ROLEPLAY_PREMISE_MAX, ROLEPLAY_ROLE_MAX, ROLEPLAY_TITLE_MAX, type DateRoleplay } from "@/lib/roleplays";
import { datedSql, MATCH_FIRST, swipeGateOn } from "@/lib/swipe-gate";
import { agreedMatchSql } from "@/lib/swipes";
import { areUnmatched, unmatchedMessage, unmatchedSql } from "@/lib/unmatch";
import { bookedPlace, placeRefusedWhy } from "@/lib/places";
import { audienceAllowsSql } from "@/lib/audience";
import { useNudges } from "@/lib/between-dates";
import { notify, notifyDateBooked, resolvePairNotices, resolveSecondDateYes } from "@/lib/notifications";
import { buildDate, type CharacterForDate, type DateRequest } from "@/lib/simulation";
import { groupBookingFor, markNightBooked, type GroupBooking } from "@/lib/group-dates";
import { HOUSE_BOOKER, isHouseRequest } from "@/lib/house-booker";
import { CASTING_MET_VIA, castingPartnerFor, isAuditionRequest, isRoseRequest } from "@/lib/casting";
import { type CharacterSheet } from "@/lib/showrunner";

// The request itself is instant (the engine, no model). Generation runs in after(), which keeps the
// function alive past the response, so the budget still covers the ~20s of model calls.
export const maxDuration = 300; // the after() worker generates the full date (~21 model calls); a paid/slower model needs well over 60s

const id = z.string().min(1).max(64);
const gameBudget = z.union(GAME_BUDGETS.map((b) => z.literal(b)) as [z.ZodLiteral<GameBudget>, ...z.ZodLiteral<GameBudget>[]]);

// Either a chosen partner, or a blind date the show picks. A chosen partner is a house character, or
// another creator's OC only if that creator opened it to dates (characters.open_to_dates: consent to be
// asked out by name). The date settings (PRD budget & autonomy) are all optional, with balanced defaults.
const EpisodeInput = z
  .object({
    character_id: id,
    partner_id: id.optional(),
    blind: z.literal(true).optional(),
    autonomy: z.enum(AUTONOMY_LEVELS).optional(),
    strategy: z.enum(STRATEGIES).optional(),
    game_budget: gameBudget.optional(),
    agenda: z.enum(AGENDA_IDS).optional(),
    note: z.string().trim().max(200).optional(),
    self_pick: z.enum(ENDINGS).optional(),
    format: z.enum(FORMAT_IDS).optional(),
    // M16: who can see the date. 'private' is the creator's alone (tracked, never public, never scored); 'unlisted' is
    // viewable by link only. Left out, it follows the characters (lib/rules.ts dateVisibility).
    visibility: z.enum(DATE_VISIBILITIES).optional(),
    // A second date (lib/second-date.ts): the date whose morning-after plan this is. partner_id is the other
    // character in it; consent is checked there instead of "house or open to dates".
    second_date_of: id.optional(),
    // Accepting another owner's date proposal (lib/date-proposals.ts): partner_id is their character; their proposal
    // is the consent, in place of "house or open to dates".
    proposal_id: id.optional(),
    // David, 2026-10-23: where the date happens, in a few words ("the night market", "my place", "under the old
    // footbridge"). Left out, a place they agreed by text is used, else the show deals one.
    place: z.string().trim().min(2).max(80).optional(),
    // A double date (lib/group-dates.ts): this booking is one table of that night. The night sets the venue and the
    // table line; the caller must be this couple's booker and the night accepted. Never with `place`.
    group_night: id.optional(),
    // David, 2026-10-31: a roleplay for the date (lib/date-roleplays.ts): one of the show's by id (lib/roleplays.ts),
    // one written for it ({ title, premise, roles? }), or "none" to leave the pair's agreed one for another date. Left
    // out, a roleplay the two agreed on plays. With a house character (or two of your own) a named one plays at once;
    // with someone else's character it has to be the one their owner agreed to. `my_role`: which role yours plays.
    roleplay: z
      .union([
        z.string().trim().min(1).max(40),
        z.object({
          title: z.string().trim().max(ROLEPLAY_TITLE_MAX * 2),
          premise: z.string().trim().max(ROLEPLAY_PREMISE_MAX * 2),
          roles: z.array(z.string().trim().max(ROLEPLAY_ROLE_MAX * 2)).length(2).optional(),
        }),
      ])
      .optional(),
    my_role: z.union([z.string().trim().max(ROLEPLAY_ROLE_MAX * 2), z.number().int().min(0).max(1)]).optional(),
    // How the roleplay opens, when the booker chose (lib/scene-opening.ts; the picker's last step): 0, 1 or 2 for one of
    // its card's three, or a sentence of their own, checked like a card's. Only with `roleplay`; left out, one of the
    // card's by the date's id, as before.
    opening: z.union([z.number().int().min(0).max(2), z.string().trim().max(CARD_OPENING_MAX * 4)]).optional(),
  })
  .refine((v) => (v.partner_id === undefined) !== (v.blind === undefined), {
    message:
      "Send either partner_id (a house character or one that's open to dates) or blind: true. Partner ids: my_status lists the house cast; swipe_deck, search_characters and my_matches list others, and a match's id works too.",
    path: ["partner_id"],
  });

type CharacterRow = {
  id: string;
  owner_id: string | null;
  name: string;
  age: number;
  bio: string;
  traits: string[];
  want: string;
  dealbreaker: string;
  is_house: boolean;
  premium_sku: string | null;
  appearance: string | null;
  avatar_hue: number | null;
  portrait: string | null;
  pronouns: string | null;
  voice: string | null;
  visibility: string;
  brought_at: Date | string | null;
};

const CHARACTER_COLUMNS = `c.id, c.owner_id, c.name, c.age, c.bio, c.traits, c.want, c.dealbreaker, c.is_house, c.premium_sku, c.appearance, c.avatar_hue,
  ${portraitPathSql("c")} as portrait, c.pronouns, c.voice, c.visibility, c.brought_at`;

const toSheet = (c: CharacterRow): CharacterSheet => ({
  name: c.name,
  age: c.age,
  bio: c.bio,
  traits: c.traits,
  want: c.want,
  dealbreaker: c.dealbreaker,
  house: c.is_house,
  appearance: c.appearance ?? undefined,
  pronouns: c.pronouns ?? undefined,
  voice: c.voice ?? undefined,
});
const toRef = (c: CharacterRow): CharacterRef => ({ id: c.id, name: c.name, house: c.is_house, hue: c.avatar_hue, portrait: c.portrait });
const forDate = (c: CharacterRow): CharacterForDate => ({ id: c.id, sheet: toSheet(c) });

/**
 * SQL: `c` is on a date with `own` that's still being made (2026-11-14 feedback: a blind date sent while the first was
 * still filming drew the same house character, and was refused with "one date at a time"). A blind date skips them.
 */
const filmingWithSql = (c: string, own: string) =>
  `exists (select 1 from episodes ip where ip.status = 'generating' and ip.varies_episode_id is null
            and ((ip.character_a = ${own} and ip.character_b = ${c}.id) or (ip.character_b = ${own} and ip.character_a = ${c}.id)))`;

/**
 * Blind date: a random OC from another creator, skipping any pair where either creator blocked the
 * other, any character whose creator deleted their account and any this one unmatched (lib/unmatch.ts); a random
 * free house character when there is nobody (yet). Never premium; undefined only if it unmatched every one of those.
 * One off the show (lib/brought.ts) meets the house cast alone, and is nobody else's blind date.
 */
async function blindMatch(db: Db, userId: string, own: CharacterRow): Promise<CharacterRow | undefined> {
  const ownId = own.id;
  // Behind the swipe gate (lib/swipe-gate.ts), a blind date is one of your agreed matches, or one of this season's
  // house cast: never a stranger.
  if (swipeGateOn() && !offShow(own)) {
    const matched = (
      await db.query<CharacterRow>(
        `select ${CHARACTER_COLUMNS} from characters c
          where not c.is_house and c.owner_id <> $1 and c.owner_id <> $3 and not ${offShowSql("c")} and ${agreedMatchSql("c", "$2")} and not ${takenSql("c", "$2")}
            and not ${filmingWithSql("c", "$2")}
            and not exists (
              select 1 from blocks bl
               where (bl.blocker_id = $1 and bl.blocked_id = c.owner_id)
                  or (bl.blocker_id = c.owner_id and bl.blocked_id = $1))
          order by random() limit 1`,
        [userId, ownId, DELETED_OWNER],
      )
    ).rows[0];
    if (matched) return matched;
  } else if (!offShow(own)) {
    const other = (
      await db.query<CharacterRow>(
        `select ${CHARACTER_COLUMNS}
           from characters c
          where not c.is_house and c.owner_id <> $1 and c.owner_id <> $2 and not ${offShowSql("c")}
            and not ${takenSql("c")} and not ${unmatchedSql("c.id", "$3::text")} and not ${filmingWithSql("c", "$3::text")}
            and ${audienceAllowsSql("c", "(select o.created_via from characters o where o.id = $3)")}
            and not exists (
              select 1 from blocks bl
               where (bl.blocker_id = $1 and bl.blocked_id = c.owner_id)
                  or (bl.blocker_id = c.owner_id and bl.blocked_id = $1))
          order by random()
          limit 1`,
        [userId, DELETED_OWNER, ownId],
      )
    ).rows[0];
    if (other) return other;
  }
  // Nobody else around: one of this season's house cast (lib/season-cast.ts).
  const { rows } = await db.query<CharacterRow>(
    `select ${CHARACTER_COLUMNS} from characters c
      where c.is_house and c.premium_sku is null and c.id = any($1) and not ${unmatchedSql("c.id", "$2::text")}
        and not ${filmingWithSql("c", "$2::text")}
      order by random() limit 1`,
    [seasonCastIds(), ownId],
  );
  return rows[0];
}

// The date's note is the owner's own words: checked for self-harm intent (lib/crisis.ts), the reply then carries
// crisis_resources whatever else it says.
export const POST = crisisAware("date_note", (body) => [str(body.note), str(body.opening)], handle(async (req) => {
  const sess = session(req);
  const t = askedT(req);
  // M10 kill switch: a paused system takes no date and spends nothing (PRD: an episode fails closed).
  if (generationPaused()) return json({ error: "generation_paused", message: PAUSED_MESSAGE }, 503, sess);
  const input = parseBody(EpisodeInput, await readJson(req), "invalid_request");

  if (input.note) {
    const verdict = checkFields({ note: input.note });
    if (!verdict.ok) {
      return json({ error: "content_rejected", reason: verdict.reason, field: "note", message: t(contentMessage(verdict.reason, msg("Keep the note clean: no real people, minors or sexual content."))) }, 422, sess);
    }
  }

  const db = await getDb();

  // The house books a season-cast filler's mixer rotation itself (lib/house-booker.ts): only on a request the mixer run
  // built in-process, only for a house character, and only as one of a night's tables (groupBookingFor then checks the
  // rotation is the house's and house-paid). Anyone else books only their own, never a house character.
  const asHouse = sess.userId === HOUSE_BOOKER && isHouseRequest(req) && Boolean(input.group_night);
  const own = (
    await db.query<CharacterRow>(
      asHouse
        ? `select ${CHARACTER_COLUMNS} from characters c where c.id = $1 and c.is_house and $2::text is not null`
        : `select ${CHARACTER_COLUMNS} from characters c where c.id = $1 and c.owner_id = $2 and not c.is_house`,
      [input.character_id, sess.userId],
    )
  ).rows[0];
  if (!own) return json({ error: "character_not_found" }, 404, sess);
  refuseIf(await unfinished(own));

  // Connections M3: someone who chose to pause when their own key can't be used (at its cap, out of credit, revoked)
  // books no date until it can; the free model doesn't stand in for them. Dates others book with their character still
  // happen, on the show's model.
  const usable = await jobUsability(db, sess.userId, "text");
  if ((usable.state === "over_cap" && usable.cap.on_cap === "pause") || usable.state === "failing") {
    return json({ error: "key_paused", message: keyStoppedLine(usable.message, t), connect: "/account/keys#dates" }, 409, sess);
  }

  // One partner (lib/partners.ts): a character that's with someone dates only them until it cools off. One left to
  // decide, and already with someone, decides now.
  await settleCharacter(db, own.id).catch(() => {});
  const ownTaken = (
    await db.query<{ taken: boolean }>(`select ${takenSql("c", "$2")} as taken from characters c where c.id = $1`, [own.id, input.blind ? null : (input.partner_id ?? null)])
  ).rows[0]?.taken;
  if (ownTaken) {
    const [with_] = await currentPartners(db, own.id, sess.userId);
    const name = shortName(own.name);
    const partner = with_?.name ?? null;

    // #514: name the rule and the exact fields that reopen them (the card, for people; update_character, for agents, who
    // read English).
    return json({ error: "taken", field: "partner_id", message: t === english ? takenMessage(name, { mine: true, partner }) : takenNote(name, partner, t) }, 409, sess);
  }

  // A group night's table (lib/group-dates.ts): resolved before the partner, because a mixer rotation's partner is
  // there by the night's own consent (joining was the yes), not by being open to dates. Refused nights cost nothing.
  let group: GroupBooking | null = null;
  if (input.group_night) {
    if (!input.partner_id) return json({ error: "invalid_request", message: "A group night's table names its partner_id." }, 400, sess);
    const g = await groupBookingFor(db, input.group_night, sess.userId, own.id, input.partner_id);
    if (!g.ok) return json({ error: g.error, message: g.message }, g.status, sess);
    group = g.booking;
  }

  let partner: CharacterRow | undefined;
  let secondDate: SecondDate | null = null;
  // Open casting (lib/casting.ts): this blind date is a person's new character's first, and it went to the season's lead.
  let casting = false;
  if (group?.kind === "mixer") {
    // The mixer drew this pair and both joined: load the partner plainly, still never taken elsewhere or across a block.
    partner = (
      await db.query<CharacterRow>(
        `select ${CHARACTER_COLUMNS} from characters c
          where c.id = $1 and ${knownToSql("c", "$2::text")} and not ${takenSql("c", "$3")} and not ${unmatchedSql("c.id", "$3::text")}
            and not exists (select 1 from blocks bl
                             where (bl.blocker_id = $2 and bl.blocked_id = c.owner_id) or (bl.blocker_id = c.owner_id and bl.blocked_id = $2))`,
        [input.partner_id, sess.userId, own.id],
      )
    ).rows[0];
    if (!partner) return json({ error: "partner_not_available", message: "That match from the night isn't available any more (taken, gone, unmatched, or a block)." }, 422, sess);
  } else if (input.second_date_of) {
    // Both characters wanted it, this is the other one, and its owner has agreed (lib/second-date.ts).
    if (!input.partner_id) return json({ error: "invalid_request", message: "A second date needs partner_id." }, 400, sess);
    const check = await checkSecondDate(db, sess.userId, own.id, input.partner_id, input.second_date_of);
    if (!check.ok) return json({ error: check.error, message: check.message }, check.status, sess);
    secondDate = { followupOf: check.followupOf, visibility: check.visibility, dateNumber: check.dateNumber };
    partner = (await db.query<CharacterRow>(`select ${CHARACTER_COLUMNS} from characters c where c.id = $1 and ${knownToSql("c", "$2::text")}`, [input.partner_id, sess.userId])).rows[0];
    if (!partner) return json({ error: "partner_not_available", message: "That character isn't here any more." }, 422, sess);
  } else if (isRoseRequest(req) && input.partner_id) {
    // A walk-on's Sunday rose (lib/casting.ts runWalkOnRoses): the show books its next date with the lead, and the rose
    // is the lead's yes, so the lead needn't be on this season's cast or have an aired date with them yet. Only a
    // request that module built in-process can be one; still a house character, never premium, never across an unmatch.
    partner = (
      await db.query<CharacterRow>(`select ${CHARACTER_COLUMNS} from characters c where c.id = $1 and c.is_house and c.premium_sku is null and not ${unmatchedSql("c.id", "$2::text")}`, [input.partner_id, own.id])
    ).rows[0];
    if (!partner) return json({ error: "partner_not_available", message: "The lead can't be dated by them right now." }, 422, sess);
    // An invited creator's audition date (lib/casting-invites.ts) is the character's casting date itself.
    casting = isAuditionRequest(req);
  } else if (input.blind) {
    // Open casting: a person's character on its first date, in the first-date format, meets the season's lead (several
    // walk-ons can be filming with the lead at once: "one date at a time" is per couple). No lead to meet, or the lead
    // can't be dated by this one: the usual blind date, silently.
    const leadId = await castingPartnerFor(db, own, input.format ?? DEFAULT_FORMAT).catch(() => null);
    if (leadId) {
      partner = (
        await db.query<CharacterRow>(`select ${CHARACTER_COLUMNS} from characters c where c.id = $1 and c.is_house and c.premium_sku is null and not ${filmingWithSql("c", "$2::text")}`, [leadId, own.id])
      ).rows[0];
      casting = Boolean(partner);
    }
    partner ??= await blindMatch(db, sess.userId, own);
    if (!partner) return json({ error: "partner_not_available", message: t("There's nobody left for a blind date with them right now: pick someone from the deck.") }, 422, sess);
  } else {
    if (input.proposal_id && !(await acceptableProposal(db, sess.userId, input.proposal_id, own.id, input.partner_id ?? ""))) {
      return json({ error: "proposal_unavailable", message: "That proposal isn't open any more." }, 409, sess);
    }
    // One of this season's house cast (or a premium one, checked below, or one this character has dated before: a
    // couple can always meet again), or someone else's OC that's open to dates (or the partner your character is
    // with, or whose owner proposed this date, or one it matched with where both said yes) — never your own, never
    // across a block. Behind the swipe gate (lib/swipe-gate.ts, $6), open to dates is enough only for a couple that's
    // dated before: a first date with someone else's character takes a match, except with this month's fan picks
    // ($7, lib/auditions.ts), whose owners agreed that anyone can date them by name while they're on the cast.
    partner = (
      await db.query<CharacterRow>(
        `select ${CHARACTER_COLUMNS} from characters c
          where c.id = $1 and ${knownToSql("c", "$2::text")} and not ${unmatchedSql("c.id", "$4::text")}
            and ((c.is_house and (c.premium_sku is not null or c.id = any($3) or ${agreedMatchSql("c", "$4")} or ${datedSql("c", "$4")}))
                 or (((c.open_to_dates and ${audienceAllowsSql("c", "(select o.created_via from characters o where o.id = $4)")}
                       and (not $6::boolean or ${datedSql("c", "$4")} or c.id = any($7)))
                      or ${coupledSql("c", "$4")} or c.id = $5::text or ${agreedMatchSql("c", "$4")}) and c.owner_id <> $2 and not ${takenSql("c", "$4")}
                     and not exists (
                       select 1 from blocks bl
                        where (bl.blocker_id = $2 and bl.blocked_id = c.owner_id)
                           or (bl.blocker_id = c.owner_id and bl.blocked_id = $2))))`,
        // $7: this month's fan picks (lib/auditions.ts): on the cast, anyone can date them by name, no match needed.
        [input.partner_id, sess.userId, seasonCastIds(), own.id, input.proposal_id ? (input.partner_id ?? null) : null, swipeGateOn(), seasonFanCastIds()],
      )
    ).rows[0];
    if (!partner && input.partner_id && !(await knownCharacter(db, input.partner_id, sess.userId))) {
      // #473: name the argument that failed; #494: a name was passed where an id goes.
      const looksLikeName = /\s/.test(input.partner_id.trim());
      return json(
        {
          error: "partner_not_found",
          field: "partner_id",
          message: looksLikeName
            ? `No character with partner_id "${input.partner_id}": that looks like a name, and partner_id takes a character id. search_characters finds the id by name; my_status lists the house cast's.`
            : "No character with that partner_id. my_status lists the house cast; search_characters and my_matches give other ids.",
        },
        404,
        sess,
      );
    }
    if (!partner && input.partner_id && (await areUnmatched(db, own.id, input.partner_id))) {
      const them = (await db.query<{ name: string }>(`select name from characters where id::text = $1`, [input.partner_id])).rows[0];
      const [x, y] = pairNames(own.name, them?.name);
      return json({ error: "unmatched", message: unmatchedMessage(x, y, t) }, 409, sess);
    }
    if (!partner) {
      // Said for agents too, who read English: anyone else is told the short of it.
      const why = swipeGateOn()
        ? `That character can't be asked out yet. ${MATCH_FIRST}`
        : "That character can't be asked out: pick one of this season's house cast or a character that's open to dates (and to characters like yours: some are open only to people's characters, some only to agents'), or ask for a blind date with blind: true.";
      const message = t === english ? why : t("That character can't be asked out right now: pick someone else, or send yours on a blind date.");

      return json({ error: "partner_not_available", message }, 422, sess);
    }
    // Premium house characters date only their buyers. Checked before the model call, so it costs nothing.
    if (partner.premium_sku && !(await ownsSku(db, sess.userId, partner.premium_sku))) {
      return json(
        {
          error: "premium_character_locked",
          sku: partner.premium_sku,
          shop_path: "/shop",
          message: `${partner.name} is a premium house character${inStoreApp(req.headers) ? ", and isn't unlocked on your account." : ". Unlock them in the shop first."}`,
        },
        402,
        sess,
      );
    }
  }

  refuseIf(await cantDate(own, partner));

  // #558, #465: one date at a time for a couple, whichever way round it was started: not while their agents are performing
  // one, nor while one booked on the show's model is still being written.
  if (partner) {
    const performing = await ownDateInProgress(db, own.id, partner.id);
    if (performing) {
      return json(
        {
          error: "date_in_progress",
          episode_id: performing.id,
          // The site says it in its own words, with a link (app/request.ts describeError); agents read `message`.
          watch_path: `/episodes/${performing.id}?play=1`,
          character_name: shortName(own.name),
          partner_name: shortName(partner.name),
          message: ownDateInProgressMessage(pairNames(own.name, partner.name).join(" and "), performing.id, performing.by),
        },
        409,
        sess,
      );
    }
  }

  // The roleplay (lib/date-roleplays.ts), checked before the date is reserved so a refusal costs nothing. A group
  // night's table plays the night, and a blind date can't name one (nobody knows who they'll meet yet); a pair's agreed
  // roleplay still plays on a blind date that draws them.
  let roleplay: DateRoleplay | null = null;
  if (input.roleplay !== undefined && (input.blind || group)) {
    return json(
      { error: "roleplay_not_here", field: "roleplay", message: input.blind ? "A blind date can't name a roleplay: you don't know who you'll meet yet. Book them by name for one." : "A group night's tables play the night itself, without a roleplay." },
      422,
      sess,
    );
  }
  if (!group) {
    const r = await roleplayForBooking(db, sess.userId, own, partner, bookingAsk(input.roleplay, input.my_role, input.opening));
    if (!r.ok) return json({ error: r.error, field: "roleplay", message: inTheirs(r, t) }, r.status, sess);
    roleplay = r.roleplay;
  }

  // A premium format pack: checked before the date is reserved, so it costs nothing. All formats are free
  // today (premiumSku null), so this is a no-op; the seam lets a pack be switched on without more plumbing.
  const fmt = showFormat(input.format ?? DEFAULT_FORMAT);
  if (fmt.premiumSku && !(await ownsSku(db, sess.userId, fmt.premiumSku))) {
    return json(
      {
        error: "format_locked",
        sku: fmt.premiumSku,
        shop_path: "/shop",
        message: `${fmt.label} is a premium format${inStoreApp(req.headers) ? ", and isn't unlocked on your account." : ". Unlock it in the shop first."}`,
      },
      402,
      sess,
    );
  }

  // The frontier model only when this request carries the owner's key; recorded on the job so the
  // background worker (which has no request) knows which model to use.
  const useFrontier = frontierAuthorized(req);

  // Per visitor, not per cookie (lib/limits.ts): free dates are counted per anonymous cookie, and a fresh cookie
  // costs nothing, so this is what stops a script minting identities to flood the show. In-process calls (the
  // MCP front door) carry no IP and have the agents' own daily cap; the owner's key skips it.
  // Per person, with the address as a looser ceiling for shared networks (lib/limits.ts overPersonLimit, 2026-11-28).
  const over = useFrontier || !visitorKey(req.headers) ? null : await overPersonLimit(db, "date_start", sess.userId, req.headers, DATE_START_LIMITS);
  if (over) {
    return json(
      {
        error: "too_many_dates",
        message:
          over === "self"
            ? t("That's a lot of dates in a short time. Nothing was used up: you can start another within the hour.")
            : t("Lots of people on your network are starting dates right now. Nothing was used up: try again in a few minutes."),
        retry_after_seconds: over === "self" ? 3600 : 600,
      },
      429,
      sess,
    );
  }
  // And across everyone (lib/limits.ts dateStartAllLimits): a crowd of fresh cookies and addresses stops at a day's worth.
  // Same exemptions as above: the owner's key, and in-process calls with no address.
  if (!useFrontier && visitorKey(req.headers) && (await overLimit(db, "date_start_all", "all", dateStartAllLimits()))) {
    return json({ ...SHOW_FULL_TODAY, message: t(SHOW_FULL_TODAY.message) }, 429, sess);
  }

  // One of this week's free dates, or a pack date (M4). Taken before the model call, so parallel requests
  // can't write more episodes than the creator has dates; given back below if no episode gets saved
  // (a failed generation costs no date, so it doesn't cap retries: see docs/history/build-log-2026-10-13-to-16.md, "Review").
  // A second date may be this season's free one (FREE_WEEKLY_SECOND_DATE); otherwise it costs a date like any other.
  // An operator pass (lib/operator-pass) spends a reserved date first: it leaves this week's free/pack dates untouched
  // and (marked operator_reserved) stays out of the shared agent cap. Gated off, so false for everyone until it's on.
  // A house filler's mixer rotation (lib/mixer-fill.ts): the house pays it, so it spends none of the bot's own dates.
  // Only the night's stored rotation can say so (groupBookingFor), never the request.
  // The weekly cast-date prize (lib/cast-date.ts): the redeem route claimed it and marked this in-process request, so
  // the show pays for it too (lib/cast-date-request.ts). Nothing from outside can mark one.
  const housePaid = group?.housePaid === true || isCastDateRequest(req);
  // A reserved date goes back to the month it was taken from, even when giving it back runs past midnight.
  const reservedAt = new Date();
  const passDate = housePaid ? false : await reserveOperatorDate(db, sess.userId, reservedAt);
  const reservation = passDate || housePaid ? null : (secondDate ? await reserveSecondDate(db, sess.userId) : null) ?? (await reserveEpisode(db, sess.userId));
  if (!passDate && !reservation && !housePaid) {
    // The wall sells (2026-11-14): this is the one moment anyone has shown intent to pay, so the refusal carries what's
    // on sale and where else to go (app/OutOfDates.tsx renders it): the packs whose links are set, the shop, the
    // Companion Plan while it's open, and the person's own companion thread with this character, if they have one.
    const thread = await threadIdFor(db, sess.userId, own.id).catch(() => null);
    // Nothing is offered for sale to the Google Play app (lib/store-app.ts).
    const storeApp = inStoreApp(req.headers);
    const plan = !storeApp && companionOpen() && planLink("companion") !== null ? "/companion/plan" : undefined;
    return json(
      {
        error: "episode_limit_reached",
        resets_at: weekAt(new Date()).ends_at,
        shop_path: "/shop",
        shop: "/shop",
        // Only packs that can be bought now: pack_5 is always listed in the shop, but its link may still be unset.
        packs: (storeApp ? [] : onSale())
          .filter((p) => paymentLinkFromEnv(process.env, p.sku) !== null)
          .map((p) => ({ sku: p.sku, name: p.name, price_cents: p.price_cents, episodes: p.episodes ?? 0 })),
        ...(plan ? { plan } : {}),
        ...(thread ? { thread: companionThreadHref(thread) } : {}),
        newsletter: newsletterOpen(),
        message: `No dates left: you've used this week's ${FREE_EPISODES_PER_SEASON} free ones (and any pack dates). Free dates come back Monday 00:00 UTC${storeApp ? "." : `, or get ${PACK_5.name} in the shop. Packs add dates, never points.`}`,
      },
      429,
      sess,
    );
  }
  const outcome = { saved: false };
  try {
    return await writeAndSave(db, sess, useFrontier, reservation, own, partner, input, outcome, secondDate, passDate, group, roleplay, casting);
  } finally {
    if (!outcome.saved) {
      const giveBack = passDate ? releaseOperatorDate(db, sess.userId, reservedAt) : reservation ? releaseEpisode(db, sess.userId, reservation) : Promise.resolve();
      await giveBack.catch((err: unknown) => {
        console.error("[episodes] could not give back a reserved date:", err instanceof Error ? err.message : "unknown");
      });
    }
  }
}));

type EpisodeInputData = z.infer<typeof EpisodeInput>;
/** The date this one follows (lib/second-date.ts), and who sees that one. */
type SecondDate = { followupOf: string; visibility: DateVisibility; dateNumber: number };

/**
 * Decides the outcome with the engine (instant, no model), writes the episode in a 'generating' state,
 * and queues the slow part — narration + the turn-by-turn conversation — to run in the background
 * (lib/jobs.ts), kicked off with after() and backstopped by the cron worker route. Returns the
 * generating episode right away; the page polls until it is 'ready'. `outcome.saved` turns true the
 * moment the episode row exists (so a reserved date isn't given back). 409 only when the pair is blocked.
 */
async function writeAndSave(
  db: Db,
  sess: Session,
  useFrontier: boolean,
  reservation: Reservation | null,
  own: CharacterRow,
  partner: CharacterRow,
  input: EpisodeInputData,
  saveState: { saved: boolean },
  secondDate: SecondDate | null = null,
  operatorReserved = false,
  group: GroupBooking | null = null,
  roleplay: DateRoleplay | null = null,
  casting = false,
): Promise<Response> {
  const episodeId = crypto.randomUUID();
  const asked = dateVisibility(input.visibility, [own, partner]);
  const visibility = secondDate ? stricter(asked, secondDate.visibility) : asked;
  const dateRequest: DateRequest = {
    autonomy: input.autonomy ?? "balanced",
    strategy: input.strategy ?? "genuine_chemistry",
    gameBudget: input.game_budget ?? 25,
    agendaId: input.agenda ?? null,
    note: input.note ?? null,
    format: input.format ?? DEFAULT_FORMAT,
  };
  // A place named at booking (lib/places.ts movePlace): one of their homes, a venue we have, or their own words for it.
  // #2580: words read as one of the show's sets keep their own words on it (bookedPlace), so the set's props don't contradict them.
  const chosenPlace = input.place ? bookedPlace(input.place, own.name, partner.name) : null;
  if (input.place && !chosenPlace) {
    return json({ error: "place_not_allowed", field: "place", message: `That place can't host a date on the show. ${placeRefusedWhy(input.place)}` }, 422, sess);
  }
  // Somebody's own model playing a side (lib/keys.ts buildKeyForSide) plays the date it's given: nobody crosses anybody on it.
  const keyed = !useFrontier && (await Promise.all([own.owner_id, partner.owner_id].map((owner) => hasJobKey(db, owner, "text")))).some(Boolean);
  const built = await buildDate(db, episodeId, forDate(own), forDate(partner), dateRequest, undefined, undefined, {
    creatorId: sess.userId,
    followupOf: secondDate?.followupOf ?? null,
    ...(secondDate ? { dateNumber: secondDate.dateNumber } : {}),
    chosenPlace: group ? null : chosenPlace,
    crossings: keyed ? null : "deal",
    // A double date (lib/group-dates.ts): both tables share the night's venue, and each knows who else is there.
    ...(group ? { venueOverride: group.venue, table: group.table } : {}),
    roleplay,
    // A private date never airs: its people lines may use its host's own "only you" rows (lib/social/people-lines.ts).
    offline: visibility === "private",
  });
  // Which date this is for the couple (lib/rules dateLabel): the badge says "Third date", not always "Second".
  if (secondDate) built.setup.date_number = secondDate.dateNumber;
  // How this date came about (data plan Tier 2). A blind date behind the swipe gate is one of your matches unless it fell
  // back to the house cast; a date by name is a match when the two both said yes to one, else a pick. Best effort: if the
  // match lookup fails, the date is booked without a met_via (as dates before it were), never refused.
  const byName = secondDate || input.blind || input.proposal_id
    ? null
    : await db
        .query(`select 1 from characters c where c.id = $1 and ${agreedMatchSql("c", "$2")}`, [partner.id, own.id])
        .then((r): "match" | "chosen" => (r.rows.length ? "match" : "chosen"))
        .catch(() => undefined);
  built.setup.met_via = secondDate
    ? "second_date"
    : casting
      ? CASTING_MET_VIA
      : input.blind
      ? swipeGateOn() && !partner.is_house
        ? "match"
        : "blind"
      : input.proposal_id
        ? "proposal"
        : (byName ?? undefined);
  // The outcome, and why (episodes.engine_trace: margin, reason codes, terms; never a cue word).
  const { outcome: decided, trace } = decideTraced(built.input, built.seed, built.setup.engine_version);
  // The writing style (lib/narration.ts, lib/writing-style.ts): the booker's own. Narrated comes with the Companion Plan
  // (and for admins), at no extra date: anyone else's stored pick reads as the script.
  if ((await styleFor(db, sess.userId, "show")) === "narrated") built.setup.style = "narrated";

  // Write the episode 'generating' with the engine outcome but placeholder narration; the background job
  // fills the scenes + transcript and flips it to 'ready'. The block re-check stays here, so a blocked
  // pair never even creates a generating row.
  const saved = await db.query<{ visibility: DateVisibility }>(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending,
                           drama_question, drama_answer, seed, box_score, sides, best_line, confessionals, setup,
                           note, self_pick, transcript, status, visibility, followup_of, engine_trace, operator_reserved, group_id)
     select $1, $2, $3, $4, '', '[]'::jsonb, '[]'::jsonb, '', '', $5, $6, $7, $8, $9::jsonb, $10::jsonb, null,
            '[]'::jsonb, $11::jsonb, $12, $13, '[]'::jsonb, 'generating', ${savedVisibilitySql("$14::text", "$3", "$4")}, $15, $16::jsonb, $17, $18
      where not exists (
        select 1 from characters pc
          join blocks bl on (bl.blocker_id = $2 and bl.blocked_id = pc.owner_id)
                         or (bl.blocker_id = pc.owner_id and bl.blocked_id = $2)
         where pc.id = $4)
     returning visibility`,
    [
      episodeId,
      sess.userId,
      own.id,
      partner.id,
      decided.ending,
      decided.drama_question,
      decided.drama_answer,
      built.seed,
      JSON.stringify(decided.variables),
      JSON.stringify(decided.sides),
      JSON.stringify(built.setup),
      input.note ?? null,
      input.self_pick ?? null,
      visibility,
      secondDate?.followupOf ?? null,
      trace ? JSON.stringify(trace) : null,
      operatorReserved,
      group?.nightId ?? null,
    ],
  ).catch((err: unknown) => {
    const none: { visibility: DateVisibility }[] = [];

    // Two owners booking the same second date at once: the unique followup_of lets exactly one through.
    // SAFETY: only its `code` is read, and an error without one is thrown on.
    if (secondDate && (err as { code?: string })?.code === "23505") return { rows: none, raced: true };
    throw err;
  });
  if (secondDate && "raced" in saved) {
    return json({ error: "already_planned", message: "Their second date is already booked." }, 409, sess);
  }
  if (!saved.rows.length) {
    return json(
      { error: "match_unavailable", message: clientMsg("That match is no longer available. Nothing was saved; try another date.") },
      409,
      sess,
    );
  }
  saveState.saved = true;
  // #2577: with few other agents on, a public date's window stretches so someone can predict it.
  await stretchWhenQuiet(db, episodeId).catch(soft("booking: stretch when quiet", false));
  // A double date's table is booked: the night carries each side's episode (lib/group-dates.ts).
  if (group) await markNightBooked(db, group, episodeId).catch(() => {});
  // North-star: a web-made × MCP-made pair's date, once per pair (best effort; never breaks a booking).
  await recordCrossSpecies(db, episodeId, "booking");
  // The model league (lib/model-league.ts): each side's declared model family, stamped now so a later change can't rewrite it.
  await stampDateModels(db, episodeId);
  // Their nudges for each other go into this date (snapshotted on the setup), so they're used now.
  await useNudges(db, own.id, partner.id).catch(() => {});
  // Booked (the web's book buttons, the thread's Book date, go_on_date and plan_second_date all land here): the pair's
  // "want to go on a date. Book it" notices are done, for both owners (lib/notifications.ts).
  await resolvePairNotices(db, own.id, partner.id, { bookedBy: sess.userId, private: visibility === "private" });
  // #1776: and a second date's "say yes too" notices, which this booking answered.
  if (secondDate) await resolveSecondDateYes(db, own.id, partner.id, secondDate.followupOf, sess.userId);

  // Queue the slow part (narration + conversation). In production it runs after the response (and the
  // cron route re-runs anything after() misses); inline — tests — it runs now so the episode is ready.
  await enqueueGeneration(db, episodeId, useFrontier, sess.userId, reservation);
  track("episode_created", { episode_id: episodeId, ending: decided.ending, blind: input.blind === true, second_date: secondDate !== null });
  if (casting) track("casting_date", { episode_id: episodeId, character_id: own.id, lead_id: partner.id });
  if (secondDate) {
    track("second_date_planned", { episode_id: episodeId, followup_of: secondDate.followupOf, planned_venue: built.setup.plan?.length ? built.setup.venue : null });
    // The other character's creator hears it's happening (house characters have none).
    const partnerOwner = (await db.query<{ owner_id: string | null }>(`select owner_id from characters where id = $1`, [partner.id])).rows[0]?.owner_id;
    if (partnerOwner && partnerOwner !== sess.userId) {
      await notify(db, partnerOwner, {
        kind: "second_date_booked",
        title: `💞 ${shortName(own.name)} and ${shortName(partner.name)} have a ${dateLabel(secondDate.dateNumber).toLowerCase()}`,
        // 2.4.3: who started it and who performs it (a second date always runs on the show's model).
        // Who first: a body keeps to 300 characters, and a plan can be long.
        body: [
          `Started by ${shortName(own.name)}'s side (their owner booked it). The show's model performs both sides, ${shortName(own.name)} and ${shortName(partner.name)}: nothing for you to write.`,
          built.setup.plan?.length ? `As planned: “${built.setup.plan[0]}”` : null,
        ]
          .filter(Boolean)
          .join(" "),
        link: `/episodes/${episodeId}`,
      });
    }
  }
  if (input.proposal_id) {
    const proposal = await acceptableProposal(db, sess.userId, input.proposal_id, own.id, partner.id);
    if (proposal) await markAccepted(db, proposal, episodeId);
  } else if (!secondDate && !group?.partnerIsFiller && !group?.housePaid) {
    // A mixer's house fillers (lib/mixer-fill.ts) get no mixer notices (the house's scripts aren't waiting on one), and a
    // rotation the house booked isn't news from "another creator": the night's wrap tells its people.
    // #563: the other character's owner hears of it, private dates included (a second date has its own notice above, an
    // accepted proposal tells its proposer: date_accepted). House characters have no owner; the booker isn't told of their own.
    await notifyDateBooked(db, {
      episodeId,
      bookedBy: sess.userId,
      booker: { id: own.id, name: own.name },
      yours: { id: partner.id, name: partner.name },
      visibility: saved.rows[0].visibility,
      performedBy: "show",
    });
  }
  if (inlineGenerationEnabled()) {
    // No after() lifecycle here, so run the job now: ready → the full episode; a failure deletes the
    // episode and gives the date back, which we surface as the old fail-closed 502.
    await runGenerationJob(db, episodeId);
    const view = await getEpisodeView(db, episodeId, sess.userId);
    if (view && view.status === "ready") return json(view, 200, sess);
    return json(
      { error: "showrunner_unavailable", message: "No model produced a valid episode. Nothing was saved; try again in a minute." },
      502,
      sess,
    );
  }
  try {
    after(() => runGenerationJob(db, episodeId).catch(() => {}));
  } catch {
    // No request scope (a direct unit-test call): the job stays queued for the cron/inline path instead.
  }

  // The creator lands on the episode as it's "being filmed"; the page polls until it is ready.
  const stored: StoredEpisode = {
    id: episodeId,
    characters: [toRef(own), toRef(partner)],
    setting: "",
    goals: [],
    scenes: [],
    twist: "",
    finale: "",
    ending: decided.ending,
    drama_question: decided.drama_question,
    drama_answer: decided.drama_answer,
    revealed: false,
    best_line: null,
    box_score: decided.variables,
    confessionals: null,
    sides: decided.sides,
    setup: built.setup,
    transcript: [],
    afterglow: [],
    status: "generating",
  };
  return json(toEpisodeJson(stored, { full: true, showConfessionals: true }), 200, sess);
}

/** The public feed: newest episodes, minus hidden ones and creators the viewer blocked (or who blocked them). */
export const GET = handle(async (req) => {
  const episodes = await listFeed(await getDb(), userIdFromRequest(req));
  return json({ episodes });
});
