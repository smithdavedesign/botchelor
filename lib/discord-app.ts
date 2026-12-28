/**
 * Companions on Discord (docs/discord-app.md, 2026-12-21): a person links their Discord account from a companion's
 * settings, and that conversation is also in their private messages with the show's Discord app. What they type there is
 * a message in the same thread, under the site's own rules (lib/companion-relay.ts), and a text the character starts
 * (lib/companion.ts postFromCharacter) reaches them there too. The show's posts to its own server are lib/discord.ts.
 *
 * Off until both DISCORD_APP_TOKEN (the bot's token) and DISCORD_APP_SECRET (the app's OAuth2 client secret) are set:
 * no link button, no connection, and the routes answer 404.
 *
 *  - Private messages only. The app installs to a person's account, not to servers, and asks Discord for direct messages
 *    and nothing else, so it never sees a server's conversation.
 *  - Linking is Discord's own "add this app" page (OAuth2: who they are, and the app on their account). It is tied to
 *    the person signed in here, so nobody can link someone else's Discord to their account, and Discord's access token
 *    is dropped as soon as it has said whose account it is.
 *  - Nothing is for sale here, and the plan buys nothing here: everyone has the free tier's replies a day. Discord wants
 *    an app's paid features sold through its own store too (docs/discord-app.md "The plan"), so the end of the day's
 *    replies says when they come back and never names a price.
 *  - An app has one picture for everyone, and only a server's webhooks may change it per message. So a character's words
 *    come on cards headed by their own face and name (Discord's embeds), whoever /who picked.
 *  - Words only, never After Dark: no pictures or voice either way beyond that face (their approved PG portrait), and a
 *    text about a locked picture stays on the site.
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { afterDarkOnly } from "./after-dark-host";
import { track } from "./analytics";
import { knownToSql, offShowSql } from "./brought";
import { companionFreePerDay } from "./companion-plan";
import { newestThreads, relayLine, type RelayLine } from "./companion-relay";
import { companionNotice } from "./companion-shared";
import { getDb, type Db } from "./db";
import { DISCORD_SOURCE, escapeDiscord } from "./discord";
import { discordCall, NOTHING, type DiscordAnswer, type Json } from "./discord-api";
import { connectGateway, type GatewayLine, type GatewayOptions } from "./discord-gateway";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./i18n/locales";
import { tFor } from "./i18n/server";
import type { T } from "./i18n/translate";
import { FACE_LINK_MS, handedOut } from "./kept-files";
import { LOCKED_PICTURE_KIND } from "./locked-picture";
import { portraitPathSql } from "./portrait-sql";
import { characterPortrait, portraitAt } from "./portraits";
import { siteUrl } from "./site";
import { shortName } from "./names";
import { logSoft } from "./soft";

type Env = Record<string, string | undefined>;

/** The spec's placeholder (.do/show.yaml) counts as unset. */
const given = (raw: string | undefined): string | null => {
  const v = raw?.trim();

  return v && v !== "CHANGE_ME" ? v : null;
};

type Keys = { token: string; secret: string };

/** The app's token and client secret, or null: the feature needs both, and is never on After Dark's host. */
function keys(env: Env): Keys | null {
  const [token, secret] = [given(env.DISCORD_APP_TOKEN), given(env.DISCORD_APP_SECRET)];

  return token && secret && !afterDarkOnly(env) ? { token, secret } : null;
}

export const discordAppOn = (env: Env = process.env): boolean => keys(env) !== null;

/** The trip to Discord's page and back has this long. */
export const DISCORD_LINK_MINUTES = 15;

/** One Discord message holds 2,000 characters. */
export const DISCORD_TEXT_MAX = 2000;

/** How many conversations /who offers (a select menu holds 25). */
const WHO_MAX = 10;

/** After a restart: how many of the last day's conversations are asked for what was missed, and how old a line may be. */
const CATCH_UP = { people: 25, lines: 10, minutes: 15 };

const DIRECT_MESSAGES = 1 << 12;
const SUPPRESS_EMBEDS = 1 << 2;

/** The message arrives without a push or a desktop notification. */
const SUPPRESS_NOTIFICATIONS = 1 << 12;
const COMPONENT = { row: 1, button: 2, select: 3 } as const;
const LINK_BUTTON = 5;

/** When a Discord id was made, and the first id of a moment: the time is in the id, so ids compare as times. */
const EPOCH = 1_420_070_400_000;
const idAt = (at: Date): string => (BigInt(at.getTime() - EPOCH) << BigInt(22)).toString();
const madeAt = (id: string): number => Number(BigInt(id) >> BigInt(22)) + EPOCH;

const Id = z.string().regex(/^\d{1,20}$/);
const Named = z.object({ id: Id });

/* ----------------------------------------------------- talking ----------------------------------------------------- */

const bot = (k: Keys): string => `Bot ${k.token}`;

type Component = { [key: string]: Json };

const siteButton = (label: string, path: string): Component[] => {
  const url = new URL(path, siteUrl());
  url.searchParams.set("utm_source", DISCORD_SOURCE);

  return [{ type: COMPONENT.row, components: [{ type: COMPONENT.button, style: LINK_BUTTON, label, url: url.toString() }] }];
};

type Said = { text: string; components?: Component[]; cards?: Card[]; quietly?: boolean };

const fitted = (text: string): string => (text.length > DISCORD_TEXT_MAX ? `${text.slice(0, DISCORD_TEXT_MAX - 1).replace(/\\+$/, "")}…` : text);

/**
 * A message as Discord takes it: cut to its limit, never a ping, no link previews. `quietly`: it lights up no screen.
 * The flag that stops link previews hides cards too, so a message with cards goes without it.
 */
const messageBody = ({ text, components = [], cards = [], quietly = false }: Said) => ({
  content: fitted(text),
  allowed_mentions: { parse: [] },
  flags: (cards.length ? 0 : SUPPRESS_EMBEDS) | (quietly ? SUPPRESS_NOTIFICATIONS : 0),
  components,
  embeds: cards,
});

const say = (k: Keys, channelId: string, said: Said): Promise<DiscordAnswer<null>> =>
  discordCall({ what: "message", method: "POST", path: `/channels/${channelId}/messages`, auth: bot(k), json: messageBody(said), reads: NOTHING });

/* ---------------------------------------------------- the face ---------------------------------------------------- */

/** A card (Discord's embed): the character's face and name at its head, or only their words. */
type Card = { author?: { name: string; icon_url?: string }; description?: string };

/** The face is drawn at 24 px. */
const FACE_PX = 24;

type Speaker = { id: string; name: string; portrait: string | null; off_show: boolean };

/** The character a person's own thread is with, or null when the thread isn't theirs. The portrait is an approved, PG one. */
const speakerIn = async (db: Db, userId: string, threadId: string): Promise<Speaker | null> =>
  (
    await db.query<Speaker>(
      `select c.id, c.name, ${portraitPathSql("c")} as portrait, ${offShowSql("c")} as off_show from companion_threads t join characters c on c.id = t.character_id where t.id = $1 and t.user_id = $2 and ${knownToSql("c", "$2")}`,
      [threadId, userId],
    )
  ).rows[0] ?? null;

/** Their face and name. The same picture as the site's avatar (app/Avatar.tsx): the cast's own file first, then the portrait. */
function faceOf(s: Speaker): NonNullable<Card["author"]> {
  const path = characterPortrait(s.id) ?? s.portrait;
  const small = path?.startsWith("/api/assets/") ? `${path}.webp?w=${FACE_PX * 2}` : portraitAt(path, FACE_PX);

  return small ? { name: s.name, icon_url: new URL(handedOut(small, s.off_show, FACE_LINK_MS), siteUrl()).toString() } : { name: s.name };
}

/** What they say, a card a bubble, their face and name on the first. */
const cardsOf = (s: Speaker, bubbles: readonly string[]): Card[] =>
  bubbles.map((b, i) => (i === 0 ? { author: faceOf(s), description: fitted(b) } : { description: fitted(b) }));

/** Discord's no to a private message: they blocked the app, removed it or closed their messages to it. */
const turnedAway = (a: DiscordAnswer<null>): boolean => a.status === 403;

/** The character's words as they are on the site (asterisks and all), what they do in italics, the AI notice marked. */
const asMessage = (l: RelayLine): string =>
  l.role === "system" ? `ℹ️ ${escapeDiscord(l.text)}` : l.action ? `*${escapeDiscord(l.action)}* ${escapeDiscord(l.text)}` : escapeDiscord(l.text);

let app: { token: string; id: string } | null = null;

/** The app's id (its OAuth2 client id), asked once a process: the token already says which app it is. */
async function appId(k: Keys): Promise<string | null> {
  if (app?.token === k.token) return app.id;
  const id = (await discordCall({ what: "who am I", method: "GET", path: "/applications/@me", auth: bot(k), reads: Named })).data?.id;

  if (!id) return null;
  app = { token: k.token, id };

  return id;
}

/* ----------------------------------------------------- the link ----------------------------------------------------- */

type LinkRow = { user_id: string; discord_id: string | null; channel_id: string | null; thread_id: string | null; locale: string | null; last_event_id: string | null };

const COLUMNS = "user_id, discord_id, channel_id, thread_id, locale, last_event_id::text";
const linkOf = async (db: Db, userId: string): Promise<LinkRow | null> => (await db.query<LinkRow>(`select ${COLUMNS} from discord_links where user_id = $1`, [userId])).rows[0] ?? null;

const linkOfDiscord = async (db: Db, discordId: string): Promise<LinkRow | null> =>
  (await db.query<LinkRow>(`select ${COLUMNS} from discord_links where discord_id = $1`, [discordId])).rows[0] ?? null;

const wordsFor = (row: Pick<LinkRow, "locale"> | null): T => tFor(isLocale(row?.locale) ? row.locale : DEFAULT_LOCALE);
const hashOf = (code: string) => createHash("sha256").update(code).digest("hex");

/** Where Discord sends a person back: registered in the app's OAuth2 settings, letter for letter. */
export const discordRedirectUri = (env: Env = process.env): string => `${siteUrl(env)}/api/companion/discord/callback`;

export type DiscordLinkState = {
  on: boolean;
  linked: boolean;
  /** Whether this thread is the one Discord talks with. */
  here: boolean;
  /** Their private messages with the app once they're linked (its profile, until one has been delivered). */
  open: string | null;
  /** Everyone's replies a day there. */
  per_day: number;
};

export async function discordLinkState(db: Db, userId: string, threadId: string, env: Env = process.env): Promise<DiscordLinkState> {
  const per_day = companionFreePerDay(env);

  if (!discordAppOn(env)) return { on: false, linked: false, here: false, open: null, per_day };
  const row = await linkOf(db, userId);

  if (!row?.discord_id) return { on: true, linked: false, here: false, open: null, per_day };
  const open = row.channel_id ? `https://discord.com/channels/@me/${row.channel_id}` : app ? `https://discord.com/users/${app.id}` : null;

  return { on: true, linked: true, here: row.thread_id === threadId, open, per_day };
}

type Refusal = { ok: false; status: number; error: string; message: string };

const NOT_FOUND: Refusal = { ok: false, status: 404, error: "not_found", message: "Not found." };

/**
 * Starts a person's link from one of their own threads: the address of Discord's page, carrying a one-time code (kept
 * hashed, 15 minutes). Already linked: Discord talks with this thread from now on, and the app says so there.
 */
export async function startDiscordLink(
  db: Db,
  userId: string,
  threadId: string,
  opts: { locale?: Locale; env?: Env; now?: Date } = {},
): Promise<{ ok: true; linked: true } | { ok: true; linked: false; url: string } | Refusal> {
  const { locale = DEFAULT_LOCALE, env = process.env, now = new Date() } = opts;
  const k = keys(env);
  const speaker = k ? await speakerIn(db, userId, threadId) : null;

  if (!k || !speaker) return NOT_FOUND;
  const row = await linkOf(db, userId);

  if (row?.discord_id) {
    await db.query(`update discord_links set thread_id = $2, locale = $3 where user_id = $1`, [userId, threadId, locale]);

    if (row.thread_id !== threadId && row.channel_id) await say(k, row.channel_id, nowWith(tFor(locale), speaker));

    return { ok: true, linked: true };
  }

  const id = await appId(k);

  if (!id) return { ok: false, status: 409, error: "discord_down", message: "Discord isn't answering right now. Try again in a minute." };
  const code = randomBytes(24).toString("base64url");
  await db.query(
    `insert into discord_links (user_id, thread_id, locale, code_hash, code_expires_at) values ($1, $2, $3, $4, $5)
     on conflict (user_id) do update set thread_id = excluded.thread_id, locale = excluded.locale, code_hash = excluded.code_hash, code_expires_at = excluded.code_expires_at`,
    [userId, threadId, locale, hashOf(code), new Date(now.getTime() + DISCORD_LINK_MINUTES * 60_000).toISOString()],
  );
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({
    client_id: id,
    response_type: "code",
    // 1: the app goes on the person's own account, not on a server. It's what lets the two message each other.
    integration_type: "1",
    scope: "identify applications.commands",
    redirect_uri: discordRedirectUri(env),
    state: code,
  }).toString();

  return { ok: true, linked: false, url: url.toString() };
}

/** How the trip back from Discord ended: the page says each in a line (app/companion/[id]/DiscordLink.tsx). */
const LINK_ENDS = ["linked", "closed", "expired", "refused", "failed"] as const;

export type DiscordLinkEnd = (typeof LINK_ENDS)[number];

/** The page's `?discord=`, read. */
export const discordLinkEnd = (raw: string | string[] | undefined): DiscordLinkEnd | null => LINK_ENDS.find((e) => e === raw) ?? null;

/**
 * Back from Discord's page: the code from startDiscordLink, for the person signed in, once; then whose Discord account
 * it is, and the app's first message. `closed`: linked, but Discord wouldn't deliver that message.
 */
export async function finishDiscordLink(
  db: Db,
  userId: string,
  back: { state: string | null; code: string | null },
  opts: { env?: Env; now?: Date } = {},
): Promise<{ end: DiscordLinkEnd; threadId: string | null }> {
  const { env = process.env, now = new Date() } = opts;
  const k = keys(env);

  const mine =
    k && back.state
      ? (
          await db.query<LinkRow>(
            `update discord_links set code_hash = null, code_expires_at = null where user_id = $1 and code_hash = $2 and code_expires_at > $3 returning ${COLUMNS}`,
            [userId, hashOf(back.state), now.toISOString()],
          )
        ).rows[0]
      : undefined;

  if (!k || !mine) {
    // The page was loaded again after it worked, or the code ran out.
    const row = await linkOf(db, userId);

    return { end: row?.discord_id ? "linked" : "expired", threadId: row?.thread_id ?? null };
  }

  const threadId = mine.thread_id;

  // They pressed Cancel on Discord's page.
  if (!back.code) return { end: "refused", threadId };
  const discordId = await whoseCode(k, back.code, env);

  if (!discordId) return { end: "failed", threadId };

  // A Discord account talks for one account here: linking it to this one takes it from any other.
  await db.query(`delete from discord_links where discord_id = $1 and user_id <> $2`, [discordId, userId]);
  await db.query(`update discord_links set discord_id = $2, linked_at = $3, last_event_id = $4::bigint where user_id = $1`, [userId, discordId, now.toISOString(), idAt(now)]);
  track("discord_linked");
  const channel = (await discordCall({ what: "open messages", method: "POST", path: "/users/@me/channels", auth: bot(k), json: { recipient_id: discordId }, reads: Named })).data?.id;

  if (!channel) return { end: "closed", threadId };
  await db.query(`update discord_links set channel_id = $2 where user_id = $1`, [userId, channel]);
  const t = wordsFor(mine);
  const speaker = threadId ? await speakerIn(db, userId, threadId) : null;

  const hello = [
    speaker
      ? t("Linked. You're talking with {name} here: say something, and {first} answers.", { name: escapeDiscord(speaker.name), first: escapeDiscord(shortName(speaker.name)) })
      : t("Linked. Pick who to talk with: /who"),
    t("Everyone on Botchelor is an AI character, not a person. /who switches companion, /stop unlinks."),
  ].join("\n\n");

  return { end: (await say(k, channel, { text: hello, cards: speaker ? [{ author: faceOf(speaker) }] : [] })).ok ? "linked" : "closed", threadId };
}

/** Trades the code Discord sent back for the id of the account that agreed. The access token is used once and dropped. */
async function whoseCode(k: Keys, code: string, env: Env): Promise<string | null> {
  const id = await appId(k);

  if (!id) return null;

  const trade = await discordCall({
    what: "code exchange",
    method: "POST",
    path: "/oauth2/token",
    auth: null,
    form: { client_id: id, client_secret: k.secret, grant_type: "authorization_code", code, redirect_uri: discordRedirectUri(env) },
    reads: z.object({ access_token: z.string().min(1) }),
  });


  if (!trade.data) return null;

  const who = await discordCall({ what: "who linked", method: "GET", path: "/users/@me", auth: `Bearer ${trade.data.access_token}`, reads: Named });

  return who.data?.id ?? null;
}

/** Ends a person's link: from the site, /stop, or Discord turning a message away. True when there was one. */
export async function endDiscordLink(db: Db, userId: string, from: "site" | "discord" | "turned_away" = "site"): Promise<boolean> {
  const gone = (await db.query<{ discord_id: string | null }>(`delete from discord_links where user_id = $1 returning discord_id`, [userId])).rows[0]?.discord_id != null;

  if (gone) track("discord_unlinked", { from });

  return gone;
}

/* ------------------------------------------------ what the app hears ------------------------------------------------ */

/** The part of Discord's MESSAGE_CREATE read here. */
const MessageIn = z.object({
  id: Id,
  channel_id: Id,
  guild_id: Id.nullish(),
  type: z.number().default(0),
  content: z.string().default(""),
  author: z.object({ id: Id, bot: z.boolean().default(false) }),
});

/** The part of its INTERACTION_CREATE: a slash command, or a pick from /who's list. */
const InteractionIn = z.object({
  id: Id,
  token: z.string().min(1),
  type: z.number(),
  guild_id: Id.nullish(),
  user: Named,
  data: z.object({ name: z.string().default(""), custom_id: z.string().default(""), values: z.array(z.string()).default([]) }),
});

type Interaction = z.infer<typeof InteractionIn>;

/** A message someone typed: an ordinary one, or a reply to one. The rest are Discord's own notes (a pin, a join). */
const TYPED: ReadonlySet<number> = new Set([0, 19]);
const INTERACTION = { command: 2, component: 3 } as const;
const ANSWER = { message: 4, update: 7 } as const;
const WHO_LIST = "who";

/** Each person's lines are answered one at a time, in the order they were sent. */
const turns = new Map<string, Promise<void>>();

function inTurn(who: string, work: () => Promise<void>): Promise<void> {
  const mine = (turns.get(who) ?? Promise.resolve()).then(work).catch((err) => logSoft("discord app: event", err));
  turns.set(who, mine);

  return mine.finally(() => {
    if (turns.get(who) === mine) turns.delete(who);
  });
}

/** One event from the Gateway, start to finish. Never throws. */
export async function handleDiscordEvent(type: string, data: Json, opts: { env?: Env; now?: Date } = {}): Promise<void> {
  const env = opts.env ?? process.env;
  const k = keys(env);

  if (!k) return;

  const on: On = { k, env, now: opts.now };

  if (type === "MESSAGE_CREATE") {
    const m = MessageIn.safeParse(data).data;

    if (!m || m.guild_id || m.author.bot || !TYPED.has(m.type)) return;

    const line = { id: m.id, channelId: m.channel_id, from: m.author.id, text: m.content.trim() };

    await inTurn(line.from, async () => hearLine(await getDb(), line, on));
  } else if (type === "INTERACTION_CREATE") {
    const i = InteractionIn.safeParse(data).data;

    if (!i || i.guild_id) return;

    await inTurn(i.user.id, async () => hearInteraction(await getDb(), i, on));
  } else if (type === "READY") {
    await catchUp(on).catch((err) => logSoft("discord app: catch up", err));
  }
}

type On = { k: Keys; env: Env; now?: Date };

type Line = { id: string; channelId: string; from: string; text: string };

/**
 * A line in the private messages. Two servers hear it while a deploy swaps them, and a catch-up can bring one that was
 * answered: whoever moves the row's newest id past it answers it, once.
 */
async function hearLine(db: Db, line: Line, on: On): Promise<void> {
  const row = await linkOfDiscord(db, line.from);
  const answer = (text: string, components?: Component[]) => say(on.k, line.channelId, { text, components });

  if (!row) return void (await answer(howToLink(tFor(DEFAULT_LOCALE)), siteButton("Open Botchelor", "/companion")));

  const claimed = await db.query(
    `update discord_links set last_event_id = $2::bigint, channel_id = $3 where user_id = $1 and (last_event_id is null or last_event_id < $2::bigint) returning user_id`,
    [row.user_id, line.id, line.channelId],
  );

  if (!claimed.rows.length) return;
  const t = wordsFor(row);

  if (!line.text) return void (await answer(t("Words only here for now. Pictures and voice notes are on the site.")));
  // A command typed as words, where Discord offers no slash commands.
  const command = /^\/(\w+)\s*$/.exec(line.text)?.[1]?.toLowerCase();

  if (command) {
    const said = await runCommand(db, command, row, on.env);

    return void (await answer(said.text, said.components));
  }

  await relay(db, row, line, on);
}

/** Who Discord talks with from now on, and their face. */
const nowWith = (t: T, s: Speaker): Said => ({ text: t("You're talking with {name} here now.", { name: escapeDiscord(s.name) }), cards: [{ author: faceOf(s) }] });

const howToLink = (t: T): string => t("To talk with a companion here, open one on Botchelor, go to its settings and link Discord.");

async function runCommand(db: Db, command: string, row: LinkRow | null, env: Env): Promise<Said> {
  const t = wordsFor(row);

  if (command === "stop" && row) {
    await endDiscordLink(db, row.user_id, "discord");

    return { text: t("Unlinked. Your conversations are still on the site, and nothing more will arrive here.") };
  }

  if (command === "who" && row) return whoList(db, row);

  if (!row) return { text: howToLink(t), components: siteButton(t("Open Botchelor"), "/companion") };

  return {
    text: [
      t("I carry texts between you and your Botchelor companion. Everyone on Botchelor is an AI character."),
      [t("/who: pick which companion you're talking with"), t("/stop: unlink, and nothing more arrives here")].join("\n"),
      t("You get {n} replies a day. Pictures, voice notes and settings are on the site.", { n: companionFreePerDay(env) }),
      `${t("Something wrong? Report it:")} ${siteUrl()}/report`,
    ].join("\n\n"),
  };
}

/** /who: the person's newest conversations, in a list to pick from. */
async function whoList(db: Db, row: LinkRow): Promise<Said> {
  const t = wordsFor(row);
  const threads = await newestThreads(db, row.user_id, WHO_MAX);

  if (!threads.length) return { text: t("You haven't started a conversation yet. Pick a companion on the site first."), components: siteButton(t("Meet the companions"), "/companion") };
  const options = threads.map((p) => ({ label: p.name.slice(0, 100), value: p.id, default: p.id === row.thread_id }));

  return { text: t("Who do you want to talk with here?"), components: [{ type: COMPONENT.row, components: [{ type: COMPONENT.select, custom_id: WHO_LIST, options }] }] };
}

/** A slash command, or a pick from /who's list: Discord wants the answer within three seconds, so none of these waits on a model. */
async function hearInteraction(db: Db, i: Interaction, on: On): Promise<void> {
  const answer = (type: number, said: Said) =>
    discordCall({
      what: "interaction",
      method: "POST",
      path: `/interactions/${i.id}/${encodeURIComponent(i.token)}/callback`,
      auth: null,
      json: { type, data: messageBody(said) },
      reads: NOTHING,
    });

  const row = await linkOfDiscord(db, i.user.id);

  if (i.type === INTERACTION.command) return void (await answer(ANSWER.message, await runCommand(db, i.data.name, row, on.env)));

  if (i.type !== INTERACTION.component || i.data.custom_id !== WHO_LIST || !row) return;

  const t = wordsFor(row);
  const picked = await speakerIn(db, row.user_id, i.data.values[0] ?? "");

  if (!picked) return void (await answer(ANSWER.update, { text: t("That conversation is gone. Try /who again.") }));

  await db.query(`update discord_links set thread_id = $2 where user_id = $1`, [row.user_id, i.data.values[0]]);
  await answer(ANSWER.update, nowWith(t, picked));
}

/** A line for the companion, and the reply back. */
async function relay(db: Db, row: LinkRow, line: Line, on: On): Promise<void> {
  const { k, env } = on;
  const now = on.now ?? new Date();
  const t = wordsFor(row);
  const answer = (text: string, components?: Component[]) => say(k, line.channelId, { text, components });

  const pick = async () => {
    const said = await whoList(db, row);
    await answer(said.text, said.components);
  };

  const speaker = row.thread_id ? await speakerIn(db, row.user_id, row.thread_id) : null;

  if (!row.thread_id || !speaker) return pick();

  const r = await relayLine(db, {
    userId: row.user_id,
    threadId: row.thread_id,
    text: line.text,
    now,
    env,
    cap: () => takeOwnReply(db, row.user_id, now, companionFreePerDay(env)),
    onTyping: async () => {
      await discordCall({ what: "typing", method: "POST", path: `/channels/${line.channelId}/typing`, auth: bot(k), reads: NOTHING });
    },
  });

  const thread = `/companion/${row.thread_id}`;

  switch (r.kind) {
    case "replied": {
      for (const l of r.lines.filter((x) => x.role === "system")) await answer(asMessage(l));
      const cards = cardsOf(speaker, r.lines.filter((x) => x.role === "character").map(asMessage));

      if (cards.length) await say(k, line.channelId, { text: "", cards });
      track("discord_message");

      return;
    }

    case "closed":
      return void (await answer(t("Companions aren't open on your account right now.")));
    case "too_fast":
      return void (await answer(t("That's a lot of talking for now. Take a breather and come back in a bit.")));
    case "wall":
      track("discord_wall", { error: r.why });

      return void (await answer(
        // The plan's month of fair use is the one count that doesn't start again at midnight; its own message sells nothing.
        r.why === "fair_use" && r.message ? r.message : t("That's today's replies here. They come back at midnight UTC, and your conversation is on the site any time."),
        siteButton(t("Open the conversation"), thread),
      ));
    case "gone":
      return pick();
    case "refused":
      return void (await answer(r.text, r.paused ? siteButton(t("Carry on, on the site"), thread) : []));
  }
}

/**
 * One of the day's replies for someone the free count doesn't hold (the plan, an admin): the same number as everyone's,
 * so paying changes nothing here. A reply that fails still counts; the free ones are given back by the relay.
 */
async function takeOwnReply(db: Db, userId: string, now: Date, cap: number): Promise<boolean> {
  const { rows } = await db.query(
    `update discord_links set day = $2::date, replies = case when day = $2::date then replies + 1 else 1 end
      where user_id = $1 and $3::int > 0 and (day is distinct from $2::date or replies < $3::int) returning replies`,
    [userId, now.toISOString().slice(0, 10), cap],
  );

  return rows.length > 0;
}

/* ------------------------------------------- texts the character starts ------------------------------------------- */

/**
 * A text a character started (lib/companion.ts postFromCharacter), on Discord too when its person is linked: the AI
 * notice when the thread just got one, whose text it is (it may not be who Discord is talking with; in plain words,
 * since a phone's notification may not show a card), the lines under their face, and the way to the thread. Best effort: the text is on the site either way. When Discord says they don't take the app's messages
 * any more (blocked, removed), that is a no: the link ends. `private`: the site keeps these words off its own
 * notification (a plan about their health, say), so Discord is asked not to show one, which would have them in full.
 */
export async function discordTextFromCharacter(
  db: Db,
  a: { userId: string; threadId: string; name: string; lines: readonly string[]; notice: boolean; photo: boolean; kind: string; private?: boolean },
  env: Env = process.env,
): Promise<boolean> {
  const k = keys(env);

  if (!k || a.kind === LOCKED_PICTURE_KIND) return false;
  const row = await linkOf(db, a.userId);

  if (!row?.discord_id || !row.channel_id) return false;
  const t = wordsFor(row);
  const first = shortName(a.name);
  const here = row.thread_id === a.threadId;

  const text = [
    ...(a.notice ? [`ℹ️ ${escapeDiscord(companionNotice(a.name))}`, ""] : []),
    `💬 ${t("{name} texted you", { name: escapeDiscord(first) })}`,
    ...(a.photo ? [`📷 ${t("There's a photo with this one, on the site.")}`] : []),
  ].join("\n");

  const speaker = (await speakerIn(db, a.userId, a.threadId)) ?? { id: "", name: a.name, portrait: null, off_show: false };

  const components = siteButton(here ? t("Open the conversation") : t("Answer {name} on the site", { name: first }), `/companion/${a.threadId}`);
  const sent = await say(k, row.channel_id, { text, components, cards: cardsOf(speaker, a.lines.map(escapeDiscord)), quietly: a.private });

  if (turnedAway(sent)) await endDiscordLink(db, a.userId, "turned_away");

  if (sent.ok) track("discord_text_out", { here });

  return sent.ok;
}

/* ------------------------------------------------- the connection ------------------------------------------------- */

/**
 * What was typed while the server restarted. A new session hears only what comes next, so the last day's conversations,
 * the newest first and at most a few, are asked for what came after the line last answered. Older than a quarter of an
 * hour stays unanswered: a reply that late reads as a new text.
 */
async function catchUp(on: On): Promise<void> {
  const db = await getDb();
  const now = on.now ?? new Date();

  const { rows } = await db.query<LinkRow>(
    `select ${COLUMNS} from discord_links where discord_id is not null and channel_id is not null and last_event_id > $1::bigint order by discord_links.last_event_id desc limit $2`,
    [idAt(new Date(now.getTime() - 24 * 60 * 60_000)), CATCH_UP.people],
  );

  for (const row of rows) {
    const missed = await discordCall({
      what: "missed lines",
      method: "GET",
      path: `/channels/${row.channel_id}/messages?after=${row.last_event_id}&limit=${CATCH_UP.lines}`,
      auth: bot(on.k),
      reads: z.array(z.json()),
    });

    // Newest first, as Discord lists them.
    for (const m of (missed.data ?? []).reverse()) {
      const id = Named.safeParse(m).data?.id;

      if (id && now.getTime() - madeAt(id) <= CATCH_UP.minutes * 60_000) await handleDiscordEvent("MESSAGE_CREATE", m, on);
    }
  }
}

let connection: GatewayLine | null = null;

/** Connects to Discord when the app is set up (instrumentation.ts, the live show only), once a process. */
export function startDiscordApp(env: Env = process.env, open?: GatewayOptions["open"]): void {
  const k = keys(env);

  if (connection || !k) return;
  connection = connectGateway({
    token: k.token,
    intents: DIRECT_MESSAGES,
    address: async () => (await discordCall({ what: "gateway address", method: "GET", path: "/gateway/bot", auth: bot(k), reads: z.object({ url: z.string() }) })).data?.url ?? null,
    onEvent: (type, data) => void handleDiscordEvent(type, data, { env }),
    open,
  });
}

/** For tests: hang up, and forget which app this is. */
export function stopDiscordApp(): void {
  connection?.stop();
  connection = null;
  app = null;
}
