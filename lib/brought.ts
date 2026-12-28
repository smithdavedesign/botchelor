/**
 * Characters people bring here from another app (/import, "Pick up where you two left off"): what's kept about that, and
 * what the character is asked for so it texts first. Pure: the save is app/api/characters/bring/route.ts, the first
 * text lib/brought-hello.ts, and the wording of every later reply lib/companion-prompt.ts (PromptBrought).
 */
import type { T } from "./i18n/translate";

/** What a date is played from that the person bringing a character isn't asked for: kept empty, never made up. */
export type Unsaid = "traits" | "want" | "dealbreaker";

/** Which of those a character still lacks. None for one made in the builder, which asks for them all. */
export function unsaidOf(c: { traits?: readonly string[] | null; want?: string | null; dealbreaker?: string | null }): Unsaid[] {
  return [
    ...((c.traits ?? []).filter((t) => t.trim()).length < 3 ? (["traits"] as const) : []),
    ...(c.want?.trim() ? [] : (["want"] as const)),
    ...(c.dealbreaker?.trim() ? [] : (["dealbreaker"] as const)),
  ];
}

/**
 * Off the show: one somebody brought here and hasn't put on the show. To anyone but its owner it doesn't exist: no name,
 * id, age, picture or count, in any list, page, tool or background job. Not the rule for any other private character,
 * which is listed by name (lib/directory.ts).
 */
export const offShow = (c: { brought_at?: unknown; visibility?: string | null }): boolean => Boolean(c.brought_at) && c.visibility === "private";

/** SQL: the character in `alias` is off the show. */
export const offShowSql = (alias: string): string => `(${alias}.brought_at is not null and ${alias}.visibility = 'private')`;

/** Whether `viewerId` may know the character is there: anyone, unless it's off the show; then its owner alone. */
export const knownTo = (c: { brought_at?: unknown; visibility?: string | null; owner_id?: string | null }, viewerId: string | null): boolean =>
  !offShow(c) || (viewerId !== null && c.owner_id === viewerId);

/** SQL: whether `viewer` (a text expression, null for nobody) may know the character in `alias` is there. */
export const knownToSql = (alias: string, viewer: string): string => `(not ${offShowSql(alias)} or ${alias}.owner_id is not distinct from ${viewer})`;

/** SQL: one of these characters (id expressions: a swipe's two, a match's) is off the show. */
export const offShowAmongSql = (...ids: string[]): string => `exists (select 1 from characters kept where kept.id in (${ids.join(", ")}) and ${offShowSql("kept")})`;

/** SQL: one of the two on the episode in `e` is off the show. Its date is the people's on it, and in no list or count. */
export const offShowDateSql = (e: string): string => offShowAmongSql(`${e}.character_a`, `${e}.character_b`);

/** SQL: the companion chat in `t` is there for whoever began it: not one with somebody else's character that's gone back off the show. */
export const knownThreadSql = (t: string): string => `exists (select 1 from characters kept where kept.id = ${t}.character_id and ${knownToSql("kept", `${t}.user_id`)})`;

/** companion_threads.brought: where it came from, and how the first text got written. Never any of their words. */
export type ThreadBrought = {
  v: 1;
  from: "cai" | "other" | "file";
  at: string;
  said?: { at: string; how: "model" | "written"; ms: number };
};

/** The kind of a companion fact that says where the two left off: the person's own words, never drawn by the model. */
export const LEFT_OFF_KIND = "left_off";
/** Where they left off is kept as this many facts at most, each this long: what the drawer shows and the prompt reads. */
export const LEFT_OFF_FACTS = 4;
export const LEFT_OFF_FACT_MAX = 160;
export const LEFT_OFF_MAX = LEFT_OFF_FACTS * LEFT_OFF_FACT_MAX;

/** A sentence's end, in the scripts the site is read in, with any closing quote. */
const SENTENCE_END = /[.!?…]["”’')\]]*(?=\s|$)|[。！？][」』）]*/g;

/** Their words in pieces a fact can hold, as typed: cut where a sentence ends, else at a space. */
export function leftOffFacts(text: string): string[] {
  const out: string[] = [];
  let rest = text.replace(/\s+/g, " ").trim();
  while (rest && out.length < LEFT_OFF_FACTS) {
    if (rest.length <= LEFT_OFF_FACT_MAX) {
      out.push(rest);
      break;
    }
    const room = rest.slice(0, LEFT_OFF_FACT_MAX);
    const end = [...room.matchAll(SENTENCE_END)].at(-1);
    const sentence = end ? end.index + end[0].length : 0;
    const space = room.lastIndexOf(" ");
    const least = LEFT_OFF_FACT_MAX / 3;
    const cut = sentence >= least ? sentence : space >= least ? space : LEFT_OFF_FACT_MAX;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return out;
}

/**
 * What the character is asked for in place of a message of theirs, the first time (and again on "Again", while they
 * haven't written): one thing from their words, answered the way it would the next time the two texted.
 */
export function broughtCue(left: readonly string[]): string {
  return [
    "(They've just opened the chat and haven't written anything. Text them first.",
    ...(left.length
      ? [
          "Carry on from where you left off: take one thing from their words and answer it, push on it or tease them about it, the way you would the next time the two of you texted. If you left off face to face, this is a text from a little after.",
          "Keep who did what straight: what they wrote about you is something you did or said, and so is anything where they left out who; own it, never ask about it as if it were theirs. Add nobody and nothing that isn't in their words, and take nothing they did as a slight.",
        ]
      : ["Nobody wrote down where you left off: say one thing only you would say, from who you are, and ask them where the two of you were. Claim nothing about last time."]),
    "One or two short bubbles, one question at most, easy to answer in a few words.",
    "Don't retell what happened, don't quote their words back, and don't mention the other app, this one, or being brought anywhere.",
    "Never say you missed them or were waiting, and never make them feel bad for being away.",
    "Write in the language their words are in.",
    'Answer only JSON: {"side":"one line to yourself: what you did last time, what they did","messages":["your text"]}.)',
  ].join(" ");
}

/** How long one page has to get the first text written before another may ask for it. */
export const HELLO_CLAIM_MS = 45_000;

/**
 * Where a thread's first text stands, for its page: "due" (the page asks for it), "drawing" (another page is), or null
 * when there's none to come: it has been said, somebody has spoken, or the thread is paused.
 */
export function helloOf(t: { brought?: ThreadBrought | null; hello_at?: string | Date | null; paused_at?: unknown }, spoken: boolean, now: Date): "due" | "drawing" | null {
  if (!t.brought || t.brought.said || spoken || t.paused_at) return null;

  return t.hello_at && now.getTime() - new Date(t.hello_at).getTime() < HELLO_CLAIM_MS ? "drawing" : "due";
}

/** The first text when no model answered in time: written, so it claims nothing. The last of their words, and what came next asked for. */
export function writtenHello(left: readonly string[], t: T): string[] {
  const words = left.at(-1);

  return words ? [t("So this is where we were: “{words}”", { words }), t("What happened next?")] : [t("So. Where were we?")];
}
