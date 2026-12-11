/**
 * Engine v7 (#2906): a want met on what it means, not only on a word both sheets share. A want like "Someone who laughs
 * at the wrong moment too" never shares a word with a sheet that says "witty, deadpan", so under v6 the house cast's
 * wants (written as little scenes, not keywords) were met on 7% of their dates. Here each word belongs to the themes it
 * is about, and a want is met when what the other character *is* (traits, bio, appearance) shares one of its themes.
 *
 * Words only, free and deterministic (no model call, the same answer on every replay). A stem matches a word that
 * starts with it ("cook" meets "cooking", "cookbook"); an entry with "=" in front matches that word alone (where a prefix
 * would catch the wrong word: "read" would meet "ready"). Words are matched after cues()'s lowercasing and trailing-"s"
 * drop, so "puns" arrives as "pun".
 */

/** Each theme's stems. A word can be in more than one theme (a "climb" is an adventure and a view from the top). */
export const WANT_THEMES: Readonly<Record<string, readonly string[]>> = {
  humor: ["laugh", "funny", "=fun", "joke", "joker", "comed", "comic", "=wit", "witty", "witted", "humor", "humour", "=pun", "prank", "silly", "goof", "giggl", "banter", "playful", "absurd", "clown", "improv", "sarcas", "deadpan", "quip", "jester", "punchline"],
  food: ["cook", "chef", "=bake", "baker", "baking", "kitchen", "food", "recipe", "restaur", "dinner", "=taste", "tasting", "taster", "flavo", "cuisine", "pastr", "bread", "spice", "spicy", "=feed", "=fed", "=eat", "eating", "=meal", "snack", "=soup", "noodle", "dumpling", "sommelier", "=wine", "=cafe", "coffee", "barista", "brunch", "=menu", "culinar", "chocolat", "cheese", "=pie", "grill", "=tea", "teahouse"],
  music: ["music", "=song", "songwrit", "=sing", "singer", "singing", "=band", "guitar", "piano", "drum", "violin", "cello", "=jazz", "vinyl", "concert", "=gig", "choir", "karaoke", "lyric", "melod", "compos", "=dj", "playlist", "opera", "=tune", "=hum", "humming", "orchestr", "saxophon", "trumpet", "ukulele"],
  books: ["=book", "bookish", "bookshop", "bookstore", "bookworm", "=read", "reader", "reading", "novel", "=poet", "poem", "poetry", "librar", "author", "writer", "=write", "writing", "=story", "storie", "storytell", "literat", "journal", "=tale", "anecdot", "memoir", "raconteur", "histor"],
  adventure: ["adventur", "travel", "explor", "=hike", "hiking", "hiker", "climb", "mountain", "roadtrip", "=trip", "=camp", "camping", "=wild", "spontan", "impuls", "=dare", "daring", "risk", "thrill", "skydiv", "=surf", "surfer", "surfing", "=sail", "sailing", "sailor", "wander", "nomad", "backpack", "=yes", "reckless", "chaotic", "chaos", "bold", "fearless", "=journey", "expedition", "voyag"],
  nature: ["garden", "=plant", "plants", "flower", "florist", "=tree", "forest", "=bird", "birder", "birdwatch", "ocean", "=sea", "seaside", "beach", "=lake", "river", "=star", "stargaz", "astronom", "telescop", "=sky", "=moon", "weather", "storm", "=park", "ranger", "outdoor", "nature", "botan", "=water", "watering", "greenhouse", "=moss", "fern", "mushroom", "orchard", "beekeep"],
  art: ["=art", "artist", "artsy", "paint", "=draw", "drawing", "sketch", "sculpt", "potter", "ceram", "design", "craft", "photo", "=film", "filmmak", "cinema", "movie", "theat", "actor", "actress", "=acting", "=stage", "=scene", "perform", "creativ", "=maker", "=knit", "knitting", "=sew", "sewing", "mural", "gallery", "museum", "calligraph", "comedy", "improv", "pause"],
  dance: ["dance", "dancer", "dancing", "ballet", "tango", "salsa", "waltz", "ballroom", "=lead", "=leads", "choreograph", "swing", "foxtrot"],
  curiosity: ["curious", "curiosit", "question", "=ask", "=asks", "asking", "listen", "interview", "journalist", "reporter", "detective", "research", "scien", "learn", "=nerd", "nerdy", "geek", "trivia", "=quiz", "puzzl", "follow-up", "inquisit", "attentive", "interested", "inquir", "investigat", "=how", "=why", "wonder"],
  calm: ["quiet", "=calm", "peace", "gentle", "=slow", "cozy", "cosy", "homebod", "introvert", "=soft", "softly", "meditat", "=yoga", "patien", "seren", "=chill", "mellow", "=pause", "silence", "silent", "=still", "stillness", "tranquil", "unhurried", "steady", "=hush"],
  care: ["caring", "=care", "=carer", "nurse", "nurtur", "=warm", "warmth", "gentle", "generous", "loyal", "=sweet", "tender", "thoughtful", "consider", "empath", "compassion", "=help", "helper", "helpful", "volunteer", "protect", "devot", "=kind", "kindness", "doting", "attentive", "=feed", "=fed", "=water", "=waters", "looks-after"],
  fixing: ["=fix", "fixer", "fixing", "repair", "=mend", "mended", "mending", "tinker", "engineer", "mechanic", "carpent", "=build", "builder", "broken", "=tool", "workshop", "handy", "restor", "electric", "plumb", "woodwork", "solder", "=gadget", "inventor", "invent"],
  honesty: ["honest", "blunt", "frank", "=direct", "truth", "candid", "sincere", "=lie", "=lying", "=liar", "critic", "=review", "reviewer", "straightforward", "unfiltered", "outspoken", "genuine"],
  games: ["=game", "gamer", "gaming", "chess", "compet", "rival", "rematch", "sport", "athlet", "tournament", "=win", "winner", "winning", "champion", "=bet", "poker", "=card", "=darts", "bowling", "trivia", "strateg", "boardgame", "arcade", "=score", "scrabble", "=quiz", "sore-loser"],
  wonder: ["magic", "trick", "illusion", "=wonder", "amaze", "astonish", "=gasp", "gasps", "surprise", "myster", "ghost", "paranormal", "haunt", "spook", "supernatural", "=myth", "legend", "believ", "tarot", "occult", "cryptid", "=fairy", "enchant", "marvel", "awe"],
  heights: ["height", "=top", "rooftop", "=roof", "tower", "climb", "mountain", "=view", "summit", "=high", "lookout", "balloon", "pilot", "=fly", "flying", "aviat", "skyline", "cliff", "steeplejack", "crane"],
  hosting: ["=host", "co-host", "hosting", "podcast", "radio", "broadcast", "presenter", "emcee", "=mc", "announcer", "showman", "storytell"],
  romance: ["romant", "romance", "flirt", "=heart", "charm", "sweetheart", "chivalr", "swoon", "passion", "letter-writ", "=letter", "candlelit", "serenad"],
  animals: ["=dog", "puppy", "=cat", "kitten", "=pet", "animal", "=vet", "veterinar", "horse", "=bird", "parrot", "zookeep", "=fish", "aquarium", "rescue"],
  order: ["=plan", "planner", "planning", "organi", "schedul", "tidy", "=neat", "punctual", "spreadsheet", "ledger", "precise", "meticul", "methodic", "=list", "itinerar", "logistic"],
};

/** The themes a word belongs to. */
function themesOfWord(word: string): string[] {
  const out: string[] = [];
  for (const [theme, stems] of Object.entries(WANT_THEMES)) {
    for (const stem of stems) {
      const hit = stem.startsWith("=") ? word === stem.slice(1) : word.startsWith(stem);
      if (hit) {
        out.push(theme);
        break;
      }
    }
  }
  return out;
}

/** Each theme in a set of words, with the first word that carried it (insertion order, so deterministic). */
export function themesOf(words: Iterable<string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const w of words) for (const t of themesOfWord(w)) if (!out.has(t)) out.set(t, w);
  return out;
}

/**
 * The other's word that meets a want on a shared theme, or null. `wantWords` and `otherWords` are cue sets (lib/engine.ts
 * cues()). Returns the other side's word, for the debrief ("met the want: deadpan").
 */
export function themeMatch(wantWords: Iterable<string>, otherWords: Iterable<string>): string | null {
  const wanted = themesOf(wantWords);
  if (!wanted.size) return null;
  const theirs = themesOf(otherWords);
  for (const theme of wanted.keys()) {
    const word = theirs.get(theme);
    if (word) return word;
  }
  return null;
}
