/**
 * Everyday phrases that hold a word from the show's list of sexual ones (lib/safety.ts SEXUAL_TERMS) and aren't about sex:
 * a same-sex couple, what sex a kitten is, "visible to the naked eye", kinky hair, a paint stripper, "how do you make love
 * last?". Until 2026-12-29 each was refused, on a sheet, in a chat and on air, with "keep it flirty, not explicit".
 *
 * Only the phrase is taken out; the rest of the text is still read. One that could go on to mean the other thing says what
 * it mustn't be followed by ("the same sex we had"). Everything here reads the text as lib/safety.ts spaces it: lower
 * case, no accents, one space for any run of anything else, and one at each end. Pure.
 */

const THEIR = "(?:the|a|an|my|your|his|her|their|our|its|that|this|these|those)";
const ONE_BORN = "(?:bab(?:y|ies)|twins|cats?|dogs?|kittens?|pupp(?:y|ies)|pups?|pets?|birds?|parrots?|chicks?|fish|turtles?|tortoises?|snakes?|lizards?|geckos?|hamsters?|rabbits?|bunn(?:y|ies)|horses?|foals?|cal(?:f|ves)|goats?|lambs?|piglets?|ducks?|ducklings?)";

/** Which sex somebody is, or whom they're drawn to. */
const WHICH_SEX = [
  "opposite sex",
  // Not "we had the same sex", nor "the same sex as last night".
  "(?<! (?:have|having|had|has|want|wants|wanted|need|needs|get|gets|got|getting)(?: the)? )same sex(?! (?:again|every|all|we|i|you|he|she|they|that|with|tonight|positions?|acts?|scenes?|tapes?|toys?|part(?:y|ies)|dreams?) )(?! as (?!(?:me|us|him|her|them|himself|herself|myself|themselves) ))",
  "the (?:fair|fairer|weaker|stronger|gentler|second) sex",
  "(?:what|which) sex (?:is|are|was|were) (?:it|he|she|they)",
  `(?:what|which) sex (?:is|are|was|were) ${THEIR}(?: [a-z]+)? ${ONE_BORN}`,
  `sex of ${THEIR}(?: [a-z]+)? ${ONE_BORN}`,
  "the baby s sex",
  "(?:biological|birth|assigned) sex",
  "sex (?:(?:he|she|they|i|you) (?:was|were) )?assigned",
  "sex (?:chromosomes?|linked|discrimination|determination)",
  "sexual (?:orientations?|identit(?:y|ies)|minorit(?:y|ies)|diversity)",
  "(?:orientacion|orientacao|identidad|identidade|diversidad|diversidade) sexual",
];

/** Lessons, clinics and biology, and names of things. */
const LESSONS_AND_NAMES = [
  "sex ed(?:ucation)?",
  "sexual (?:health|education|reproduction|selection|dimorphism)",
  "sexually dimorphic",
  "(?:educacion|educacao|salud|saude|reproduccion|reproducao) sexual",
  "sex and the city",
  "sex pistols",
  // A Brazilian Friday: "seg a sex".
  "(?:seg|ter|qua|qui) (?:a|e|ou|ate) sex",
];

const CLOTHES = "(?:clothes|clothing|shirt|top|blouse|dress|gown|robe|towel|pants|trousers|jeans|skirt|underwear|bra|swimsuit|bikini|sheets?|blanket)";

const NAKED_AND_NUDE = [
  "naked (?:eyes?|truth|flames?|lights?|mole rats?|singularit(?:y|ies)|cakes?|bikes?|ambition|branch(?:es)?|trees?|twigs?|(?:light ?)?bulbs?|rock|walls?|steel|blades?|wires?|wood|bricks?|stone|fear|greed|hatred|contempt|aggression|honesty|gun|chef|ape|lunch)",
  "naked and afraid",
  `(?:feel|feels|feeling|felt)(?: (?:so|a bit|a little|kind of|kinda|half|totally|completely|absolutely|really|practically|basically|almost|weirdly|strangely))? naked without (?:it|them|one|${THEIR}(?! (?:[a-z]+ )?${CLOTHES} ))`,
  // The colour.
  "nude (?:lip(?:s|sticks?| gloss| liner| colou?r)?|gloss|heels?|pumps?|flats?|sandals?|shoes?|tights|nails?|(?:nail )?polish|manicure|shades?|tones?|palettes?|eyeshadows?|make ?up|colou?r(?:ed)?|pink|beige)",
  "shades? of nude",
];

const HAIR = "(?:hair|haired|curls?|curly|coils?|coily|braids?|locs?|afros?|fro|textured?|strands?|ponytail|puffs?|bun)";
const SMOOTH = "(?:(?:work|iron|smooth|sort|hammer|figure|straighten)(?:s|ed|ing|d)?|figuring|shak(?:e|en|ing)|get|gets|got|getting)";
const A_FEW_OF_THE = "(?:(?:all|some|most|any|of|the|those|these|its|a|few|last|final|remaining|little) ){0,4}";
const BENDS = "(?:plans?|hoses?|systems?|schedules?|neck|back|spine|shoulders?|armou?r|cables?|cords?|wires?|chains?|ropes?|lines?|strings?|code|designs?|recipes?|process|tail|road|river|pipes?|tubes?|machine|machinery|routine|timeline|logic|plot|draft|plumbing|track|trail|route|path|curve|stem|necklace|yarn|thread)";

const KINKS = [
  // Hair, and the town's own word for it (lib/town-look-words.ts). Not "with a kinky twist".
  `kinky (?:[a-z]+ )?${HAIR}(?! pull)`,
  "kinky (?:twists|straight (?:hair|wig|weave))",
  "hair (?!and )(?:(?:is|was|type|texture|naturally|natural|short|long|tight|tightly|thick|dark|black|brown|very|and|in|4[abc]|coily|curly) ){0,4}kinky",
  "(?:coily|curly|afro|4[abc]) kinky",
  // Out of a plan: "I've got a few kinks" is the other thing.
  `${SMOOTH} out ${A_FEW_OF_THE}kinks|${SMOOTH} ${A_FEW_OF_THE}kinks out|(?:iron|smooth|straighten)(?:s|ed|ing)? ${A_FEW_OF_THE}kinks`,
  "kinks to (?:be )?(?:work|iron|smooth|sort|fix)(?:ed)?",
  `kinks? in ${THEIR}(?: [a-z]+)? ${BENDS}`,
  "(?:hose|cable|wire|pipe)s? kinks|(?:hose|rope|chain|cable|cord|wire|pipe)s? (?:has|had|have|got|gets) (?:a |no |some |any |two |a few )?kinks?",
  // The musical, and the band.
  "kinky boots",
  "(?:songs?|albums?|records?|covers?|tracks?|tunes?|hits?|riffs?|music|something|sunset|lola|afternoon|got me) by the kinks",
  "the kinks (?:songs?|albums?|records?|covers?|lp|single|posters?|shirt|t shirt|tee|vinyl|concert|gig|tribute|cassette|cd|on (?:vinyl|the jukebox|the radio))",
];

const OTHER_WORDS = [
  "(?:paint|varnish|wallpaper|rust|glue|floor|polish|wax|wires?|cables?|cord|bolt|thread|insulation|colou?r) strippers?",
  "aroused (?:(?:my|his|her|their|your|our|some|no|any|the|much|great|even|little) )?(?:suspicions?|curiosity|interest|attention|concern|anger|sympathy|envy|jealousy|fears?|debate|controversy)",
  "the only fans(?! (?:pages?|accounts?|links?|sites?|girls?|models?|subscriptions?|subscribers?|content|creators?|money|stars?) )",
  "only fans (?:of(?! course )|in the|at the|who|left)",
  "mak(?:e|ing) love (?:songs?|letters?|stor(?:y|ies)|potions?|poems?|work|happen|look|sound|seem|not war|a (?:priority|habit|verb|choice|game|competition|project)|last(?! (?:night|week|weekend|time|summer|winter|year|month) ))",
  "horny (?:toads?|lizards?|handed)",
  // The rugby position, the paint and the bluesman; the novel; the town in Pennsylvania.
  "(?:play|plays|played|playing) hooker (?:for|at|in)|rugby hookers?|hooker ?s green|john lee hooker",
  "of human bondage|debt bondage",
  "intercourse (?:pennsylvania|pa)|social intercourse",
  "orgy of (?:colou?rs?|violence|destruction|spending|shopping|food|cakes?|cheese|chocolate|sugar|flowers|wildflowers|books|reading|paperwork|wrapping paper|glitter|fireworks|noise)",
  "oilseed rape|rape seeds?",
  // Grated, in French, and monkfish, in Spanish.
  "rape (?:du|de la|des|les?|mes|tes)|rape a (?:fromage|muscade|legumes)|(?:fromage|gruyere|emmental|parmesan|comte|cheddar|coco|gingembre|chocolat|citron|zeste|fromage \\w+) rape",
  "(?:el|un|comi|cene|colas? de|medallones de|lomos? de|pescado) rape|rape (?:a la (?:plancha|marinera|gallega|romana|brasa|cazuela)|al (?:horno|ajillo|vapor|pil pil))",
  // Spanish, mostly Mexico's: "¿qué pedo?" is "what's up?", and somebody "bien pedo" is drunk.
  "(?:que|un|ni|al|hay|sin|buen|mal|bien|muy|estoy|esta|estaba|estamos|ando|anda|andaba|anduve|puro|medio|tu|mi|su|el|ese|otro|tan|mas|cual|mucho|algo|ponerme|ponerse|puse|puso) pedo",
];

/** To the end of the word, or to an exclamation mark, which lib/safety.ts also reads as an i ("p!nk"): "the naked eye!!" */
const HARMLESS = new RegExp(` (?:${[...WHICH_SEX, ...LESSONS_AND_NAMES, ...NAKED_AND_NUDE, ...KINKS, ...OTHER_WORDS].join("|")})(?=i* )`, "g");

/** The text with each of those phrases taken out, and its place kept, so the words around it don't meet. */
export const withoutHarmlessPhrases = (plain: string): string => plain.replace(HARMLESS, " _");
