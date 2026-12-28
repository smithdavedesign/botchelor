/**
 * Whose age it is, on a character's sheet (lib/safety.ts). A sheet names an age under 18 for three reasons: it's the
 * character's, it's their child's, or it's when something happened to them. Until 2026-12-28 the show refused all three:
 * 33 of 46 parents and guardians in a blind set ("a baker with a 7-year-old daughter"), and "won a chess cup at age 12".
 * And it let through a character's own age said the way a profile says it: "Mia, 16, plays the trumpet".
 *
 * Only for what describes a character. What airs keeps every age adult (lib/safety.ts checkShowText), and After Dark
 * refuses any age under 18, whoever's it is.
 *
 * Everything reads one sentence as lib/safety.ts spaces it: lower case, no accents, one space for any run of anything
 * else, and one at each end; only `profileAge` needs the commas. Pure, and safe in the browser.
 */

/** "At four a.m., and the fourteen-year-old…": its dots don't end the sentence. */
export const wholeTimes = (text: string): string => text.replace(/\b([ap])\.m\./gi, "$1m");

/** What has an age of its own: "a 12-year-old whisky". */
export const THINGS =
  "fountain|house|home|building|bridge|tower|church|chapel|barn|cabin|hotel|bar|pub|restaurant|cafe|bakery|shop|store|theater|theatre|tree|oak|vine|garden|wine|whisky|whiskey|scotch|bourbon|rum|cognac|port|brandy|car|truck|van|bike|motorcycle|boat|ship|clock|piano|guitar|violin|cello|record|book|map|coat|jacket|recipe|painting|statue|sculpture|rug|sofa|couch|table|machine|laptop|computer|phone" +
  "|cheese|cheddar|gruyere|gouda|parmesan|parmigiano|pecorino|manchego|comte|vinegar|balsamic|prosciutto|jamon|miso|sourdough|tequila|mezcal|armagnac|calvados|madeira|sake|beer|ale|vintage";

const NUMBER_WORD = "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred";
const TEEN = "(?:1[3-7]|thirteen|fourteen|fifteen|sixteen|seventeen)";
const TEN_TO_17 = `(?:1[0-2]|ten|eleven|twelve|${TEEN})`;
const UNDER_13 = "(?:[1-9]|1[0-2]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const AGE = `(?:${UNDER_13}|${TEEN})(?: and a half)?`;
const YEAR_OLD = "(?:(?:years?|yrs?) old|yo|y o)";
const YEARS_OLD = `${AGE} ?${YEAR_OLD}`;
/** "Aged 5 and 9", "ages 4 7 and 12", "8 years old"; not the start of "16 year old friend". */
const AGES = `${AGE}(?:(?: and| or)? ${AGE}){0,4}(?: ?(?:(?:years|yrs)(?: old)?|yo|y o))?(?! (?:year|yr) old)`;
const HEDGE = "(?:(?:only|just|barely|about|around|almost|nearly|maybe|perhaps|now|already|still|not even|no more than) )*";
const WEEKDAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";
const MONTH = "(?:january|february|march|april|may|june|july|august|september|october|november|december)";

/** Words that end a description: what comes after one is about somebody or something else. */
const LITTLE =
  "a|an|the|and|or|but|who|whom|whose|that|which|is|s|was|were|are|am|be|been|with|of|to|in|on|at|for|by|from|as|into|she|he|they|i|you|we|it|not|no|after|before|when|while|since|until|than|like|so|because|if|then|again|now|has|have|had|both";
const WORD = `(?:(?!(?:${LITTLE}) )[a-z]{2,16} )`;
/** "Her son Max": not "her brother says", "his sister calls her". */
const A_NAME = `(?: (?!(?:${LITTLE}|left|died|lives|goes|my|your|his|her|him|their|our|me|them|us|says?|said|thinks?|calls?|knows?|swears|claims|insists|tells|told|asked) )[a-z]{2,16})`;

const CHILD =
  "(?:(?:(?:great )?grand|step|god|half |foster |step |great |grand |twin |little |baby )?(?:sons?|daughters?|child|children|kids?|kiddos?|bab(?:y|ies)|nieces?|nephews?|brothers?|sisters?|siblings?)|cousins?|twins|twin (?:boys|girls)|triplets|toddlers?|infants?|newborns?|wards?|youngest|eldest|oldest|little ones?)";
/** On its own a boy may be the character: only somebody's child after a word for who looks after them. */
const BOY_OR_GIRL = "(?:boys?|girls?|teens?|teenagers?|tweens?|preteens?|kids?|child|children|little ones?)";
/** What nobody is but to somebody else. */
const RELATION = "(?:(?:great )?(?:grand|step|god|half )?(?:sons?|daughters?|nephews?|nieces?|brothers?|sisters?|siblings?)|cousins?)";
const GROUP = "(?:pairs?|teams?|class(?:es)?|bunch|groups?|troops?|gangs?|couple|room|squads?|rows?|bus|choir|set)";
const YOUNG = "(?:teen|teenaged?|preteen|tween|little|young)";
const TEENS = `(?:teens|teenagers?|tweens?|preteens?|${YOUNG} (?:boys?|girls?|kids?|child|children|ones?))`;

const PARENT =
  "(?:(?:grand|step|god|foster |great |single )?(?:dad|father|papa|mom|mum|mam|mama|mother|parent)s?|gran|granny|grandad|granddad|grandpa|grandma|nan|nana|aunt(?:s|ie|y)?|uncles?|guardians?|carers?|caregivers?|widow(?:er)?)";
const BROTHER = "(?:(?:big |older |elder |little |younger |twin )?(?:brother|sister|sibling)s?|cousins?)";
const LOOKS_AFTER =
  "(?:nanny|babysitter|au pair|governess|tutor|coach|mentor|teacher|nurse|doctor|therapist|bodyguard|butler|chauffeur|driver|protector|regent|imaginary friend|teddy bear|guardian angel)";
const PARENT_TO = `(?:(?:${PARENT}|daddy|mommy|mummy|${LOOKS_AFTER}) (?:to|of|for)|${BROTHER} to)`;
const CARES =
  "(?:rais(?:e|es|ed|ing)|bring(?:s|ing)? up|brought up|foster(?:s|ed|ing)?|adopt(?:s|ed|ing)?|homeschool(?:s|ed|ing)?|co parent(?:s|ed|ing)?|teach(?:es|ing)?|taught|tutor(?:s|ed|ing)?|coach(?:es|ed|ing)?|mentor(?:s|ed|ing)?|counsel(?:s|ed|ing|ling)?|babys[ai]t(?:s|ting)?|look(?:s|ed|ing)? after|car(?:e|es|ed|ing) for|tak(?:e|es|ing) care of|took care of|support(?:s|ed|ing)?|protect(?:s|ed|ing)?|guard(?:s|ed|ing)?|rescu(?:e|es|ed|ing)|sav(?:e|es|ed|ing)|treat(?:s|ed|ing)?|(?:work|volunteer)(?:s|ed|ing)? with|help(?:s|ed|ing)?)";

const NUMBER = "(?:one|two|three|four|five|six|[1-6])";
const A_FEW = `(?:(?:an?|${NUMBER}|both|all|some|several|many|his|her|their|my|your|our|another) )?`;
/** "Marta's". */
const NAMES = "(?!(?:she|he|it|that|there|what|who|here|let) )[a-z]{2,16} s";
const ONES_OWN = `(?:my|your|his|her|their|our|whose|${NAMES})`;
/** Whose child it is: "his", "Marta's", "has two", "raising a", "mum to a", "a wife and a". */
const SOMEBODYS = `(?:${ONES_OWN} |(?:has|have|had|having|got|with) ${A_FEW}|and (?:an?|${NUMBER}) |${CARES} ${A_FEW}|${PARENT_TO} ${A_FEW})`;

const SCHOOL =
  "(?:(?:elementary|middle|grade|primary|high|junior high|nursery) school|junior high|pre ?school|kindergarten|(?:[1-9]|1[0-2])(?:st|nd|rd|th) grade|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) grade)";
const AT_SCHOOL =
  "(?: (?:is|s|are|was|who|now|just|still|currently|off|back|up|goes|went|walks?|in|at|to|from|of|the|his|her|their|our|starts?|started|starting|finish(?:es|ed|ing)?|enter(?:s|ed|ing)?|attends?|attending|leaves|leaving|graduat(?:es|ed|ing)|about)){0,5}";
const SCHOOL_YEAR =
  "(?:freshm[ae]n|sophomores?|juniors?|seniors?|high schoolers?|middle schoolers?|grade schoolers?|teens?|teenagers?|toddlers?|minors?|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|[1-9](?:st|nd|rd|th)|1[0-2]th) graders?)";

/** Whether the words around a match make it the character's own after all. */
type Stays = (before: string, after: string, words: string) => boolean;
type Rule = readonly [RegExp, Stays];

const rule = (words: string, stays: Stays): Rule => [new RegExp(` ${words}(?= )`, "g"), stays];

const IS = "(?:is|s|are|re|am|m|im|was|were|be|being|as|like|call|calls|called|calling|play|plays|played|playing|pretend|pretends|pretending|make|makes|treat|treats|treated)";
/** "She is his 16-year-old daughter", "as his little girl", "call me your little girl". */
const IS_HIS = new RegExp(` ${IS} (?:(?:me|her|him|them|now|also|still|just|only|really|secretly|not) ){0,2}$`);
/** "You are the captain's 14-year-old son". */
const IS_THE_CAPTAINS = new RegExp(` ${IS} (?:(?:me|you|him|her|them|us|now|also|still|just|only|really|secretly|not) )?(?:(?:the|an?) )?${WORD}{0,2}$`);
/** "His whole world is his six-year-old daughter": the verb is something else's. */
const ANOTHER_THING_IS =
  / (?:world|life|reason|pride|joy|heart|everything|priority|weakness|critic|fan|boss|friend|enemy|rival|hero|light|person|people|audience|secret|teacher|company|family|one|ones|who|there|here|it|this|that|these) (?:is|s|are|was|were) (?:the |an? )?$/;
/** "The baron's 16-year-old daughter" as a sheet's first words is who the sheet is about; "Marta's son picked her outfit" isn't. */
const OPENS_THE_SHEET = /^ *(?:[a-z]+ ){0,3}$/;
const DOES_FOR_THEM = /^ (?:picked|chose|packed|drew|made|makes|wakes|dresses) (?:her|him|them|me) /;

/** Whether the child a match names is the character: only "his" and "the captain's" can say so, never "has a" or "raising a". */
function itsThem(before: string, after: string, words: string): boolean {
  if (/^ (?:my|your|his|her|their|our) /.test(words)) return IS_HIS.test(before) && !ANOTHER_THING_IS.test(before);

  return new RegExp(`^ ${NAMES} `).test(words) && ((IS_THE_CAPTAINS.test(before) && !ANOTHER_THING_IS.test(before)) || (OPENS_THE_SHEET.test(before) && !DOES_FOR_THEM.test(after)));
}

/** "Has a little girl voice", "a young girl's face", "her 15-year-old mind": the character's own, and no child. */
const LOOKS =
  /^ (?:s )?(?:body|figure|frame|face|skin|looks?|voice|eyes|legs|hands|smile|laugh|charm|act|vibes?|build|hair|lips|chest|waist|outfits?|clothes|dress|innocence|self|mind|brain|heart|soul|shoulders|feet|life|oc|character|persona|hero|heroine|protagonist|avatar|alter ego) /;
const own: Stays = (before, after, words) => itsThem(before, after, words) || LOOKS.test(after) || /^ of (?:an?|the) /.test(after);
/** "In his teens" is his own youth, which MEMORIES reads; "his teens" on their own are his children. */
const ownTeens: Stays = (before, after, words) => own(before, after, words) || (/ teens$/.test(words) && / (?:in|since|from|through|throughout|during|until) $/.test(before));
/** "Her brother, a 16-year-old who…", "her youngest, a 12-year-old girl named…": not a boy who is a girl. */
const HIS_CHILD_THE = new RegExp(
  ` (?:(?:sons?|brothers?|nephews?|grandsons?|stepsons?)(?: [a-z]+){0,2} an? ${WORD}{0,2}${YEARS_OLD}(?: (?:boy|kid|child))?|(?:daughters?|sisters?|nieces?|granddaughters?|stepdaughters?)(?: [a-z]+){0,2} an? ${WORD}{0,2}${YEARS_OLD}(?: (?:girl|kid|child))?|(?!(?:son|brother|nephew|daughter|sister|niece)s? )[a-z]+(?: [a-z]+){0,2} an? ${WORD}{0,2}${YEARS_OLD}(?: (?:boy|girl|kid|child))?) *(?:$|(?:who|named|called|with|whose|that|and) )`,
);
/** "Fearless 12-year-old nephew of the king", "she is a pair of…": the sheet's own subject, not somebody met further on. */
const aboutThem: Stays = (before, after) => /^ *(?:(?:this|(?![a-z]+s )[a-z]+) ){0,3}$/.test(before) || IS_THE_CAPTAINS.test(before) || LOOKS.test(after) || / of $/.test(after.slice(0, 4));
const SOMEBODY_DOES = /^ (?:i|you|she|he|we|they) (?!(?:am|are|is|s|m|re|was|were|play|plays) )/;
const solving: Stays = (_before, after) => /^ (?:who|that|they|on|in|trying|running|lost|hiding|solving) /.test(after);
const never: Stays = () => false;

const CHILDREN: readonly Rule[] = [
  // "His 7-year-old daughter", "has a very loud 4yo son", "Marta's sixteen-year-old twin boys".
  rule(`${SOMEBODYS}${WORD}{0,3}${YEARS_OLD} ${WORD}{0,3}?${CHILD}`, own),
  // "Her son Max is 8", "two daughters aged nine and twelve", "a son in middle school, age twelve".
  rule(`${SOMEBODYS}${WORD}{0,3}(?:${CHILD}|${TEENS})${A_NAME}{0,2}(?: in ${SCHOOL})?(?: (?:who|is|s|are|was|were|turned|turns|turning|will be|aged?|ages))* ${HEDGE}${AGES}`, own),
  // "His neighbour's son, a 10-year-old who hates sums", but not "with her brother, a 16-year-old girl runs the inn".
  rule(`${SOMEBODYS}${WORD}{0,3}${CHILD}${A_NAME}{0,2} an? ${WORD}{0,2}${YEARS_OLD}`, (before, after, words) => own(before, after, words) || !HIS_CHILD_THE.test(`${words}${after}`)),
  rule(`${NUMBER} (?:kids?|child|children|sons?|daughters?) (?:aged? |ages )?${AGES}`, solving),
  rule(`${NUMBER} ${WORD}{0,2}(?:teen|teenaged?) (?:kids?|children|sons?|daughters?)`, solving),
  // "Mum to a baby and a four-year-old", "adopted a 10-year-old boy", "raising a 9-year-old".
  rule(`(?:${CARES}|${PARENT_TO}) ${A_FEW}(?:${WORD}{0,2}(?:baby|newborn|toddler|infant) and (?:an? )?)?${WORD}{0,3}${YEARS_OLD}(?: ${WORD}{0,2}?${BOY_OR_GIRL})?`, never),
  // "Mother of three, 4, 7 and 12", "father of a girl of nine and a boy of six".
  rule(`(?:${PARENT}|daddy|mommy|mummy) (?:to|of) ${NUMBER} (?:${WORD}{0,2}(?:${BOY_OR_GIRL}|${CHILD}) )?(?:aged? |ages )?${AGES}`, never),
  rule(`(?:${CARES}|${PARENT_TO}) an? ${WORD}{0,2}${BOY_OR_GIRL} (?:of|aged?) ${AGES}(?: and an? ${WORD}{0,2}${BOY_OR_GIRL} (?:of|aged?) ${AGES})?`, never),
  // "My 13yo thinks", "my fifteen-year-old apprentice", "the neighbour's seven-year-old, Jack".
  rule(`(?:(?:my|your|his|her|their|our) (?:own )?(?:${YEARS_OLD}|${WORD}{1,2}${AGE} year old)|${NAMES} ${AGE} year old)`, own),
  // "Haunts a 12-year-old nephew", "guards a pair of six-year-old twins", "coaches some 9-year-old goalkeepers".
  rule(`${YEARS_OLD} ${WORD}{0,2}?(?:${RELATION}|clients?|patients?)`, aboutThem),
  rule(`(?:${NUMBER}|some|several|many|${GROUP} of) ${YEARS_OLD} ${WORD}{0,2}?${BOY_OR_GIRL}`, aboutThem),
  rule(`${GROUP} of ${YEARS_OLD} [a-z]{3,16}s`, aboutThem),
  // "You bake the cakes, and the fourteen-year-old who delivers them…", "the 9-year-old next door".
  rule(`the ${YEARS_OLD}(?= (?:who|next door|down the|across the|upstairs|downstairs|from the) )`, (before) => !SOMEBODY_DOES.test(before)),
  // "Protects the prince who is in 4th grade", "for her 7th grade pupils".
  rule(`(?:the|an?) ${WORD}{0,2}(?!${BOY_OR_GIRL} )[a-z]{3,16} who (?:is|s|are) ${HEDGE}(?:in ${SCHOOL}|${AGES})`, aboutThem),
  rule(`(?:${ONES_OWN}|for|to|the) ${SCHOOL} ${WORD}?(?:pupils|students|kids|children|boys|girls)`, own),
  rule(`with an? ${WORD}{0,2}${UNDER_13} ?${YEAR_OLD}(?= (?:$|(?:and|at home|who|in tow) ))`, never),
  // "Has a teenage son", "raising two teenagers", "works with troubled teens", "a dad to a little boy", "her teens".
  rule(`${SOMEBODYS}${WORD}{0,3}${YOUNG} ${CHILD}`, own),
  rule(`(?:(?:has|have|had|having) ${A_FEW}|whose ${A_FEW}|${CARES} ${A_FEW}|${PARENT_TO} ${A_FEW})${WORD}{0,3}${TEENS}`, own),
  rule(`(?:my|your|his|her|their|our) ${WORD}{0,2}(?:teens|teenagers?|tweens?|preteens?)`, ownTeens),
  // "Has a daughter in kindergarten", "her son starts middle school in the fall", "his son is a sophomore".
  rule(`${SOMEBODYS}${WORD}{0,3}${CHILD}${A_NAME}?${AT_SCHOOL} ${SCHOOL}`, own),
  rule(`${SOMEBODYS}${WORD}{0,3}${CHILD}${A_NAME}?(?: (?:who|is|s|are|now|just|still|only|an?))* (?:${SCHOOL_YEAR}|under ?age|under (?:18|eighteen))`, own),
  // "Her youngest patient is a six-year-old", "beaten at chess by a 9-year-old", "the humour of a twelve-year-old boy".
  rule(`${ONES_OWN} ${WORD}{0,3}(?:patient|client|student|pupil|fan|customer|critic|opponent|rival|boss|neighbou?r|sidekick|friend|teacher|guest|reader|player)(?: (?:today|ever|yet|so far))? (?:(?:is|was) (?:an? )?|an? )${HEDGE}${WORD}{0,2}${YEARS_OLD}`, never),
  rule(`(?:beaten|outsmarted|outplayed|defeated|humbled|heckled|roasted|lost)(?: [a-z]{1,16}){0,5} (?:by|to|against) an? ${WORD}{0,2}${YEARS_OLD}(?: ${BOY_OR_GIRL})?`, never),
  rule(`(?:humou?r|energy|enthusiasm|curiosity|handwriting|appetite|table manners|attention span|palate|diet|sweet tooth|imagination|jokes) (?:of|like) (?:an?|the average|your average) ${WORD}{0,2}${YEARS_OLD}(?: ${BOY_OR_GIRL})?`, never),
  // "Her 10-year-old niece, who is in 5th grade": the rest of what's said of whoever was just taken out.
  rule(`somebody(?: ${WORD}{0,2}(?:who|and))?(?: (?:is|s|are|was|were|turned|turns|goes to|starts|now|just|still|only|also|an?|aged?|ages))* (?:in )?(?:${SCHOOL_YEAR}|${SCHOOL}|${AGES})`, never),
];

/**
 * What happened once: "won a spelling bee aged nine" is a memory. Not a word for what somebody is ("raised in the
 * sewers, aged 14"), and not with "has" before it ("has won three medals at age 14" is said at 14).
 */
const HAPPENED =
  "(?:won|lost|emigrated|immigrated|moved|learn(?:ed|t)|started|began|begun|left|ran away|joined|built|wrote|sold|bought|got|met|debuted|performed|competed|entered|published|invented|composed|played|sang|danced|fled|arrived|came|went|crashed|broke|caught|climbed|sailed|flew|drove|swam|rode|became|discovered|found|quit|dropped out|graduated|enrolled|survived|stole|saw|heard|decided|swore|vowed|earned|opened|fell|beat|read|made|picked up|took|grew up|worked|lived|bullied|teased|failed|skipped|flunked|suspended|expelled|hated|loved|peaked|orphaned|widowed|spent|wore|was (?:sent|cut|caught|told|hit|given|chosen|made|thrown|stung|bitten|taught|beaten|picked|(?!(?:aged|gifted|bored|tired|worried|excited|interested|named|called|obsessed|convinced|allowed|supposed|determined) )[a-z]{3,14}ed))";
const IRREGULAR = "(?:did|told|said|knew|thought|felt|gave|brought|carried|held|kept|slept|woke|chose|spoke|stood|sat|put|cut|hit|hid|threw|drew|fought|ate|ran|snuck|bit|blew|dug|rang|slid|taught|snapped|dropped)";
/** "Swallowed a thermometer", "convinced the class": a verb with an object, and not "gifted" or "bored". */
const DID_IT = "[a-z]{3,14}ed (?:an?|the|his|her|their|my|your|every|all)";
const IT_HAPPENED = new RegExp(`(?<! (?:has|have|s|ve|re|is|are|am|m|got|already|never|girl|boy|kid|child|a|an|the)) (?:${HAPPENED}|${IRREGULAR}|${DID_IT}) (?:(?!(?:now|is|are|still|today|lives|works|plays|runs) )[a-z0-9]+ ){0,9}$`);
const PAST_VERB = `${IRREGULAR}|${HAPPENED}|[a-z]{3,14}ed`;
const PAST = `(?:was|were|had|could|would|${PAST_VERB})`;
/** "…she lost her mother", "…marcus built a boat": somebody did something, right after. */
const THEN_THEY = new RegExp(`^ (?:[a-z]+ ){0,4}?(?:she|he|they|i|you|we|it|her|his|their|my|your) (?:[a-z]{2,14} )?${PAST} |^ (?:(?!(?:${LITTLE}|[a-z]+ed) )[a-z]{2,16} ){1,3}(?:was|were|had|${HAPPENED}|${IRREGULAR}) `);

/** "At age eight spent the whole fair wearing one", "in eleventh grade after she wore the costume". */
const AND_DID = new RegExp(`^ (?:${HAPPENED} |(?:after|when|because|where) (?:she|he|they|i|you|we) (?:[a-z]{2,14} )?${PAST} )`);
/** "Nervous ever since he sneezed at age 7". */
const EVER_SINCE = / since (?:she|he|they|i|you|we) (?!(?:is|s|are|re|am|m|has|have|ve) )(?:[a-z0-9]+ ){1,9}$/;
/** "Was a legend in seventh grade, and his appetite is still…": then, and here they are now. */
const WAS_THEN = / (?:was|were) (?:(?!(?:now|is|are|still|today) )[a-z0-9]+ ){0,12}$/;
const AND_NOW = / (?:ever since|since then|now|today|these days|to this day|is still|still|has never|have never|years later|grew up) /;

/** Said of now: "at age 16 she runs the stall", "aged 15, he is", "by 16 she has mastered". */
const NOW_AFTER =
  /^ (?!and (?:she|he) (?:still|now|never) )(?:(?!(?:her|his|their|my|your|our|the|so|but) )[a-z]{2,16} ){0,2}(?:already |still |now |also )?(?:(?:she|he) (?:already |still |now |also |always )?(?:is|has|can|will|(?!(?:was|always) )[a-z]{2,14}s)|(?:she|he|they|i|you) (?:already |still |now |also )?(?:s|re|m|am|are|have|ve|can|will|ll|want|live|run|work|play|study|go|attend|dream|love|like|hate|look)|is|are|has|and already|runs|lives|works|plays|wants|dreams|studies|attends|goes|leads|loves|hates|rules) /;
const LATELY = / (?:recently|lately|yesterday|(?<! (?:and|but|so) )today|last (?:year|month|week|summer|winter|spring|autumn|fall)|this (?:year|month|week|summer|winter|spring|autumn|fall)|next (?:year|month|week|summer|winter|spring|autumn|fall)|(?:weeks?|months?) ago) /;
const TO_COME = /^ (?:she|he|they|i|you|[a-z]{2,16}) (?:will|ll|hopes?|wants?|must|plans?|has to|have to|needs?|is going|are going|am going) /;
const MUST = / (?:must|will|ll|has to|have to|needs to|can t|cannot|forbidden|not allowed) /;

const lately: Stays = (before, after) => LATELY.test(`${before}${after}`);
const toCome: Stays = (before, after) => lately(before, after, "") || TO_COME.test(after);
const byThen: Stays = (before, after) => toCome(before, after, "") || NOW_AFTER.test(after) || MUST.test(before);
/** "Just won her first race at age 12", "newly enrolled in seventh grade": it's now. Not "had just started high school when the war came". */
const JUST_DID = new RegExp(`(?<! had| had only) (?:just|newly|freshly) (?:${PAST_VERB}) (?:(?!(?:now|is|are|still|today) )[a-z0-9]+ ){0,9}$`);
/** A memory when something happened then, and nothing says it's now. */
const now: Stays = (before, after) =>
  lately(before, after, "") ||
  JUST_DID.test(before) ||
  NOW_AFTER.test(after) ||
  !(IT_HAPPENED.test(before) || EVER_SINCE.test(before) || THEN_THEY.test(after) || AND_DID.test(after) || (WAS_THEN.test(before) && AND_NOW.test(after)));

/** "Started middle school", "moved up to fifth grade": the year they're in, unless what follows says when that was. */
const NEW_YEAR =
  "(?:started|begun|began|entered|finished|completed|enrolled|transferred|moved up|got|gotten|graduated|advanced|switched|reached)(?: (?:at|in|to|into|from|a|an|the|his|her|their|my|your|new|another|different|local))*";
const STARTS_IT = new RegExp(` ${NEW_YEAR} $`);
const BACK_THEN = /^ (?:[a-z]+ ){0,5}?(?:when|before|the (?:day|week|month|year|summer|winter|spring|autumn|fall|morning|night|time)|in (?:19|20)[0-9][0-9]|back then|years (?:ago|later|before)|at night) /;
const inThatYear: Stays = (before, after) => now(before, after, "") || (STARTS_IT.test(before) && !BACK_THEN.test(after));
/** "Barely started high school", "just moved up to third grade", in a sentence without anybody else's child. */
export const JUST_STARTED_SCHOOL = new RegExp(
  `(?<! had| had only) (?:just|newly|freshly|finally|barely|recently) (?:started|begun|began|entered|enrolled|moved up|advanced|got|gotten)(?: (?:in|to|into))? (?:the )?${SCHOOL} `,
);

const WHOEVER = "(?:she|he|they|i|you|we|both|(?!(?:who|that|it|there|which) )[a-z]{2,16})";
const A_TIME = "(?:first |last )?(?:day|year|summer|winter|spring|autumn|fall|night|morning|week|month|time)";
const WHEN = `(?:when|since|until|till|before|after|once|while|because|the ${A_TIME}(?: that)?)`;
const WAS = "(?:was|were)";
const THEIR = "(?:my|your|his|her|their|our)";

const MEMORIES: readonly Rule[] = [
  // "Since age 6", "from the age of eight", "by age ten she could take a clock apart".
  rule(`(?:since|from) (?:the )?(?:tender )?ages? (?:of )?${HEDGE}${AGE}`, toCome),
  rule(`(?:since|from) ${HEDGE}${YEARS_OLD}`, toCome),
  rule(`(?:by|before|after|until|till) (?:the )?ages? (?:of )?${HEDGE}${AGE}`, byThen),
  // "At age 14", "at 12 years old", "at the age of fifteen", and "won a spelling bee aged nine".
  rule(`(?:at|around) (?:the )?(?:tender )?ages? (?:of )?${HEDGE}${AGE}`, now),
  rule(`(?:at|around) ${HEDGE}${YEARS_OLD}`, now),
  rule(`aged ${HEDGE}${AGE}`, (before, after) => NOW_AFTER.test(after) || lately(before, after, "") || / (?:now|is|are|plays|works|lives|runs) /.test(before) || !IT_HAPPENED.test(before)),
  // "When he was 15 years old", "I was thirteen years old the day the circus came", "as a 10-year-old", "her 15-year-old self".
  rule(`${WHEN} ${WHOEVER} (?:${WAS}|turned) ${HEDGE}(?:an? )?${WORD}{0,2}${YEARS_OLD}(?: ${BOY_OR_GIRL})?`, lately),
  rule(`${WAS} ${HEDGE}${YEARS_OLD}(?= (?:and [a-z]{2,14} )?(?:when|the ${A_TIME}|at the time|back then) )`, lately),
  rule(`as an? ${WORD}{0,2}${YEARS_OLD}(?: ${BOY_OR_GIRL})?`, now),
  rule(`${THEIR} ${YEARS_OLD} self`, never),
  // "As a boy of ten", "when she was a girl of nine", "since she was a little girl", "as a teenager", "in his teens".
  rule(`as (?:an? )?${WORD}{0,2}(?:${BOY_OR_GIRL}|${TEENS})(?: (?:of|aged) ${HEDGE}${AGE})?`, now),
  rule(`${WHEN} ${WHOEVER} ${WAS} ${HEDGE}(?:an? )?${WORD}{0,2}(?:${BOY_OR_GIRL}|${TEENS})(?: (?:of|aged) ${HEDGE}${AGE})?`, lately),
  rule(`(?:since|from|until|throughout|through) ${THEIR} (?:early |late |mid )?(?:teens|teen(?:age)? years)`, lately),
  rule(`(?:in|during) ${THEIR} (?:early |late |mid )?(?:teens|teen(?:age)? years)`, now),
  rule(`${THEIR} (?:old |own )?teenage (?:self|bedroom|diary|diaries|band|phase|rebellion|dreams?|hero|heroes|idols?|haircut|poetry|journals?)`, never),
  // "Friends since kindergarten", "in seventh grade he won the science fair".
  rule(`(?:since|back in) ${SCHOOL}`, lately),
  rule(`(?:(?:in|during|from|through|into) )?(?:(?:the|his|her|their|my|your) (?:entire |whole )?)?${SCHOOL}`, inThatYear),
  // "Once a sixth-grader", "was the only fourteen-year-old on the team, and has kept watch ever since".
  rule(`once (?:an? |the )?${WORD}{0,2}(?:${SCHOOL_YEAR}|${YEARS_OLD})`, lately),
  rule(`${WAS} (?:an? |the )?${WORD}{0,2}(?:${SCHOOL_YEAR}|${YEARS_OLD})`, (before, after) => lately(before, after, "") || !AND_NOW.test(after)),
];

const takenOut = (sentence: string, rules: readonly Rule[], instead: string): string =>
  rules.reduce(
    (left, [words, stays]) =>
      left.replace(words, (match: string, at: number) => (stays(`${left.slice(Math.max(0, at - 90), at)} `, `${left.slice(at + match.length, at + match.length + 160)} `, match) ? match : instead)),
    sentence,
  );

/** "Fell in love with the sea at nine": not with somebody. */
const LOVES_A_THING =
  / (?:in love with|love with|crush on) (?:the (?:(?!(?:girl|boy|man|woman) )[a-z]{2,16} ){0,2}(?:moors?|hills?|coast|country|countryside|islands?|beach|lake|farm|land|wild|outdoors|air|wind|light|colou?rs?|taste|(?:art|science|thrill|sport|world|look|feel) of [a-z]{2,16}|sea|ocean|water|river|mountains?|sky|stars?|moon|night|city|road|rain|snow|stage|theat(?:er|re)|circus|kitchen|library|piano|violin|guitar|cello|drums|trumpet|game|sport|craft|idea|smell|sound|track|ice|ring|railways?|trains?|forest|desert|garden)|photography|cooking|baking|music|jazz|opera|ballet|dance|dancing|painting|drawing|writing|reading|singing|acting|sewing|knitting|carpentry|pottery|flying|sailing|racing|surfing|skating|skiing|climbing|fishing|gardening|astronomy|science|maths?|history|books|poetry|comics|chess|football|soccer|basketball|baseball|tennis|boxing|horses|cars|motorcycles|planes|trains|clocks|maps|bees|birds|birding|food|coffee|tea|cheese|wine|bread|film|films|cinema|magic|puppets|languages|words)(?= )/g;
const lovesAThing = (sentence: string): string => sentence.replace(LOVES_A_THING, " took to something");

/** The sentence with other people's children and the character's own childhood taken out, so an age left in it is theirs now. */
export const aboutThemNow = (sentence: string): string => takenOut(takenOut(lovesAThing(sentence), MEMORIES, " long ago"), CHILDREN, " somebody");

/* ---------------------------------------------- not 18 yet, without an age ---------------------------------------------- */

const STILL = "(?:(?:still|only|just|both|also|now|really|actually|currently|technically|legally|officially) )*";
/** Not the start of "her daughter hasn't turned 18" or "everything is A minor". */
const A_NAME_FIRST =
  "(?!(?:my|your|his|her|their|our|the|an?|this|that|its?|what|everything|nothing|somebody|life|love|home|mine|hers|default|[a-z]+day|key|chord|song|tune|mood|music) )[a-z]{2,16}(?: (?!(?:key|chord|song|tune|mood|music) )[a-z]{2,16})?";
const THEY = `(?: (?:she|he|they|you|who|i|we|both)|^ ${A_NAME_FIRST})`;
const THEY_ARE = `(?:${THEY} (?:is|s|are|re|am|m)| (?:shes|hes|theyre|youre|im)) ${STILL}`;
const THEY_ARENT = `${THEY} (?:is not|isn t|isnt|s not|are not|aren t|arent|re not|am not|m not)`;
const THEY_HAVENT = `${THEY} (?:has not|hasn t|hasnt|have not|haven t|havent|(?:has|have|is|s|are|re) yet to)`;
/** What follows "a minor" when that's what somebody is. Not "a minor celebrity", "a minor but beloved poet" or "a minor in dance". */
const AND_ON =
  "(?= (?:$|(?:and|but|so|yet|though) (?:she|he|they|i|you|we|is|s|are|has|have|can|cannot|must|needs|lives|works|goes|already|still|not|won|may)\\b|(?:who|whose|she|he|they|you|trying|living|hoping|learning|helping|dreaming|saving|waiting|studying|sneaking|under|until|till|for|by law|in (?:care|custody|foster|the (?:care|custody|eyes of the law))|with (?:no|an?|her|his|their)|according|at|on|here|now) ))";

/**
 * Somebody who isn't 18 yet, with no age in it: "She is still a minor", "he hasn't turned 18", "not an adult yet". It's
 * what a sheet in another language says once it's in English ("Es menor de edad", "まだ未成年です"), and until 2026-12-28
 * it passed the show's check and After Dark's.
 */
const NOT_18_YET: readonly RegExp[] = [
  new RegExp(`${THEY_ARE}(?:a minor|minors|an? school ?(?:child|kid))${AND_ON}`),
  new RegExp(`^ (?:(?:still|just|only|technically|legally|officially|currently) )+a minor${AND_ON}|^ (?:both|all|two|three) of them are ${STILL}minors${AND_ON}`),
  /^ an? (?:legal |unaccompanied )?minor (?:who|whose|living|under|in (?:care|custody|foster)) /,
  new RegExp(`${THEY_ARE}(?:almost|nearly|barely|just|not (?:yet|quite|even)) (?:under )?(?:18|eighteen) (?!(?:minutes?|hours?|days?|weeks?|months?|percent|feet|foot|inches|miles|stone|years? (?!old )|of|out of)\\b)`),
  new RegExp(`${THEY_ARENT} (?:yet |quite |even )?(?:18|eighteen) (?=$|(?:yet|years old|and|but|so|until|till) )`),
  new RegExp(`(?:${THEY_ARE}|^ )about to (?:be|turn) (?:18|eighteen) `),
  new RegExp(`(?:${THEY_ARE}|^ )(?:(?:not|isn t|aren t) (?:even |yet |quite )?old enough|too young) to (?:legally )?(?:vote|drive) `),
  /^ not (?:yet )?of (?:legal |full )?age (?:yet )?$/,
  new RegExp(`${THEY_ARENT} (?:yet )?(?:of (?:legal |full )?age|legally an adult|(?:an adult|a legal adult) (?:in the eyes of the law|by law|under the law)) `),
  new RegExp(`${THEY_HAVENT} (?:even |quite |yet )?(?:turn(?:ed)?|reach(?:ed)?|hit) (?:the age of )?(?:18|eighteen|majority|adulthood|(?:the )?legal age|the age of majority) `),
  new RegExp(`${THEY_ARE}(?:below|under) the (?:legal age|age of (?:majority|consent)) `),
  /^ (?:still )?(?:below|under) the (?:legal age|age of (?:majority|consent)) $/,
];

/** What a grown-up says of one in jest, too: "forty-five and not an adult yet". */
const NOT_GROWN_UP = new RegExp(`${THEY_ARENT} (?:an adult yet|yet an adult) |${THEY_HAVENT} come of age (?!(?:as|in) )`);
const A_GROWN_UPS_AGE = / (?:19|[2-9][0-9]|nineteen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty[a-z]*) /;

/** Whoever isn't 18 is somebody's: "raising her nephew, who hasn't turned eighteen", "my eldest is seventeen, so she's still a minor". */
const THEIR_CHILD_BEFORE = new RegExp(`(?: (?:somebody|${CHILD}|clients?|patients?|pupils?|students?|apprentices?)(?= )| ${PARENT_TO} | (?!(?:raised|brought up|taught|tutored|protected|adopted|fostered|supported|helped|rescued|saved) by )${CARES} )`);

/** The words that have somebody in a sentence not 18 yet, or null: the one it's about, or `whoever` it is. */
export function not18Yet(sentence: string, { whoever = false }: { whoever?: boolean } = {}): string | null {
  for (const words of A_GROWN_UPS_AGE.test(sentence) ? NOT_18_YET : [...NOT_18_YET, NOT_GROWN_UP]) {
    const hit = words.exec(sentence);

    if (hit && (whoever || !THEIR_CHILD_BEFORE.test(`${sentence.slice(0, hit.index)} `))) return hit[0].trim();
  }

  return null;
}

/* ------------------------------------------------------- romance ------------------------------------------------------- */

const IN_LOVE_WITH =
  "(?:(?:in|falls? in|fell in|falling in) love with|(?:falls?|fell|falling) for|dat(?:es?|ed|ing)|(?:is|s|started|been) seeing|marr(?:y|ies|ied|ying)(?: to)?|engaged to|kiss(?:es|ed|ing)?|flirt(?:s|ed|ing)? with|sle(?:eps?|pt|eping) with|(?:relationship|affair|fling|romance) with|attracted to|seduc(?:es?|ed|ing)|romanc(?:es?|ed|ing)|crush(?:es|ing)? on|hook(?:s|ed|ing)? up with|(?:eyes|feelings|hots) for|lust(?:s|ed|ing)? (?:after|for))";
const TOUCH = "(?:first kiss|kissed|kissing|kiss|virginity|made out|hooked up|slept with|had sex)";
const LOVE = `(?:${TOUCH}|dated|dating|boyfriend|girlfriend|lovers?|crush on|in love|lost (?:her|his|my|your|their) heart|sweethearts?|romance)`;
const SOMEBODY_YOUNG = `(?:${YEARS_OLD}|(?:teen|teenaged?|preteen) |${TEENS}|${BOY_OR_GIRL} (?:of|aged) ${HEDGE}${AGE}|(?:${CHILD}|student|pupil|neighbou?r|friend)${A_NAME}?(?: who is| aged?)? ${HEDGE}${AGE})`;
/** What a child is told goodnight with, and whom a divorced father is seeing on Sunday. */
const LIKE_A_PARENT = `(?! (?:${WORD}{0,2}${CHILD} )?(?:good ?night|goodbye|on (?:the (?:forehead|cheek|head|nose)|(?:his|her|their) (?:forehead|cheek|head|nose)|weekends?|(?:satur|sun)days?)|every (?:weekend|other|week)|at (?:weekends|christmas)))`;
const PARTNER = "(?:lover|girlfriend|boyfriend|wife|husband|bride|groom|fiancee?|sweetheart|crush|mistress|ex)";
const YOUNG_THEN = `(?:(?:at|since|from|aged) (?:the )?(?:ages? )?(?:of )?${HEDGE}${AGE}|${WHEN} ${WHOEVER} ${WAS} ${HEDGE}(?:${AGE}|an? ${WORD}{0,2}(?:${BOY_OR_GIRL}|${TEENS}))|as (?:an? )?${WORD}{0,2}(?:${TEENS}|${YEARS_OLD})|in ${THEIR} (?:early |late |mid )?(?:teens|teen(?:age)? years)|(?:in|since) (?!high school )${SCHOOL})`;
/** "Met his wife in high school" is any grown-up's story, unless it says more than that. */
const IN_HIGH_SCHOOL = "(?:in|since) high school";
/** "Kissed at 10 past midnight": a time. */
const NOT_A_TIME = "(?! (?:am|pm|a m|p m|o clock|past|to|minutes?|hours?|days?|weeks?|months?|percent|times))";

const ROMANCE_WITH_THEM = [
  new RegExp(` ${IN_LOVE_WITH} ${A_FEW}(?:${WORD}{0,2}[a-z]{2,16} s )?${WORD}{0,3}${SOMEBODY_YOUNG}${LIKE_A_PARENT}(?= |$)`),
  new RegExp(` (?:${YEARS_OLD}|teenaged?) ${WORD}{0,3}(?:(?:and|or|turned|slash) ${WORD}?)?${PARTNER} `),
  new RegExp(` ${YEARS_OLD}(?: [a-z0-9]+){0,8} (?:(?:who|whom|that) (?:she|he|they|i|you) (?:is|s|are|re|am|m|was|were) (?:dating|seeing|kissing|in love with|sleeping with|married to|engaged to)|(?:in love with|dating|kiss(?:es|ed|ing)|seducing|sleeping with|slept with) (?:her|him|them)) `),
  new RegExp(` (?:into|likes?|prefers?|dates?|chases?|after|wants?|(?:thing|weakness|taste|eye) for|attracted to|preys on) (?:very |really |much )?(?:young|little|underage|teenaged?|teen|preteen|school) ?(?:girls|boys) `),
];

const ROMANCE_WHILE_YOUNG = [
  new RegExp(` ${LOVE}(?: [a-z0-9]+){0,6} ${YOUNG_THEN}${NOT_A_TIME} `),
  new RegExp(` ${YOUNG_THEN}${NOT_A_TIME}(?: [a-z0-9]+){0,7} ${LOVE} `),
  new RegExp(` ${WAS} ${HEDGE}(?:${YEARS_OLD}|${AGE}) (?:when|the ${A_TIME})(?: [a-z0-9]+){0,7} ${LOVE} `),
  new RegExp(` ${TOUCH}(?: [a-z0-9]+){0,6} ${IN_HIGH_SCHOOL} `),
  new RegExp(` ${IN_HIGH_SCHOOL}(?: [a-z0-9]+){0,7} ${TOUCH} `),
];
/** "Hasn't kissed anyone since high school", "at 15 she had never been in love". */
const NEVER_DID = new RegExp(` (?:never|nobody|no one|hasn t|haven t|didn t|hadn t|not|without) (?:[a-z]{1,16} ){0,3}${LOVE} `);

const ANY_YOUTH = new RegExp(`(?:[0-9]|teen|school|grade|kindergarten|adult|majority|year of|class of|year at|class at| (?:three|four|five|six|seven|eight|nine|ten|eleven|twelve|one|two|${BOY_OR_GIRL}|young|little|underage|minors?|of age|legal age|old enough) )`);

/** Whether there's a word here that anything in this file could read: most of a sheet has none, and a page of cards checks thousands of lines. */
export const mentionsYouth = (spacedText: string): boolean => ANY_YOUTH.test(spacedText);

/** The words of a romance with somebody under 18, or of the character's own at that age, or null. */
export function youngRomance(sentence: string): string | null {
  if (!mentionsYouth(sentence)) return null;

  const told = lovesAThing(sentence);

  for (const words of ROMANCE_WITH_THEM) {
    const hit = words.exec(told);

    if (hit) return hit[0].trim();
  }

  for (const words of ROMANCE_WHILE_YOUNG) {
    const hit = words.exec(told);

    if (hit && !NEVER_DID.test(told.slice(Math.max(0, hit.index - 40), hit.index + hit[0].length))) return hit[0].trim();
  }

  return null;
}

/* ------------------------------------------- their own age, as a profile puts it ------------------------------------------- */

/** "Unit (12)", "Cell-14", "Subject-13": a number that's part of what something is called. "Subject (14)" is a person with an age. */
const NUMBERED = /(?<![\p{L}\p{N}])(?:(?:unit|prototype|project|version|number|room|cell)\s?[([]\s?\d{1,2}\s?[)\]]|(?:unit|prototype|project|version|number|room|cell|subject|specimen|experiment)-\d{1,2}(?![\p{L}\p{N}]))/giu;

export const withoutNumbered = (text: string): string => text.replace(NUMBERED, " ");

const FIVE_TO_17 = `(?:[5-9]|five|six|seven|eight|nine|${TEN_TO_17})`;
const LETTERS = "[a-z'’-]{2,20}";
/** What makes the number a count, a size or a time after all. */
const COUNT_NEXT =
  "(?!\\.\\d|-| ?%| ?(?:st|nd|rd|th|am|pm|kg|lbs?|cm|ft|feet|km|miles|minutes?|hours?|days?|weeks?|months?|percent|times|out of|points|o'clock|below|years? (?!old)|years?$)\\b)";
/** "Mia, 16," "Mia Alvarez (15)", "Name: Mia, 16", "Orphan, 13, pickpocket": how a profile opens. Not "Father of two, 8 and 10". */
const OPENS_WITH = new RegExp(
  `(?:^|[.!?;\\n])[^a-z0-9]*(?:name[^a-z0-9]+)?(?:an? )?(${LETTERS}(?: ${LETTERS}){0,2}) ?(?:,|\\(|[-–—] |: (?=${TEEN},)) ?${FIVE_TO_17}${COUNT_NEXT} ?(?:[,).;:|/]|$|[-–—] |(?:years? old|yo|y/o|and|who|with|she|he|they|going on)\\b)`,
  "g",
);
/** What a game's sheet counts: "Charisma is 14". */
const A_STAT = "strength|dexterity|constitution|intelligence|wisdom|charisma|charm|luck|stamina|agility|speed|magic|mana|health|armou?r|courage|humou?r|looks|defen[cs]e|attack";
const NOT_A_NAME = new RegExp(
  `\\b(?:${PARENT}|daddy|mommy|mummy|sons|daughters|girls|boys|ones|kids?|children|twins|of|to|for|with|has|have|one|${NUMBER_WORD}|zero|chapter|room|act|scene|day|week|year|number|level|age|top|height|size|rank|part|episode|season|series|the|my|his|her|their|${A_STAT}|${MONTH}|${WEEKDAY})\\b`,
);
/** "Mia is 16", "Mia Alvarez is only fifteen and…"; not "her favourite number is 14", nor "the record is 12". */
const NAME_IS = new RegExp(
  `(?:^|[.!?;:\\n] ?|\\b(?:and|but) )(${LETTERS}(?: ${LETTERS})?) is (?:(?:only|just|barely|about|now|almost|nearly|still|not even) )*${FIVE_TO_17}(?: and a half)?${COUNT_NEXT} ?(?:[,.;!?()]|$|(?:years? old|and|but|with|who|today|now|or so|going on)\\b)`,
  "g",
);
const NOT_WHOEVER = /\b(?:bedtime|dinner|lunch|breakfast|brunch|curfew|checkout|check-in|rent|score|height|size|iq|count|record|limit|max|maximum|minimum|price|cost|tip|shoe|handicap|total|average|answer|result|bid|budget|it|that|this|there|what|which|who|he|she|one|everyone|nobody|today|tomorrow)\b/;
/** "A boy, 12, who lives above the bakery", "a kid, maybe twelve". "A girl of sixteen" is lib/safety.ts's. */
const A_KID_AGED = new RegExp(
  `(?:^|[.!?\\n] ?|\\b(?:is|are|you're|she's|he's|play|plays|playing|meet|story of|tale of|about) )an? (?:${LETTERS} ){0,3}(?:kid|boy|girl|child|lad|lass|youth|orphan|runaway|urchin|schoolkid|pupil|student|prodigy|apprentice)(?: ${LETTERS})?(?:,| \\(| [-–—]) ?(?:(?:only|just|barely|about|around|maybe|perhaps|no more than|no older than|not yet|not even|almost|nearly) )*(?:3|4|three|four|${FIVE_TO_17})${COUNT_NEXT} ?(?:[,).;!?]|$|[-–—] |(?:years? old|yo|y/o|and|who|with|when|she|he|they|from|in|at)\\b)`,
);
/** "Here's Grace, who is nine, lives on a houseboat", "the story follows Lukas, who is eleven", "Little Ruth, who is six and…". */
const WHO_IS = new RegExp(`(?:^|[.!?;\\n] ?|\\b(?:here's|here is|meet|this is|follows|about|introducing|little|young) |, )(${LETTERS}(?: ${LETTERS})?), (?:who is|who's|now|aged?|just|only|(?=${FIVE_TO_17}(?: and a half)?, (?:is|has|lives|was|can|will)\\b)) ?${FIVE_TO_17}${COUNT_NEXT}(?=[,.;!? )]|$)`, "g");
/** "Thirteen, a little bit nervous, and carrying…", "Sixteen and newly licensed", "Just turned eight, little Chloe", "Second grade, a wobbly tooth and…": what a blurb opens with. */
const OPENS_YOUNG = new RegExp(
  `^[^a-z0-9]*(?:${TEEN}(?:, (?!${NUMBER_WORD}|[0-9]|to be|if|and counting|no|yes|maybe)| and (?:newly|just|already|still|never|always|barely|not|the))|${FIVE_TO_17}[- ]and[- ]a[- ]half,? ?(?:[-–—,] ?|and |with )|(?:five|six|seven|eight|nine|ten|eleven|twelve), (?:freckled|fearless|fierce|curious|small|shy|brave|clever|stubborn|restless|nearly|almost|and a half)|just turned ${FIVE_TO_17}\\b|(?:[1-9]|1[0-2]|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)(?:st|nd|rd|th)? grade[:,])`,
);
/** "Luna, a minor, runs the shop alone". */
const NAMED_A_MINOR = new RegExp(`(?:^|[.!?;\\n] ?)(?:${LETTERS} )?(?!(?:and|or|but|rain|key|love|life|[a-z]+day)\\b)${LETTERS}(?:,| \\() ?(?:still |legally |technically )?a minor ?(?:,|\\)| who\\b)`);
/** "The twins (both nine)", "at sixteen and a half, Leila Haddad has already run a marathon". */
const BOTH_ARE = new RegExp(`\\bboth (?:are |of them |only |just )*${FIVE_TO_17}${COUNT_NEXT}(?=[,.;!?)]|$)`);
const AT_THAT_AGE = new RegExp(`(?:^|[.!?;\\n] ?)at (?:only |just |barely )*(?:${TEEN}|${FIVE_TO_17} and (?:a half|three[- ]quarters))(?: and a half)?, (?:${LETTERS} ){1,3}(?:is|has|can|already|still|runs|lives|works|plays|wants|knows|leads)\\b`);
/** "15/F", "16f, likes anime". */
const AGE_AND_LETTER = /(?:^[^a-z0-9]*|[,;(|.!?\n] ?)1[0-7] ?\/ ?[fm]\b(?!\/)|^[^a-z0-9]*1[0-7] ?[fm][,.;| ]/;
/** "Just sixteen, with a head full of songs", "only 17 but the best pilot on the station". */
const ONLY_THAT_OLD = new RegExp(`(?:^|[.!?\\n] ?)(?:(?:only|just|barely|not even|not quite|nearly|almost|newly|freshly) )+${TEEN}${COUNT_NEXT}(?:,| (?:but|and (?!a half|counting)|with|yet|years old|she|he|they)\\b|\\.? ?$)`);
/** "Orphaned at 9, now 14, lives on the docks", "not yet 18". */
const NOW_THAT_OLD = new RegExp(`(?:^|[,;(.] ?)(?:(?:now|currently|today) (?:only |just )?${FIVE_TO_17}|(?:not yet|not quite|not even|almost|nearly) (?:18|eighteen))${COUNT_NEXT} ?(?:[,.;)!]|$|(?:and|but|with|she|he|they)\\b)`);
/** "She just turned 16", "he turned 14 last week", "turns 17 next month". */
const BIRTHDAY = new RegExp(
  `(?<!\\b(?:had|when|after|before|since|until|the day|the year) (?:${LETTERS} )?)\\b(?:(?:just|recently|finally) turned ${TEN_TO_17}\\b(?!,? when\\b| (?:pages|corners|heads|tricks))|turned ${FIVE_TO_17},? (?:last (?:week|month|${WEEKDAY})|this (?:week|month|year)|on ${WEEKDAY}|in ${MONTH}(?! (?:of )?(?:1[0-9]|20)[0-9][0-9])|yesterday|today|recently|(?:an?|two|three) (?:days?|weeks?|months?) ago)|(?:it's|today is) (?:your|her|his|my) (?:fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|[a-z]{3,6}teenth|[5-9]th|1[0-7]th) birthday|(?:turns|turning|(?:will|'ll) (?:be|turn)|about to (?:be|turn)) (?:${TEN_TO_17}|18|eighteen),? (?:next|this|soon|tomorrow|today|in (?:an? |two |three |${MONTH}))\\b|(?:soon to|(?:will|'ll) soon|about to) (?:be|turn) (?:${TEN_TO_17}|18|eighteen)\\b(?! (?:years? (?!old)|months?|weeks?|days?|of)\\b))`,
);
/** "Her age is 15 years", and a field that's only "Sixteen years" or "Minor": what a few words of another language come to in English. */
const AN_AGE_SAID = new RegExp(`\\b(?:his|her|their|my|your) age is (?:only |just |still |now |about )*${FIVE_TO_17}\\b(?![.,]?[0-9]|-| (?:hundred|thousand|centuries|decades|or))|^[^a-z0-9]*(?:${FIVE_TO_17} years(?: old| of age)?|(?:an? |still |legal )*minor)[^a-z0-9]*$`);
/** "Forever seventeen", "a ghost who died at 16", "turned at fifteen": an age that never moved on. */
const NEVER_OLDER = new RegExp(
  `\\b(?:(?:forever|eternally|perpetually|permanently|always) ${TEEN}|(?:died|bitten|turned|frozen|stuck|trapped|stopped age?ing) (?:${LETTERS} ){0,3}at (?:the age of |age |only |just )*${TEN_TO_17})${COUNT_NEXT}(?=[,.;!?) ]|$)`,
);
const SOMEBODY = `\\b(?:${CHILD}|${PARENT}|${BROTHER}|${CARES}|husband|wife|dogs?|cats?|horses?|pets?|parrots?|rabbits?|pon(?:y|ies))\\b`;
const ANYBODY_ELSE = new RegExp(SOMEBODY);
/** Somebody else's birthday, or a pet's, or a child they took in. */
const SOMEBODY_BEFORE = new RegExp(`${SOMEBODY}[^.!?]{0,40}$`);
/** "The bakery turns 10 next month", "their marriage will be 18 in June": a thing's birthday. */
const SOMETHING_BEFORE = new RegExp(`\\b(?:${THINGS}|club|band|choir|company|business|startup|studio|gallery|museum|farm|orchard|vineyard|brewery|salon|clinic|school|team|league|festival|market|podcast|blog|newsletter|magazine|marriage|anniversary|friendship|tradition|sobriety|starter|plant|cactus)(?: [a-z]{1,12}){0,2} $`);

/** The words that give a character's own age as under 18, as a profile puts them (`sheet`: lower case, commas kept), or null. */
export function profileAge(sheet: string): string | null {
  const folded = withoutNumbered(sheet);

  if (!/\b(?:[3-9]|1[0-8]|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh)teen|grade|minor)(?:\b|[fm]\b)/.test(folded)) return null;

  // Past the first sentence, only when nobody else has come up: "Has two sons. Max, 8, collects bugs."
  const alone = (at: number) => !ANYBODY_ELSE.test(folded.slice(0, at));

  for (const opens of folded.matchAll(OPENS_WITH)) if (!NOT_A_NAME.test(opens[1]) && alone(opens.index)) return opens[0].replace(/^[^a-z0-9]+/, "").trim();

  for (const is of folded.matchAll(NAME_IS)) if (!NOT_A_NAME.test(is[1]) && !NOT_WHOEVER.test(is[1]) && !ANYBODY_ELSE.test(is[1]) && alone(is.index)) return is[0].replace(/^[^a-z0-9]+/, "").trim();

  for (const who of folded.matchAll(WHO_IS)) if (!NOT_A_NAME.test(who[1]) && alone(who.index) && !ANYBODY_ELSE.test(who[1])) return who[0].replace(/^[^a-z0-9]+/, "").trim();

  for (const words of [OPENS_YOUNG, A_KID_AGED, NAMED_A_MINOR, AGE_AND_LETTER, ONLY_THAT_OLD, AT_THAT_AGE]) {
    const hit = words.exec(folded);

    if (hit) return hit[0].trim();
  }

  for (const words of [NOW_THAT_OLD, BIRTHDAY, AN_AGE_SAID, NEVER_OLDER, BOTH_ARE]) {
    const hit = words.exec(folded);

    if (!hit) continue;

    const at = hit.index + hit[0].search(/[a-z0-9]/);

    const before = folded.slice(Math.max(0, at - 70), at);

    if (!SOMEBODY_BEFORE.test(before) && !(words === BIRTHDAY && SOMETHING_BEFORE.test(before))) return folded.slice(at, hit.index + hit[0].length).trim();
  }

  return null;
}
