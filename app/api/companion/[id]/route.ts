import { z } from "zod";
import { getDb } from "@/lib/db";
import { ensureFaceKit } from "@/lib/face-kit";
import { handle, json, parseBody, passOn, readJson, session } from "@/lib/http";
import { inBackground } from "@/lib/sets";
import { requestBase } from "@/lib/site";
import { track } from "@/lib/analytics";
import {
  carryOn,
  closeScene,
  COMPANION_MESSAGE_MAX,
  COMPANION_REPORT_REASONS,
  continueReply,
  deleteThread,
  editLast,
  getThread,
  givenBack,
  openChat,
  regenerate,
  reportMessage,
  REPLY_LENGTHS,
  SCENE_PLACES,
  sendMessage,
  setPractice,
  setReplyLength,
  setQuoteOk,
  setTexts,
  setFollowUps,
  textMe,
  setScene,
  swipeReply,
  urgentIn,
  type CompanionSend,
} from "@/lib/companion";
import { sayHello } from "@/lib/brought-hello";
import { schedulePortrait } from "@/lib/default-portraits";
import type { VenueId } from "@/lib/venues";
import { deletePainful } from "@/lib/companion-message-delete";
import { companionAllowance, giveBackReply, takeReply } from "@/lib/companion-plan";
import { extrasState } from "@/lib/companion-extras";
import { voiceNote } from "@/lib/companion-voice";
import { drawCompanionPicture, setPictureBeside, setPictureNewest } from "@/lib/companion-picture";
import { companionRefusal, typedTooMuch } from "../access";
import { companionAfterReply } from "@/lib/companion-scene-reads";
import { bookingAsk } from "@/lib/date-roleplays";
import { followUpTextsOn } from "@/lib/follow-up-texts";
import { CARD_OPENING_MAX } from "@/lib/scene-cards";
import { POST as createEpisode } from "@/app/api/episodes/route";
import { POST as bookSecondDate } from "@/app/api/episodes/[id]/second-date/route";
import { POST as bookOvernight } from "@/app/api/overnight/route";
import { COMPANION_OFFER_KINDS, type CompanionOfferKind } from "@/lib/companion-shared";
import { REDRAW_PRESET_IDS, REDRAW_TEXT_MAX } from "@/lib/redraw";
import { PRACTICE_LANG_CODES, PRACTICE_LEVELS } from "@/lib/companion-practice";
import { getLocale, getMetaLocale, getMetaT } from "@/lib/i18n/server";
import { loadOffer, markOfferTaken, nobodyNewLines, offerLines, outOfDatesLines, pickSomeoneNew } from "@/lib/companion-offers";
import { postFromCharacter } from "@/lib/companion";
import { firstDateFormat } from "@/lib/first-date";
import { takeAnswer } from "./answer";
import { msg } from "@/lib/i18n/translate";
import { refusalBody, refuse, turnAway } from "../../refusal";

type Ctx = { params: Promise<{ id: string }> };

// A chip that books a date runs the episodes route in-process, and its after() worker films the whole date here: the same
// budget the second-date route gives itself.
export const maxDuration = 300;

const Action = z.discriminatedUnion("action", [
  // `call`: said on a voice call in the app (the browser heard it); the reply is short, to be spoken aloud.
  // `town`: said in the walkable town's chat panel (app/town): the same reply path, its crisis referrals counted apart.
  z.object({ action: z.literal("send"), text: z.string().max(COMPANION_MESSAGE_MAX * 2), call: z.boolean().optional(), town: z.boolean().optional() }),
  // The newest reply drawn again (the earlier draws kept), just like that or with one change ("↻ Again…": lib/redraw.ts,
  // the same choices as After Dark's Step in): a choice of ours, a few words of their own, or both.
  z.object({
    action: z.literal("regenerate"),
    direction: z.object({ preset: z.enum(REDRAW_PRESET_IDS).optional(), text: z.string().max(REDRAW_TEXT_MAX).optional() }).strict().optional(),
  }),
  // The first text of a character they brought here to text with (lib/brought-hello.ts), asked for by its chat page while
  // the view says `hello`. `today`: the day where they are (YYYY-MM-DD). Free.
  z.object({ action: z.literal("hello"), today: z.string().max(10).optional() }),
  // The newest reply's other draws (lib/companion.ts swipeReply): the one before or after the one showing. Free.
  z.object({ action: z.literal("swipe"), to: z.enum(["prev", "next"]) }),
  // The character carries on without the person saying anything (continueReply): a reply, counted like one.
  z.object({ action: z.literal("continue") }),
  // The scene brought to a close (closeScene): one last reply that lands its story, then back to texting. Counted like one.
  z.object({ action: z.literal("close") }),
  z.object({ action: z.literal("edit"), text: z.string().max(COMPANION_MESSAGE_MAX * 2) }),
  z.object({ action: z.literal("length"), length: z.enum(REPLY_LENGTHS) }),
  // Practise a language in this thread (lib/companion-practice.ts), or stop (lang: null). A Companion Plan perk.
  z.object({ action: z.literal("practice"), lang: z.enum(PRACTICE_LANG_CODES).nullable(), level: z.enum(PRACTICE_LEVELS).optional() }),
  // A scene at one of the show's places (they open it), or back to texting (null).
  z.object({
    action: z.literal("scene"),
    place: z.enum(SCENE_PLACES as [VenueId, ...VenueId[]]).nullable(),
    // A roleplay to play there (lib/date-roleplays.ts bookingAsk): the show's id, or { title, premise, roles? }.
    roleplay: z.union([z.string().max(60), z.object({ title: z.string().max(200), premise: z.string().max(1000), roles: z.array(z.string().max(200)).length(2).optional() })]).nullish(),
    my_role: z.union([z.literal(0), z.literal(1)]).optional(),
    // How it opens, when they chose (lib/scene-opening.ts): 0, 1 or 2 for one of the three, or a sentence of their own.
    opening: z.union([z.literal(0), z.literal(1), z.literal(2), z.string().max(CARD_OPENING_MAX * 4)]).optional(),
  }),
  z.object({ action: z.literal("carry_on") }),
  // The thread's switch for texts the character starts (a date aired, the house talked about them); never on silence.
  z.object({ action: z.literal("texts"), on: z.boolean() }),
  // Under it: it may ask how a plan they mentioned went, outside their quiet hours (lib/follow-up-texts.ts). Accounts only.
  z.object({
    action: z.literal("follow_ups"),
    on: z.boolean(),
    quiet_from: z.number().int().min(0).max(23).optional(),
    quiet_to: z.number().int().min(0).max(23).optional(),
    time_zone: z.string().max(64).optional(),
  }),
  // "Want {name} to text you tomorrow evening?" under the newest reply (lib/text-me.ts), a guest's or an account's. The
  // time zone is this device's: the evening is judged in it.
  z.object({ action: z.literal("text_me"), answer: z.enum(["yes", "not_now"]), time_zone: z.string().max(64).optional() }),
  z.object({ action: z.literal("quote"), on: z.boolean() }),
  // Everything the two of them said about somebody being hurt, deleted: the button in the help under a reply (lib/hurt.ts).
  z.object({ action: z.literal("delete_painful") }),
  z.object({ action: z.literal("report"), message_id: z.string().min(1).max(64), reason: z.enum(COMPANION_REPORT_REASONS) }),
  // A reply as a voice note (lib/companion-voice.ts); `buy`: the button showed the price, so a token may buy a bundle.
  z.object({ action: z.literal("voice"), message_id: z.string().min(1).max(64), buy: z.boolean().optional() }),
  // A picture of the moment a reply describes (lib/companion-picture.ts), an extra like a voice note; `buy` the same.
  z.object({ action: z.literal("picture"), message_id: z.string().min(1).max(64), buy: z.boolean().optional() }),
  // Which of the thread's pictures stands in the character's place in the scene (null: their portrait), and the
  // person's "always the newest picture" switch. Choices among pictures already made: free.
  z.object({ action: z.literal("picture_beside"), message_id: z.string().min(1).max(64).nullable() }),
  z.object({ action: z.literal("picture_newest"), on: z.boolean() }),
  // A voice call starting or ending (counted only: what's said goes through send with `call`).
  z.object({
    action: z.literal("call"),
    event: z.enum(["start", "end"]),
    seconds: z.number().int().min(0).max(24 * 3600).optional(),
    turns: z.number().int().min(0).max(10_000).optional(),
    voice: z.enum(["device", "own"]).optional(),
  }),
  // A chip under one of the character's texts about a date (lib/companion-offers.ts): see them again, someone new, advice.
  // Or `answer`, with `text`: the box under a question it asked about its own sheet (lib/character-questions.ts, ./answer.ts).
  z.object({ action: z.literal("offer"), offer: z.enum([...COMPANION_OFFER_KINDS, "answer"]), message_id: z.string().min(1).max(64), text: z.string().max(COMPANION_MESSAGE_MAX).optional() }),
]);

/** What they wrote themselves in a move that's answered with a reply, or "". */
function typedIn(a: z.infer<typeof Action>): string {
  if (a.action === "send" || a.action === "edit") return a.text;
  if (a.action === "regenerate") return a.direction?.text ?? "";

  return a.action === "scene" && typeof a.opening === "string" ? a.opening : "";
}

type Allowance = Awaited<ReturnType<typeof companionAllowance>>;
type Extras = Awaited<ReturnType<typeof extrasState>> | null;

const reply = async (r: CompanionSend, sess: ReturnType<typeof session>, allowance: Allowance, extras: Extras) => {
  if (!r.ok) return json({ ...(await refusalBody(r)), allowance, extras }, r.status, sess);

  return json({ view: r.view, allowance, extras }, 200, sess);
};

/** What the extras cost this person (P3: voice notes); none for a guest, who's asked to sign in first. */
const extrasFor = (db: Awaited<ReturnType<typeof getDb>>, sess: ReturnType<typeof session>): Promise<Extras> =>
  sess.authenticated ? extrasState(db, sess.userId) : Promise.resolve(null);

/** The thread: its messages, its settings, how much the character remembers. */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess, id);

  if (refused) return refused;
  const [view, allowance, extras] = await Promise.all([getThread(db, sess.userId, id), companionAllowance(db, sess.userId, new Date(), process.env, { guest: !sess.authenticated }), extrasFor(db, sess)]);

  return reply(view, sess, allowance, extras);
});

/**
 * One move in a thread: say something (send), have a character they brought here text first (hello), draw the last reply
 * again (regenerate), flip to another of its draws (swipe), have them carry on (continue), rewrite your last message (edit),
 * set how much the character says (length), play a scene somewhere or go back to texting (scene), carry on after the
 * crisis resources (carry_on), say whether it may text them tomorrow evening (text_me), delete what was said about
 * somebody being hurt (delete_painful), report a reply (report), or record one as a voice note (voice, an extra). A reply is taken from the free count or the plan's fair use
 * before it's drawn (lib/companion-plan.ts), and given back when none came (a scene's opener included).
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess, id);

  if (refused) return refused;
  const input = parseBody(Action, await readJson(req), "invalid_request");
  if (input.action === "voice") {
    // An extra, never a reply: not counted against the free replies, and for accounts only.
    if (!sess.authenticated) return refuse(sess, 401, "sign_in", msg("Voice notes come with a free account. Sign in to hear them."));
    const v = await voiceNote(db, sess.userId, id, input.message_id, { buy: input.buy === true });
    const [view, allowance, extras] = await Promise.all([getThread(db, sess.userId, id), companionAllowance(db, sess.userId), extrasFor(db, sess)]);
    if (!v.ok) return json({ ...(await refusalBody(v)), allowance, extras, ...(view.ok ? { view: view.view } : {}) }, v.status, sess);
    return json({ voice: { message_id: v.message_id, url: v.url, cached: v.cached }, ...(view.ok ? { view: view.view } : {}), allowance, extras }, 200, sess);
  }
  if (input.action === "picture" || input.action === "picture_beside" || input.action === "picture_newest") {
    // An extra, never a reply: not counted against the free replies, and for accounts only.
    if (!sess.authenticated) return refuse(sess, 401, "sign_in", msg("Pictures come with a free account. Sign in to take one."));
    let picture: { id: string; message_id: string; url: string } | null = null;
    let r: { ok: true } | Awaited<ReturnType<typeof setPictureBeside>>;
    if (input.action === "picture") {
      const drawn = await drawCompanionPicture(db, sess.userId, id, input.message_id, requestBase(req), { buy: input.buy === true });
      if (drawn.ok) picture = { id: drawn.id, message_id: drawn.message_id, url: drawn.url };
      r = drawn.ok ? { ok: true } : drawn;
    } else r = input.action === "picture_beside" ? await setPictureBeside(db, sess.userId, id, input.message_id) : await setPictureNewest(db, sess.userId, id, input.on);
    const [view, allowance, extras] = await Promise.all([getThread(db, sess.userId, id), companionAllowance(db, sess.userId), extrasFor(db, sess)]);
    if (!r.ok) return json({ ...(await refusalBody(r)), allowance, extras, ...(view.ok ? { view: view.view } : {}) }, r.status, sess);
    return json({ ...(picture ? { picture } : {}), ...(view.ok ? { view: view.view } : {}), allowance, extras }, 200, sess);
  }
  if (input.action === "follow_ups") {
    if (!followUpTextsOn()) return refuse(sess, 404, "not_found", msg("Not found."));
    if (!sess.authenticated) return refuse(sess, 401, "sign_in", msg("This comes with a free account. Sign in to turn it on."));
  }
  if (input.action === "call") {
    // Counted, never charged: a call's turns are replies like any other (send), each taken from the count as it's said.
    const t = await getThread(db, sess.userId, id);
    if (!t.ok) return turnAway(sess, t);
    // `stage`, not `event`: that's the analytics event's own name.
    track("companion_call", { stage: input.event, seconds: input.seconds, turns: input.turns, voice: input.voice, guest: !sess.authenticated || undefined });
    // A call starting on the plan (or an admin's): their face for it (lib/face-kit.ts), drawn once if they have none.
    if (input.event === "start" && sess.authenticated && (await companionAllowance(db, sess.userId, new Date(), process.env)).unlimited) {
      inBackground(() => ensureFaceKit(db, t.view.character.id, requestBase(req), process.env, { follow: true }));
    }
    return json({ ok: true }, 200, sess);
  }
  if (input.action === "offer") {
    if (input.offer !== "answer") return takeOffer(req, db, sess, id, input.offer, input.message_id);
    return takeAnswer(req, db, sess, id, input.message_id, input.text, async (body, status) => {
      const [view, allowance, extras] = await Promise.all([getThread(db, sess.userId, id), companionAllowance(db, sess.userId, new Date(), process.env, { guest: !sess.authenticated }), extrasFor(db, sess)]);
      return json({ ...body, ...(view.ok ? { view: view.view } : {}), allowance, extras }, status, sess);
    });
  }
  const talks = input.action === "send" || input.action === "regenerate" || input.action === "edit" || input.action === "continue" || input.action === "close" || (input.action === "scene" && input.place !== null);
  /** No reply for them, whatever they wrote: what can't wait in it is still heard. */
  const turnedAway = async (status: number, body: Record<string, unknown>) => {
    const urgent = await urgentIn(db, sess.userId, id, typedIn(input), input.action === "send" && input.town ? "town_companion" : "companion");
    if (!urgent) return json(body, status, sess);

    return json({ ...body, ...(await refusalBody(urgent)) }, urgent.status, sess);
  };
  // A guest (no account, ../access.ts) has a handful of replies in all.
  const guest = !sess.authenticated;
  // Somebody is waiting for their answer: what doesn't depend on another of these is asked for beside it. A scene is
  // begun anew, so setScene opens the chat itself.
  const [over, before, opened] = await Promise.all([
    talks ? typedTooMuch(db, req, sess) : null,
    companionAllowance(db, sess.userId, new Date(), process.env, { guest }),
    talks && input.action !== "scene" ? openChat(db, sess.userId, id) : undefined,
  ]);

  if (over) return turnedAway(over.status, { error: over.error, message: over.message });
  // No move below spends an extra, so what they have left of those is read while the reply is counted.
  const [ticket, extras] = await Promise.all([talks ? takeReply(db, sess.userId, new Date(), process.env, { guest, allowance: before }) : null, extrasFor(db, sess)]);

  if (ticket && !ticket.ok) return turnedAway(ticket.status, await refusalBody(ticket));
  let r: CompanionSend;
  switch (input.action) {
    case "send":
      r = await sendMessage(db, sess.userId, id, input.text, new Date(), input.town === true ? "town_companion" : "companion", { call: input.call === true, lang: await getMetaLocale(), opened });
      // One they brought here gets its face with their first line to it (the hourly sweep draws one that failed).
      if (r.ok && r.view.brought && r.view.messages.filter((m) => m.role === "user").length === 1) await schedulePortrait(db, r.view.character.id);
      break;
    case "regenerate":
      r = await regenerate(db, sess.userId, id, new Date(), { direction: input.direction, opened });
      break;
    case "hello":
      r = await sayHello(db, sess.userId, id, { today: input.today, t: await getMetaT() });
      break;
    case "swipe":
      r = await swipeReply(db, sess.userId, id, input.to);
      break;
    case "continue":
      r = await continueReply(db, sess.userId, id, new Date(), { opened });
      break;
    case "close":
      r = await closeScene(db, sess.userId, id, new Date(), { opened });
      break;
    case "edit":
      r = await editLast(db, sess.userId, id, input.text, new Date(), "companion", { opened });
      break;
    case "length":
      r = await setReplyLength(db, sess.userId, id, input.length);
      break;
    case "practice":
      r = await setPractice(
        db,
        sess.userId,
        id,
        input.lang ? { lang: input.lang, level: input.level ?? "some", from: await getLocale() } : null,
        sess.authenticated && before.unlimited,
      );
      break;
    case "scene":
      {
        const ask = bookingAsk(input.roleplay, input.my_role);
        r = await setScene(db, sess.userId, id, input.place, new Date(), ask && !ask.skip ? ask : null, input.opening);
      }
      break;
    case "carry_on":
      r = await carryOn(db, sess.userId, id);
      break;
    case "texts":
      r = await setTexts(db, sess.userId, id, input.on);
      break;
    case "follow_ups":
      r = await setFollowUps(db, sess.userId, id, input);
      break;
    case "text_me":
      r = await textMe(db, sess.userId, id, { answer: input.answer, guest, time_zone: input.time_zone, locale: await getMetaLocale() });
      break;
    case "quote":
      r = await setQuoteOk(db, sess.userId, id, input.on);
      break;
    case "delete_painful":
      {
        const gone = await deletePainful(db, sess.userId, id);
        r = gone.ok ? await getThread(db, sess.userId, id) : gone;
      }
      break;
    case "report":
      r = await reportMessage(db, sess.userId, id, input.message_id, input.reason);
      break;
  }
  const taken = ticket?.ok && !givenBack(r) ? ticket : null;

  if (ticket?.ok && !taken) await giveBackReply(db, sess.userId, ticket);
  // Past the response: the scene's sheet is read for the new reply first (lib/companion-scene-reads.ts), then memory.
  if (talks && r.ok) inBackground(() => companionAfterReply(db, id, { guest }));

  return reply(r, sess, taken?.allowance ?? before, extras);
});

/** The same request, aimed at another of our routes in-process: the person's cookies and address go with it. */
function forward(req: Request, path: string, body: unknown): Request {
  const headers = new Headers(req.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return passOn(req, new Request(new URL(path, req.url), { method: "POST", headers, body: JSON.stringify(body) }));
}

/**
 * A chip under a character's text about a date (lib/companion-offers.ts; the 2026-11-14 core plan: the thread is the
 * control room for the character's love life). Owner-only: the thread's character must be the person's own (a guest on
 * a signed session owns their own character, as the Hear-from route allows). Each chip does its thing through the show's
 * own machinery, so a booking is charged, limited, consented and filmed exactly like any date:
 * - `second_date`: POST /api/episodes/:id/second-date as this character (FREE_WEEKLY_SECOND_DATE when on, else one of the
 *   person's free weekly or pack dates); 202 when the other creator's yes is still wanted.
 * - `overnight`: POST /api/overnight for the pair (lib/overnight.ts): the couple's overnight date, the second-date flow
 *   with an evening place; 202 when the other creator's yes to an overnight is still wanted.
 * - `someone_new`: a date with a season cast member the character hasn't dated, in the first-date format (the speed date).
 * - `advice`: nothing booked; the page turns the composer into the "For next time" note (the couples nudge route).
 * The character answers with a written line (postFromCharacter, kind `offer`, once per text), never a model call; the
 * 429 for no dates left becomes its own line too. Free: no reply is taken for any of it.
 */
async function takeOffer(req: Request, db: Awaited<ReturnType<typeof getDb>>, sess: ReturnType<typeof session>, threadId: string, offer: CompanionOfferKind, messageId: string): Promise<Response> {
  const loaded = await loadOffer(db, { userId: sess.userId, threadId, messageId, kind: offer });
  const settle = async (body: Record<string, unknown>, status: number) => {
    const [view, allowance, extras] = await Promise.all([getThread(db, sess.userId, threadId), companionAllowance(db, sess.userId, new Date(), process.env, { guest: !sess.authenticated }), extrasFor(db, sess)]);
    return json({ ...body, ...(view.ok ? { view: view.view } : {}), allowance, extras }, status, sess);
  };
  if (!loaded.ok) return settle(await refusalBody(loaded), loaded.status);
  const { characterId, offers } = loaded;
  track("companion_offer", { offer, guest: !sess.authenticated || undefined });
  /** The character's line about what just happened, once per text and kind of outcome (`said`: it went in now). */
  const say = async (lines: string[], tag: string): Promise<boolean> =>
    (await postFromCharacter(db, { userId: sess.userId, characterId, lines, kind: "offer", dedupeKey: `${tag}:${messageId}` }).catch(() => null)) !== null;

  if (offer === "advice") {
    await markOfferTaken(db, messageId, { kind: "advice" });
    const said = await say(offerLines("advice", { partner: offers.partner }), "offer");
    return settle({ offer, said, partner_id: offers.partner_id, partner: offers.partner }, 200);
  }

  let res: Response;
  let newPartner: string | null = null;
  if (offer === "someone_new") {
    const pick = await pickSomeoneNew(db, characterId);
    if (!pick) {
      const said = await say(nobodyNewLines(), "offer_none");
      return settle({ error: "nobody_new", message: (await getMetaT())("They've been on a date with everyone on this season's cast."), said }, 409);
    }
    newPartner = pick.name;
    res = await createEpisode(forward(req, "/api/episodes", { character_id: characterId, partner_id: pick.id, format: firstDateFormat(process.env) }));
  } else if (offer === "overnight") {
    res = await bookOvernight(forward(req, "/api/overnight", { character_id: characterId, partner_id: offers.partner_id }));
  } else {
    res = await bookSecondDate(forward(req, `/api/episodes/${offers.episode_id}/second-date`, { character_id: characterId }), { params: Promise.resolve({ id: offers.episode_id }) });
  }
  const data = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (res.status === 200 && typeof data.id === "string") {
    await markOfferTaken(db, messageId, { kind: offer, episodeId: data.id });
    const said = await say(offerLines(offer, { partner: offers.partner, newPartner }), "offer");
    return settle({ offer, said, episode_id: data.id, href: `/episodes/${data.id}?play=1` }, 200);
  }
  if (res.status === 202) {
    // Their yes is in; the other character's creator completes it (the second-date route told them).
    await markOfferTaken(db, messageId, { kind: offer });
    const said = await say(offerLines(offer === "overnight" ? "overnight" : "second_date", { partner: offers.partner, waiting: true }), "offer");
    return settle({ offer, said, waiting: true, message: data.message }, 202);
  }
  if (res.status === 429) {
    // No dates left this week (or too many from one connection): the character says so; the chip stays for later.
    const said = await say(outOfDatesLines(), "offer_out");
    return settle({ error: data.error, message: data.message, said, ...(data.shop_path ? { shop_path: data.shop_path } : {}), ...(data.resets_at ? { resets_at: data.resets_at } : {}) }, 429);
  }
  if (data.error === "planned" || data.error === "already_planned") {
    // Booked already, from the episode's page or the other creator: the chips go, and the date is the answer.
    const planned = typeof data.episode_id === "string" ? data.episode_id : null;
    await markOfferTaken(db, messageId, { kind: offer, episodeId: planned });
    return settle({ error: data.error, message: data.message, said: false, ...(planned ? { episode_id: planned, href: `/episodes/${planned}?play=1` } : {}) }, 409);
  }
  return settle(
    {
      error: typeof data.error === "string" ? data.error : "offer_failed",
      message: typeof data.message === "string" ? data.message : "That didn't go through. Try again in a moment.",
      said: false,
      ...(data.href ? { href: data.href, link: data.link } : {}),
    },
    res.status >= 400 ? res.status : 500,
  );
}

/** Deletes the thread, with everything the character remembered of it. */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess, id);

  if (refused) return refused;
  const r = await deleteThread(db, sess.userId, id);
  if (!r.ok) return turnAway(sess, r);
  return json({ deleted: true }, 200, sess);
});
