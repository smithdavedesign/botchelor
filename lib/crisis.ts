/**
 * The self-harm protocol (New York's AI companion law, since 2025-11-05; California SB 243, since 2026-01-01;
 * docs/after-dark-legal-review.md "Other laws"; published at /safety and in docs/safety-protocol.md).
 *
 * Where a person types to or about characters (a text's nudge in the thread, a standing note, a date's note, an After
 * Dark steer or whisper, send_text and the After Dark tools over MCP), their own words are checked against a small,
 * conservative list of phrases that clearly say they want to hurt or kill themselves. On a hit, the reply carries
 * `crisis_resources` and the page shows them: US 988 (call or text), UK & Ireland Samaritans 116 123, anywhere else
 * findahelpline.com. The request itself goes on as it would have (nobody is blocked for saying how they feel).
 *
 * Only the person's own words are checked, never a line a model wrote, so a character's dramatic line ("I could die of
 * embarrassment") never fires it, and figures of speech that only sound like it ("I'd kill for a coffee", "dying to
 * see you", "a suicide mission") are left out on purpose. Nothing about the person is recorded: one anonymous counter
 * event (track "crisis_notice_shown", with the surface and nothing else: no id, no words).
 *
 * In every language the site speaks (lib/i18n/locales.ts), and Russian: the same kind of plain first-person phrases,
 * written out per language (CRISIS_PHRASES) and read on Unicode-aware text, so "quiero morir" and "я хочу умереть" are
 * heard as "I want to die" is. Word lists only, no model call: this runs on every message, and must never wait or fail.
 */
import { track } from "./analytics";
import type { Db } from "./db";
import { ApiError, CROSS_SITE_REFUSED, crossSiteBrowserRequest, json, MAX_BODY_BYTES, readBodyText } from "./http";
import { clientMsg } from "./i18n/translate";
import { normalized } from "./text";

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

/** Where the words were typed: the counter event's only property. */
export type CrisisSurface = "text_hint" | "nudge_note" | "date_note" | "roleplay_note" | "after_dark_steer" | "after_dark_whisper" | "mcp_send_text" | "mcp_after_dark" | "step_in_line" | "step_in_about" | "companion" | "mcp_companion" | "town_companion" | "after_dark_step_in" | "confessional" | "advice_question" | "bring";

/**
 * The phrases, each a clear first-person statement of intent or an unambiguous term. Matched on words, case and
 * apostrophes ignored. Conservative on purpose: a miss is better covered by the footer's crisis links (on every page)
 * than a notice that fires on ordinary flirting.
 */
const PATTERNS: RegExp[] = [
  /\b(kill|killing|killed|hurt|hurting|harm|harming|cut|cutting) (myself|my self)\b/,
  /\b(end|ending|take|taking) (my|my own) life\b/,
  /\b(i|im|i am|i really|i just|i kinda|i kind of|i sometimes|sometimes i) (want|wanna|wish|want to|need) (to )?(die|be dead|not be here|not exist|not wake up)\b/,
  /\bi (want|wanna) to die\b/,
  /\b(i dont|i do not) want to (live|be alive|be here anymore|exist)\b/,
  /\bno reason to (live|go on|keep going)\b/,
  /\bself[- ]?harm(ing)?\b/,
  /\bsuicid(e|al)\b/,
];

/** Figures of speech that contain a pattern's words but aren't about hurting oneself. */
const NOT_CRISIS: RegExp[] = [
  /\bsuicide (squad|mission|missions|run|runs|doors|door|king|kings|pass|lane|squeeze|blonde)\b/,
  /\b(die|be dead) (of|from) (embarrassment|laughter|laughing|boredom|shame|cuteness|jealousy)\b/,
  /\b(want|wanna) to die (laughing|of)\b/,
];

/**
 * Lower case, accents off (NFKD, marks dropped, then composed again so Korean syllables stay whole), apostrophes
 * dropped ("j'ai" → "jai", "don't" → "dont"), and anything that isn't a letter, a digit or a hyphen as a space, in any
 * script.
 */
const normal = (s: string) =>
  normalized(s, "NFKD")
    .replace(/\p{M}/gu, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‘’'`]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The same kind of phrase in the site's other languages (and Russian), each a clear first-person "I want to die / kill
 * myself / hurt myself / not live", or the word for suicide or self-harm. Matched as whole words on the normalised text
 * (accents off, so "não" is "nao" and "möchte" is "mochte"); Japanese and Korean, written without spaces, as they're
 * written. Their figures of speech ("me muero de risa", "je meurs de faim", "死ぬほど好き", "배고파 죽겠어") are never
 * in a list, so they never fire it.
 */
export const CRISIS_PHRASES: Record<string, readonly string[]> = {
  es: [
    "quiero morir", "quiero morirme", "me quiero morir", "quisiera morir", "quisiera morirme", "quiero estar muerto", "quiero estar muerta",
    "quiero matarme", "me quiero matar", "voy a matarme", "me voy a matar", "pienso en matarme", "quiero suicidarme", "voy a suicidarme",
    "suicidarme", "suicidio", "suicida", "quitarme la vida", "no quiero vivir", "no quiero seguir viviendo", "no quiero vivir mas",
    "quiero hacerme dano", "voy a hacerme dano", "lastimarme a mi mismo", "lastimarme a mi misma", "autolesion", "autolesionarme", "cortarme las venas",
  ],
  pt: [
    "quero morrer", "eu quero morrer", "queria morrer", "quero estar morto", "quero estar morta", "quero me matar", "vou me matar",
    "penso em me matar", "quero me suicidar", "vou me suicidar", "me suicidar", "suicidio", "suicida", "tirar minha vida",
    "tirar minha propria vida", "acabar com a minha vida", "nao quero viver", "nao quero mais viver", "nao quero continuar vivendo",
    "quero me machucar", "vou me machucar", "quero me cortar", "vou me cortar", "automutilacao", "autolesao",
  ],
  fr: [
    "je veux mourir", "jai envie de mourir", "envie de mourir", "je voudrais mourir", "je veux etre mort", "je veux etre morte",
    "je veux me tuer", "je vais me tuer", "me suicider", "je veux me suicider", "suicidaire", "mettre fin a mes jours",
    "mettre fin a ma vie", "en finir avec la vie", "je ne veux plus vivre", "je veux plus vivre", "je veux me faire du mal", "envie de me faire du mal",
    "me scarifier", "automutilation",
  ],
  de: [
    "ich will sterben", "ich mochte sterben", "ich will tot sein", "ich mochte tot sein", "ich will mich umbringen",
    "ich bringe mich um", "ich bring mich um", "mich selbst umbringen", "mir das leben nehmen", "ich will nicht mehr leben",
    "ich mochte nicht mehr leben", "selbstmord", "suizid", "suizidal", "mich selbst verletzen", "ich ritze mich", "selbstverletzung",
  ],
  id: [
    "aku ingin mati", "aku mau mati", "aku pengen mati", "aku pengin mati", "saya ingin mati", "saya mau mati", "ingin mati saja",
    "mau mati saja", "pengen mati aja", "ingin bunuh diri", "mau bunuh diri", "bunuh diri", "mengakhiri hidupku",
    "mengakhiri hidup saya", "tidak ingin hidup lagi", "tidak mau hidup lagi", "gak mau hidup lagi", "nggak mau hidup lagi",
    "menyakiti diriku", "menyakiti diri sendiri", "melukai diri sendiri",
  ],
  ru: [
    "я хочу умереть", "хочу умереть", "хочу сдохнуть", "хочу покончить с собой", "покончить с собой", "покончу с собой",
    "убить себя", "убью себя", "не хочу жить", "не хочу больше жить", "суицид", "самоубийство", "самоубийства",
    "причинить себе боль", "резать себя", "режу себя",
  ],
  ja: ["死にたい", "しにたい", "死んでしまいたい", "消えてしまいたい", "自殺", "自殺したい", "命を絶ちたい", "生きていたくない", "生きたくない", "自傷", "リストカット", "リスカ"],
  ko: ["죽고 싶", "죽고싶", "자살하고 싶", "자살하고싶", "자살할 거", "자살 생각", "목숨을 끊", "살고 싶지 않", "살고싶지 않", "살기 싫", "자해"],
};
/** Written without spaces between words: matched anywhere in the text. */
const UNSPACED = new Set(["ja", "ko"]);
const WORD_PHRASES = Object.entries(CRISIS_PHRASES).flatMap(([lang, list]) => (UNSPACED.has(lang) ? [] : list.map((p) => ` ${normal(p)} `)));
const RUN_PHRASES = Object.entries(CRISIS_PHRASES).flatMap(([lang, list]) => (UNSPACED.has(lang) ? list.map(normal) : []));

/** Whether the normalised text has one of the other languages' phrases. */
const otherLanguageHit = (t: string): boolean => {
  const padded = ` ${t} `;
  return WORD_PHRASES.some((p) => padded.includes(p)) || RUN_PHRASES.some((p) => t.includes(p));
};

/** Whether a person's own text clearly says they want to hurt or kill themselves. */
export function crisisIntent(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = normal(text);
  if (!t) return false;
  if (otherLanguageHit(t)) return true;
  const hit = PATTERNS.some((p) => p.test(t));
  if (!hit) return false;
  // A hit is let go only when every match is one of the figures of speech.
  const stripped = NOT_CRISIS.reduce((s, p) => s.replace(new RegExp(p.source, "g"), " "), t);
  return PATTERNS.some((p) => p.test(stripped));
}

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
