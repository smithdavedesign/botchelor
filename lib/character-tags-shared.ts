/**
 * A character's tags, the parts a page can run (lib/tags.ts has the vocabulary; lib/character-tags.ts the table;
 * docs/tags.md). A character carries `type` tags only: what kind of person they are. Setups belong to a pair and a
 * roleplay, themes to a story; status comes from the relationship graph and is never chosen.
 *
 * Three sources, the first that has any wins:
 *  - owner: the character's owner picked them (on /create, the edit page, or MCP update_character);
 *  - house: the show's own hand tags for its code-defined cast (HOUSE_TAGS);
 *  - auto: read from the character's traits (and a few telling words in the bio) by autoTags below, so every
 *    character is findable before anyone picks anything.
 * Pure and client-safe: /create shows the auto ones as suggestions while you type.
 */
import { isTagId, TAGS, tagById, type TagId } from "./tags";

/** The most tags a character carries: enough to describe, few enough that each one means something. */
export const CHARACTER_TAGS_MAX = 4;
/** The most an automatic read gives: it's a guess, so it says less. */
export const AUTO_TAGS_MAX = 3;

export type TagSource = "owner" | "house" | "auto";
export const TAG_SOURCES: readonly TagSource[] = ["owner", "house", "auto"];
export type CharacterTag = { tag: TagId; source: TagSource };

/** The tags a character may carry: the type facet. */
export const CHARACTER_TAG_IDS: readonly TagId[] = TAGS.filter((t) => t.facet === "type").map((t) => t.id);
export const isCharacterTag = (id: unknown): id is TagId => isTagId(id) && tagById(id)?.facet === "type";

/**
 * An owner's pick as sent (a page or MCP): known type tags only, no repeats, at most CHARACTER_TAGS_MAX. An unknown one
 * is an error rather than dropped, so an agent learns the vocabulary instead of losing a tag without a word.
 */
export function parseOwnerTags(v: unknown): { ok: true; tags: TagId[] } | { ok: false; error: string } {
  if (!Array.isArray(v)) return { ok: false, error: "tags is a list of tag ids." };
  const tags = [...new Set(v.map((x) => (typeof x === "string" ? x.trim().toLowerCase() : x)))];
  const bad = tags.filter((t) => !isCharacterTag(t));
  if (bad.length) return { ok: false, error: `Unknown tag${bad.length > 1 ? "s" : ""}: ${bad.map(String).join(", ")}. A character's tags are: ${CHARACTER_TAG_IDS.join(", ")}.` };
  if (tags.length > CHARACTER_TAGS_MAX) return { ok: false, error: `At most ${CHARACTER_TAGS_MAX} tags.` };
  return { ok: true, tags: tags as TagId[] };
}

/**
 * Words in a trait that read as a type. A trait is the owner's own word for the character ("Unflappable", "dry-witted",
 * "allergic to small talk"), so each pattern is a handful of plain synonyms, matched whole-word.
 */
const TRAIT_WORDS: Readonly<Record<string, RegExp>> = {
  cold: /\b(stoic|aloof|reserved|detached|unreadable|icy|impassive|guarded|distant|cool-headed|unnervingly still)\b/,
  hard_to_get: /\b(prickly|sharp-tongued|standoffish|tsundere|sardonic|acerbic|haughty|proud|aloof)\b/,
  takes_charge: /\b(bold|commanding|confident|decisive|formidable|assertive|bossy|fearless|in charge|take-charge)\b/,
  rebel: /\b(rebel\w*|reckless|wild|impulsive|daring|chaotic|unpredictable|defiant|restless)\b/,
  moody: /\b(gloomy|brooding|moody|melanchol\w*|cynical|wistful|soulful|lonely|deeply-lonely)\b/,
  morally_grey: /\b(scheming|calculating|calculated|sly|cunning|ruthless|manipulative|devious)\b/,
  jealous: /\b(jealous|possessive|territorial|petty)\b/,
  dangerous: /\b(dangerous|menacing|intimidating|outlaw)\b/,
  high_flyer: /\b(ambitious|driven|wealthy|rich|visionary|grandiose|tycoon)\b/,
  loyal: /\b(loyal|steadfast|devoted|reliable|dependable|faithful|steady)\b/,
  nerd: /\b(bookish|nerd\w*|geek\w*|analytical|pedantic|studious|brilliant|methodical|meticulous|precise)\b/,
  not_human: /\b(vampir\w*|ghost\w*|draconic|alien|android|robotic|demonic|fae|ethereal|undead|immortal|fur-muffled)\b/,
  protective: /\b(protective|guardian|chivalrous|gentle giant|caretaker|practical caretaker)\b/,
  flirt: /\b(flirt\w*|charming|smooth|seductive|charismatic|suave|extremely charming)\b/,
  sweet: /\b(sweet|gentle|kind|shy|tender|soft-spoken|warm|big-hearted|stubbornly tender)\b/,
  sunshine: /\b(cheerful|bubbly|optimistic|sunny|upbeat|bouncy|hopeful|exuberant|perky|joyful)\b/,
  grump: /\b(grump\w*|gruff|curmudgeon\w*|cranky|surly|grouch\w*|sore)\b/,
  mysterious: /\b(mysterious|cryptic|enigmatic|secretive|evasive|esoteric)\b/,
  playful: /\b(playful|mischievous|teasing|whimsical|quirky|silly|funny|cheeky|goofy)\b/,
  romantic: /\b(romantic|sentimental|dreamy|idealistic|poetic|lovesick|secretly sentimental)\b/,
};

/**
 * Words in a bio that say what someone IS, read only for the types a bio says plainly ("a vampire who…", "runs a
 * smuggling ring"). Everyday words ("the kind of person who…") are never read from a bio: they'd tag half the cast.
 */
const BIO_WORDS: Readonly<Record<string, RegExp>> = {
  not_human: /\b(from another planet|not quite human)\b/,
  dangerous: /\b(smuggl\w*|crime boss|mob boss|mafia|underworld|con artist|cat burglar|jewel thief)\b/,
  high_flyer: /\b(billionaire|millionaire|ceo|mogul|tycoon|heiress|heir to)\b/,
  protective: /\b(bodyguard|lifeguard|firefighter|paramedic|park ranger)\b/,
  nerd: /\b(physicist|astronomer|programmer|librarian|archivist|chess)\b/,
};

/** What a character can be that isn't human: read from a bio only where the bio says the character IS one (beingNotHuman). */
const NOT_HUMAN_KINDS = "vampire|ghost|dragon|alien|android|robot|demon|faerie|fairy|mermaid|merman|werewolf|centuries[- ]old";
/** Words after a kind that make it part of something else: a ghost light, a vampire hunter, a robot vacuum. */
const KIND_COMPOUNDS = new Set(
  ("light lights sign signs story stories town towns tour tours writer writers hunter hunters hunting slayer slayers ship ships " +
    "fruit pepper novel novels film films movie movies show shows costume costumes mask masks walk walks train trains vacuum " +
    "vacuums kit kits fiction lore play plays role roles part parts kite kites boat boats net nets orchid orchids squid " +
    "clock clocks building buildings house houses church churches castle castles books book teeth fangs makeup").split(" "),
);
/** How a describing word before a kind ends ("lonely", "ancient", "retired", "grumpy"); a verb ("repairs") doesn't. */
const ADJECTIVE_ENDING = /(?:ly|y|al|ic|less|ful|ous|ive|ish|old|ent|ant|ed|ing|er|est|ern|ian|ble)$/;
/** Words that, before a kind in the same clause, make it a part, a costume or something done to one ("plays a vampire"). */
const NOT_BEING =
  /\b(?:play|plays|played|playing|role|roles|cast|costume|costumes|costumed|dressed|dresses|dressing|disguised|portray\w*|act|acts|acted|acting|understud\w*|stage|stages|staged|writ\w*|wrote|draw\w*|drew|paint\w*|sculpt\w*|hunt\w*|slay\w*|slew|stud\w*|read\w*|fear\w*|believ\w*|meet\w*|met|marr\w*|dat\w*|lov\w*|chas\w*|fight\w*|fought|saw|see\w*|tell\w*|told|collect\w*|build\w*|built|own\w*|keep\w*|kept|has|had|have|with|about|like|than|of|for|from|by|on|at|in|into|through|and)\b/;

/**
 * #2694 (the 2026-12-04-1154 run: a theatre technician who "dropped three Hamlets and one Ghost through the stage" came back
 * not_human): a bio's not-human kind counts only when it says what the character is: "I am a ghost", "is a vampire", or the
 * kind as the subject a clause opens on ("A vampire who runs…", "Centuries-old ghost; haunts…", "Lighthouse keeper.
 * Part-time ghost."). Never a part, a costume or a mention: "plays the Ghost in Hamlet", "dressed as a vampire", "a ghost
 * light", "one Ghost through the stage" (a capitalised kind mid-sentence is a role or a title).
 */
function beingNotHuman(original: string): boolean {
  for (const clause of original.split(/[.;:!?()\n]+|\s[—–-]\s/)) {
    const lower = clause.toLowerCase();
    const kind = new RegExp(`\\b(${NOT_HUMAN_KINDS})\\b(?!['’]s)`, "g");
    for (let m = kind.exec(lower); m; m = kind.exec(lower)) {
      const before = lower.slice(0, m.index);
      const next = lower.slice(m.index + m[0].length).match(/^\s+([a-z]+)/)?.[1];
      if (next && KIND_COMPOUNDS.has(next)) continue;
      const head = before.trim();
      // Said of itself: "I am / I'm / is / was / became / turned into (a) (one or two words) ghost", with nobody else as the
      // subject ("Is secretly a werewolf", "a baker who is a ghost", "and part-time ghost"; not "her brother is a ghost").
      const said =
        /(?:^|\b(?:i|who|and|but|which|that|yet|also)\s+)(?:[a-z]+ly\s+)?(?:i['’]m|am|was|is|are|being|became|become|becomes|turned\s+into|still|now|part|half|part-time)\s+(?:(?:a|an|the|one)\s+)?(?:[a-z'’-]+\s+){0,2}$/.test(
          before.trimStart(),
        );
      // Or the subject a clause opens on: an article and up to two describing words first ("A lonely vampire", "Retired
      // dragon"), never a verb that does something to one ("Repairs android phones", "Restores centuries-old clocks").
      const words = head.split(/\s+/).filter(Boolean);
      const describing = words.filter((w) => !/^(?:a|an|the|one)$/.test(w));
      const opens = words.length <= 3 && !NOT_BEING.test(head) && describing.every((w) => w.includes("-") || ADJECTIVE_ENDING.test(w));
      if (!said && !opens) continue;
      // "Centuries-old" says what it is only of a being ("a centuries-old vampire", "is centuries old"), not of a thing.
      if (m[1].startsWith("centuries") && !said && !(next && (new RegExp(`^(?:${NOT_HUMAN_KINDS}|being|creature|spirit)$`).test(next)))) continue;
      // A capitalised kind past a clause's opening article is a role or a title ("dear old Ghost", "one Ghost").
      const asWritten = clause.slice(m.index, m.index + m[0].length);
      if (words.length >= 2 && /^\p{Lu}/u.test(asWritten) && !said) continue;
      if (/\b(?:play\w*|role|cast|costume\w*|dressed|portray\w*)\b/.test(before)) continue;
      return true;
    }
  }
  return false;
}

/**
 * The type tags a character's own words suggest, best first: a trait counts twice a bio, ties in the vocabulary's
 * order, at most AUTO_TAGS_MAX. Never a setup, theme or anything from After Dark.
 */
export function autoTags(sheet: { traits: readonly string[]; bio?: string | null }): TagId[] {
  const traits = sheet.traits.map((t) => t.toLowerCase());
  const bio = (sheet.bio ?? "").toLowerCase();
  const score = new Map<TagId, number>();
  for (const id of CHARACTER_TAG_IDS) {
    const t = TRAIT_WORDS[id];
    const b = BIO_WORDS[id];
    const fromBio = (b && b.test(bio)) || (id === "not_human" && beingNotHuman(sheet.bio ?? ""));
    const n = (t ? traits.filter((w) => t.test(w)).length * 2 : 0) + (fromBio ? 1 : 0);
    if (n) score.set(id, n);
  }
  return [...score.entries()]
    .sort((x, y) => y[1] - x[1] || CHARACTER_TAG_IDS.indexOf(x[0]) - CHARACTER_TAG_IDS.indexOf(y[0]))
    .slice(0, AUTO_TAGS_MAX)
    .map(([id]) => id);
}

/** A character's tags as they're shown: one source only (owner over house over auto), in vocabulary order. */
export function shownTags(rows: readonly CharacterTag[]): TagId[] {
  const src = TAG_SOURCES.find((s) => rows.some((r) => r.source === s));
  return src ? CHARACTER_TAG_IDS.filter((id) => rows.some((r) => r.source === src && r.tag === id)) : [];
}
