/**
 * Characters people bring here to text with: from another app (/import, "Pick up where you two left off"), or off the free
 * tools' page of random ones ("Have them text you"), where the two have never met. What's kept about that, and what the
 * character is asked for so it texts first. Pure: the save is app/api/characters/bring, the first text
 * lib/brought-hello.ts, and the wording of every later reply lib/companion-prompt.ts (PromptBrought).
 */
import type { T } from "./i18n/translate";
import { betweenLetters } from "./text";

/**
 * What a date is played from that a character brought here can lack: the three its person isn't asked for, and its bio
 * when their words weren't kept (somebody in a crisis, app/api/characters/bring/route.ts). Left empty, never made up.
 */
export type Unsaid = "bio" | "traits" | "want" | "dealbreaker";

/** Which of those a character still lacks. None for one made in the builder, which asks for them all. */
export function unsaidOf(c: { bio: string | null; traits?: readonly string[] | null; want?: string | null; dealbreaker?: string | null }): Unsaid[] {
  return [
    ...(c.bio?.trim() ? [] : (["bio"] as const)),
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

/**
 * SQL: a line of the sheet of `alias`, one of the two on the episode in `e`, as `viewer` reads it on their date. To anybody
 * but its owner, one off the show is still who the date was filmed with (the sheets it kept, episodes.setup): whatever has
 * been changed since is its owner's alone. Only a date from before they were kept (October 2026) falls back on today's name.
 */
export const filmedSql = (alias: string, line: "name" | "pronouns" | "dealbreaker", viewer: string, e = "e"): string => {
  const filmed = `${e}.setup -> (case when ${alias}.id = ${e}.character_a then 'sheet_a' else 'sheet_b' end) ->> '${line}'`;

  return `case when ${knownToSql(alias, viewer)} then ${alias}.${line} else ${line === "name" ? `coalesce(${filmed}, ${alias}.name)` : filmed} end`;
};

/**
 * SQL: who sees a date as it's saved: `asked`, but never everyone while one of its two (`a` and `b`, id expressions) is off
 * the show. They were read before the date was written, maybe minutes ago, so they're looked at again here and held until
 * it's in: one going off the show meanwhile is off it already, or finds this date among its public ones (lib/off-show.ts).
 */
export const savedVisibilitySql = (asked: string, a: string, b: string): string =>
  `case when ${asked} = 'public' and (select bool_or(${offShowSql("two")}) from (select brought_at, visibility from characters where id in (${a}, ${b}) for share) two) then 'unlisted' else ${asked} end`;

/** SQL: the companion chat in `t` is there for whoever began it: not one with somebody else's character that's gone back off the show. */
export const knownThreadSql = (t: string): string => `exists (select 1 from characters kept where kept.id = ${t}.character_id and ${knownToSql("kept", `${t}.user_id`)})`;

/** companion_threads.brought: where it came from, and how the first text got written. Never any of their words. */
export type ThreadBrought = {
  v: 1;
  /** `tool`: the free tools' random characters (app/tools/random-oc-generator). The rest are from another app. */
  from: "cai" | "other" | "file" | "tool";
  at: string;
  said?: { at: string; how: "model" | "written"; ms: number };
};

/** Whether the two have never met: there's no past to carry on from. */
export const strangersIn = (b: Pick<ThreadBrought, "from">): boolean => b.from === "tool";

/** The kind of a companion fact that says where the two left off: the person's own words, never drawn by the model. */
export const LEFT_OFF_KIND = "left_off";

/** Where they left off is kept as this many facts at most, each this long: what the memory page shows and lets them edit. */
export const LEFT_OFF_FACTS = 6;
export const LEFT_OFF_FACT_MAX = 160;

/** What the box takes. Two pieces fewer than are kept would hold it, so each can end where a sentence or a word does. */
export const LEFT_OFF_MAX = 640;

/** A sentence's end, in the scripts the site is read in, with any closing quote: German's is “, and French puts a space before ». */
const SENTENCE_END = /[.!?…](?:["”’')\]“»」』）]|\s»)*(?=\s|$)|[。！？][」』）]*/g;

/** A text's sentences, as typed. */
export function sentences(text: string): string[] {
  const flat = text.replace(/\s+/g, " ").trim();
  let from = 0;
  const ended = [...flat.matchAll(SENTENCE_END)].map((m) => {
    const sentence = flat.slice(from, m.index + m[0].length).trim();
    from = m.index + m[0].length;
    return sentence;
  });

  return [...ended, flat.slice(from).trim()].filter(Boolean);
}

/**
 * Their words in pieces a fact can hold, as typed: cut where a sentence ends, else at a space, else between two letters.
 * Nothing the box takes is left out, so a piece is only cut short while the rest still fits.
 */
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
    const least = Math.max(LEFT_OFF_FACT_MAX / 3, rest.length - (LEFT_OFF_FACTS - out.length - 1) * LEFT_OFF_FACT_MAX);
    const cut = [end ? end.index + end[0].length : 0, room.lastIndexOf(" ")].find((at) => at >= least) ?? betweenLetters(rest, LEFT_OFF_FACT_MAX);
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return out;
}

/** What one they've never met is asked for: something of its own day, and an easy way in. */
const STRANGERS_CUE = [
  "(Somebody has just opened a chat with you. The two of you have never met, and they haven't written anything. Text them first.",
  "Start in the middle of your own day: one small, particular thing that's going on where you are right now, the kind only your life has. Then one easy question to them about it, that takes no knowing you to answer.",
  "Don't introduce yourself like a profile, don't say what you're like, and don't mention how you came to be here, this app, or why they picked you. Keep what you've told nobody to yourself.",
  "One or two short bubbles, one question at most, easy to answer in a few words.",
  'Answer only JSON: {"side":"one line to yourself: where you are and what just happened","messages":["your text"]}.)',
].join(" ");

/**
 * What the character is asked for in place of a message of theirs, the first time (and again on "Again", while they
 * haven't written): one thing from their words, answered the way it would the next time the two texted.
 */
export function broughtCue({ left, strangers }: { left: readonly string[]; strangers: boolean }): string {
  if (strangers) return STRANGERS_CUE;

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

/**
 * The first text when no model answered in time: written, so it claims nothing. The last of their words, and what came
 * next asked for; words with speech in them would be a quote inside a quote, so those are only asked about.
 */
export function writtenHello(left: readonly string[], t: T): string[] {
  const words = left.at(-1);

  return words && !/["“”„«»「」『』]/.test(words) ? [t("So this is where we were: “{words}”", { words }), t("What happened next?")] : [t("So. Where were we?")];
}

/** The same for one they've never met. */
export const writtenMeeting = (name: string, t: T): string[] => [t("Hi. I'm {name}. Who's this?", { name })];
