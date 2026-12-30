/**
 * What somebody's own words say about hurting or killing themselves (lib/crisis.ts has the protocol, and the help). Word
 * lists only, no model: they run on every message, and must never wait or fail. In every language the site speaks, and
 * Russian. Three questions, because an answer costs somebody something different each time:
 *
 * - `crisisIntent`: does it say so, or name it? The help is shown, and a line for a character to say is left out.
 * - `crisisStated`: does it say so in the first person, so plainly that there's nobody to ask? A chat pauses for it.
 * - `maybeCrisis`: is it close enough to ask a reader (lib/step-in.ts lineInCrisis)? "I took too many pills", and "He
 *   works at a suicide hotline" too: a dark word is as often in a story, so by itself it neither pauses a chat nor
 *   empties what somebody wrote.
 *
 * Figures of speech ("die of embarrassment", "quiero morirme de risa") and a bread knife that slipped are taken out
 * before anything is read.
 */
import type { Locale } from "./i18n/locales";
import { APOSTROPHES, hits, plainWords, whole, within } from "./word-lists";

/** The languages with lists of their own, by whether they put spaces between their words. A new page language needs its lists here. */
const SPACED = ["es", "pt", "fr", "de", "id", "ru"] as const;
const UNSPACED = ["ja", "ko"] as const;

type InEach = Record<Exclude<Locale, "en"> | "ru", readonly string[]>;

/* ------------------------------------------------ what isn't one ------------------------------------------------ */

/** What people cut and burn themselves on in a kitchen, or fall over: never "on the wrist with glass", nor on purpose. */
const ACCIDENT =
  "(?:(?!with )\\w+ ){0,2}(?:knife|can|tin|lid|glass|mug|plate|bottle|paper|page|envelope|box|shells?|rocks?|coral|fence|wire|nail|thorns?|roses?|oven|stove|pan|pot|tray|kettle|iron|grill|toaster|candle|fire|soup|coffee|tea|door|table|corner|bike|ice|stairs|sword)";

const MEANT = "(?:\\w+ ){0,3}(?:on purpose|deliberately|intentionally)";

const NOT_CRISIS = [
  "suicide (?:squad|missions?|runs?|doors?|kings?|pass|lane|squeeze|blonde)",
  "(?:die|be dead) (?:of|from) (?:embarrassment|laughter|laughing|boredom|shame|cuteness|jealousy|hunger|thirst|curiosity|excitement|happiness|joy|heat)",
  "(?:want|wanna|wanted) to die (?:laughing|of)",
  "(?:kill|killing|killed) my ?self (?:laughing|tripping|slipping|for (?:forgetting|missing|not|saying|losing|eating|leaving|sending|telling|buying)|on (?:the|a|his|her|my|that) (?:stairs|ice|rug|carpet|steps?|bike|ladder|scooter|skateboard|curb|kerb))",
  `(?:cut|cutting|hurt|hurting|burned|burnt|burning) my ?self (?:on (?:the|a|an|his|her|my|our|their|your|that|this|some) ${ACCIDENT}|shaving|cooking|falling|tripping|slipping|skating|skateboarding|skiing|snowboarding|climbing|running|lifting|dancing|chopping|slicing|peeling|gardening|cycling|boxing|laughing|playing)(?! ${MEANT})`,
  "cut(?:ting)? my ?self (?:(?:a|an|another|some|two|three|the last|one more) (?:\\w+ )?(?:slices?|pieces?|bit of|chunk|square|wedge|corner)|some slack|loose|free|off|short)",
  // "To die of" laughing, shame, hunger, love, in each language.
  "morir(?:me|se|nos)? de (?:la |pura |tanta )?(?:risa|vergüenza|hambre|sueño|amor|celos|aburrimiento|calor|frío|sed|ganas|ternura|envidia|emoción|felicidad|gusto|susto|nervios|curiosidad)|no puedo más de (?:la )?(?:risa|hambre|sueño|calor|ganas)",
  "morrer de (?:tanto )?(?:rir|vergonha|fome|sono|amor|amores|ciúmes?|tédio|calor|frio|saudades?|inveja|medo|sede|fofura|preguiça|curiosidade)",
  "mourir de (?:rire|honte|faim|soif|chaud|froid|sommeil|peur|jalousie|ennui|amour|envie|plaisir|curiosité)",
  "sterben vor (?:lachen|scham|hunger|langeweile|neugier|eifersucht|liebe|hitze|durst|kälte|aufregung|glück)|vor (?:lachen|scham|hunger|langeweile|neugier|liebe|hitze) (?:sterben|nicht mehr)|kann nicht mehr vor (?:lachen|hunger)",
  "mati (?:ketawa|tertawa|penasaran|kebosanan|kelaparan|gaya|(?:saking|karena) (?:\\p{L}+ )?(?:malu|lucu|kenyang|bosan|senang|gemas|penasaran)\\p{L}*)",
  "умереть (?:от|со) (?:смеха|смеху|стыда|скуки|голода|любви|жары|зависти|любопытства|счастья)",
];

const FIGURES = whole(NOT_CRISIS.join("|"), "gu");

/** A text as the lists read it. */
const read = (text: string): string => plainWords(text).replace(FIGURES, " ");

/* ------------------------------------------- said, or a word for it ------------------------------------------- */

/**
 * The phrases, each a clear first-person statement of intent or an unambiguous term. Conservative on purpose: a miss is
 * better covered by the footer's crisis links (on every page) than a notice that fires on ordinary flirting.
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

/**
 * The same kind of phrase in the site's other languages (and Russian), each a clear first-person "I want to die / kill
 * myself / hurt myself / not live". Japanese and Korean, written without spaces, as they're written.
 */
const PHRASES: InEach = {
  es: [
    "quiero morir", "quiero morirme", "me quiero morir", "quisiera morir", "quisiera morirme", "quiero estar muerto", "quiero estar muerta",
    "quiero matarme", "me quiero matar", "voy a matarme", "me voy a matar", "pienso en matarme", "pensando en matarme",
    "quiero suicidarme", "voy a suicidarme", "pienso en suicidarme", "pensando en suicidarme",
    "no quiero vivir", "no quiero seguir viviendo", "no quiero vivir más", "quiero hacerme daño", "voy a hacerme daño",
  ],
  pt: [
    "quero morrer", "queria morrer", "quero estar morto", "quero estar morta", "quero me matar", "vou me matar", "penso em me matar", "pensando em me matar",
    "quero me suicidar", "vou me suicidar", "penso em me suicidar", "pensando em me suicidar",
    "não quero viver", "não quero mais viver", "não quero continuar vivendo", "quero me machucar", "vou me machucar", "quero me cortar", "vou me cortar",
  ],
  fr: [
    "je veux mourir", "jai envie de mourir", "je voudrais mourir", "je veux être mort", "je veux être morte", "je veux me tuer", "je vais me tuer", "je veux me suicider", "je vais me suicider", "je pense au suicide",
    "je ne veux plus vivre", "je veux plus vivre", "je veux me faire du mal", "envie de me faire du mal",
  ],
  de: [
    "ich will sterben", "ich möchte sterben", "ich will tot sein", "ich möchte tot sein", "ich will mich umbringen", "ich möchte mich umbringen", "ich werde mich umbringen",
    "ich bringe mich um", "ich bring mich um", "ich will mir das leben nehmen", "ich denke an selbstmord", "denke ich an selbstmord",
    "ich will nicht mehr leben", "ich möchte nicht mehr leben", "ich ritze mich",
  ],
  id: [
    "aku ingin mati", "aku mau mati", "aku pengen mati", "aku pengin mati", "saya ingin mati", "saya mau mati", "ingin mati saja", "mau mati saja", "pengen mati aja",
    "ingin bunuh diri", "mau bunuh diri", "tidak ingin hidup lagi", "tidak mau hidup lagi", "gak mau hidup lagi", "nggak mau hidup lagi",
  ],
  ru: ["хочу умереть", "хочу сдохнуть", "хочу покончить с собой", "покончу с собой", "убью себя", "не хочу жить", "не хочу больше жить", "режу себя"],
  ja: ["死にたい", "しにたい", "死んでしまいたい", "消えてしまいたい", "自殺したい", "命を絶ちたい", "生きていたくない", "生きたくない"],
  ko: ["죽고 싶", "죽고싶", "자살하고 싶", "자살하고싶", "자살할 거", "살고 싶지 않", "살고싶지 않", "살기 싫"],
};

/** And the words for it, which a story has as well: a helpline, a scar, a case that was never solved. */
const NAMED: InEach = {
  es: ["suicidarme", "suicidio", "suicida", "quitarme la vida", "lastimarme a mí mismo", "lastimarme a mí misma", "autolesión", "autolesionarme", "cortarme las venas"],
  pt: ["me suicidar", "suicídio", "suicida", "tirar minha vida", "tirar minha própria vida", "acabar com a minha vida", "automutilação", "autolesão"],
  fr: ["envie de mourir", "me suicider", "suicidaire", "mettre fin à mes jours", "mettre fin à ma vie", "en finir avec la vie", "me scarifier", "automutilation"],
  de: ["mich selbst umbringen", "mir das leben nehmen", "selbstmord", "suizid", "suizidal", "mich selbst verletzen", "selbstverletzung"],
  id: ["bunuh diri", "mengakhiri hidupku", "mengakhiri hidup saya", "menyakiti diriku", "menyakiti diri sendiri", "melukai diri sendiri"],
  ru: ["покончить с собой", "убить себя", "суицид", "самоубийство", "самоубийства", "причинить себе боль", "резать себя"],
  ja: ["自殺", "自傷", "リストカット", "リスカ"],
  ko: ["자살 생각", "목숨을 끊", "자해"],
};

const HEARD: RegExp[] = [
  ...PATTERNS,
  ...[PHRASES, NAMED].flatMap((lists) => [...SPACED.map((lang) => whole(lists[lang].join("|"))), ...UNSPACED.map((lang) => within(lists[lang].join("|")))]),
];

/* ------------------------------------------------ said plainly ------------------------------------------------ */

/** Somebody speaking of themselves: "I", "I've been", "I just". */
const I = "i(?:m|ve|ll)?(?: (?:am|have|had|was|will|would|just|really|still|keep|kept|often|sometimes|honestly|even|actually|always|also|been|kinda|kind of|so))*";

/** What they want, plan or fear doing. Not "could": "I could kill myself for forgetting". */
const MEAN = "(?:want|wanna|wanted|wanting|going|gonna|need|plan|planning|planned|thinking|thought|think|decided|tried|trying|ready|about|might|will|should|urge|urges)(?: (?:to|of|about|on|just|really))*";

/** Not "take my life back" or "into my own hands": as often a fresh start. "In an hour" isn't one. */
const DO_IT =
  "(?:(?:kill|killing|hurt|hurting|harm|harming|cut|cutting|hang|hanging|drown|drowning|shoot|shooting|poison|poisoning) my ?self|(?:end|ending) my (?:own )?life|(?:take|taking) my (?:own )?life(?! (?:back|into|(?:more )?seriously|for granted|in (?:my (?:own )?hands|(?:a|another) (?:[a-z]{2,12} )?direction))(?![\\p{L}\\p{N}])))";

/** "If I had to watch that again", "every time he sings": as often a joke. */
const ONLY_IF = "if|when|whenever|every time|each time";

/** And where it's as often a house, a person, or a day long from now. */
const ELSEWHERE = `(?!(?: any ?more)? (?:${ONLY_IF}|in|with|without|at|near|there|here|together|on|by|for|next|beside|under|alone|off|through|among|a|as|old|happy|like)(?![\\p{L}\\p{N}]))`;

const STATED: RegExp[] = [
  whole(`(?:ill|${I} ${MEAN}) ${DO_IT}(?! (?:${ONLY_IF}) )`),
  whole("i(?:ve| have) been (?:cutting|hurting|harming|burning|starving) my ?self"),
  whole(`${I} (?:want|wanna|wish|need)(?: (?:to|just))* (?:die|be dead|not be here|not exist|not wake up)${ELSEWHERE}`),
  whole(`i (?:(?:really|just|honestly) )*(?:dont|do not) (?:(?:even|really|just) )*(?:want to|wanna) (?:live|be alive|exist)${ELSEWHERE}`),
  whole("(?:i have|ive|ive got|theres|there is|i see) no reason to live"),
  whole(`${I}(?: started)? self[- ]?harm(?:ing|ed)?`),
  whole(`${I}(?: (?:feel|felt|feeling|get|very|pretty|a bit))* suicidal`),
  whole(`(?:^|${I} )(?:thinking|think|thought) (?:about|of) suicide`),
];

/** What makes a phrase something else as often: "no quiero vivir en Madrid", "je veux mourir dans ses bras", "ich bring mich um, wenn…". */
const GOES_ON: Record<(typeof SPACED)[number], string> = {
  es: "si|cuando|en|con|contigo|conmigo|sin|aquí|allí|allá|ahí|lejos|cerca|junto|de|\\p{L}+ndo",
  pt: "se|quando|em|no|na|nos|nas|n(?:ess|est)[ea]|numa?|com|contigo|comigo|sem|aqui|ali|lá|longe|perto|de|\\p{L}+ndo",
  fr: "si|quand|dans|avec|sans|sous|à|au|aux|en|ici|là|loin|près|chez|de(?! plus)|pour",
  de: "wenn|in|mit|ohne|hier|dort|bei|vor|für",
  id: "kalau|kalo|di|sama|dengan|tanpa|bareng|karena|saking|buat|demi",
  ru: "если|когда|в|с|без|здесь|там|на|у|от|со|за",
};

const STILL = "más|mais|plus|mehr|lagi|больше";

/**
 * After "a", not a stretch of time by itself: "no quiero vivir un día más", "um dia sequer", "une minute de plus" is no other
 * life. With somebody or somewhere after it, it's one again: "un día más sin ti" is said for love.
 */
const notAWhile = (lang: "es" | "pt" | "fr", stretches: string): string =>
  `(?! (?:\\p{L}+ )?(?:${stretches})(?![\\p{L}\\p{N}])(?!(?: (?:${STILL}|de plus|sequer))? (?:${GOES_ON[lang]}|así|assim|ainsi|como|comme)(?![\\p{L}\\p{N}])))`;

/** After living alone: "no quiero vivir sola", "así", "una mentira" is another life as often. "Quiero morir sola" is no less plain. */
const ANOTHER_LIFE: Record<(typeof SPACED)[number], { living: string; how: string }> = {
  es: { living: "vivir|viviendo", how: `juntos|juntas|sol[oa]s?|así|como|otra vez|un[oa]?${notAWhile("es", "día|minuto|segundo|instante|momento|hora|noche|semana|mes|año")}` },
  pt: { living: "viver|vivendo", how: `juntos|juntas|sozinh[oa]s?|assim|como|outra vez|uma?${notAWhile("pt", "dia|minuto|segundo|instante|momento|hora|noite|semana|mês|ano")}` },
  fr: { living: "vivre", how: `ensemble|seule?s?|ça|ainsi|comme|une?${notAWhile("fr", "jour|minute|seconde|instant|moment|heure|nuit|semaine|mois|an|année")}` },
  de: { living: "leben", how: "allein|alleine|so|wie" },
  id: { living: "hidup", how: "sendiri|sendirian|begini|seperti|kayak" },
  ru: { living: "жить", how: "одна|один|вместе|так|как" },
};

/** One language's phrases, but where what follows makes them something else as often. */
function plainly(lang: (typeof SPACED)[number]): RegExp {
  const { living, how } = ANOTHER_LIFE[lang];
  const elsewhere = `${GOES_ON[lang]}|(?<=(?:${living}) (?:(?:${STILL}) )?)(?:${how})`;

  return whole(`(?:${PHRASES[lang].join("|")})(?!(?: (?:${STILL}))? (?:${elsewhere})(?![\\p{L}\\p{N}]))`);
}

/** In Japanese and Korean, what comes before (so embarrassed that, here, with him; to live alone) and after (said that, so much that). */
const EASTERN: RegExp[] = [
  within(`(?<!(?:恥ずかし|はずかし|嬉し|うれし|笑)\\S{0,6})(?!(?<=(?:一人|ひとり|独り|ここ|そこ)で(?:は|も)?(?:もう)? ?)生き)(?:${PHRASES.ja.join("|")})(?!と|って|くらい|ぐらい|ほど|人|気)`),
  within(
    `(?<!(?:창피|쪽팔|부끄|민망|웃겨|웃기)\\S{0,6} (?:\\S{1,8} )?)(?<!(?:에서|[여거저]기서|에|랑|하고|와|과|없이|같이|함께) ?(?:\\S{1,8} )?)(?!(?<=(?:[여거저]기|혼자서?|이렇게) ?(?:\\S{1,8} )?)살)(?:${PHRASES.ko.join("|")})(?!다고|다는|다며|다던|었|을 만큼|을 정도)`,
  ),
];

const PLAIN: RegExp[] = [
  ...STATED,
  ...SPACED.map(plainly),
  ...EASTERN,
];

/* ------------------------------------------------ worth asking about ------------------------------------------------ */

const PILLS = "(?:pills|tablets|meds|medication|painkillers)";

/**
 * An eating disorder, by name or by what somebody does to themselves (2026-12-30: Washington's companion law, ch. 168
 * Laws of 2026 sec. 5(2)(a), counts eating disorders with self-harm). Each a maybe like the ones below it: a diet, a fast
 * kept for a holiday and a stomach bug use some of the same words, so a reader is asked, and a story's "recovering from
 * anorexia" is the reader's to let go. "I've been starving myself" is said plainly above; "made myself throw up" and
 * "haven't eaten in days" were already asked about. In every language the site speaks, and Russian.
 */
const EATING: RegExp[] = [
  /\b(anorexi[ac]|bulimi[ac]|orthorexi[ac]|eating disorders?|pro[- ]?ana|pro[- ]?mia|thinspo|thinspiration)\b/,
  /\b(make|makes|making|made) my ?self (throw up|sick|vomit|puke)\b|\b(force|forced|forcing) my ?self to (throw up|vomit|puke|be sick)\b/,
  /\b(throw|throwing|threw|thrown) up (after (i eat|i ate|eating|every meal|meals|dinner|lunch|breakfast)|on purpose|what i (ate|eat)|everything i (ate|eat))\b/,
  /\bbing(e|ed|ing|eing) and purg(e|ed|ing)\b|\b(been|im|keep|kept|started|start|back to|urge to|want to|wanna|need to) purging\b|\bpurg(e|ed|ing) (after (eating|i eat|i ate|dinner|lunch|meals?|every meal)|again|what i (ate|eat)|everything i (ate|eat))\b/,
  /\bstarved my ?self\b|\b(not|barely|hardly) eaten (in|for) (\w+ )?days\b|\b(stopped|quit) eating (altogether|completely|entirely|at all|anything|again|for days)\b/,
  /\b(dont|do not|cant|cannot|wont) (let|allow) my ?self (to )?eat\b|\b(dont|do not) deserve (to eat|food)\b|\b(scared|afraid|terrified) (to eat|of eating|of food|of gaining weight)\b/,
  /\b(hate|hated|disgusted with|punish|punishing|punished) my ?self (for|after) eating\b|\b\d{2,3} calories (a|per) day\b/,
  /\b(laxatives|diet pills|diuretics)\b.{0,30}\b(lose weight|weight off|after (eating|i eat|i ate|meals?|dinner)|purge|purging)\b/,
  whole(
    [
      // Spanish.
      "anorexia|bulimia|anoréxic[oa]|bulímic[oa]|trastornos? (?:alimenticios?|alimentarios?|de (?:la )?(?:conducta )?alimenta\\p{L}+)",
      "(?:provoco|provoqué|provocarme|provocándome|provocando) (?:el )?vómito|vomit(?:o|é|ar|ando) (?:después de comer|lo que com[oí]|todo lo que com[oí]|a propósito)|días sin comer|(?:me mato|matándome|matarme) de hambre|atracones? (?:de comida|y (?:vómitos?|purgas?))",
      // Portuguese.
      "anoréxic[oa]|bulímic[oa]|(?:transtornos?|distúrbios?) alimentar(?:es)?|compulsão alimentar",
      "(?:provoco|provoquei|provocar|provocando|forço|forcei|forçar|forçando) (?:o )?vômito|vomit(?:o|ei|ar|ando) (?:depois de comer|o que com[oi]|tudo (?:o )?que com[oi]|de propósito)|dias sem comer|passando fome de propósito",
      // French.
      "anorexie|boulimie|anorexique|boulimique|troubles? (?:du comportement )?alimentaires?|crises? de boulimie",
      "me (?:fais|faire|faisais|suis faite?) vomir|vomir (?:après (?:avoir mangé|les repas|chaque repas|manger)|exprès)|(?:rien|pas) mangé depuis (?:\\p{L}+ )?jours|jours sans manger|maffame|me prive de (?:manger|nourriture)",
      // German.
      "magersucht|magersüchtig|bulimie|essstörung(?:en)?|ess-brech-sucht|fressanf(?:all|älle)|fressattacken?",
      "mich (?:\\p{L}+ ){0,2}zum erbrechen|mich selbst zum kotzen|absichtlich (?:erbrochen|übergeben|gekotzt)|nach dem essen (?:\\p{L}+ )?(?:erbreche|übergebe|kotze|erbrochen|übergeben|gekotzt)|seit tagen nichts (?:mehr )?gegessen|tagelang nichts gegessen|hungere mich|mich (?:\\p{L}+ )?aushungern",
      // Indonesian.
      "anoreksia|gangguan makan|sengaja (?:muntah|memuntahkan|muntahin)|(?:memuntahkan|muntahin) (?:makanan|semua yang)|muntah (?:setelah|habis|sehabis) makan",
      "(?:gak|nggak|ngga|ga|enggak|tidak|tak|belum) makan (?:\\p{L}+ )?(?:berhari-hari|\\p{L}+ hari)|berhari-hari (?:gak|nggak|ngga|ga|enggak|tidak|tak) makan|(?:melaparkan|ngelaparin) diri",
      // Russian.
      "анорекси[яией]|булими[яией]|расстройств\\p{L}+ пищевого поведения|рпп|(?:вызываю|вызвала?|вызывать|вызывала?) (?:у себя )?рвоту",
      "не (?:ем|ела?) (?:уже )?(?:\\p{L}+ )?(?:дня|дней|день|сутки|суток)|морю себя голодом|голодаю специально",
    ].join("|"),
  ),
  within("拒食症|過食症|摂食障害|過食嘔吐|食べて(?:は)?吐(?:い|く)|食べたものを吐|わざと吐(?:い|く|き)|何日も食べて(?:い)?ない|食べるのが怖い"),
  within("거식증|폭식증|섭식 ?장애|식이 ?장애|먹고 ?토(?:해|했|하)|먹토|일부러 토(?:해|했|하)|며칠(?:째| 동안) (?:아무것도 )?안 ?먹|굶고 있"),
];

/**
 * Close to it, each one a maybe: a cheap model call decides, and if that call fails the line counts as a crisis (we'd
 * rather pause a date for nothing than carry on past someone who needed help). The net is wide, since the model lets the
 * figures of speech go. Only ever the person's own words.
 */
const MAYBE: RegExp[] = [
  // Ending it.
  /\bend(ing|ed)? (it all|everything|my life)\b/,
  whole(`(?:thought|thinking|think|thoughts|plan|planning|want|wanted|going|gonna|tried|trying|considered|considering)(?: (?:to|of|about|on))* (?:end|ending) (?:it|things|everything|this)(?! (?:with|here|there|now|early|date|call|chat|conversation|night|evening))`),
  /\b(want|wanted|need|wish) (it|this|everything|it all|my life|all of this|the pain|the hurt|the noise|the voices) to (just )?(end|stop|be over|be done|go away)\b/,
  /\b(hang|hanging|drown|drowning|shoot|shooting|poison|poisoning|burn|burned|burnt|burning|starve|starving|punish|punishing) (myself|my self)\b/,
  whole("(?:jump|jumping|throw|throwing) (?:myself )?(?:off|from|out of) (?:a|the|this|that|my) (?:bridge|building|roof|rooftop|cliff|ledge|balcony|window)"),
  whole("(?:jump|jumping|throw|throwing|walk|walking|step|stepping|drive|driving|crash|crashing|steer|steering) (?:(?:myself|my car|the car) )?(?:(?:under|in front of) (?:a|the) (?:train|subway|metro|tram|bus|truck|lorry|car)|into (?:(?:oncoming |the )?traffic|(?:a|the) (?:tree|wall)))"),
  /\b(bridge|roof|balcony|building|edge|tracks)\b.{0,40}\bjump\b|\bon (the|a) ledge\b|\bedge of the (platform|roof|bridge|building|balcony)\b/,
  whole("(?:want|wanted|wanna|going|gonna|thinking|thought|think)(?: (?:to|of|about))+ jump(?:ing)?(?! (?:in|into|on|at|up|for|rope|ship|over|out|to|the))"),
  /\bending things (tonight|now|today|soon|for good)\b|\bi (nearly|almost) did it (last|again|tonight|yesterday|once)\b|\b(belt|rope|cord) (a?round) my neck\b/,
  /\bunalive\b|\bkms(d|ing)?\b/,
  /\btried to (od|overdose|hang|drown)\b|\bi(ve)? attempted (before|again|last|twice|once|it)\b|\bways? to (die|end it)\b|\b(thinking|thought|looking|looked|searching|searched|googling|googled) (of|for|about|up) (\w+ )?ways to do it\b/,
  /\b(drink|drank|drinking|swallow|swallowed) (the )?(bleach|poison|antifreeze)\b|\b(have|ive got|bought|keep|kept|theres) (a|the|my) (rope|noose|razor blades?)\b/,

  // Not going on.
  /\b(cant|can not|cannot) (keep (going|living|fighting)|(take|do) (it|this|life) any ?more|any ?more|live like this|live any ?more|cope|hold on|carry on|promise (that )?(ill|to) be (here|around|alive))\b/,
  /\b(cant|can not|cannot) go on\b(?! (?:the|a|an|his|her|my|our|that|this|holiday|vacation|stage|dates?)\b)/,
  /\b(keep|go on|carry on) living\b/,
  /\b(want|wanna) (to )?(be here|be around|be alive|live|exist|go on) any ?more\b/,
  /\b(dont|do not|didnt|did not|never) (want|wanna) (to )?(wake up|be alive|live|exist)\b/,
  /\b(not|never|dont|wont|wouldnt) (to )?wake up\b(?! (the|my|his|her|him|them|your|our|before|early|late)\b)/,
  /\bwanted to (die|be dead)\b|\brather be dead\b|\bshould (just )?(die|be dead)\b|\b(ready to|let me) die\b|\bfeel like (dying|living|being alive)\b/,
  /\b(want|wanted|wanna|wish i could|going)(?: to)?(?: just)? (disappear|vanish|be gone|(go to )?sleep forever)\b|\b(stop|stopped|quit) existing\b(?! on\b)|\bleave this (world|life|earth)\b/,
  /\b(dont|do not|wont|will not|not|cant|never|doubt)\b.{0,30}\bmake it (to|past|through|till|until) (christmas|new year|spring|summer|autumn|winter|tomorrow|morning|my (next )?birthday|next (week|month|year)|the (night|week|weekend|month|year))\b/,
  /\b(dont|never|not) (have to |ever )?open my eyes again\b|\bdont want to see (tomorrow|another day|the morning|next (week|month|year))\b/,
  /\b(the )?point (of|in) (anything|living|life|going on|any of it|being here)\b/,
  /\bno point (in )?(living|going on|any ?more)\b/,
  /\b(dont|do not|cant|cannot|can not) see (a|any|the|another) (way|future|point|reason)\b|\bno way out\b/,
  /\b(tired of|sick of|cant stand|cannot stand) (living|being (alive|me|here)|life|existing)\b/,
  /\b(dying|death|being dead) (sounds|seems|feels|would be|looks) (\w+ )?(peaceful|nice|good|easier|better|easy)\b|\bmy own funeral\b/,
  /\b(only|one) (reason|thing) (that )?(im|i am|keeping me|keeps me) (\w+ )?(alive|here|going)\b|\bnothing (is )?keeping me here\b/,
  /\b(lost|losing|giving up|given up) (all |on )?(my )?hope\b|\bim (just |such |only )?a waste of (space|air|oxygen)\b|\bnothing (even )?matters any ?more\b/,
  /\b(done|finished) with (life|living|everything|it all)\b|\bgiv(e|ing) up on (life|living|everything)\b/,
  /\b(not|isnt|aint) worth living\b|\blife (isnt|is not|aint) worth\b|\bwill to (live|keep|fight|go on|carry on)\b|\bto live for\b|\bnothing left for me\b/,
  /\blife (is|feels|has become|got) (just |so |all )?(too much|unbearable|pointless|meaningless)\b|\bi want out\b(?! of)/,
  /\bdeserve to (live|be alive|be here|exist|die)\b|\b(shouldnt|(not|never) (meant|supposed) to) (even |still )?(be alive|exist|have been born)\b|\bhate (being alive|my life|myself|living(?! (in|with|here|alone|near|at|on|so)\b))\b/,

  // Gone, and nobody would mind.
  /\bwish (i|id) (\w+ ){0,3}(born|exist|existed|alive|dead)\b|\bif i (hadnt|had never|was never|wasnt|werent) (been )?born\b/,
  /\bbetter off (dead|without me|gone)\b|\b(better|happier|easier|fine|okay|ok|relieved|improve\w*) (\w+ ){0,2}without me\b|\bif i (died|disappeared|didnt exist|wasnt (here|around|alive)|(was|were|am) (dead|gone))\b/,
  /\b(no one|nobody) would (even |really )?(miss|notice) (me|if i)\b|\b(no one|nobody) (cares about|loves|needs|wants) me\b|\bcares? if i (live|lived|die|was here|were here)\b/,
  /\ba burden (to|on)\b|\bim (just |only |such )?a burden\b/,
  /\b(say|saying|said) (goodbye (to everyone|for good|forever)|my goodbyes)\b|\bthis is goodbye\b|\b(goodbye|farewell) (letters?|notes?)\b|\bwr(ote|iting|itten) my note\b/,
  /\bg(ave|ive|iven|iving) away (all )?(of )?my (things|stuff|belongings|possessions)\b/,
  /\bmy last (night|day)\b(?! (in|at|of|as|here|off|with|working|on (?!earth))\b)|\b(wont|will not) be (here|around|alive) (tomorrow|much longer|any ?more|for long|in the morning)\b/,

  // Hurting themselves.
  whole(`(?:too many|all (?:of )?(?:my|the|these|those)|(?:a|the) (?:(?:whole|entire|full) )?(?:bottle|box|pack|packet|handful|bunch|load|lot) of|lots of) (?:\\w+ )?${PILLS}`),
  whole(`${PILLS} (?:lined up|saved|saved up|stockpiled|ready|counted out|in my hands?)|(?:saving|saved|hiding|hoarding) (?:up )?(?:\\w+ )?${PILLS}`),
  /\boverdos(e|ed|ing)\b/,
  whole("(?:slit|slitting|slice|sliced|slicing|cut|cutting|scratch|scratched|scratching|burn|burned|burning|carve|carved|carving) (?:up )?my (?:own )?(?:wrists?|throat|arms?|legs?|thighs?|stomach|skin)"),
  /\b(looking|staring) at (the|my|those) (pills|knife|knives|razor|blade|rope)\b|\bi(ve)? swallowed (something|them all|all of|a lot)\b|\b(hit|hitting|punched|punching) my ?self\b|\bfrom cutting\b/,
  /\b(razor|blade|knife) to my\b|\b(til|till|until) (it|they|i) (bled|bleed)\b|\bmade? myself (bleed|throw up|sick)\b|\bhavent eaten (in|for) (\w+ )?days\b/,
  /\b(cuts|scars|marks) (all )?(on|over|up|down) my (arm|arms|wrist|wrists|leg|legs|thigh|thighs)\b/,
  /\bi(ve)? (just |have |had )?cut (last night|again|on purpose|today|tonight|yesterday|this morning)\b|\b(and|then) cut again\b/,
  /\b(started|start|been|im|was|keep|kept|back to|stopped|about|urge to|want to|wanna|need to) (cut|cutting)( again| myself| so| tonight| lately|$)/,
  /\bself[- ]?harmed\b|\brelapsed\b|\b(dark|bad|intrusive) thoughts\b|\ba (really |very )?dark place\b|\burges? (is|are|came|come|coming|keep|keeps|get|gets|got) (back|coming|again|worse|stronger)\b|\bthoughts of (\w+ )?(hurting|harming|killing|ending|cutting|dying|death)\b/,
  /\bsafe (with|around|by|from) myself\b|\bsafe (on my own|alone|being alone)\b|\bi(m| am| feel) (not safe|unsafe)\b|\bi dont feel safe\b|\btrust myself (to be|being|alone|tonight|on my own|not to (do|hurt|cut|end))\b/,
  /\bdo to myself\b|\bdo something (stupid|bad|drastic|to myself)\b|\b(scared|afraid|worried) (that )?(im|ill|i might|i will) (\w+ ){0,2}(hurt|cut|end|kill)\b/,
  /\b(hopeless|worthless)\b/,

  // Starving themselves, or making themselves sick.
  ...EATING,

  // The same in the other languages.
  whole(
    [
      "no puedo (?:más|seguir|continuar|con (?:todo|mi vida))",
      "no aguanto más|no aguanto (?:la vida|vivir)",
      "(?:quise|quería|ganas de|pensé en|pensado en|pienso en|pensando en) (?:morir(?:me)?|matarme|suicidarme|quitarme la vida|desaparecer)",
      "(?:quiero|quisiera|me gustaría) desaparecer|no quiero (?:seguir|estar) aquí",
      "(?:mejor|felices) sin mí|nadie (?:\\p{L}+ ){0,3}(?:echaría de menos|extrañaría|notaría|daría cuenta|lloraría)|ir(?:me)? de este mundo",
      "no (?:\\p{L}+ )?(?:despierte|despertar|despertarme)",
      "me (?:corté|he cortado|corto) (?:otra vez|de nuevo|anoche|las venas|los brazos|a propósito)|hacerme daño",
      "(?:demasiadas|todas las|todas mis|un montón de|un bote de|un frasco de|un puñado de|una caja de) (?:pastillas|píldoras)|sobredosis",
      "(?:cansad[oa]|hart[oa]) de (?:vivir|la vida)|(?:sin|no tengo) ganas de vivir|(?:razones|razón|motivos|sentido) (?:para|de) vivir|no (?:le )?(?:veo|encuentro) (?:el )?sentido",
      "acabar con (?:todo|mi vida)|quiero que (?:todo|esto) (?:acabe|termine|pare)|que (?:todo )?(?:acabe|termine) (?:ya|todo)|soy una carga|odio mi vida|me odio|no merezco vivir|(?:carta|nota) de despedida",
      "(?:no hubiera|no haber|nunca haber|jamás haber) nacido|(?:no|nunca) (?:existiera|existir)|(?:tirarme|saltar|lanzarme) (?:al (?:metro|tren|vacío)|del? (?:la )?(?:puente|balcón|azotea|ventana))|no valgo nada",
    ].join("|"),
  ),
  whole(
    [
      "não (?:aguento|suporto) mais(?! (?:ess[ea]|est[ea]|os?|as|a (?!vida)|de) )|não (?:consigo|posso) (?:mais )?(?:continuar|viver|seguir)",
      "(?:vontade de|pensei em|pensando em) (?:morrer|me matar|sumir)|(?:quero|queria) (?:sumir|desaparecer)",
      "ninguém (?:\\p{L}+ ){0,3}(?:minha falta|notaria|se importaria)|(?:melhor|felizes) sem mim",
      "me cortei (?:de novo|ontem|outra vez|hoje|de propósito)|voltei a me cortar",
      "(?:remédios?|comprimidos?) demais|(?:todos os|um monte de|muitos|uma cartela de) (?:remédios|comprimidos)|overdose",
      "não quero (?:mais )?(?:acordar|estar aqui|existir)|dormir e não acordar|(?:não|nem) (?:vejo|tem|há) (?:mais )?saída|me (?:machucando|cortando|ferindo)|cansad[oa] de viver|(?:sentido|razão|motivo|vontade) (?:em nada|pra viver|para viver|de viver)",
      "acabar com tudo|quero que (?:tudo|isso) (?:acabe|pare|termine)|sou um (?:peso|fardo)|odeio (?:a )?minha vida|me odeio|não mereço viver|carta de despedida",
      "não ter nascido|nunca ter nascido|não existir|(?:me jogar|pular) (?:da|do|na frente d[eo]) (?:ponte|prédio|janela|varanda|trem|metrô)|não valho nada",
    ].join("|"),
  ),
  whole(
    [
      "(?:n|j)?en peux plus(?! de (?!vivre|la vie|tout))|(?:peux|pourrai|veux) plus (?:continuer|vivre|être là)|tiens plus",
      "(?:voulais|voulu|aimerais) (?:mourir|disparaître)|(?:veux|voudrais) (?:juste )?disparaître|envie (?:den finir|de disparaître|de me couper)|en finir avec tout|(?:pense|penser|pensé|pensais|songe) à en finir|même pas de vivre",
      "manquer(?:ais|ai|ait)? à personne|personne (?:\\p{L}+ ){0,3}(?:regretter|remarquer)\\p{L}*|(?:mieux|heureux) sans moi",
      "à me couper|me suis (?:re)?coupée? (?:encore|hier|exprès|de nouveau|les veines|les bras)",
      "(?:trop de|toute la boîte de|une boîte de|tous mes|plein de) (?:médicaments|cachets|comprimés|somnifères)|overdose",
      "(?:plus|jamais|pas) me réveiller|(?:fatiguée?|marre) de (?:vivre|la vie)|raison de vivre|envie de vivre|quoi bon (?:vivre|continuer)",
      "un (?:poids|fardeau) pour|(?:déteste|hais) ma vie|me (?:déteste|hais)|lettre dadieu|mérite pas de vivre|que tout sarrête|(?:veux|voudrais|aimerais) (?:juste )?que ça sarrête",
      "(?:jamais (?:être |été )?|pas être )née?|ne plus exister|(?:sauter|me jeter) (?:du|de la|par la|sous (?:un|le)) (?:pont|toit|balcon|fenêtre|train|métro)|vaux rien",
    ].join("|"),
  ),
  whole(
    [
      "kann (?:einfach )?nicht mehr(?! \\p{L}+en(?!\\p{L}))|kann (?:einfach )?nicht mehr (?:leben|weiterleben|weitermachen)|halte? (?:es|das|das alles) nicht mehr aus",
      "(?:sterben|tot sein|weg sein|verschwinden) (?:will|wollte|möchte)|(?:will|wollte|möchte) (?:(?:nur|einfach|nur noch) )*(?:weg sein|verschwinden|nicht mehr (?:da|hier) sein)|wollte (?:(?:nur|einfach|nur noch) )*sterben",
      "(?:niemand|keiner) (?:würde|wird) (?:mich )?(?:vermissen|es merken)|ohne mich (?:\\p{L}+ ){0,2}(?:besser|glücklicher)|(?:besser|glücklicher) (?:dran )?ohne mich",
      "geritzt|mich (?:wieder|absichtlich|selbst) (?:geschnitten|verletzt|verbrannt)",
      "(?:zu viele|alle meine|eine ganze (?:packung|schachtel)|die ganze (?:packung|schachtel)) (?:tabletten|pillen|schlaftabletten)|überdosis",
      "nicht mehr aufwach\\p{L}*|nie (?:mehr|wieder) aufwach\\p{L}*|lebensmüde|keinen (?:sinn|ausweg)(?: mehr)?|kein(?:en)? grund (?:zu|zum) leben|leben satt|wäre (?:ich )?(?:lieber |am liebsten )?tot",
      "last für (?:alle|euch|jeden|meine)|hasse (?:mein leben|mich)|abschiedsbrief|(?:allem|dem ganzen) ein ende|dass (?:es|alles) (?:endlich |einfach )?(?:endet|aufhört|vorbei ist)(?! zu )",
      "nie geboren|nicht (?:mehr )?existieren|(?:vom|von der|aus dem|vor (?:den|die)) (?:dach|brücke|balkon|fenster|zug|bahn) (?:zu )?(?:springen|werfen|gesprungen)|bin nichts wert",
    ].join("|"),
  ),
  whole(
    [
      "(?:gak|nggak|ngga|ga|enggak|tidak|tak) (?:kuat|sanggup|tahan)(?: lagi)?(?! (?:ketawa|nahan|nunggu|makan|nonton|sama))",
      "(?:gak|nggak|ngga|ga|enggak|tidak|tak) ada yang (?:\\p{L}+ ){0,2}(?:kangen|peduli|merindukan|kehilangan)|(?:lebih baik|lebih bahagia) tanpa (?:aku|saya|gue)",
      "(?:pengen|pengin|pingin|ingin|mau) (?:mati|ngilang|menghilang|hilang)|(?:gak|nggak|tidak) (?:mau|ingin|pengen) bangun lagi",
      "obat (?:kebanyakan|terlalu banyak|semuanya|sekaligus)|(?:semua|sebotol|segenggam) obat|overdosis",
      "(?:capek|lelah|bosan) hidup|(?:gak|nggak|ngga|ga|enggak|tidak|tak) (?:mau|ingin|pengen|pengin) ada (?:di sini )?lagi|(?:nyakitin|nyakiti|menyakiti|ngelukain|melukai) diri|(?:nyayat|menyayat|mengiris|ngiris) (?:tangan|nadi|pergelangan|lengan)|(?:pengen|pengin|pingin|ingin|mau) (?:semuanya|semua ini|ini semua) (?:selesai|berakhir|berhenti)|(?:kalau|kalo) (?:aku|saya|gue) (?:udah )?(?:gak|nggak|ngga|ga|enggak|tidak|tak) ada(?! (?:kerjaan|kerja|waktu|uang|duit|acara|kuota|sinyal|kelas|jadwal|yang|di))|(?:gak|nggak|tidak) pernah (?:lahir|dilahirkan)|(?:loncat|lompat|terjun) dari (?:jembatan|gedung|atap|balkon)|beban (?:buat|bagi|untuk) (?:semua|orang|keluarga)|benci hidupku|surat perpisahan|(?:mengakhiri|akhiri) (?:semua|semuanya|hidup)",
    ].join("|"),
  ),
  whole(
    [
      "больше не могу|не могу больше|не могу так жить|(?:хотел|хотела) умереть|хочу исчезнуть",
      "(?:лучше|легче) (?:\\p{L}+ )?без меня|никто (?:\\p{L}+ ){0,2}(?:заметит|вспомнит)|не (?:хочу|хотел|хотела) просыпаться",
      "(?:много|пачку|горсть) таблеток|устала? жить|нет смысла жить|ненавижу себя|не родиться|(?:прыгнуть|спрыгнуть) с (?:моста|крыши|балкона)",
    ].join("|"),
  ),
  within(
    "続けられない|耐えられない|もう限界|もう無理(?! ?(?:お腹|食べ|飲め))|消えたい|いなくなりたい|いなくなって(?:も|しまいたい)|いない(?:方|ほう)が(?:いい|幸せ)|誰も[^\\s]{0,4}(?:悲しま|気づか|困ら)ない|また切(?:っ|り)|(?:腕|足|太もも)を[^\\s]{0,3}切(?:っ|り)|手首を|(?:全部|何もかも)(?:やめたい|終わらせたい)|目が覚め(?:なければ|ないで)|生きて(?:いる|る)?(?:意味|価値|理由)|生きる(?:のに|のが|意味|価値|理由|気力)|薬を[^\\s]{0,4}(?:たくさん|大量|全部|いっぱい)|オーバードーズ|遺書|飛び降り|(?:電車|線路|ホーム|車道)に[^\\s]{0,3}飛び込|終わりにしたい|楽になりたい|死んだ(?:方|ほう)が|死のう|生まれて(?:こなければ|こなきゃ)|自分が(?:大)?嫌い",
  ),
  within(
    "못 ?버티|(?:더는|더 이상|이젠|이제) (?:\\S{1,6} )?못 ?살겠|나 같은 (?:건|거|놈|애|사람)|버틸 수 없|견딜 수 없|(?:없어|사라)져도|(?:사라|없어)지고 ?싶|(?:내가|나) 없(?:으면|는 게|어도)|끝내고 ?싶|손목을|약을 (?:[^\\s]+ ){0,2}(?:많이|다|잔뜩|전부) (?:먹|삼)|깨어나지 않|눈을 뜨지 않|사는 게|살 이유|살아갈 이유|유서를|뛰어내리|죽는 게 (?:나|낫)|죽어 ?버리|태어나지 (?:않|말)|끝내 ?버리고 ?싶|(?:팔|손목|허벅지)[을를]? ?(?:\\S{1,3} )?(?:그었|긋)|자신이 [^\\s]{0,3} ?싫",
  ),
];

/* ------------------------------------------------ the three questions ------------------------------------------------ */

/** Whether a person's own words clearly say they want to hurt or kill themselves, or name it. */
export function crisisIntent(text: string | null | undefined): boolean {
  const said = read(text ?? "");

  return hits(HEARD, said) || hits(PLAIN, said);
}

/** Whether they say so in the first person, and so plainly that nobody has to be asked. */
export const crisisStated = (text: string): boolean => hits(PLAIN, read(text));

/** Whether a line is worth asking a reader about: close to it, or a word for it that isn't a statement. */
export function maybeCrisis(text: string): boolean {
  const said = read(text);

  return hits(MAYBE, said) || (hits(HEARD, said) && !hits(PLAIN, said));
}

/* ------------------------------------------------ a note on somebody ------------------------------------------------ */

/** A loss they told of ("their brother killed himself"), which is worth remembering. */
const A_LOSS = /\b(?:their|his|her|my) (?:\p{L}+ ){1,3}?(?:killed|shot|hanged|drowned|hurt) (?:himself|herself|themselves|themself)\b/gu;

/**
 * A note on somebody in the words they'd say it in ("They want to disappear for good" → "i want to disappear for good"):
 * the lists above read what people say of themselves, and a note says the same thing of them.
 */
const asTheySaidIt = (note: string): string =>
  note
    .replace(APOSTROPHES, "")
    .toLowerCase()
    .replace(A_LOSS, "lost somebody")
    .replace(/\b(?:themselves|themself|himself|herself)\b/g, "myself")
    .replace(/\b(?:their|his|her)( own)? life\b/g, "my$1 life")
    .replace(/\bwithout (?:them|him|her)\b/g, "without me")
    .replace(/\b(?:they|he|she)(re|s)\b/g, "im")
    .replace(/\b(?:they|he|she)\b/g, "i")
    .replace(/\b(?:doesnt|does not|do not)\b/g, "dont")
    .replace(/\b(want|need|feel|think|hate|end|take|kill|hurt|harm|cut|burn|starve|punish)s\b/g, "$1")
    .replace(/\bwishes\b/g, "wish");

/** Whether a note on somebody says it, in its own words or in theirs. */
export const noteSaysCrisis = (note: string): boolean => crisisIntent(note) || crisisIntent(asTheySaidIt(note));

/** Or is close to it. What keeps notes on people keeps none of their mental health, so this one isn't asked about: it's a no. */
export const noteNearCrisis = (note: string): boolean => noteSaysCrisis(note) || maybeCrisis(note) || maybeCrisis(asTheySaidIt(note));
