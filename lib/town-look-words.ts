/**
 * What a description says of how somebody looks, for their small figure in the walkable town (lib/town-looks.ts): the
 * words of an appearance line as names the figures can wear (lib/town-sprite.ts). Only the words listed here count for
 * anything, and a word counts only for the thing it is said of:
 *
 *  - a line is cut into clauses at punctuation, "and", "but" and the words that put one thing beside another ("with",
 *    "in", "over"): "a pink scarf in her brown hair" is two clauses, and the hair is brown;
 *  - in a clause the words before a thing are that thing's, back to the thing before it ("black-haired man in a white
 *    suit"), and the words after the last thing are its too ("her hair is long");
 *  - a word with no thing describes the person only when no other noun follows it: "tall, freckled" does, "broad smile"
 *    and "a thin gold chain" don't;
 *  - after "no", "not", "never" or "without" nothing counts until the next comma, and what is named there is said not to
 *    be there.
 *
 * Unsure is unsaid: a word that could be two things says nothing, and the figure is dealt that part instead. A line in
 * one of the site's other languages is read through that language's own short list (lib/town-look-tongues.ts). Pure.
 */
import { BEARDS, BOTTOM_STYLES, BUILDS, CLOTH_COLOURS, EXTRAS, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, TOP_STYLES } from "./town-sprite";
import { inEnglish } from "./town-look-tongues";

/** What a line says, every part in the art's own names and left out when the line doesn't say it. */
export type LookWords = {
  skin?: string;
  /** "A lighter skin tone", "darker-skinned": a step from whatever else says the skin. */
  shade?: -1 | 1;
  build?: string;
  /** Pixels taller or shorter than most, as the figures count it. */
  height?: number;
  hair?: string;
  hairColour?: string;
  /** A colour their hair is said not to be ("definitely not blonde"): whatever they are dealt, it isn't that. */
  hairNot?: string;
  /** Greying, streaks, dyed tips. */
  hairSecond?: string;
  /** A hijab or a turban: no loose hair shows. */
  covered?: boolean;
  /** A beard's name, or "none" for a face said to be shaven. */
  beard?: string;
  beardColour?: string;
  top?: { style: string; colour?: string; under?: string };
  /** A suit, a tracksuit, a boiler suit: the trousers are cut from the top's cloth. */
  suit?: true;
  bottom?: { style: string; colour?: string };
  /** "All in black": the colour of whatever they wear, when no garment is named with it. */
  clothes?: string;
  shoes?: string;
  /** "glasses", "shades", or "none" for somebody said to wear none. */
  glasses?: string;
  glassesColour?: string;
  /** Everything smaller: a hat, a scarf, freckles, a grin. Never two things for the head. */
  extras: { kind: string; colour?: string }[];
};

type Entry = readonly [words: RegExp, name: string];

/**
 * Of a list of [words, name], the name whose words stand nearest the thing they describe: nearest the end of the text
 * when the thing follows it ("greying black hair" is black), nearest its start when the thing came first. Of two that
 * tie, the first listed, so "dark brown" is listed before "brown".
 */
function nearest(text: string, list: readonly Entry[], thingAfter = true): string | undefined {
  let name: string | undefined;
  let best = -1;
  for (const [re, n] of list)
    for (const m of text.matchAll(re)) {
      const score = thingAfter ? m.index + m[0].length : text.length - m.index;
      if (score > best) [name, best] = [n, score];
    }
  return name;
}

const has = (text: string, re: RegExp): boolean => text.search(re) >= 0;
const known = (list: readonly string[], name: string | undefined): string | undefined => (name !== undefined && list.includes(name) ? name : undefined);

// ---- The words ----

const PERSON = "wom[ae]n|m[ae]n|girls?|boys?|guys?|gal|lad(?:y|ies)?|gentlem[ae]n|person|lass|bloke|dude|fellow|chap";

/** Hair that is only said to be light. Of a beard the word is how little there is of it, and no colour ("light stubble"). */
const LIGHT: Entry = [/\blight\b/g, "sandy"];
/** Hair colours. Red hair is the figures' copper, as the looks builder's red is. */
const HAIR_COLOUR: readonly Entry[] = [
  // What the sun does to hair is not what a bottle does: listed first, so that "sun-bleached" isn't "bleached".
  [/\bsun ?(?:bleached|streaked|lightened|kissed)\b/g, "sandy"],
  [/\bplatinum(?: blonde?)?\b|\b(?:bleached|bleach|white|ice|peroxide|bottle)(?: blonde?)\b|\bbleached\b|\btow ?headed\b/g, "platinum"],
  [/\bstrawberry(?: blonde?)?\b|\bcopper(?: red)?\b|\bginger\b|\borange\b|\bcarroty?\b|\b(?:fiery|flame|bright) red\b|\bred(?: ?head(?:ed)?)?\b|\bscarlet\b|\bcrimson\b|\bcherry(?: red)?\b/g, "copper"],
  [/\bauburn\b|\b(?:dark|deep) red\b|\bburgundy\b|\bwine(?: red)?\b|\bmahogany\b|\bmaroon\b|\boxblood\b|\breddish brown\b|\bred brown\b/g, "auburn"],
  [/\bsandy(?: blonde?| brown)?\b|\b(?:dark|dirty|honey|ash|dishwater) blonde?\b|\blight brown\b|\bmous[ey]y?(?: brown)?\b|\bcaramel\b|\btawny\b/g, "sandy"],
  [/\b(?:dark|deep) brown\b|\bespresso\b|\b(?:almost|nearly|near) black\b|\bbrown black\b|\bblack brown\b/g, "espresso"],
  [/\bchestnut(?: brown)?\b|\brusset\b|\bwarm brown\b|\bconker\b/g, "chestnut"],
  [/\bsilver(?:y)?(?: gr[ea]y| white)?\b|\b(?:snow|pure|bright)? ?white\b|\bsnowy\b/g, "silver"],
  [/\bgr[ea]y\b|\biron(?: gr[ea]y)?\b|\bsteel(?: gr[ea]y)?\b|\bash(?:en| gr[ea]y)?\b|\bpewter\b/g, "grey"],
  [/\bblonde?s?\b|\bgolden(?: blonde?)?\b|\bflaxen\b|\byellow\b|\bstraw(?: coloured| colored)?\b|\bhoney\b|\bfair\b/g, "blonde"],
  [/\bjet(?: black)?\b|\bblack\b|\braven(?: black)?\b|\binky\b|\bebony\b|\bcoal(?: black)?\b/g, "black"],
  [/\bpink\b|\bmagenta\b|\bfuchsia\b|\bbubblegum\b|\brose(?: gold)?\b/g, "pink"],
  [/\bblue\b|\bindigo\b|\bcobalt\b|\bnavy\b/g, "blue"],
  [/\bteal\b|\bcyan\b|\bturquoise\b|\bgreen\b|\bmint\b|\baqua\b|\bseafoam\b|\bemerald\b/g, "cyan"],
  [/\bpurple\b|\bviolet\b|\blavender\b|\blilac\b|\bplum\b|\bamethyst\b/g, "violet"],
  [/\bbrown\b|\bbrunettes?\b|\bchocolate(?: brown)?\b|\bhazel\b|\bcoffee\b|\bwalnut\b|\bmocha\b/g, "brown"],
  [/\bdark\b/g, "espresso"],
  LIGHT,
];
const BEARD_COLOUR: readonly Entry[] = HAIR_COLOUR.filter((e) => e !== LIGHT);
/** What is said of a person and means their hair: "a blonde", "ginger, loud". Ginger is also a cat and a biscuit. */
const HAIR_PEOPLE: readonly Entry[] = [
  [/\b(?:platinum|bleached|bottle|peroxide) blondes?\b/g, "platinum"],
  [/\b(?:strawberry) blondes?\b/g, "copper"],
  [/\b(?:dirty|dark|sandy|honey|ash) blondes?\b/g, "sandy"],
  [/\bblondes?\b|\bblond\b/g, "blonde"],
  [/\bbrunettes?\b/g, "brown"],
  [/\bred ?head(?:s|ed)?\b|\bginger\b(?! (?:beer|ale|tea|wine|cat|tom|kitten|bread|biscuits?|snaps?|nuts?|root|shots?|syrup|sweets?|cake|loaf))/g, "copper"],
];
/** One word of how hair is, for the run of them before "haired". */
const HAIR_WORD = /^(?:long|short|shortish|longish|shoulderlength|chinlength|waistlength|midlength|mediumlength|curly|wavy|straight|kinky|coily|frizzy|messy|tousled|wild|shaggy|sleek|cropped|thick|thin|fine|fair|dark|light|jet|raven|black|brown|blonde?|red|auburn|ginger|copper|chestnut|silver|gr[ea]y|white|platinum|golden|sandy|pink|blue|green|teal|purple|violet|lilac|orange|dirty|dyed|bleached)$/;

/** How hair is worn, by what it is called. A bun counts only as hair: nobody is their cinnamon bun. */
const HAIR_SHAPE: readonly Entry[] = [
  [/\b(?:receding|thinning)\b|\bbalding\b/g, "horseshoe"],
  [/\bwisp[sy]?\b|\btufts?\b/g, "wisps"],
  [/\bmohawk\b|\bmohican\b/g, "mohawk"],
  [/\bsha(?:ved|ven) sides?\b|\bundercut\b|\bside ?cut\b/g, "undercut"],
  [/\bbuzz(?:ed| ?cut)?\b|\bcrew ?cut\b|\bclose cropped\b|\bcropped close\b|\bshorn\b|\bsha(?:ved|ven)\b|\bstubbl[ey]\b/g, "buzz"],
  [/\bafro\b|\bfro\b/g, "afro"],
  [/\blocs\b|\bdreadlocks\b|\bdreads\b/g, "locs"],
  [/\bbraids\b|\bbraided\b|\bcornrows?\b/g, "braids"],
  [/\bbraid\b|\bplait(?:s|ed)?\b|\bpigtails?\b/g, "plait"],
  [/\bponytail\b|\bpony tail\b|\b(?:tied|pulled|scraped|drawn|held|gathered|bound) (?:\w+ )?back\b|\btied up\b/g, "ponytail"],
  [/\bup ?do\b|\bchignon\b|\bbeehive\b|\bfrench twist\b|\b(?:pinned|piled|swept|put|twisted|worn) (?:up|high)\b/g, "updo"],
  [/\bbuns?\b|\btop ?knot\b/g, "bun"],
  [/\bpixie\b/g, "pixie"],
  [/\bbob(?:bed)?\b|\bchinlength\b|\bjawlength\b/g, "bob"],
  [/\bfringe\b|\bbangs\b/g, "fringe"],
  [/\bquiff(?:ed)?\b|\bpompadour\b|\bcoiffed\b/g, "quiff"],
  [/\bfade[d]?\b|\btaper(?:ed)?\b|\bhigh and tight\b/g, "fade"],
  [/\bslick(?:ed)?\b|\b(?:swept|combed|brushed|pushed|smoothed) back\b|\bgelled\b|\bpomaded?\b/g, "slick"],
  [/\bside part(?:ed|ing)?\b|\bneatly (?:parted|combed)\b|\bcomb ?over\b/g, "sidepart"],
  [/\bmullet\b/g, "shag"],
];
const COILY = /\bcoil(?:s|y|ed)?\b|\bkinky\b|\bnatural\b|\b4c\b/;
/** Curls that are called curls, and are the tight kind. */
const TIGHT = /\btight\b|\bkinky\b|\bcoily\b/;
const CURLY = /\bcurl(?:s|y|ed)?\b|\bringlets\b|\bpermed\b|\bcorkscrew\b|\bfrizzy\b/;
const WAVY = /\bwav(?:es|ed|y)\b|\bflowing\b|\bcascading\b/;
const MESSY = /\bshag(?:gy)?\b|\btousled\b|\bmessy\b|\bwild\b|\bunruly\b|\bdishevell?ed\b|\bruffled\b|\bwindswept\b|\bbed ?head\b|\bmop\b|\buntidy\b|\bunkempt\b|\btangled\b|\bspik(?:y|ed)\b/;
const LONG = /\blong\b|\bwaistlength\b|\bdown (?:to|past)\b/;
const MIDDLING = /\b(?:shoulder|mid|medium)length\b/;
const SHORT = /\bshort\b|\bshortish\b|\bcropped\b|\bcrop\b|\btrim(?:med)?\b/;
const STRAIGHT = /\bstraight\b|\bsleek\b|\bpoker straight\b/;
const NEAT = /\b(?:precisely|neatly|sharply|carefully|immaculately|well) (?:cut|combed|groomed|trimmed|kept)\b|\bneat\b|\btidy\b/;
/** Words a part may hold and still be only about the hair said just before or after it. */
const HAIR_ONLY = /^(?:(?:a|an|her|his|their|is|are|was|very|quite|mostly|always|naturally|half|kept|worn|cut|styled|dyed|bleached|streaked|tied|pulled|swept|scraped|pinned|piled|back|up|down|loose|tight|neat|neatly|fast|high|low|shoulderlength|chinlength|jawlength|waistlength|midlength|mediumlength|waves|layers|natural|jet|dark|light|long|short|wavy|curly|straight|kinky|coily|frizzy|messy|tousled|wild|unruly|slick|slicked|sleek|shaggy|cropped|thick|black|brown|blonde?|red|auburn|ginger|copper|chestnut|silver|gr[ea]y|white|platinum|golden|sandy|pink|blue|green|teal|purple|violet|lilac|orange)(?: |$))+$/;
/** Of those, the ones that could as well be about the person: they join the hair only after "is". */
const HAIR_OR_BODY = /^(?:short|long|thick|dark|light)$/;

const BEARD: readonly Entry[] = [
  [/\b(?:clean|freshly|smooth|close) ?sha(?:ven|ved)\b|\bbeardless\b/g, "none"],
  [/\bgoatee\b|\bsoul patch\b|\bvan ?dyke\b/g, "goatee"],
  [/\bhandlebar\b|\b(?:waxed|curled|twirled)\b/g, "handlebar"],
  [/\bwalrus\b/g, "walrus"],
  [/\b(?:full|thick|bushy|long|big|wild|great|huge|heavy|braided|magnificent|enormous|untamed|shaggy)\b.*\bbeard/g, "fullbeard"],
  [/\bbeard(?:ed|s)?\b|\bwhiskers\b|\bfacial hair\b/g, "beard"],
  [/\bstubbl(?:e|ed|y)\b|\bfive o'clock shadow\b|\bunshaven\b|\bscruff\b/g, "stubble"],
  [/\bmou?stache[sd]?\b/g, "moustache"],
];

/**
 * Skin, lightest words last, so that "dark brown" is dark. A word that names no skin there is ("green") says nothing.
 * A name in brackets is a weak one: "light" and "dark" on their own, and what sun and wind do to a skin. It is the tone
 * of somebody nothing else is said of. Of somebody said to be Black, or Korean, light and dark are a shade of that and
 * weather is nothing: a light-skinned Black woman is not white (lookWords).
 */
const SKIN: readonly Entry[] = [
  [/\b(?:very|really|extremely) dark\b|\bdarkest\b|\bebony\b|\bjet(?: black)?\b|\bblue black\b|\bonyx\b|\bobsidian\b/g, "ebony"],
  [/\b(?:deep|dark|rich)(?: \w+)? brown\b/g, "deep"],
  [/\b(?:light|pale)(?: \w+)? (?:tan|olive|medium)\b|\blightly tanned\b/g, "olive"],
  [/\b(?:light|pale) gold(?:en)?\b/g, "light"],
  [/\b(?:medium|mid|golden|light|pale) brown\b/g, "tan"],
  [/\bbrown\b|\bcinnamon\b|\bmocha\b|\bchestnut\b|\bwalnut\b|\bteak\b|\bhazelnut\b|\bsienna\b|\bterracotta\b/g, "brown"],
  [/\btan(?:ned)?\b|\bbronzed?\b|\bcaramel\b|\bcopper\b|\bamber\b|\btoffee\b|\bmedium\b/g, "tan"],
  [/\bweathered\b|\bsun (?:tanned|browned|baked)\b/g, "(tan)"],
  [/\bolive\b|\bgolden\b|\bsallow\b|\bbeige\b|\bsun ?kissed\b|\bhoney\b/g, "olive"],
  [/\bdark\b/g, "(dark)"],
  [/\bdeep\b|\bblack\b|\bmahogany\b|\bchocolate\b|\bespresso\b|\bcocoa\b|\bumber\b/g, "deep"],
  [/\bpale\b|\bporcelain\b|\bivory\b|\balabaster\b|\bmilky?\b|\bpasty\b|\bpaper white\b|\bsnow white\b|\bghostly\b|\bwhite\b|\bchalky?\b|\bvery fair\b/g, "pale"],
  [/\bfair\b|\bpeach(?:y|es)?\b|\bpink\b|\bcream(?:y)?\b/g, "fair"],
  [/\brosy\b|\bruddy\b|\bsunburn(?:t|ed)\b|\bwindburn(?:t|ed)\b/g, "(fair)"],
  [/\blight\b/g, "(light)"],
  [/\b(?:blue|green|gr[ea]y|purple|violet|red|silver|gold|metal|chrome|scal(?:es|y)|fur(?:ry)?)\b/g, "none"],
];
const SHADE: readonly Entry[] = [
  [/\b(?:lighter|paler|fairer)\b/g, "-1"],
  [/\b(?:deeper|darker)\b/g, "1"],
];
/** One word of how skin is, for the run of them before "skinned". */
const SKIN_WORD = /^(?:very|deep|dark|rich|light|pale|fair|olive|tan|tanned|brown|black|white|golden|bronze|ebony|medium|warm|lighter|darker|deeper|paler|fairer)$/;
/** The builder's five, in its own middle tones, and one it hasn't: where somebody says they are from. */
const ORIGIN: readonly Entry[] = [
  [/\bsouthasian\b|\bindian\b|\bpakistani\b|\bbangladeshi\b|\bsrilankan\b|\btamil\b|\bpunjabi\b|\bbengali\b|\bdesi\b/g, "brown"],
  [/\bafrican\b|\bafro(?:caribbean|latin[aox]?)\b|\b(?:african|afro)american\b|\bcaribbean\b|\bjamaican\b|\bhaitian\b|\bnigerian\b|\bghanaian\b|\bkenyan\b|\bethiopian\b|\bsomali\b/g, "deep"],
  [/\b(?:east|southeast)asian\b|\basian\b|\bkorean\b|\bjapanese\b|\bchinese\b|\bvietnamese\b|\bthai\b|\bfilipin[ao]\b|\btaiwanese\b/g, "light"],
  [/\blatin[aox]\b|\blatinamerican\b|\bhispanic\b|\bmexican\b|\bcolombian\b|\bperuvian\b|\bpuertorican\b|\bbrazilian\b|\bcuban\b/g, "tan"],
  [/\barab(?:ic)?\b|\bmiddleeastern\b|\bpersian\b|\biranian\b|\begyptian\b|\blebanese\b|\bmoroccan\b|\bturkish\b|\bsyrian\b/g, "olive"],
  [/\bcaucasian\b|\bscandinavian\b|\bnordic\b|\bnorwegian\b|\bswedish\b|\bdanish\b|\birish\b|\bscottish\b|\bicelandic\b/g, "fair"],
];
/** Who somebody is said to be, which says their skin: a Black woman, never a black-haired one (her "black" is the hair's). */
const PEOPLE: readonly Entry[] = [...ORIGIN, [/\bblack\b/g, "deep"], [/\bwhite\b/g, "fair"], [/\bbrown\b/g, "brown"]];
/** And how they are said to look, which says it too: a pale woman, a tanned man. */
const PEOPLE_SKIN: readonly Entry[] = [...PEOPLE, [/\bpale\b|\bpasty\b/g, "pale"], [/\btanned\b|\bbronzed\b/g, "tan"]];
const BARE_SKIN: readonly Entry[] = [...ORIGIN, [/\bpale\b|\bpasty\b/g, "pale"], [/\btan(?:ned)?\b|\bbronzed\b/g, "tan"]];

const BUILD: readonly Entry[] = [
  [/\blean muscled\b|\blean(?: and|,)? muscular\b/g, "athletic"],
  [/\bheavy\b|\bheavyset\b|\boverweight\b|\bfat\b|\bhefty\b|\blarge\b|\bbig\b(?! (?:smile|grin|laugh|heart|hair|eyes|glasses|hat|coat|boots))/g, "heavy"],
  [/\bstocky\b|\bstout\b|\bportly\b|\bplump\b|\bchubby\b|\brotund\b|\btubby\b|\bpudgy\b|\bsquat\b|\bthickset\b|\bdumpy\b|\bplussize\b|\bfullfigured\b/g, "stout"],
  [/\bbroad\b|\bmuscular\b|\bmuscled\b|\bburly\b|\bbrawny\b|\bbeefy\b|\bhulking\b|\bstrapping\b|\bbarrelchested\b|\bwellbuilt\b|\bpowerful\b|\bbulky\b/g, "broad"],
  [/\bcurvy\b|\bcurvaceous\b|\bhourglass\b|\bvoluptuous\b/g, "curvy"],
  [/\bathletic\b|\btoned\b|\bfit\b|\bsporty\b|\bstrong\b|\bsinewy\b|\b(?:runner|swimmer|dancer|climber|gymnast|boxer|surfer)\b/g, "athletic"],
  [/\bslim\b|\bslender\b|\bthin\b|\blean\b|\bwiry\b|\blanky\b|\bwillowy\b|\bskinny\b|\bslight\b|\blithe\b|\bgangly\b|\bbony\b|\bscrawny\b|\bnarrow\b|\bpetite\b/g, "slim"],
  [/\baverage\b|\bmedium\b|\bordinary\b/g, "average"],
];
/** A build said by likeness: "built like a wardrobe". */
const BUILT_LIKE: readonly Entry[] = [
  [/\blike an? (?:\w+ )?(?:wardrobe|tank|fridge|brick|barn|bear|ox|bull|truck|door|wall|boulder|tree|oak|bulldozer|linebacker)\b/g, "broad"],
  [/\blike an? (?:\w+ )?(?:rake|whippet|beanpole|bird|twig|reed|scarecrow|coat ?hanger|pencil)\b/g, "slim"],
];
const HEIGHT: readonly Entry[] = [
  [/\b(?:very|extremely|incredibly|impossibly|really|freakishly|absurdly) tall\b|\btowering\b|\bgiant\b|\bgigantic\b|\benormously tall\b/g, "2"],
  [/\btall\b|\bstatuesque\b|\blanky\b|\bleggy\b|\blong legged\b/g, "1"],
  // Never more than one step down: the smallest figures could be taken for children, and nobody here is one.
  [/\bshort\b|\bshortish\b|\bsmall\b|\btiny\b|\bpetite\b|\blittle\b|\bdiminutive\b|\bcompact\b|\bpint sized\b/g, "-1"],
];
/** One word that can stand before a person and be about them. */
const BODY_WORD = /^(?:tall|short|shortish|small|tiny|petite|little|diminutive|compact|towering|giant|statuesque|lanky|leggy|slim|slender|thin|lean|wiry|willowy|skinny|slight|lithe|gangly|bony|scrawny|narrow|athletic|toned|fit|sporty|strong|sinewy|muscular|muscled|burly|brawny|beefy|hulking|strapping|broad|powerful|bulky|stocky|stout|portly|plump|chubby|rotund|tubby|pudgy|squat|thickset|dumpy|heavy|heavyset|plussize|overweight|fat|hefty|large|big|curvy|curvaceous|hourglass|fullfigured|voluptuous|barrelchested|wellbuilt|average|medium)$/;
/** Words that say nothing themselves and break nothing: a describing word may stand before them and still count. */
const FILLER = /^(?:a|an|the|this|that|her|his|their|its|she|he|they|it|is|are|was|were|be|been|am|has|have|had|very|quite|rather|really|extremely|incredibly|impossibly|so|pretty|fairly|somewhat|bit|always|usually|often|still|just|only|all|both|too|also|more|most|side|looking|and|or|of|kind|sort|half|part|mixed|young|old|older|elderly|middle|aged|handsome|beautiful|striking|quiet|loud)$/;
/** Words that start a likeness or a reason: whatever follows them is not what the word before them describes ("pale as milk"). */
const THAN = /^(?:as|than|for|enough|like|yet|though|if|when|because|since|despite|to)$/;

const CLOTH: readonly Entry[] = [
  [/\bnavy(?: blue)?\b|\bmidnight(?: blue)?\b|\b(?:dark|deep|ink) blue\b/g, "navy"],
  [/\b(?:sky|light|pale|baby|powder|ice|pastel) blue\b|\bcornflower\b/g, "sky"],
  [/\b(?:dark|bottle|forest|deep|hunter|racing|pine) green\b/g, "bottle"],
  [/\b(?:olive|army|military|khaki) green\b|\bolive\b|\bcamo(?:uflage)?\b|\bmilitary\b/g, "olive"],
  [/\b(?:moss|sage)(?: green)?\b|\bfern\b/g, "moss"],
  [/\b(?:mint|sea ?foam)(?: green)?\b|\baqua(?:marine)?\b|\bcyan\b/g, "aqua"],
  [/\bburgundy\b|\bmaroon\b|\bwine(?: red)?\b(?! (?:stain|glass|bottle|bar))|\b(?:dark|deep|blood) red\b|\bclaret\b|\boxblood\b|\bcrimson\b/g, "burgundy"],
  [/\boff white\b|\bcream\b|\bivory\b|\bbeige\b|\becru\b|\boatmeal\b/g, "cream"],
  [/\bcharcoal\b|\b(?:dark|deep) gr[ea]y\b|\bgraphite\b/g, "charcoal"],
  [/\bslate\b|\bgunmetal\b/g, "slate"],
  [/\bsteel(?: gr[ea]y| blue)?\b/g, "steel"],
  [/\b(?:light|pale|dove) gr[ea]y\b|\bsilver\b/g, "silver"],
  [/\bgr[ea]y\b|\bash\b|\bpewter\b/g, "grey"],
  [/\bblack\b|\bjet\b|\bonyx\b/g, "black"],
  [/\bwhite\b|\bsnowy\b/g, "white"],
  [/\b(?:hot|bright|shocking|neon) pink\b|\bmagenta\b|\bfuchsia\b|\bcerise\b/g, "magenta"],
  [/\b(?:pale|light|baby|pastel|dusty|powder|soft) pink\b|\bblush\b|\brose\b/g, "blush"],
  [/\bpink\b/g, "pink"],
  [/\bcoral\b|\bsalmon\b|\bpeach\b|\bapricot\b/g, "coral"],
  [/\bburnt orange\b|\bterracotta\b|\brust\b|\bbrick(?: red)?\b|\bcopper\b|\bcinnamon\b/g, "terracotta"],
  [/\bscarlet\b|\bred\b|\bcherry\b|\bruby\b|\btomato\b/g, "red"],
  [/\borange\b|\btangerine\b|\bamber\b/g, "orange"],
  [/\bmustard\b|\bgold(?:en)?\b|\bochre\b|\bsaffron\b/g, "mustard"],
  [/\byellow\b|\blemon\b|\bcanary\b|\bhi vis\b|\bhigh vis(?:ibility)?\b/g, "yellow"],
  [/\bkhaki\b|\btaupe\b|\bfawn\b/g, "khaki"],
  [/\bstone\b/g, "stone"],
  [/\bsand(?:y)?\b/g, "sand"],
  [/\bemerald\b|\bgreen\b|\bjade\b|\blime\b/g, "green"],
  [/\bteal\b|\bturquoise\b|\bpetrol\b|\bpeacock\b/g, "teal"],
  [/\bindigo\b/g, "indigo"],
  [/\b(?:royal|cobalt|electric|bright) blue\b|\bcobalt\b|\bblue\b|\bazure\b|\bsapphire\b/g, "blue"],
  [/\baubergine\b|\beggplant\b/g, "aubergine"],
  [/\bplum\b|\b(?:dark|deep) purple\b/g, "plum"],
  [/\blilac\b|\blavender\b|\b(?:pale|light|pastel) purple\b|\bperiwinkle\b/g, "lilac"],
  [/\bmauve\b/g, "mauve"],
  [/\bviolet\b|\bpurple\b|\bamethyst\b/g, "violet"],
  [/\bcamel\b|\btan\b|\bcaramel\b|\btoffee\b/g, "tan"],
  [/\bbrown\b|\bchocolate\b|\bmocha\b|\btweed\b|\bchestnut\b|\bbronze\b/g, "brown"],
];
/** Words that only hint at a colour, for a garment with none said. */
const CLOTH_HINT: readonly Entry[] = [
  [/\bdenim\b|\bjean\b/g, "denim"],
  [/\bleather\b|\bbiker\b|\btux(?:edo)?\b|\bdinner\b/g, "black"],
  [/\bdark\b/g, "charcoal"],
  [/\bcrisp\b|\bstarched\b|\blab\b|\bchef\b/g, "white"],
  [/\blinen\b/g, "cream"],
  [/\bflannel\b|\bplaid\b|\blumberjack\b|\btartan\b/g, "red"],
  [/\bpinstriped?\b|\bpin striped?\b/g, "navy"],
];

/** Where each kind of garment goes over the others: a coat is the top, whatever is named first. */
const LAYER: Record<string, number> = { coat: 3, stormcoat: 3, peacoat: 3, greatcoat: 3, duster: 3, opencoat: 3 };
for (const s of ["jacket", "bomber", "blazer", "cardigan", "longcardigan", "waistcoat", "gilet", "hoodie", "hooded", "track", "ziptop"]) LAYER[s] = 2;
const DRESSES = ["dress", "sundress", "sheath"];

type Kind = "hair" | "bald" | "beard" | "skin" | "eyes" | "person" | "body" | "belly" | "top" | "bottom" | "shoes" | "hat" | "cover" | "glasses" | "worn" | "face" | "other";
type Spec = readonly [kind: Kind, words: RegExp, name?: string];

/**
 * Every noun the reader knows, with what it is here. Of two that overlap, the one that starts first, then the longer:
 * "dress shirt" is a shirt, "facial hair" a beard, "wine glasses" nothing anybody wears.
 */
const THINGS: readonly Spec[] = [
  // What looks like something else's word, and is nothing a figure wears.
  ["other", /\b(?:chest|body|arm|leg|nose|ear|cat|dog|horse|pet) hair\b|\bhair ?(?:dresser|spray|brush|pins?|clips?|net|dryer)\b/g],
  // A hairless chest is no bald head, and nor is a bald eagle.
  ["other", /\bhairless (?:\w+ )?(?:chest|body|torso|arms?|legs?|face|chin|cheeks?|back|cat|dog)\b|\b(?:chest|body|torso|arms?|legs?|face|chin|cheeks?|back) (?:is|are|was|were) hairless\b|\bbald (?:eagles?|tyres?|tires?|faced|truth|lies?)\b/g],
  ["other", /\b(?:wine|beer|champagne|cocktail|martini|shot|pint|empty|magnifying|opera|field|drinking|whisky|whiskey|water|clinking|raised|two|three|four|five|six|several|many) (?:\w+ )?glasses\b|\bglasses of\b|\bshades of\b/g],
  ["other", /\bdress (?:code|sense|uniform|rehearsal|circle|socks|trousers|pants)\b|\b(?:to|will|would|can|could|they|we|you|i|who) dress\b|\bdress (?:up|down|like|for|as|to)\b/g],
  ["other", /\b(?:bathing|swim|birthday|space|wet|diving|law|cat|snow|body|play|follow(?:s|ing)?) ?suit\b|\bswimsuit\b|\bwetsuit\b|\bpetticoat\b|\bturncoat\b|\bundercoat\b/g],
  ["other", /\b(?:knee|bottle|ice|night|swim|shower) ?cap\b|\bcap sleeves?\b|\btop (?:hat|button|shelf|floor|of|speed|marks?|notch)\b|\bon top\b|\bblack belt in\b|\bbelt(?:s|ed)? out\b/g],
  ["other", /\b(?:lips?|nails?|teeth|tooth|eyebrows?|brows?|hands?|fingers?|forearms?|arms?|legs?|knuckles|voice|scars?|tattoos?|cheekbones|nose|jaw|chin|smile|laugh|make ?up|eyeshadow|socks?|gloves?|mittens|watch|rings?|bracelets?|bangles?|hats?|bags?|umbrella|cane|bike|car|cat|dog|palette)\b/g],

  ["beard", /\bfacial hair\b|\bbeard(?:ed|s)?\b|\bstubbl(?:e|ed|y)\b|\bgoatee\b|\bmou?stache[sd]?\b|\bfive o'clock shadow\b|\bunshaven\b|\bscruff\b|\bwhiskers\b|\bsoul patch\b|\b(?:clean|freshly|smooth|close) ?sha(?:ven|ved)\b|\bbeardless\b/g],
  ["bald", /\bbald(?:ing)?\b|\bsha(?:ved|ven) head\b|\bhead (?:is |was )?(?:clean )?sha(?:ved|ven)\b|\bhairless\b|\bskinhead\b/g],
  ["hair", /\bhair(?:ed|cut|do|style|line)?\b/g],
  ["hair", /\bcurls\b(?! (?:up|into|around|round))|\bringlets\b/g, "curls"],
  ["hair", /\bcoils\b(?! of)/g, "coils"],
  // Waves are hair only after a word that hair has: the sea has waves too, and so has a hand.
  ["hair", /(?<=\b(?:auburn|blonde?|dark|brown|black|red|golden|silver|gr[ea]y|white|copper|chestnut|honey|sandy|ginger|loose|soft|beach|beachy|glossy|tumbling|shoulderlength|waistlength|chinlength|midlength|mediumlength) )waves\b/g, "waves"],
  ["hair", /\bbraids\b|\bcornrows\b/g, "braids"],
  ["hair", /\bbraid\b|\bplaits?\b|\bpigtails?\b/g, "plait"],
  ["hair", /\blocs\b|\bdreadlocks\b|\bdreads\b/g, "locs"],
  ["hair", /\bponytail\b|\bpony tail\b/g, "ponytail"],
  ["hair", /\bup ?do\b|\bchignon\b|\bbeehive\b|\bfrench twist\b/g, "updo"],
  ["hair", /\btop ?knot\b|\bman ?bun\b|\b(?:messy|high|low|neat|tight|loose|sleek|little|small|tidy|severe) (?:\w+ )?buns?\b/g, "bun"],
  ["hair", /\bafro\b(?! (?:caribbean|latin[aox]?|american|cuban|brazilian|beat|punk))|\bfro\b/g, "afro"],
  ["hair", /\b(?:buzz|crew) ?cut\b/g, "buzz"],
  ["hair", /\bpixie(?: cut| crop)?\b/g, "pixie"],
  ["hair", /\bbob\b/g, "bob"],
  ["hair", /\bfringe\b|\bbangs\b/g, "fringe"],
  ["hair", /\bmohawk\b|\bmohican\b/g, "mohawk"],
  ["hair", /\bquiff\b|\bpompadour\b/g, "quiff"],
  ["hair", /\bundercut\b/g, "undercut"],
  ["hair", /\bmullet\b/g, "shag"],
  ["hair", /\bmane\b|\btresses\b|\blocks\b/g],

  // A face has the skin's colour ("a weathered brown face"); what is put on one hasn't.
  ["other", /\bface ?(?:masks?|paint|coverings?|shields?|tattoos?|piercings?|cream|powder|value|time)\b/g],
  ["skin", /\bskin(?:ned| ?tone)?\b|\bcomplexion(?:ed)?\b|\bcomplected\b|\bfaced?\b/g],
  ["eyes", /\beyes?\b|\beyed\b/g],
  ["person", new RegExp(`\\b(?:${PERSON})\\b`, "g")],
  ["body", /\bbuild\b|\bbuilt\b|\bframe\b|\bfigure\b|\bphysique\b|\bbody\b|\bshoulder(?:s|ed)?\b|\bstature\b/g],
  ["belly", /\bbelly\b|\bpaunch\b|\bpot ?belly\b|\bsoft middle\b|\bdad bod\b/g],

  ["glasses", /\bsun ?glasses\b|\bshades\b|\baviators\b|\bray ?bans\b|\b(?:dark|tinted|mirrored) glasses\b|\bsunnies\b/g, "shades"],
  ["glasses", /\bglasses\b|\bspectacles\b|\bspecs\b|\bbifocals\b|\bhorn rims\b|\bpince nez\b|\bbespectacled\b/g, "glasses"],

  ["cover", /\bhijabi?\b|\bkhimar\b|\bniqab\b|\bchador\b|\bburqa\b|\bshayla\b/g, "hijab"],
  ["cover", /\bturban\b|\bd[uo] ?rag\b|\bhead ?wrap\b|\bgele\b|\btichel\b|\bdastar\b/g, "wrap"],
  ["cover", /\bhead ?scarf\b|\bhead ?scarves\b|\bkerchief\b|\bbandann?a\b|\bbabushka\b|\bhair ?scarf\b/g, "headscarf"],

  ["hat", /\bflat ?cap\b|\bnewsboy(?: cap)?\b|\bbaker ?boy(?: cap)?\b|\bfedora\b|\btrilby\b|\bbowler(?: hat)?\b|\bpork ?pie(?: hat)?\b/g, "flatcap"],
  ["hat", /\b(?:baseball|ball|trucker|dad) ?cap\b|\bsnapback\b/g, "baseballcap"],
  ["hat", /\bbeanies?\b|\b(?:wooll?y|wool|knit(?:ted)?|bobble|watch|ski) (?:hat|cap)\b|\btoque\b/g, "beanie"],
  ["hat", /\b(?:sun|straw|wide brimmed|floppy|panama|gardening) ?hat\b|\bboater\b/g, "sunhat"],
  ["hat", /\b(?:cowboy|cowgirl|ten gallon) hat\b|\bstetson\b/g, "cowboyhat"],
  ["hat", /\b(?:chef|cook|paper) (?:hat|cap)\b/g, "cookcap"],
  ["hat", /\b(?:captain|sailor|skipper|naval|officer|peaked|pilot) (?:cap|hat)\b/g, "captaincap"],
  ["hat", /\bparty hat\b/g, "partyhat"],
  ["hat", /\bcaps?\b/g, "cap"],
  ["hat", /\bneckphones\b/g, "neckphones"],
  ["hat", /\bheadphones\b|\bearphones\b/g, "headphones"],
  ["hat", /\bhead ?band\b|\bhair ?band\b|\balice band\b|\bsweat ?band\b/g, "headband"],
  ["hat", /\bhairflower\b/g, "flower"],

  ["top", /\bturtle ?necks?\b|\bpolo ?necks?\b|\broll ?neck\b|\bmock ?neck\b/g, "turtleneck"],
  ["top", /\bhooded (?:jacket|coat|parka)\b/g, "hooded"],
  ["top", /\bhoodies?\b|\bhoody\b|\bhooded (?:sweatshirt|top|jumper|sweater)\b/g, "hoodie"],
  ["top", /\b(?:long|longline|knee length|duster|ankle length) cardigan\b/g, "longcardigan"],
  ["top", /\bcardigans?\b|\bcardi\b/g, "cardigan"],
  ["top", /\bgilet\b|\bbody ?warmer\b|\b(?:puffer|down|quilted|utility|fishing|safety|fleece|hi vis|high vis(?:ibility)?|reflective) vest\b/g, "gilet"],
  ["top", /\bwaistcoats?\b|\b(?:sweater|knit(?:ted)?) vest\b|\bvest\b(?! top)/g, "waistcoat"],
  ["top", /\btank top\b|\bvest top\b|\bsinglet\b|\bcamisole\b|\bcrop top\b|\btube top\b|\bhalter(?: ?neck| top)?\b|\bmuscle (?:shirt|tee|vest)\b/g, "tank"],
  ["top", /\bbomber\b|\bvarsity jacket\b|\bletterman\b|\bflight jacket\b|\bpuffer(?: jacket| coat)?\b|\b(?:down|quilted) jacket\b/g, "bomber"],
  ["top", /\b(?:track|shell|sweat) ?suit\b/g, "tracksuit"],
  ["top", /\btrack (?:jacket|top)\b|\btrackie top\b/g, "track"],
  ["top", /\bzip up\b|\bzip top\b|\b(?:quarter|half) zip\b|\bfleece\b/g, "ziptop"],
  ["top", /\bboiler ?suit\b|\bjump ?suit\b|\bcoveralls?\b|\bscrubs\b|\bflight suit\b|\boverall\b/g, "overall"],
  ["top", /\bblazers?\b|\bsuit jacket\b|\bsports? (?:coat|jacket)\b|\bdinner jacket\b/g, "blazer"],
  ["top", /\btux(?:edo)?\b|\bsuit\b|\bpantsuit\b|\btrouser suit\b/g, "suit"],
  ["top", /\brain ?coat\b|\bstorm ?coat\b|\brain jacket\b|\boilskins?\b|\banorak\b|\bcagoule\b|\bmackintosh\b|\bslicker\b|\bwaterproof\b|\bparka\b|\bwindbreaker\b/g, "stormcoat"],
  ["top", /\bpea ?coat\b|\breefer(?: jacket)?\b/g, "peacoat"],
  ["top", /\bgreat ?coat\b|\bfrock ?coat\b|\bcloak\b|\bcape\b|\brobes?\b|\bcassock\b/g, "greatcoat"],
  ["top", /\blab ?coat\b|\bdressing gown\b|\bbath ?robe\b|\bhousecoat\b/g, "opencoat"],
  ["top", /\bduster\b/g, "duster"],
  ["top", /\b(?:over|top|trench) ?coats?\b|\bcoats?\b|\btrench\b/g, "coat"],
  ["top", /\bjackets?\b|\bblouson\b/g, "jacket"],
  ["top", /\bsun ?dress\b/g, "sundress"],
  ["top", /\bgowns?\b|\bsaris?\b|\bsaree\b|\babaya\b|\bcheongsam\b|\bqipao\b|\bjilbab\b|\bthobe\b/g, "sheath"],
  ["top", /\bdress(?:es)?\b|\bfrocks?\b|\bmini ?dress\b/g, "dress"],
  ["top", /\btunics?\b|\bkaftan\b|\bcaftan\b|\bkimono\b|\bkurta\b|\bdashiki\b|\bsmock\b|\bponcho\b/g, "tunic"],
  ["top", /\bt ?shirts?\b|\btees?\b|\btee shirts?\b/g, "tee"],
  ["top", /\bdress shirt\b|\bbutton (?:down|up)(?: shirt)?\b|\bblouses?\b|\bshirts?\b|\bpolo\b/g, "shirt"],
  ["top", /\bjumpers?\b|\bsweaters?\b|\bpullovers?\b|\bsweatshirts?\b|\bcrew ?neck\b|\bknit(?:wear)?\b|\bguernsey\b/g, "jumper"],
  // "Top" is a garment only with a colour or a pattern to it ("a striped top").
  ["top", /\btop\b/g, "?"],

  ["bottom", /\bjeans\b|\bdenims\b/g, "jeans"],
  ["bottom", /\bshorts\b|\bcut ?offs\b|\bbermudas\b|\bhot ?pants\b/g, "shorts"],
  ["bottom", /\bmini ?skirts?\b|\bskirts?\b|\bkilt\b|\btutu\b/g, "skirt"],
  ["bottom", /\btrousers\b|\bpants\b|\bslacks\b|\bchinos\b|\bkhakis\b|\bcorduroys\b|\bleggings\b|\bjoggers\b|\bsweat ?pants\b|\bcargos\b|\bbreeches\b|\bculottes\b|\bflares\b/g, "trousers"],
  ["shoes", /\b(?:dress )?boots\b|\bwellies\b|\bwellingtons\b|\bdoc martens\b/g, "boots"],
  ["shoes", /\b(?:dress )?shoes\b|\bsneakers\b|\btrainers\b|\bheels\b|\bsandals\b|\bloafers\b|\bbrogues\b|\bflats\b|\bpumps\b|\bslippers\b|\bclogs\b|\bplimsolls\b|\bhigh tops\b|\bstilettos\b/g, "shoes"],

  ["worn", /\bneckerchief\b|\bcravat\b|\bascot\b/g, "neckerchief"],
  ["worn", /\bscar(?:f|ves)\b|\bmuffler\b/g, "scarf"],
  ["worn", /\bhair ?tie\b|\bscrunchie\b|\bribbon\b|\bhair ?bow\b/g, "tie"],
  ["worn", /\bneck ?tie\b|\bbow ?tie\b|\bbolo(?: tie)?\b|\btie\b(?! dye)/g, "necktie"],
  ["worn", /\bpocket ?watch\b|\bwatch ?chain\b|\bfob watch\b/g, "watchchain"],
  ["worn", /\bnecklace\b|\bpendant\b|\bpearls\b|\bchoker\b|\blocket\b|\b(?:gold|silver|thin|fine|heavy|thick|neck) (?:\w+ )?chains?\b/g, "necklace"],
  ["worn", /\bear ?rings?\b|\bhoops\b|\bear (?:studs|piercings|cuffs?)\b/g, "earrings"],
  ["worn", /\b(?:half|waist|bar|bistro|server) apron\b/g, "halfapron"],
  ["worn", /\b(?:long|full length) apron\b/g, "longapron"],
  ["worn", /\bapron\b|\bpinafore\b|\bpinny\b/g, "apron"],
  ["worn", /\btool ?belt\b|\butility belt\b/g, "toolbelt"],
  ["worn", /\bbelt\b/g, "belt"],
  ["worn", /\bsatchel\b|\b(?:messenger|shoulder) bag\b|\bcross ?body(?: bag)?\b/g, "satchel"],
  ["worn", /\btote(?: bag)?\b|\b(?:shopping|canvas) bag\b/g, "tote"],
  ["worn", /\bbackpack\b|\brucksack\b|\bknapsack\b/g, "backpack"],
  ["worn", /\bcamera\b/g, "camera"],
  ["worn", /\bguitar\b/g, "guitar"],
  ["worn", /\bclipboard\b/g, "clipboard"],
  ["worn", /\btights\b|\bstockings\b|\bfishnets\b/g, "tights"],
  ["worn", /\bearpen\b/g, "pen"],

  ["face", /\bfreckle[sd]?\b|\bfreckly\b/g, "freckles"],
  ["face", /\blipstick\b|\blip ?gloss\b|\b(?:red|crimson|scarlet|painted|dark|black|purple|pink) lips\b/g, "lipstick"],
  ["face", /\beye ?liner\b|\bmascara\b|\b(?:eye ?)?lashes\b|\bkohl\b|\bsmoky eyes?\b|\bcat eyes?\b/g, "lashes"],
  ["face", /\b(?:rosy|pink|flushed|ruddy|apple|red) cheeks?\b|\brosy cheeked\b|\bblush(?:ing|er)?\b/g, "blush"],
  ["face", /\bgrin(?:s|ning)?\b|\bbeaming\b|\b(?:big|wide|broad|huge|bright|toothy|easy|ready|sunny) smile\b|\blaughing\b|\bmid laugh\b/g, "grin"],
  ["face", /\bfrown(?:s|ing)?\b|\bscowl(?:s|ing)?\b|\bstern\b|\bglar(?:e|es|ing)\b|\bglower(?:s|ing)?\b|\bunsmiling\b|\bintense\b|\bcommanding\b/g, "stern"],
  ["face", /\bcalm\b|\bserene\b|\bdeadpan\b|\bunbothered\b|\bimpassive\b|\bunimpressed\b|\bpoker faced?\b|\bplacid\b/g, "calm"],
];
/** Things said as a describing word, which take only the words that are their own ("a short black-haired woman" is short). */
const SAID_OF_SOMEBODY = /(?:haired|eyed|skinned|complexioned|complected|faced|shouldered|bearded|stubbled|mou?stached|freckled|bespectacled)$|^bald(?:ing)?$/;
/** Which words those are, by what the thing is. One with no list ("freckled") takes none. */
const OWN_WORDS: Partial<Record<Kind, RegExp>> = { hair: HAIR_WORD, beard: HAIR_WORD, skin: SKIN_WORD, body: BODY_WORD, eyes: /^$/ };
const EXTRA_KINDS: readonly Kind[] = ["hat", "cover", "worn", "face"];
/** What sits on a head: a figure wears one, the first that is named. */
const ON_HEAD = ["cap", "baseballcap", "beanie", "flatcap", "sunhat", "cookcap", "captaincap", "partyhat", "cowboyhat", "headscarf", "hijab"];
const EXPRESSIONS = ["grin", "stern", "calm"];
/** Work that shows on somebody: flour on a baker, clay on a potter. */
const SMUDGES: readonly Entry[] = [
  [/\bflour(?:y| dusted| covered)?\b|\bchalk(?:y| dusted| covered)?\b/g, "white"],
  [/\bclay\b|\bmud(?:dy)?\b/g, "terracotta"],
  [/\b(?:oil|grease|soot|coal|ink) (?:stained|dark|smudged|streaked|covered|black(?:ened)?)\b|\bsooty\b/g, "charcoal"],
  [/\bpaint (?:stained|spattered|splattered|flecked|covered|smeared)\b/g, "sky"],
];
const EYES: readonly Entry[] = [
  [/\bblue\b|\bazure\b|\bsapphire\b/g, "sky"],
  [/\bgreen\b|\bemerald\b|\bjade\b/g, "green"],
  [/\bgr[ea]y\b|\bsteel\b|\bsilver\b/g, "grey"],
  [/\bhazel\b/g, "khaki"],
  [/\bamber\b|\bgold(?:en)?\b/g, "mustard"],
  [/\bviolet\b|\bpurple\b/g, "violet"],
];

// ---- Reading ----

/** `left`, on a clause's last thing: the words no thing claimed, which are about the person ("a dark-haired Latina"). */
type Thing = { kind: Kind; name: string; own: string; near: string; far: string; left?: string };
type Clause = { text: string; lead: string; things: Thing[] };
/** A line once it is cut up: its clauses, what it denies, and how its words are ordered. */
type Reading = { text: string; after: boolean; clauses: Clause[]; denied: string[]; all: Thing[] };
/** What a line says somebody isn't: the words after "not", and what stood before it in the same breath. */
type Denied = { text: string; of: string };

/** A new clause starts here, whatever follows. */
const BREAK = /([,;:.!?()]|\bbut\b|\bwhile\b|\band\b)/;
/** One thing beside another: the words after it are about something else. */
const BESIDE = /\b(with|in|on|over|under|against|beneath|behind|beside|above|below|at|by|from|into|onto|underneath|atop|wearing|wears|sporting|carrying|carries|holding|holds|clutching)\b/;
/** Where a clause says what somebody isn't, hasn't or won't wear. "No-nonsense" says nothing of the kind. */
const NOT = /\b(?:not?|never|without|nor|neither|hates?|used to|no longer|minus|lacks?|lacking|instead of|rather than)\b(?! nonsense)|\b\w+n't\b/;

/** A line in lower case and plain letters, with what the art can't use made harmless and a few sayings made plain. */
function tidy(line: string): string {
  return (
    line
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{M}+/gu, "")
      .replace(/[‘’`´]/g, "'")
      .replace(/'s\b/g, "")
      .replace(/\s+[-–—]+\s+|[–—]/g, ", ")
      .replace(/[-_/]+/g, " ")
      .replace(/[^a-z0-9',;:.!?() ]+/g, " ")
      .replace(/\s+/g, " ")
      // Said twice over is said: "never seen without her red scarf".
      .replace(/\b(?:never|rarely|seldom|hardly ever)(?: \w+){0,3} without\b/g, "always with")
      .replace(/\bnot without\b/g, "with")
      .replace(/\bsalt and pepper\b/g, "grey")
      .replace(/\bbald(?:ing)? (?:on top|patch|spot)\b/g, "balding")
      .replace(/\bsha(?:ved|ven) (?:at|on|along) (?:the|both) sides?\b/g, "undercut")
      // "Dresses in black" is no dress: it is what somebody wears.
      .replace(/\bdress(?:es|ed|ing) (in|like|as|for|up|down|to|well|badly|sharply|smartly)\b/g, "wears $1")
      // Two words that are one, so that each can be told from its halves ("heavy" boots, "South" London).
      .replace(/\b(heavy|thick) set\b/g, "$1set")
      .replace(/\bplus sized?\b/g, "plussize")
      .replace(/\bfull figured\b/g, "fullfigured")
      .replace(/\bwell built\b/g, "wellbuilt")
      .replace(/\bbarrel chested\b/g, "barrelchested")
      .replace(/\b(shoulder|chin|jaw|waist|mid|medium) length\b/g, "$1length")
      .replace(/\b(?:down )?to (?:the|her|his|their) (shoulder|waist)s?\b/g, "$1length")
      .replace(/\b(south|east|southeast) asian\b|\b(middle) eastern\b|\b(latin|african|afro) american\b|\b(afro) (caribbean|latin[aox]?)\b|\b(puerto) rican\b|\b(sri) lankan\b/g, (m) => m.replace(" ", ""))
      // Where a thing is worn says which thing it is.
      .replace(/\bscarf((?: \w+){0,2}? (?:over|in|around|round|covering|on) (?:her|his|their) (?:\w+ ){0,2}?(?:hair|head)\b)/g, "headscarf$1")
      .replace(/\b(?:scarf|bandann?a|kerchief)((?: \w+){0,2}? (?:around|round|at) (?:her|his|their|the) (?:neck|throat)\b)/g, "neckerchief$1")
      .replace(/\b(?:headphones|earphones)((?: \w+){0,3}? neck\b)/g, "neckphones$1")
      .replace(/\bflowers?((?: \w+){0,2}? (?:in|behind) (?:her|his|their|one) (?:\w+ )?(?:hair|ear)\b)/g, "hairflower$1")
      .replace(/\bflower crown\b/g, "hairflower")
      .replace(/\bpen(?:cil)?((?: \w+){0,2}? behind (?:one|an|each|either|the|her|his|their) ear\b)/g, "earpen$1")
      .trim()
  );
}

const HAIR_NOUN = /\b(?:hair(?:ed|cut|do|style|line)?|curls|ringlets|braids?|plaits?|locs|dreadlocks|dreads|ponytail|bob|fringe|bangs|beard(?:ed)?|mane|locks|tresses|afro|mohawk|quiff|undercut|mullet|bun|updo|pixie)\b/;
/** A colour of hair that is only in part of it. */
const PARTLY = "gr[ea]y|silver|white|blonde?|platinum|golden|pink|blue|purple|violet|red|copper|green|teal|black|brown|auburn|orange|lilac";
const SECOND: readonly RegExp[] = [
  new RegExp(`\\b(${PARTLY}) (?:streak(?:s|ed)?|highlight(?:s|ed)?|tips?|tipped|flecks?|flecked|roots|ends|strands?|stripes?)\\b`),
  new RegExp(`\\b(?:streak(?:s|ed)?|flecked|shot|tipped|threaded|touched|dusted|peppered|highlighted|dip dyed)(?: through)? with (${PARTLY})\\b`),
  /\b(gr[ea]y)ing(?: at the temples)?\b|\bgoing (gr[ea]y)\b|\b(gr[ea]y|silver)(?:ing)? at the temples\b|\btouch(?:es)? of (gr[ea]y|silver)\b/,
  new RegExp(`\\b(?:an? |one |a single )?(?:streak|fleck|strand|thread)s? of (${PARTLY})\\b`),
];

/**
 * The hair's second colour, and the line without the words that said it: "silver-streaked dark hair" is dark hair, and
 * the silver is the streaks'. Only in a part of the line that speaks of hair, or eyes' "brown flecks" would be it.
 */
function secondColour(text: string): { text: string; second?: string } {
  let second: string | undefined;
  const parts = text.split(/([,;.!?()])/).map((part) => {
    if (!has(part, HAIR_NOUN) && !has(part, /\bgr[ea]ying\b|\bgoing gr[ea]y\b|\bat the temples\b/)) return part;
    for (const re of SECOND) {
      const m = re.exec(part);
      if (!m) continue;
      second ??= nearest(m.slice(1).find(Boolean) ?? "", HAIR_COLOUR);
      return part.replace(new RegExp(`(?:\\b(?:with|and) )?${m[0]}`), " ");
    }
    return part;
  });
  return { text: parts.join("").replace(/ +/g, " "), second };
}

/** How tall a line says somebody is in figures: 6'2", 190 cm, six foot four. Null when it gives none. */
function measured(line: string): number | null {
  const number = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|nothing|zero";
  const count = (w: string | undefined): number => (w === undefined || w === "" ? 0 : /^\d+$/.test(w) ? Number(w) : Math.max(0, number.split("|").indexOf(w) + 1) % 12);
  const text = line.toLowerCase().replace(/[‘’′]/g, "'");
  const feet = new RegExp(`\\b([4-7]|four|five|six|seven) ?(?:'|ft\\.?|foot|feet)[ -]?(\\d{1,2}|${number})?\\b`).exec(text);
  const metres = /\b([12])[.,](\d{2}) ?m\b/.exec(text);
  const cm = /\b(1[3-9]\d|2[0-2]\d) ?cm\b/.exec(text);
  const tall = cm ? Number(cm[1]) : metres ? Number(metres[1]) * 100 + Number(metres[2]) : feet ? count(feet[1]) * 30.48 + count(feet[2]) * 2.54 : null;
  return tall === null ? null : tall >= 193 ? 2 : tall >= 183 ? 1 : tall <= 160 ? -1 : 0;
}

/** The run of words at the end of a text that are all of one sort: the words "haired" takes from "a tall dark haired". */
function runBefore(text: string, word: RegExp): { run: string; rest: string } {
  const words = text.trim().split(" ").filter(Boolean);
  let from = words.length;
  while (from > 0 && word.test(words[from - 1])) from--;
  return { run: words.slice(from).join(" "), rest: words.slice(0, from).join(" ") };
}

/**
 * The things a clause names, each with the words that are its own: `near` on the side its describing words stand
 * (before it in English, after it in Spanish or Indonesian), `far` on the other side when nothing else is there to
 * claim them.
 */
function thingsIn(text: string, after: boolean): Thing[] {
  const found: { kind: Kind; name: string; own: string; at: number; end: number; order: number }[] = [];
  THINGS.forEach(([kind, re, name = ""], order) => {
    for (const m of text.matchAll(re)) found.push({ kind, name, own: m[0], at: m.index, end: m.index + m[0].length, order });
  });
  found.sort((a, b) => a.at - b.at || b.end - a.end || a.order - b.order);
  const kept: typeof found = [];
  for (const f of found) if (!kept.length || f.at >= kept[kept.length - 1].end) kept.push(f);
  // What the describing things before a noun left unclaimed: "a tall dark-haired woman" is tall.
  let free = "";
  const things = kept.map((f, i): Thing => {
    const before = text.slice(i ? kept[i - 1].end : 0, f.at);
    const behind = text.slice(f.end, i + 1 < kept.length ? kept[i + 1].at : text.length);
    let near = after ? behind : before;
    let far = after ? (i === 0 ? before : "") : i === kept.length - 1 ? behind : "";
    if (!after && SAID_OF_SOMEBODY.test(f.own)) {
      const own = OWN_WORDS[f.kind];
      const { run, rest } = runBefore(before, own ?? /^$/);
      // With none of its own it still takes the word it is joined to: nobody "thin-skinned" is thin.
      const joined = !run && own ? (/\S+$/.exec(rest)?.[0] ?? "") : "";
      near = run || joined;
      far = "";
      // And who it is said of may stand after it with no "woman" or "man" to hold the words: "a dark-haired Latina".
      free += ` ${joined ? rest.slice(0, -joined.length) : rest}${i === kept.length - 1 ? ` ${behind}` : ""}`;
    } else {
      near = `${free} ${near}`;
      free = "";
    }
    return { kind: f.kind, name: f.name, own: f.own, near: near.trim(), far: far.trim() };
  });
  if (things.length && free.trim()) things[things.length - 1].left = free.trim();
  return things;
}

/** A line as clauses, and what it says somebody isn't or hasn't. */
function clausesOf(text: string, after: boolean): { clauses: Clause[]; denied: Denied[] } {
  const clauses: Clause[] = [];
  const denied: Denied[] = [];
  const chunks = text.split(BREAK);
  for (let i = 0; i < chunks.length; i += 2) {
    const no = NOT.exec(chunks[i]);
    if (no) denied.push({ text: chunks[i].slice(no.index + no[0].length).trim(), of: chunks[i].slice(0, no.index) });
    const parts = (no ? chunks[i].slice(0, no.index) : chunks[i]).split(BESIDE);
    for (let j = 0; j < parts.length; j += 2) {
      const part = parts[j].trim();
      if (part) clauses.push({ text: part, lead: j ? parts[j - 1] : i ? chunks[i - 1].trim() : "", things: thingsIn(part, after) });
    }
  }
  return { clauses, denied };
}

/** After one of these, where something is from is a language, a kitchen or a taste, and not the person: "speaks fluent Korean". */
const NOT_THEM = /^(?:speaks?|speaking|spoke|spoken|fluent|learn(?:s|ing|ed|t)?|stud(?:y|ies|ied|ying)|teach(?:es|ing)?|taught|cooks?|cooking|eats?|loves?|likes?|reads?|writes?|sings?|translat(?:es?|ing|ed|or))$/;

/**
 * The words that describe the person, of a clause with no thing in it or of what stands beside "woman" or "man": each
 * one that belongs to no other noun. In English that is a word no noun follows ("tall for her age", never "tall glass");
 * where describing words follow their nouns (`after`), a word no noun stands before.
 */
function ofThePerson(text: string, after: boolean): string {
  const words = text.split(" ").filter(Boolean);
  if (after) words.reverse();
  const says = (w: string | undefined): boolean =>
    w !== undefined && (BODY_WORD.test(w) || has(w, /^(?:pale|pasty|tan|tanned|bronzed|blondes?|blond|brunettes?|redhead(?:ed)?|ginger)$/) || has(w, /^(?:black|white|brown)$/) || nearest(w, ORIGIN) !== undefined);
  const out: string[] = [];
  words.forEach((w, i) => {
    if (!says(w) && !FILLER.test(w)) return;
    if (!after && nearest(w, ORIGIN) !== undefined && words.slice(0, i).some((x) => NOT_THEM.test(x))) return;
    let next = i + 1;
    while (next < words.length && FILLER.test(words[next])) next++;
    if (next >= words.length || says(words[next]) || (!after && THAN.test(words[next]))) out.push(w);
  });
  return (after ? out.reverse() : out).join(" ");
}

/** What a thing's own words say, of a list: those on its describing side first. */
const saidOf = (r: Reading, t: Thing, list: readonly Entry[]): string | undefined => nearest(t.near, list, !r.after) ?? nearest(t.far, list, r.after);
const wordsOf = (t: Thing): string => `${t.near} ${t.own} ${t.far}`;
/** The colour of a thing worn: said of it, or in its own name ("a gold chain"), or hinted at by what it is made of. */
const colourOf = (r: Reading, t: Thing): string | undefined => known(CLOTH_COLOURS, saidOf(r, t, CLOTH) ?? nearest(t.own, CLOTH) ?? nearest(wordsOf(t), CLOTH_HINT));
const kindOf = (r: Reading, kind: Kind): Thing[] => r.all.filter((t) => t.kind === kind);

/**
 * Hair: how it is worn and its colour, from what it is called, the words on it, and the clauses beside it that go on
 * about it ("her hair is long, wavy and jet black"). `taken`: those clauses, which then say nothing of the person.
 */
function hairOf(r: Reading): { style?: string; colour?: string; taken: Set<Clause> } {
  const hair = kindOf(r, "hair");
  const taken = new Set<Clause>();
  r.clauses.forEach((c, i) => {
    const own = c.things.filter((t) => hair.includes(t));
    if (!own.length) return;
    const is = own.some((t) => has(t.far, /^(?:is|are|was|were|looks?|kept|worn|cut)\b/) || (!t.near && !t.far && !t.name));
    const joins = (o: Clause | undefined, strict: boolean): boolean => !!o && !o.things.length && HAIR_ONLY.test(o.text) && (!strict || !HAIR_OR_BODY.test(o.text));
    for (let j = i + 1; r.clauses[j] && [",", "and", ":"].includes(r.clauses[j].lead) && joins(r.clauses[j], !is); j++) taken.add(r.clauses[j]);
    // "Hair in a no-nonsense bun", "in a severe, flawless bun": what hair is put in is how it is worn.
    const put: Clause[] = [];
    for (let j = i + 1; r.clauses[j] && !r.clauses[j].things.length && (j === i + 1 ? ["in", "into"].includes(r.clauses[j].lead) : r.clauses[j].lead === ","); j++) {
      put.push(r.clauses[j]);
      if (!has(r.clauses[j].text, /\bbuns?\b|\bknot\b|\bcoils\b|\bwaves\b|\btail\b/)) continue;
      for (const c of put) taken.add(c);
      break;
    }
    // "Short, dark hair" is short hair; "short, with dark hair", "short, dark-haired" and "pale and short, dark hair" are
    // short people.
    const noun = own.some((t) => !SAID_OF_SOMEBODY.test(t.own));
    for (let j = i - 1; noun && !r.after && j >= 0 && r.clauses[j + 1].lead === "," && ["", ","].includes(r.clauses[j].lead) && joins(r.clauses[j], false); j--) taken.add(r.clauses[j]);
  });
  const about = [...hair.map(wordsOf), ...[...taken].map((c) => c.text)].join(", ");
  const colour = hair.map((t) => saidOf(r, t, HAIR_COLOUR)).find(Boolean) ?? [...taken].map((c) => nearest(c.text, HAIR_COLOUR)).find(Boolean) ?? nearest(r.clauses.map((c) => c.text).join(", "), HAIR_PEOPLE, false);
  const bald = kindOf(r, "bald");
  if (bald.some((t) => t.own.startsWith("balding"))) return { style: "horseshoe", colour, taken };
  if (bald.length || r.denied.some((d) => /^(?:a |any |much |more )?hair\b(?! out| of the dog)/.test(d))) return { style: "bald", colour, taken };
  if (!about) return { colour, taken };
  const short = has(about, SHORT);
  // What it is called first (a thinning head before anything), then how it is said to be worn, then how it is.
  const shape = nearest(about, HAIR_SHAPE.slice(0, 2)) ?? hair.map((t) => t.name).find(Boolean) ?? nearest(about, HAIR_SHAPE, false);
  const style =
    (shape === "curls" && short ? "cropcurls" : hair.some((t) => t.own === "curls") && has(about, TIGHT) ? "coils" : shape) ??
    (has(about, COILY) ? "coils" : has(about, CURLY) ? (short ? "cropcurls" : "curls") : has(about, MESSY) ? (has(about, LONG) ? "long" : has(about, /\bshag(?:gy)?\b/) ? "shag" : "tousled") : has(about, WAVY) ? (short ? "tousled" : "waves") : short ? "crop" : has(about, MIDDLING) ? "shag" : has(about, LONG) || has(about, STRAIGHT) ? "long" : has(about, NEAT) ? "sidepart" : undefined);
  return { style, colour, taken };
}

/** What clothes are called with no garment named, and what else they are called where they are said to be worn ("in black silk"). */
const CLOTHES = / (?:clothes|clothing|outfits?|attire|garb|workwear)$/;
const CLOTHES_WORN = / (?:clothes|clothing|outfits?|attire|garb|workwear|gear|kit|layers|everything|leathers|velvet|silk|wool)$/;

/**
 * The colour a clause says somebody is in, when it names no garment. After "in" or "wears" (`worn`): a colour and no more
 * ("all black", "faded black"), or the colour of clothes in general ("black technical gear that looks expensive"). With
 * no such word before it, only clothes called clothes ("all-black clothes"). "Blue light" is no colour to be in, and "in
 * the red" is short of money.
 */
function inAColour(text: string, worn: boolean): string | undefined {
  const plain = text.replace(/^(?:(?:all|head to toe|nothing but|only|mostly|always) )+/, "").replace(/ (?:that|which)\b.*$/, "");
  const clothes = (worn ? CLOTHES_WORN : CLOTHES).exec(plain);
  const said = clothes ? plain.slice(0, clothes.index) : plain;
  if ((!clothes && (!worn || said.startsWith("the "))) || said.split(" ").length > (clothes ? 3 : 2)) return undefined;
  const last = CLOTH.some(([re]) => [...said.matchAll(re)].some((m) => m.index + m[0].length === said.length));
  return clothes || last ? nearest(said, CLOTH) : undefined;
}

/** Clothes: the outermost garment named is the top, what is under it shows at the neck, and a dress has its skirt. */
function clothesOf(r: Reading): Pick<LookWords, "top" | "suit" | "bottom" | "clothes" | "shoes"> {
  const out: Pick<LookWords, "top" | "suit" | "bottom" | "clothes" | "shoes"> = {};
  const rolled = has(r.text, /\bsleeves (?:rolled|shoved|pushed|turned)\b|\brolled (?:up )?sleeves?\b/);
  const tops = kindOf(r, "top").flatMap((t) => {
    const style = known(TOP_STYLES, topStyle(t, rolled));
    return style ? [{ t, style, colour: colourOf(r, t) }] : [];
  });
  const layer = (style: string): number => LAYER[style] ?? 1;
  const top = tops.reduce<(typeof tops)[number] | undefined>((best, g) => (!best || layer(g.style) > layer(best.style) ? g : best), undefined);
  if (top) {
    // "A dress in red": the colour that follows a garment is its own.
    const next = r.clauses[r.clauses.findIndex((c) => c.things.includes(top.t)) + 1];
    const colour = top.colour ?? known(CLOTH_COLOURS, next && next.lead === "in" && !next.things.length ? nearest(next.text, CLOTH) : undefined);
    const under = tops.find((g) => g !== top && g.colour && layer(g.style) < layer(top.style));
    out.top = { style: top.style, ...(colour ? { colour } : {}), ...(under ? { under: under.colour } : {}) };
    // A dress is as long as it is, under a jacket too, and its skirt is its own colour.
    const dress = tops.find((g) => DRESSES.includes(g.style));
    const below = dress === top ? colour : dress?.colour;
    if (["suit", "tracksuit", "overall"].includes(top.t.name)) out.suit = true;
    else if (dress) out.bottom = { style: "skirt", ...(below ? { colour: below } : {}) };
  }
  const bottom = kindOf(r, "bottom")[0];
  if (bottom && !out.suit) {
    const style = bottom.name === "skirt" && has(bottom.near, /\b(?:long|maxi|midi|flowing|full|ankle|floor|peasant|tiered|pleated|sweeping)\b/) ? "midi" : bottom.name;
    const said = colourOf(r, bottom);
    // Jeans are denim unless they are said to be something else, and "blue jeans" are just jeans.
    const colour = style === "jeans" && (!said || said === "blue") ? "denim" : (said ?? (has(bottom.own, /khakis|chinos/) ? "khaki" : undefined));
    if (known(BOTTOM_STYLES, style)) out.bottom = { style, ...(colour ? { colour } : {}) };
  }
  // "All in black", "a woman in red", "wears head-to-toe black technical gear", "all-black clothes": a colour with no
  // garment to it, said of what they are in, is the colour of whatever they wear.
  const loose = r.clauses.filter((c, i) => !c.things.length && !tops.some((g) => r.clauses[i - 1]?.things.includes(g.t)));
  if (!out.top?.colour && !out.bottom?.colour) out.clothes = known(CLOTH_COLOURS, loose.map((c) => inAColour(c.text, ["in", "wears", "wearing"].includes(c.lead))).find(Boolean));
  out.shoes = kindOf(r, "shoes").map((t) => colourOf(r, t)).find(Boolean);
  return out;
}

/** A garment's name here, from what it is called and the words on it; undefined for one the figures haven't got. */
function topStyle(t: Thing, rolled: boolean): string | undefined {
  const all = wordsOf(t);
  const striped = has(all, /\bstrip(?:ed|es|y)\b|\bbreton\b|\bhooped\b|\brugby\b|\bfootball\b/);
  switch (t.name) {
    case "?":
      return nearest(t.near, CLOTH) === undefined && !striped ? undefined : striped ? "banded" : "tee";
    case "suit":
      return "blazer";
    case "tracksuit":
      return "track";
    case "overall":
      return "shirt";
    case "coat":
      return has(all, /\b(?:worn|hanging|left|flapping|falling) open\b|\bunbuttoned\b|\bopen coat\b/) ? "opencoat" : has(t.near, /\b(?:long|military|army|captain|naval|admiral|floor length|ankle length)\b/) ? "greatcoat" : "coat";
    case "dress":
      return has(t.near, /\b(?:long|maxi|floor length|evening|sheath|pencil|bodycon|fitted|column|ball|wedding)\b/) ? "sheath" : has(t.near, /\b(?:summer|slip|strappy|beach|sun)\b/) ? "sundress" : "dress";
    case "shirt":
      return striped ? "banded" : has(all, /\b(?:floral|hawaiian|aloha|patterned|printed|paisley|loud|tie dye|leopard|bowling)\b/) ? "patterned" : rolled ? "rolled" : "shirt";
    case "tee":
    case "jumper":
      return striped ? "banded" : t.name;
    default:
      return t.name;
  }
}

/** Everything smaller, each once: of what sits on a head and of what a face is doing, the first that is named. */
function smallThingsOf(r: Reading): Pick<LookWords, "extras" | "covered"> {
  const extras: LookWords["extras"] = [];
  let covered = false;
  const add = (kind: string | undefined, colour?: string): void => {
    if (!kind || !EXTRAS.includes(kind) || extras.some((e) => e.kind === kind)) return;
    if ([ON_HEAD, EXPRESSIONS].some((group) => group.includes(kind) && extras.some((e) => group.includes(e.kind)))) return;
    extras.push({ kind, ...(colour ? { colour } : {}) });
  };
  for (const t of r.all.filter((x) => EXTRA_KINDS.includes(x.kind))) {
    if (t.kind === "cover") {
      // A turban is the art's headscarf with no hair loose under it; a hijab is its own. An older art has only the scarf.
      add(t.name === "hijab" && EXTRAS.includes("hijab") ? "hijab" : "headscarf", colourOf(r, t));
      covered ||= t.name !== "headscarf";
    } else if (t.name === "scarf" && has(t.near, /\bsilk\b/)) add("neckerchief", colourOf(r, t));
    else if (t.name === "lipstick") add("lipstick", known(CLOTH_COLOURS, nearest(wordsOf(t), CLOTH)));
    else if (t.kind === "face") add(t.name);
    else add(t.name, colourOf(r, t));
  }
  const boots = kindOf(r, "shoes").filter((t) => t.name === "boots");
  if (boots.length) add("boots", boots.map((t) => colourOf(r, t)).find(Boolean));
  const eyes = kindOf(r, "eyes").map((t) => saidOf(r, t, EYES)).find(Boolean);
  if (eyes) add("eyes", known(CLOTH_COLOURS, eyes));
  const smudge = nearest(r.clauses.map((c) => c.text).join(", "), SMUDGES, false);
  if (smudge) add("smudges", known(CLOTH_COLOURS, smudge));
  return { extras, ...(covered ? { covered } : {}) };
}

/** What may follow the one word that says who somebody is: the end of it, or a word that goes on about them. */
const AND_THEN = "(?=$|[,.;:!?]| (?:who|whose|that|with|in|from|at|on|and)\\b)";
/** What stands after where somebody is from and still isn't them: "an Irish accent", "a Thai restaurant on the corner". */
const NOBODY = /^(?:accent|lilt|brogue|restaurant|takeaway|food|cuisine|kitchen|pub|bar|cafe|tea|coffee|whisky|whiskey|rum|beer|wine|garden|passport|flag|film|movie|song|album|record|name|proverb|saying|car|bike|market|shop|fan|speaker|teacher|tutor|translator|interpreter|lesson|class|course)s?$/;
/** A word that is somebody (a prince, a firefighter) and nothing the reader knows as a thing or a colour (a coat, a cat). */
const somebody = (word: string | undefined): boolean => word !== undefined && !NOBODY.test(word) && !thingsIn(word, false).length && nearest(word, CLOTH) === undefined;

/**
 * Skin from who a line says somebody is, where no "woman" or "man" says it: "A Nigerian prince with time on his hands"
 * at its start, and "Black" with its capital anywhere ("A Black firefighter from Atlanta", "she is Black"). Only before
 * one word that is somebody, and never after a name: nobody is their Japanese denim, their Thai restaurant, their Black
 * coat or their Jack Black records.
 */
function calledAs(english: string, text: string): string | undefined {
  const black = new RegExp(`(?:^|[.!?] )An? (?:[a-z]+ )?Black ([a-z]+)${AND_THEN}|(?:^|[^A-Za-z])[a-z]+,? Black ([a-z]+)${AND_THEN}`).exec(english);
  const is = /\b(?:is|am|was|as) Black(?:$|[,.;:!?]| ([a-z]+))/.exec(english);
  if ((black && somebody(black[1] ?? black[2])) || (is && (is[1] === undefined || somebody(is[1])))) return "deep";
  const first = new RegExp(`^an? ((?:\\w+ ){0,2}?\\w+) (\\w+)${AND_THEN}`).exec(text);
  // The word that says where they are from is the one right before who they are.
  return first && somebody(first[2]) ? nearest(first[1].split(" ").pop() ?? "", ORIGIN) : undefined;
}

/**
 * What a line of words says about how somebody looks. `outright`, for a line that isn't about their looks (a bio): of
 * who they are, only what is said of somebody outright ("a Korean woman", "A Nigerian prince", "she is Black"), never a
 * word that stands loose in it, which there is as likely a language or a kitchen.
 */
export function lookWords(line: string, outright = false): LookWords {
  const { text: english, after } = inEnglish(line.slice(0, 1200));
  const plain = tidy(english);
  // The builder's colour line ("a cool blue palette, dark and muted") is their avatar's colours, not how they look.
  if (!plain || /^an? (?:\w+ ){0,3}palette\b/.test(plain)) return { extras: [] };
  const { text, second } = secondColour(plain);
  const { clauses, denied: nots } = clausesOf(text, after);
  const denied = nots.map((d) => d.text);
  const r: Reading = { text, after, clauses, denied, all: clauses.flatMap((c) => c.things) };
  // "Hair that is definitely not blonde", "no longer a redhead": a colour said of hair, or of somebody, to say it isn't.
  const hairNot = nots.map((d) => (has(d.of, HAIR_NOUN) || has(d.text, HAIR_NOUN) ? nearest(d.text, HAIR_COLOUR, false) : nearest(d.text, HAIR_PEOPLE, false))).find(Boolean);

  const hair = hairOf(r);
  // The person: what stands beside "woman" or "man" (on both sides where a few words always come first: "una pequeña
  // mujer"), and what is said on its own, in a clause to itself or left over beside a describing thing.
  const bare = [...clauses.filter((c) => !c.things.length && !hair.taken.has(c)).map((c) => c.text), ...r.all.flatMap((t) => (t.left ? [t.left] : []))].map((words) => ofThePerson(words, after));
  const whose = kindOf(r, "person").flatMap((t) => [ofThePerson(t.near, after), ...(after ? [ofThePerson(t.far, false)] : [])]);
  const person = [...whose, ...bare].join(", ");

  // A beard: the first that is named, and "none" where the line says there is none.
  const beards = kindOf(r, "beard").map((t) => ({ name: nearest(wordsOf(t), BEARD, false), colour: saidOf(r, t, BEARD_COLOUR) }));
  const beard = beards.map((b) => b.name).find(Boolean) ?? (denied.some((d) => has(d, /\bbeard|\bfacial hair|\bstubble|\bmou?stache|\bwhiskers/)) ? "none" : undefined);

  // Skin: the words at "skin" itself, then where the person is said to be from, then what they are called.
  const skins = kindOf(r, "skin");
  const at = skins.map((t) => saidOf(r, t, SKIN)).find(Boolean);
  const from = nearest(outright ? whose.join(", ") : person, ORIGIN, false);
  // "Black, queer and tired": on its own, with its capital, and not one of a list of colours, it is who somebody is.
  const alone = clauses.some((c, i) => c.text === "black" && !hair.taken.has(c) && (!clauses[i + 1] || nearest(clauses[i + 1].text, CLOTH) === undefined)) && /(?:^|[.,;:!?] )Black(?=$|[.,;:!?])/.test(english);
  const named = calledAs(english, text) ?? (alone ? "deep" : undefined);
  const people = from ?? whose.map((w) => nearest(w, PEOPLE)).find(Boolean) ?? named;
  // A weak word at "skin" gives way to who they are, and of "light" and "dark" a shade is left.
  const weak = at?.startsWith("(") ? at.slice(1, -1) : undefined;
  const said = weak === undefined ? at : (people ?? (weak === "dark" ? "deep" : weak));
  const skin = said ?? from ?? whose.map((w) => nearest(w, PEOPLE_SKIN)).find(Boolean) ?? (outright ? [] : bare).map((b) => nearest(b, BARE_SKIN)).find(Boolean) ?? named;
  const step = weak === undefined || people === undefined ? undefined : weak === "light" ? "-1" : weak === "dark" ? "1" : undefined;
  const shade = step ?? skins.map((t) => saidOf(r, t, SHADE)).find(Boolean);

  // Build and height: of a body or a person, or said on their own; a height in figures before one in words.
  const bodies = kindOf(r, "body");
  const build = bodies.map((t) => saidOf(r, t, BUILD) ?? nearest(t.far, BUILT_LIKE, false)).find(Boolean) ?? (kindOf(r, "belly").length ? "stout" : undefined) ?? nearest(person, BUILD, false);
  const tall = measured(english) ?? (bodies.map((t) => saidOf(r, t, HEIGHT)).find(Boolean) ?? nearest(person, HEIGHT, false));

  // Glasses: worn, dark, or said not to be worn.
  const glasses = kindOf(r, "glasses")[0];
  const noGlasses = !glasses && denied.some((d) => has(d, /\bglasses\b|\bspectacles\b|\bspecs\b/));

  const out: LookWords = {
    skin: skin === "none" ? undefined : known(SKIN_TONES, skin),
    ...(shade ? { shade: shade === "1" ? 1 : -1 } : {}),
    build: known(BUILDS, build),
    ...(tall !== null && tall !== undefined ? { height: Number(tall) } : {}),
    hair: known(HAIR_STYLES, hair.style),
    hairColour: known(HAIR_COLOURS, hair.colour),
    hairNot: hair.colour ? undefined : known(HAIR_COLOURS, hairNot),
    hairSecond: known(HAIR_COLOURS, second),
    beard: beard === "none" ? "none" : known(BEARDS, beard),
    beardColour: known(HAIR_COLOURS, beards.map((b) => b.colour).find(Boolean)),
    ...clothesOf(r),
    glasses: glasses ? glasses.name : noGlasses ? "none" : undefined,
    glassesColour: glasses ? known(CLOTH_COLOURS, saidOf(r, glasses, CLOTH) ?? (has(glasses.near, /\btortoise ?shell\b|\bhorn\b/) ? "brown" : undefined)) : undefined,
    ...smallThingsOf(r),
  };
  for (const k of Object.keys(out) as (keyof LookWords)[]) if (out[k] === undefined) delete out[k];
  return out;
}
