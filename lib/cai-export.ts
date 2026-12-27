/**
 * Character.AI's official data export, read on the person's own device (2026-12-27). People leaving Character.AI get a
 * locked ZIP by email and nothing opens it: `<username>/data/character.json` (the characters they made: name, title,
 * description, greeting, definition), `message.json` (every message of every chat: chat_id, raw_content, create_time) and
 * `user.json`. Character.AI publishes no description of it; the shape here is what people who opened theirs in November
 * and December 2026 report, and the reader looks for messages and characters anywhere in the files, so an older or a
 * later shape is read as far as it goes.
 *
 * What the export leaves out is worked out here:
 *  - who said a line (no message says): from the order, the time between lines and how each side writes (whoSaid);
 *  - which character a chat was with (no chat says): a chat opens with its character's greeting, and character.json has
 *    the greetings (greetingMatcher). A chat with someone else's character has no record; its name is guessed from how
 *    the lines narrate it (guessName), and the person can put either right;
 *  - the order (the file isn't in time order).
 *
 * Pure: no network, no storage. The ZIP itself is opened by lib/zip-open.ts. Used by the export viewer and by "bring them
 * here"; nothing in this file ever sends a line anywhere.
 */

import { fold, shortName } from "./names";
import { escapeRegExp, startAndEnd } from "./text";

export type WhoSaid = "them" | "you";

export type ExportLine = { text: string; /** Milliseconds; 0 when the file doesn't say. */ at: number; who: WhoSaid };

/** A character the account made, as character.json holds it. */
export type ExportCharacter = { name: string; title: string; description: string; greeting: string; definition: string };

export type ExportChat = {
  id: string;
  lines: ExportLine[];
  /** The index in `characters` of who it was with; null when the export has no record of them. */
  character: number | null;
  /** The one whose greeting opened it, whatever it's called since: two characters can share a name. */
  greeted: number | null;
  /** What to call them until the person says: the character's name, or a guess from the lines, or "". */
  name: string;
  /** The file itself said who wrote each line (older exports, other apps' files): nothing was worked out. */
  told: boolean;
};

export type CaiExport = { characters: ExportCharacter[]; chats: ExportChat[] };

type Obj = Record<string, unknown>;

/** `draw`: the file's own id for this version of the turn, "" when it gives none. */
type Raw = { chat: string; text: string; at: number; who: WhoSaid | null; draw: string };

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const firstStr = (...vs: unknown[]): string => vs.map(str).find((v) => v.trim()) ?? "";

/** "2026-03-14 21:07:33.120442+00:00", an ISO time, or a number of seconds, milliseconds or finer; 0 for anything else. */
export function exportTime(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    let ms = v < 1e11 ? v * 1000 : v;

    while (ms > 1e14) ms /= 1000;

    return Math.round(ms);
  }

  const s = str(v).trim();

  if (!s) return 0;

  // Safari reads neither the space, nor six decimals, nor a bare "+00": make it the ISO form every browser reads.
  const iso = s
    .replace(/\s*UTC$/i, "Z")
    .replace(/\s+(?=[+-]\d\d)/, "")
    .replace(" ", "T")
    .replace(/(\.\d{3})\d+/, "$1")
    .replace(/(T.*[+-]\d\d)$/, "$1:00");

  const t = Date.parse(!iso.includes("T") || /(?:Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : `${iso}Z`);

  return Number.isFinite(t) ? t : 0;
}

/* ------------------------------------------------------------------------------------------------------------ *
 * A big file, one record at a time
 * ------------------------------------------------------------------------------------------------------------ */

/**
 * The records of a JSON array as its text arrives, so message.json (tens of megabytes for someone who talked daily) is
 * never held whole as text and as objects at once. A file whose top level isn't an array is kept and parsed at the end:
 * as one value, else as one record a line.
 */
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export function jsonRecords(onRecord: (v: unknown) => void): { push(text: string): void; end(): void } {
  let mode: "start" | "array" | "whole" | "done" = "start";
  let buf = "";
  let from = -1; // where the record being read starts in buf; -1 between records
  let at = 0;
  let depth = 0;
  let quoted = false;
  let escaped = false;

  const emit = (end: number) => {
    // One cut off or damaged is left out: the others still count.
    const v = parsed(buf.slice(from, end));

    from = -1;

    if (v !== undefined) onRecord(v);
  };

  return {
    push(text) {
      buf += text;

      if (mode === "start") {
        const lead = /\S/.exec(buf); // a byte-order mark counts as a space here

        if (!lead) return;
        mode = buf[lead.index] === "[" ? "array" : "whole";
        at = lead.index + 1;
      }

      if (mode !== "array") return;

      for (; at < buf.length; at++) {
        const c = buf.charCodeAt(at);

        if (quoted) {
          if (escaped) escaped = false;
          else if (c === 92) escaped = true;
          else if (c === 34) quoted = false;
          continue;
        }

        if (depth === 0) {
          // Between records: a comma or a space moves on, "]" closes the array, anything else starts one.
          if (c === 44 || c <= 32) {
            if (from >= 0) emit(at);
            continue;
          }

          if (c === 93) {
            if (from >= 0) emit(at);
            mode = "done";
            buf = "";

            return;
          }

          if (from < 0) from = at;
        }

        if (c === 34) quoted = true;
        else if (c === 123 || c === 91) depth++;
        else if (c === 125 || c === 93) {
          depth--;

          if (depth === 0) emit(at + 1);
        }
      }

      // What's been read goes; what's left is the record still arriving.
      buf = from >= 0 ? buf.slice(from) : "";
      at = buf.length;

      if (from >= 0) from = 0;
    },
    end() {
      if (mode === "whole") {
        const whole = parsed(buf);

        for (const v of whole === undefined ? buf.split("\n").map(parsed) : [whole]) if (v !== undefined) onRecord(v);
      }

      buf = "";
    },
  };
}

/* ------------------------------------------------------------------------------------------------------------ *
 * What a record is
 * ------------------------------------------------------------------------------------------------------------ */

const CHAT_KEYS = ["chat_id", "history_id", "history_external_id", "external_history_id", "conversation_id"] as const;

const id = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const chatId = (o: Obj): string => CHAT_KEYS.map((k) => id(o[k])).find(Boolean) ?? "";

/** The version of a turn that stood, when a turn keeps every version ("candidates"). */
function standing(o: Obj): Obj | null {
  if (isObj(o.candidate)) return o.candidate;

  if (!Array.isArray(o.candidates)) return null;
  const all = o.candidates.filter(isObj);

  return all.find((c) => id(c.candidate_id) && id(c.candidate_id) === id(o.primary_candidate_id)) ?? all[0] ?? null;
}

/** A message in any shape the exports have used; null when the record isn't one. */
function messageOf(o: Obj): Raw | null {
  const cand = standing(o);
  const src = isObj(o.src) ? o.src : null;
  const author = isObj(o.author) ? o.author : null;
  const chat = chatId(o) || (isObj(o.turn_key) ? chatId(o.turn_key) : "");
  const said = Boolean(chat || src || author || "src__is_human" in o || "is_human" in o);
  const text = firstStr(o.raw_content, cand?.raw_content) || (said ? firstStr(o.text, o.content) : "");

  if (!text.trim()) return null;
  const human = [o.is_human, o.src__is_human, src?.is_human, author?.is_human].find((v) => typeof v === "boolean");

  return {
    chat,
    text: text.replace(/\r/g, "").trim(),
    at: exportTime(o.create_time ?? cand?.create_time ?? o.created ?? o.created_at ?? o.timestamp),
    who: human === undefined ? null : human ? "you" : "them",
    draw: id(o.candidate_id) || id(cand?.candidate_id),
  };
}

const CHARACTERS_FILE = /(?:^|\/)characters?\.json$/i;

/** A character they made; null when the record isn't one. */
function characterOf(o: Obj, file: string): ExportCharacter | null {
  const name = firstStr(o.name, o.participant__name, o.character_name).trim();

  if (!name) return null;
  const c = {
    name,
    title: firstStr(o.title, o.tagline).trim(),
    description: firstStr(o.description, o.short_description).trim(),
    greeting: firstStr(o.greeting, o.first_message, o.intro).trim(),
    definition: firstStr(o.definition, o.long_description).trim(),
  };

  // user.json has a name too, and a persona can: a character has a greeting or a definition. In the characters' own
  // file one that was never finished has only a title or a line about them, and it's still theirs.
  const isOne = c.greeting || c.definition || (CHARACTERS_FILE.test(file) && (c.title || c.description));

  return isOne ? c : null;
}

/* ------------------------------------------------------------------------------------------------------------ *
 * Who it was with
 * ------------------------------------------------------------------------------------------------------------ */

/** Japanese, Chinese and Korean are written with few spaces or none: each sign is compared as a word of its own. */
const SIGN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]/u;
const SIGNS = new RegExp(SIGN, "gu");

/** A greeting's words for comparing: no markup, and no {{user}} or {{char}} to trip on. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\{\{[^}]*\}\}|<\s*(?:user|bot)\s*>/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(SIGNS, " $& ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 80);
}

/** How alike two openings are, 0 to 1: the share of the shorter one's words found in order, close together, in the other. */
function alike(a: string[], b: string[]): number {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];

  if (!short.length) return 0;
  let at = 0;
  let hit = 0;

  for (const w of short) {
    // As far as the person's own name can reach, where the greeting has only {{user}}.
    const next = long.slice(at, at + (SIGN.test(w) ? 8 : 5)).indexOf(w);

    if (next >= 0) {
      hit++;
      at += next + 1;
    }
  }

  // Two words in common are no match for a greeting of forty.
  return (hit / short.length) * Math.min(1, short.length / Math.min(8, Math.max(1, long.length)));
}

/** The word a story calls them by: "Oriel" for "Captain Oriel Vane", "Luna" for "☾ Luna ☾"; "" when no word in it is one. */
const calledBy = (name: string): string =>
  shortName(
    name
      .split(/\s+/)
      .filter((w) => /[\p{L}\p{N}]/u.test(w))
      .join(" "),
  )
    .split(" ")
    .at(-1) ?? "";

/** Whether a character goes by this: the whole name or a word of it, however it's typed ("gojo" for "Satoru Gojo", "zoe" for "🌙 Zoë 🌙"). */
function goesBy(name: string, called: string): boolean {
  const asked = fold(called).trim();

  return asked !== "" && [fold(name).trim(), fold(shortName(name)), ...(fold(name).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [])].includes(asked);
}

/** The words of a hello that opens anybody's chat ("Hey, how are you?", "Hola, ¿en qué puedo ayudarte?"), in the languages the site is in. */
const HELLO = new Set(
  "hi hey heya hiya hello yo sup there how are you u r doing today going is it s what whats up can may i help assist with good morning afternoon evening day nice to meet see again welcome back my love dear darling babe baby honey friend stranger oh um well im m a the your hola buenas buenos dias días tardes noches como cómo estas estás esta está que qué tal hoy en puedo ayudarte ayudar te oi olá ola bom boa dia tarde noite tudo bem vai você voce posso ajudar salut coucou bonjour bonsoir ça ca va comment vas allez vous tu puis je t vous aider hallo guten tag morgen abend wie geht gehts es dir ihnen kann ich helfen heute halo hai apa kabar selamat pagi siang sore malam ada yang bisa aku saya bantu".split(" "),
);

/** Whether an opening is enough to know somebody by: a line of its own, however short ("Tulips or trouble?"), and not only a hello. */
function telling(opening: readonly string[]): boolean {
  if (opening.some((w) => SIGN.test(w))) return opening.length >= 17;

  return opening.length >= 8 || opening.filter((w) => !HELLO.has(w)).length >= 2;
}

/** How often a text says this name, as a word of its own ("Al", not "also"). */
function timesNamed(text: string, name: string): number {
  if (!name) return 0;
  const said = escapeRegExp(name);

  return text.match(new RegExp(SIGN.test(name) ? said : `(?<![\\p{L}\\p{N}])${said}(?![\\p{L}\\p{N}])`, "giu"))?.length ?? 0;
}

/** Finds the character whose greeting opens a chat, by its index among them; null when none does. A mere hello counts only where the chat also says the name. */
function greetingMatcher(characters: readonly ExportCharacter[]): (lines: readonly Pick<ExportLine, "text">[]) => number | null {
  // Once for all the chats: an account can have thousands of them.
  const known = characters.map((c) => ({ greeting: words(c.greeting), called: calledBy(c.name) }));

  return (lines) => {
    // The second line counts too: two lines sent in one second can come out of the file the other way round.
    const opening = lines.slice(0, 2).map((l) => words(l.text)).filter((w, i) => i === 0 || telling(w));
    const all = lines.slice(0, 60).map((l) => l.text).join("\n");
    let best: { i: number; score: number; named: number } | null = null;

    for (const [i, { greeting, called }] of known.entries()) {
      if (!greeting.length) continue;

      const score = Math.max(...opening.map((o) => alike(greeting, o)), 0);

      if (score < 0.75) continue;

      // Two characters with one greeting (a copy of a character is a character too): the one the chat talks about.
      const named = timesNamed(all, called);

      if (!named && !telling(greeting)) continue;

      if (!best || score > best.score + 0.05 || (score > best.score - 0.05 && named > best.named)) best = { i, score, named };
    }

    return best?.i ?? null;
  };
}

/** What opens a sentence or an *action* and is nobody's name. */
const NOT_NAMES = new Set(
  "He She They It You We The A An His Her Their My Your Our As But And Then With When While After Before For From In On At If So Or Not No Yes Oh Well Hey Hi Hello What Why How Who Where This That There Here Now Just Maybe Okay Ok Suddenly Finally Slowly Quietly Softly Gently Carefully Eventually Immediately Without Still Once Both One Every Each Some All Later Meanwhile Everything Everyone Everybody Something Someone Somebody Nothing Nobody Anyone Today Tonight Tomorrow Yesterday Sometimes People Time Life Love Mom Mum Dad Rain Snow Wind Thunder Lightning Smoke Steam Light Sunlight Moonlight Darkness Footsteps Laughter Music Silence Another Neither Nor Yet Also Even Only".split(" "),
);

/** The same in the site's other languages. Some are names in English ("Ella", "Dan"), and then an English verb follows. */
const NOT_NAMES_ELSEWHERE = new Set(
  [
    "Él Ella Ello Ellos Ellas Se Te Me Le Les Lo La Los Las El Un Una Su Sus Mi Mis Tu Tus Con Sin Cuando Mientras Luego Entonces Después Pero Lentamente Despacio Suavemente Silencio",
    "Ele Ela Eles Elas Os As Um Uma Seu Sua Seus Suas Você Com Sem Quando Enquanto Depois Então Mas Devagar Silêncio",
    "Il Elle Ils Elles On Une Son Sa Ses Mon Ma Mes Ton Ta Tes Avec Sans Quand Pendant Puis Ensuite Alors Mais Et Soudain Lentement Doucement",
    "Er Sie Es Der Die Das Den Dem Ein Eine Sein Seine Ihr Ihre Wir Du Mein Meine Dein Deine Mit Ohne Als Wenn Während Dann Und Aber Langsam Plötzlich Leise Stille",
    "Dia Ia Mereka Kamu Kau Dan Dengan Tanpa Saat Ketika Sambil Lalu Kemudian Setelah Tapi Perlahan Tiba-tiba",
  ]
    .join(" ")
    .split(" "),
);

/** "I": who tells it, not who it's told of. */
const SELF = new Set("I Je Yo Eu Ich Aku Saya Gue".split(" "));

/** What a character does in a story told in English: said of a person, hardly ever of "Everything" or "Tonight". */
const DOES =
  "smiles|smirks|grins|laughs|chuckles|giggles|nods|shrugs|sighs|looks|glances|stares|watches|gazes|blinks|winks|leans|turns|tilts|steps|walks|runs|sits|stands|kneels|rises|raises|lifts|lowers|reaches|takes|holds|grabs|pulls|pushes|puts|places|sets|wraps|crosses|folds|shakes|rolls|bites|pauses|hesitates|freezes|frowns|blushes|swallows|breathes|exhales|inhales|whispers|murmurs|mutters|says|asks|answers|replies|calls|adds|speaks|opens|closes|moves|follows|touches|brushes|taps|pats|hugs|waves|points|settles|stretches|yawns|smiled|smirked|grinned|laughed|chuckled|giggled|nodded|shrugged|sighed|looked|glanced|stared|watched|gazed|blinked|winked|leaned|leant|turned|tilted|stepped|walked|sat|stood|knelt|rose|raised|lifted|lowered|reached|took|held|grabbed|pulled|pushed|placed|wrapped|crossed|folded|shook|rolled|bit|paused|hesitated|froze|frowned|blushed|swallowed|breathed|exhaled|inhaled|whispered|murmured|muttered|said|asked|answered|replied|called|added|spoke|opened|closed|moved|followed|touched|brushed|tapped|patted|hugged|waved|pointed|settled|stretched|yawned";
const DOING = new Set(DOES.split("|"));
/** The same after "I": "smile", "watch". */
const DO = [...DOING].filter((w) => w.endsWith("s")).map((w) => w.replace(/(?<=ch|sh|ss)es$|s$/, "")).join("|");

/** "Smiles", "Leaning": an *action* that leaves out who does it. */
function isDoing(word: string): boolean {
  const w = word.toLowerCase();
  const stem = w.endsWith("ing") ? w.slice(0, -3) : "";

  // "Rose" is somebody.
  return w !== "rose" && (DOING.has(w) || (stem !== "" && [`${stem}s`, `${stem}es`, `${stem.slice(0, -1)}s`].some((does) => DOING.has(does))));
}

/** Who an *action* opens with, in any language: "*Marisol sonríe*". */
const OPENS_AN_ACTION = /(?<![^\s"“(])\*+(\p{Lu}[\p{L}'’-]{0,19})\s+(\p{Ll}[\p{L}'’-]*)/gu;
/** Who does something at the start of a sentence, in English: "Marisol looks up", "I look up". */
const DOES_SOMETHING = new RegExp(`(?:^|[.!?"”…]\\s*|\\n)(?:(\\p{Lu}[\\p{L}'’-]{1,19})\\s+(${DOES})|(I)\\s+(?:${DO}|${DOES}))\\b`, "gu");

/** How often each word does something in these texts: names, "I", and what's done where nobody is named ("Smiles"). */
function doers(texts: readonly string[], ways = [OPENS_AN_ACTION, DOES_SOMETHING]): Map<string, number> {
  const seen = new Map<string, number>();

  for (const text of texts)
    for (const [, first, next, i] of ways.flatMap((does) => [...text.matchAll(does)])) {
      const word = i ?? (/^J['’]/.test(first) ? "Je" : first.replace(/['’](?:s|m|ll|d|ve)$/, ""));
      const who = SELF.has(word) ? "I" : word;

      if (who !== "I" && (who.length < 2 || NOT_NAMES.has(who) || (NOT_NAMES_ELSEWHERE.has(who) && !DOING.has(next)))) continue;

      seen.set(who, (seen.get(who) ?? 0) + 1);
    }

  return seen;
}

/**
 * What the lines call the character when nothing else says: the one who keeps doing things in them. "" when nothing is
 * sure enough, since a blank asks the person who it was and a wrong name goes in front of every line: when nobody does
 * most of it (a group), when "I" opens more of the *actions* (the name is then a brother's), when a long chat hardly says
 * it, when the character's lines write the word small as often as not ("everything"), or when it's who the person plays.
 */
function guessName(lines: readonly ExportLine[]): string {
  const by = (who: WhoSaid) => lines.filter((l) => l.who === who).map((l) => l.text);
  const [theirs, mine] = [by("them"), by("you")];
  const small = new Map<string, number>();

  for (const text of theirs) for (const [word] of text.matchAll(/(?<!\p{L})\p{Ll}[\p{L}'’-]*/gu)) small.set(word, (small.get(word) ?? 0) + 1);

  const [acts, played] = [doers(theirs, [OPENS_AN_ACTION]), doers(mine)];
  const told = [...doers(theirs)].filter(([word, n]) => word === "I" || (played.get(word) ?? 0) * 3 < n);
  const all = told.reduce((sum, [, n]) => sum + n, 0);
  const [name, times] = told.filter(([word]) => word !== "I" && !isDoing(word)).sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const most = times >= 2 && times * 2 > all && times * 20 >= theirs.length && (acts.get(name) ?? 0) >= (acts.get("I") ?? 0);

  return most && (small.get(name.toLowerCase()) ?? 0) * 3 <= times ? name : "";
}

/* ------------------------------------------------------------------------------------------------------------ *
 * Who said it
 * ------------------------------------------------------------------------------------------------------------ */

/** How unlikely one side is to follow the other after this long (seconds; null: the times are unknown). */
function step(from: WhoSaid, to: WhoSaid, gap: number | null): number {
  // A reply comes within seconds. A person reads and types first.
  if (from === "you" && to === "them") return gap === null || gap <= 30 ? 0 : gap <= 180 ? 0.6 : 1.4;

  if (from === "them" && to === "you") return gap === null || gap >= 8 ? 0.1 : gap >= 4 ? 0.5 : gap >= 2 ? 1.2 : 2.4;

  if (from === "them" && to === "them") return 1.7; // another draw of the same reply, or the person's line is missing

  return 2.1; // two of the person's lines in a row: the reply between them is missing
}

/** How unlikely this side is to have written this line, before the chat's own habits are known. */
function wrote(who: WhoSaid, text: string, narrated: RegExp | null): number {
  const long = text.length;
  let cost = who === "them" ? (long < 40 ? 0.35 : 0) : long > 400 ? 0.7 : long > 180 ? 0.3 : 0;

  // The character is told of by name ("Marisol looks up"); the person hardly ever tells of themselves that way.
  if (who === "you" && narrated?.test(text)) cost += 0.8;

  return cost;
}

/** What two writers differ in: how much they write, whether they narrate, quote, start small, end with a mark. */
const habits = (text: string): boolean[] => [
  text.length > 60,
  text.length > 160,
  text.length > 400,
  /^[*_]/.test(text),
  /\*[^*]+\*/.test(text),
  /["“]/.test(text),
  /^\p{Ll}/u.test(text),
  /[.!?…*"”]$/.test(text),
  text.includes("\n"),
];

type Step = (from: WhoSaid, to: WhoSaid, gap: number | null) => number;

/** The likeliest run of sides, given what each line costs either side and what each step between lines costs. */
function likeliest(gaps: readonly (number | null)[], cost: readonly (readonly [number, number])[], stepCost: Step): WhoSaid[] {
  const back: [WhoSaid, WhoSaid][] = [];
  let them = cost[0][0];
  let you = cost[0][1] + 1.6; // a chat opens with the character

  for (let i = 1; i < cost.length; i++) {
    const best = (to: WhoSaid): [number, WhoSaid] => {
      const a = them + stepCost("them", to, gaps[i]);
      const b = you + stepCost("you", to, gaps[i]);

      return a <= b ? [a, "them"] : [b, "you"];
    };

    const [t, tFrom] = best("them");
    const [y, yFrom] = best("you");
    back.push([tFrom, yFrom]);
    them = t + cost[i][0];
    you = y + cost[i][1];
  }

  const out: WhoSaid[] = new Array(cost.length);
  out[cost.length - 1] = them <= you ? "them" : "you";

  for (let i = cost.length - 1; i > 0; i--) out[i - 1] = back[i - 1][out[i] === "them" ? 0 : 1];

  return out;
}

const log = (gap: number) => Math.log(Math.max(0, gap) + 0.5);

/** This chat's own pace, from a guess at the sides: how often each side follows the other, and after how long. */
function pace(sides: readonly WhoSaid[], gaps: readonly (number | null)[]): Step {
  const of = new Map<string, { n: number; mean: number; sd: number }>();

  for (const from of ["them", "you"] as const)
    for (const to of ["them", "you"] as const) {
      const xs: number[] = [];
      let n = 0;

      for (let i = 1; i < sides.length; i++) {
        if (sides[i - 1] !== from || sides[i] !== to) continue;
        n++;
        const gap = gaps[i];

        if (gap !== null) xs.push(log(gap));
      }

      // Four imagined steps at an ordinary pace keep a pair seen once or twice from being taken for a rule.
      const usual = from === "you" ? log(4) : to === "you" ? log(40) : log(12);
      const mean = (xs.reduce((a, x) => a + x, 0) + 4 * usual) / (xs.length + 4);
      const sd = Math.sqrt((xs.reduce((a, x) => a + (x - mean) ** 2, 0) + 4 * 1.2 ** 2) / (xs.length + 4));
      of.set(`${from}>${to}`, { n, mean, sd: Math.max(sd, 0.4) });
    }

  return (from, to, gap) => {
    const p = of.get(`${from}>${to}`)!;
    const out = p.n + of.get(`${from}>${to === "you" ? "them" : "you"}`)!.n;
    const often = -Math.log((p.n + (from === to ? 2 : 4)) / (out + 6));

    return often + (gap === null ? 0 : Math.min(6, 0.5 * ((log(gap) - p.mean) / p.sd) ** 2 + Math.log(p.sd)));
  };
}

const HABIT_WEIGHT = 0.8; // the habits overlap (a long line is also a longish one), so none counts in full
const LEARN_FROM = 8; // a chat shorter than this shows no habits
const ROUNDS = 6;

/**
 * Who said each line, for an export that doesn't say (pure). A chat opens with the character and the two mostly take turns;
 * where they don't (another draw of a reply, a line the export lost), the time between lines and how each side writes put
 * it back in step. Both are learned from the chat itself: a first guess, then the pace and the habits that guess shows,
 * then a better guess. It's the likeliest run over the whole chat, so one odd line can't flip everything after it.
 */
export function whoSaid(lines: readonly { text: string; at: number }[], name = ""): WhoSaid[] {
  if (!lines.length) return [];
  const called = calledBy(name).replace(/[^\p{L}\p{N}]/gu, ".");
  const narrated = called ? new RegExp(`(?:^|[.!?*]\\s*)${called}\\s+\\p{Ll}+(?:s|ed)\\b`, "u") : null;
  const gaps = lines.map((l, i) => (i && l.at && lines[i - 1].at ? (l.at - lines[i - 1].at) / 1000 : null));
  const start = lines.map((l): [number, number] => [wrote("them", l.text, narrated), wrote("you", l.text, narrated)]);
  let sides = likeliest(gaps, start, step);

  if (lines.length < LEARN_FROM) return sides;
  const seen = lines.map((l) => habits(l.text));
  const timed = gaps.some((g) => g !== null);

  for (let round = 0; round < ROUNDS; round++) {
    const share = (who: WhoSaid) => {
      const own = seen.filter((_, i) => sides[i] === who);

      return seen[0].map((_, k) => (own.filter((h) => h[k]).length + 1) / (own.length + 2));
    };

    const [them, you] = [share("them"), share("you")];
    const unlike = (h: boolean[], p: number[]) => HABIT_WEIGHT * h.reduce((n, on, k) => n - Math.log(on ? p[k] : 1 - p[k]), 0);
    const cost = seen.map((h, i): [number, number] => [start[i][0] + unlike(h, them), start[i][1] + unlike(h, you)]);
    const next = likeliest(gaps, cost, timed ? pace(sides, gaps) : step);

    if (next.every((w, i) => w === sides[i])) break;
    sides = next;
  }

  return sides;
}

/* ------------------------------------------------------------------------------------------------------------ *
 * The whole export
 * ------------------------------------------------------------------------------------------------------------ */

/** Where a line with no time sorts: after every line that has one. */
const NEVER = 1e16;

/** An opening line this long (in words) is a greeting somebody wrote, more likely than a line from a chat that lost its start. */
const WHOLE_GREETING = 12;

/** Whether a chat opens with a whole greeting that isn't this character's. */
function opensAsAnother(lines: readonly ExportLine[], c: ExportCharacter): boolean {
  const greeting = words(c.greeting);
  const opening = words(lines[0].text);

  return lines[0].who === "them" && opening.length >= WHOLE_GREETING && alike(greeting, opening) < 0.4;
}

/** Collects an export's records, file by file, and puts the chats together at the end. */
export function exportReader(): { file(name: string): { push(text: string): void; end(): void }; done(): CaiExport | null } {
  const characters = new Map<string, ExportCharacter>();
  const raws = new Map<string, Raw[]>();
  // A ZIP can hold a file twice: a turn read before isn't another turn.
  const seen = new Set<string>();

  const visit = (v: unknown, file: string, chat: string, depth: number): void => {
    if (depth > 8) return;

    if (Array.isArray(v)) {
      for (const x of v) visit(x, file, chat, depth + 1);

      return;
    }

    if (!isObj(v)) return;
    const m = messageOf(v);

    if (m) {
      const key = m.chat || chat || file;

      // Only what couldn't be two turns alike: a time or a real id, not a version counted 0, 1, 2.
      if (m.at || m.draw.length > 8) {
        const same = `${key}|${m.at}|${m.draw}|${m.text}`;

        if (seen.has(same)) return;

        seen.add(same);
      }

      const list = raws.get(key);

      if (list) list.push(m);
      else raws.set(key, [m]);

      return;
    }

    const c = characterOf(v, file);

    // The same record twice is one character; two that share a name and a greeting (a copy, rewritten) are two.
    if (c) characters.set(JSON.stringify(c), c);

    // An older export nests a chat's messages under the chat ("histories": [{ external_id, msgs: […] }]).
    const own = chatId(v) || ([v.msgs, v.messages, v.turns].some(Array.isArray) ? id(v.external_id) : "");

    for (const x of Object.values(v)) if (typeof x === "object" && x !== null) visit(x, file, own || chat, depth + 1);
  };

  return {
    file: (name) => jsonRecords((v) => visit(v, name, "", 0)),
    done() {
      if (!raws.size && !characters.size) return null;
      const made = [...characters.values()];
      const greetedBy = greetingMatcher(made);
      const chats: ExportChat[] = [];

      for (const [id, list] of raws) {
        // The file isn't in time order. A line with no time goes last, in the file's order: nothing says where it was.
        const sorted = [...list].sort((a, b) => (a.at || NEVER) - (b.at || NEVER));
        const opener = greetedBy(sorted);
        const known = opener === null ? "" : made[opener].name;
        const told = sorted.every((m) => m.who !== null);
        const sides = told ? [] : whoSaid(sorted, known);
        const lines = sorted.map((m, i) => ({ text: m.text, at: m.at, who: m.who ?? sides[i] }));
        // The person's own "hello" is no greeting of a character's: then nothing says who it was but the lines.
        const greeted = opener !== null && lines[0].who === "you" && !telling(words(made[opener].greeting)) ? null : opener;
        const called = greeted === null ? guessName(lines) : known;
        // A long chat can have lost its greeting: then the character of theirs that goes by the name the lines use, if only
        // one does. Not when it opens as somebody's greeting does, but not theirs: that's another character by that name.
        const named = greeted === null && called ? made.flatMap((c, i) => (goesBy(c.name, called) ? [i] : [])) : [];
        const character = named.length === 1 && !opensAsAnother(lines, made[named[0]]) ? named[0] : greeted;

        chats.push({ id, lines, character, greeted, name: character === null ? called : made[character].name, told });
      }

      // The one they talked in last first: it's the one they came for.
      chats.sort((a, b) => lastAt(b) - lastAt(a) || b.lines.length - a.lines.length);

      return { characters: made, chats };
    },
  };
}

export const lastAt = (c: ExportChat): number => c.lines.findLast((l) => l.at)?.at ?? 0;
export const firstAt = (c: ExportChat): number => c.lines[0]?.at ?? 0;

/** An export's files as text, for tests. */
export function readExport(files: readonly { name: string; text: string }[]): CaiExport | null {
  const reader = exportReader();

  for (const f of files) {
    const r = reader.file(f.name);
    r.push(f.text);
    r.end();
  }

  return reader.done();
}

/**
 * The same chat as being with `name`: one of the characters they made when that's who it names (in full, or by a word of
 * it), else somebody the file has no record of. When two of theirs share it, the one whose greeting opened the chat; with
 * nothing to tell them apart, neither.
 */
export function renamed(chat: ExportChat, name: string, characters: readonly ExportCharacter[]): ExportChat {
  const those = (is: (c: ExportCharacter) => boolean) => characters.flatMap((c, i) => (is(c) ? [i] : []));
  const full = those((c) => fold(c.name).trim() === fold(name).trim());
  const named = full.length ? full : those((c) => goesBy(c.name, name));
  const greeted = chat.greeted !== null && named.includes(chat.greeted) ? chat.greeted : null;

  return { ...chat, name, character: greeted ?? (named.length === 1 ? named[0] : null) };
}

/** The same chat with the two sides the other way round, for when they were worked out wrong: a name guessed from the wrong side's lines is guessed again. */
export function swapSides(chat: ExportChat): ExportChat {
  const lines = chat.lines.map((l): ExportLine => ({ ...l, who: l.who === "them" ? "you" : "them" }));
  const guessed = chat.character === null && chat.name === guessName(chat.lines);

  return { ...chat, lines, name: guessed ? guessName(lines) : chat.name };
}

export type ChatFound = { chat: ExportChat; /** The first line that has the words; null when only the name does. */ line: number | null };

/** A line as the page shows it: the marks around *actions* gone, one space at a time. */
export const plainText = (text: string): string => text.replace(/[*_]/g, "").replace(/\s+/g, " ").trim();

/** The same as somebody would type it from memory, for comparing: small letters and straight quotes. */
export const asTyped = (text: string): string => plainText(text).replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').toLowerCase();

/** The chats with these words in them, or in who they were with; every chat when nothing is asked. */
export function searchChats(chats: readonly ExportChat[], asked: string): ChatFound[] {
  const q = asTyped(asked);

  if (!q) return chats.map((chat) => ({ chat, line: null }));

  return chats.flatMap((chat) => {
    const line = chat.lines.findIndex((l) => asTyped(l.text).includes(q));

    return line >= 0 || asTyped(chat.name).includes(q) ? [{ chat, line: line >= 0 ? line : null }] : [];
  });
}

/** The day a line was written, where the person is: "2026-03-14". */
function dayOf(at: number): string {
  if (!at) return "";

  const d = new Date(at);

  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

/** A chat as plain text, each message after who said it, the way a person would keep it: `labels` is what each side is called. */
export function chatText(chat: ExportChat, labels: Record<WhoSaid, string>): string {
  let last = "";
  const out: string[] = [];

  for (const l of chat.lines) {
    const d = dayOf(l.at);

    if (d && d !== last) {
      out.push(`${out.length ? "\n" : ""}— ${d} —`);
      last = d;
    }

    out.push(`${labels[l.who]}: ${l.text}`);
  }

  return out.join("\n");
}

/** A character's record as the labelled fields the importer already reads (lib/import-character.ts). */
export function characterText(c: ExportCharacter): string {
  return [
    ["Name", c.name],
    ["Tagline", c.title],
    ["Description", c.description],
    ["Greeting", c.greeting],
    ["Definition", c.definition],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

/** The most of a chat that /import is handed: as much as its box holds (lib/import-character.ts IMPORT_TEXT_MAX). */
const HANDOFF_MAX = 200_000;
/** The most of each of a chat's last two lines its short form starts from: both fit its box (lib/brought.ts LEFT_OFF_MAX). */
const LAST_WORDS_MAX = 260;

/**
 * What one page leaves for /import (IMPORT_HANDOFF_KEY): who they are, as labelled fields, and what was said. `leftOut` is
 * how many characters from the middle of a very long chat `history` goes without; `leftOff`, where the chat stopped
 * (lastExchange), for the short form there.
 */
export type ImportHandoff = { text: string; history: string; leftOut?: number; leftOff?: string };

/** The end of a line, from where a sentence starts if one does in time. */
function endOf(text: string, max: number): string {
  if (text.length <= max) return text;

  const tail = text.slice(-max).replace(/^[\uDC00-\uDFFF]/, "");
  const start = /[.!?…。！？]["”’)」』]*\s*/.exec(tail);

  return start && start.index + start[0].length <= max / 2 ? tail.slice(start.index + start[0].length) : `…${tail}`;
}

/** Where a chat stopped: its last line and the one it answered, the end of each. `say` puts a line in the page's words. */
export function lastExchange(chat: ExportChat, say: (who: WhoSaid, words: string) => string): string {
  const last = chat.lines.findLast((l) => plainText(l.text));
  const before = chat.lines.findLast((l) => l.who !== last?.who && plainText(l.text));

  return [before, last].flatMap((l) => (l ? [say(l.who, endOf(plainText(l.text), LAST_WORDS_MAX))] : [])).join("\n");
}

/**
 * A chat for /import: the character's own record when the person made them, else only their name. How they said hello in
 * this chat is not handed on as their greeting: the builder puts a greeting on the character's public page, and that line
 * was written to one person. It still goes along inside the chat, which stays between the two of them. A chat longer than
 * the box is cut the way its reader cuts it (lib/import-history.ts historySource): how it began, and how things stand now.
 */
export function chatHandoff(chat: ExportChat, character: ExportCharacter | null): ImportHandoff {
  const said = chatText(chat, { them: chat.name, you: "You" });
  const history = startAndEnd(said, HANDOFF_MAX);

  return { text: character ? characterText(character) : `Name: ${chat.name}`, history, leftOut: said.length - history.length };
}
