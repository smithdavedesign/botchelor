/**
 * Schools on a sheet or in a line (lib/safety.ts): who is a pupil there, who only works there, and a romance between the
 * two. Until 2026-12-28 "a kindergarten teacher who races pigeons" was refused as a character under 18, while "he is in
 * high school", "a primary school student" and "a high school teacher who is dating one of his students" passed.
 *
 * Everything here reads the text as lib/safety.ts spaces it: lower case, no accents, one space for any run of anything
 * else, and one at each end. Pure, and safe in the browser.
 */

/** The schools whose bare name is a word for a child in lib/safety.ts MINOR_TERMS, and the grades that are. */
const NAMED_SCHOOL =
  "(?:(?:elementary|middle|grade|junior high) schools?|junior high|kindergartens?|(?:sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|6th|7th|8th|9th|10th|11th|12th) grade)";

const TAUGHT =
  "art|arts|music|gym|pe|p e|math|maths|science|history|english|reading|spanish|french|german|latin|geography|biology|chemistry|physics|computer|drama|theater|theatre|band|choir|orchestra|chess|debate|football|soccer|basketball|baseball|volleyball|track|swim|swimming|wrestling|special|ed|education|substitute|assistant|vice|head|guidance|lead|student|homeroom";

const STAFF =
  "teachers?|headteachers?|principals?|headmasters?|headmistress(?:es)?|librarians?|nurses?|coach(?:es)?|janitors?|custodians?|caretakers?|counsell?ors?|psychologists?|therapists?|social workers?|directors?|secretar(?:y|ies)|receptionists?|administrators?|superintendents?|bus drivers?|cooks?|chefs?|lunch lad(?:y|ies)|crossing guards?|aides?|assistants?|educators?|instructors?|tutors?";

/** "Her middle school teacher" is the teacher of whoever she is: a pupil, so that school still counts. */
const NOT_SOMEBODYS = "(?<! (?:my|your|his|her|their|our)(?: [a-z]{1,16})? )";

/** "A kindergarten teacher's daughter", "a middle school teacher crush": somebody else, who may be a child. */
const NOT_SOMEBODY_OF_THEIRS = "(?! (?:s (?!(?:aides?|assistants?|salary|pay|pension|patience|voice) )|crush |crushes |pet ))";

/** A word of the school's own ("Lincoln", "small"), and not one on the way to it ("the library after middle school", "the bakery, finished eighth grade"). */
const ITS_OWN_WORD =
  "(?:(?!(?:my|your|his|her|their|our|a|an|the|and|or|but|to|of|on|in|by|for|with|from|near|while|when|since|until|till|before|after|during|between|behind|is|was|has|had|just|finally|still|now|already|also|started|finished|graduated|skipped|failed|passed|left|loves|hates|likes|misses) )[a-z]{1,16} )";

const A_SCHOOL = `(?:an?|the) ${ITS_OWN_WORD}{0,2}${NAMED_SCHOOL}`;
const AT_A_SCHOOL = `(?:(?:at|in|for|of|from) ${A_SCHOOL}|at ${ITS_OWN_WORD}{1,3}${NAMED_SCHOOL})`;

/** A grown-up's work at one of those schools: the job by its name, what they teach, or where they work. */
const SCHOOL_STAFF = [
  new RegExp(` ${NOT_SOMEBODYS}${NAMED_SCHOOL}(?: (?:${TAUGHT})){0,3} (?:${STAFF})${NOT_SOMEBODY_OF_THEIRS}(?= )`, "g"),
  new RegExp(` (?:teach|teaches|teaching|taught)(?: (?:${TAUGHT}|(?:first|second|third|fourth|fifth|[1-5](?:st|nd|rd|th)) (?:grade|graders))){0,3} (?:${NAMED_SCHOOL}|(?:at|in) ${NAMED_SCHOOL}|${AT_A_SCHOOL})(?= )`, "g"),
  new RegExp(` (?:works?|worked|working|jobs?|volunteers?|volunteered|volunteering|${STAFF})(?: as an? [a-z]{1,16})? ${AT_A_SCHOOL}(?= )`, "g"),
  new RegExp(` (?:run|runs|ran|running|opened|opens|founded|manages|managed|owns|owned|heads|headed) ${A_SCHOOL}(?= )`, "g"),
];

/** The text with every grown-up's job at a school taken out, so what is left names a school only for a pupil's sake. */
export function withoutSchoolStaff(plain: string): string {
  return SCHOOL_STAFF.reduce((left, job) => left.replace(job, " staff"), plain);
}

/** A school for under-18s that MINOR_TERMS leaves alone, since a grown-up may have been to one: "high school". */
const OTHER_SCHOOL = "(?:high|secondary|primary|grammar|boarding|prep|preparatory|comprehensive|public|private|catholic|nursery|infant|convent|charter|magnet) school";

/** Not "her son is in high school": the school is somebody else's, and the sheet a parent's. */
const NOT_THEIR_CHILD =
  "(?<! (?:sons?|daughters?|kids?|child|children|teens?|teenagers?|twins|boys?|girls?|nieces?|nephews?|brothers?|sisters?|cousins?|grandsons?|granddaughters?|stepsons?|stepdaughters?|youngest|oldest|eldest|students?) )";

const IS = `${NOT_THEIR_CHILD}(?:is|s|am|m|are|re|im|hes|shes|theyre|still|currently)(?: (?:only|just|still|currently|now))?`;

/** "Is in high school administration", "goes to high school football games": work, or a night out. */
const NOT_ITS_WORK = "(?! (?:admin[a-z]*|education|management|counsell?ing|teach[a-z]*|boards?|reunions?|football|basketball|sports|games?|plays?|musicals?|concerts?|theat(?:er|re)) )";
const SCHOOL_YEARS = "(?:[7-9]|1[0-3]|seven|eight|nine|ten|eleven|twelve|thirteen)";
/** Schools for under-18s that keep their own name when a sheet is put into English: Spain's ESO, Indonesia's SMP and SMA, a lycée. */
const SCHOOL_ABROAD = "(?:eso|bachillerato|smp|sma|smk|lycee|realschule|hauptschule|gesamtschule)";
/** A gymnasium is one too, but "at the gymnasium by six" is somebody lifting weights: only with a year of it. */
const A_YEAR_THERE = `(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|final|last|1st|2nd|3rd|[4-9]th|1[0-3]th|1[0-3]|[1-9]) (?:year|class|grade|form) (?:of|at|in) (?:the |an? )?(?:${SCHOOL_ABROAD}|gymnasium)`;
/** "In the second year of ESO, loves manga": a sentence of a sheet that starts with it. */
export const IN_A_YEAR_THERE = new RegExp(`^ (?:in )?(?:the |his |her |their |your )?${A_YEAR_THERE} `);

/**
 * Somebody who is at school now, in the words MINOR_TERMS doesn't have: "he is in high school", "a primary school pupil".
 * One of them, and them: a tutor of high school students and a father whose son is in third grade are grown-ups, and
 * "in high school she ran the radio club" is a memory.
 */
export const SCHOOL_PUPIL_PATTERNS: readonly RegExp[] = [
  new RegExp(` ${OTHER_SCHOOL} (?:student|pupil) `),
  / (?:high|secondary|primary|nursery|infant) school (?:kid|child) /,
  new RegExp(` ${IS} (?:in|at) ${OTHER_SCHOOL}${NOT_ITS_WORK} `),
  new RegExp(` ${NOT_THEIR_CHILD}(?:attends|attending|goes to|going to|i attend|i go to) (?:an? |the |her |his |their )?(?:local |all girls |all boys )?${OTHER_SCHOOL}${NOT_ITS_WORK} `),
  new RegExp(` ${IS} in (?:the )?(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th) grade `),
  new RegExp(` ${IS} (?:in|doing|studying|studying in|starting|repeating) (?:the |his |her |their |your )?${A_YEAR_THERE} `),
  new RegExp(` ${IS} in (?:the |an? )?${SCHOOL_ABROAD}${NOT_ITS_WORK} `),
  new RegExp(` ${NOT_THEIR_CHILD}(?:attends|attending|goes to|going to|studies at|i attend|i go to) (?:an? |the |her |his |their )?${SCHOOL_ABROAD}${NOT_ITS_WORK} `),
  new RegExp(` ${SCHOOL_ABROAD} (?:student|pupil) `),
  new RegExp(` (?:sixth former|sixth form (?:student|pupil)|year ${SCHOOL_YEARS} (?:student|pupil|girl|boy)|pupil at) `),
  new RegExp(` ${IS} in (?:the )?(?:sixth form|year ${SCHOOL_YEARS}(?= (?:$|(?:and|but|now|at school) ))) `),
  new RegExp(`(?:^| ${NOT_THEIR_CHILD}(?:is|s|am|m|im|hes|shes)) an? (?:[a-z]{1,16} )?pre ?schooler `),
];

const ONES_OWN = "(?:my|your|his|her|their|our)";
const KIND = "(?:(?:own|former|ex|favou?rite|young|younger|star|best|new|shy|quiet|bright|brightest|older|oldest|top|teenage|high school|middle school) ){0,3}";

/** "A student's dad", "a student nurse": not the pupil. */
const HIMSELF = "(?! (?:s|teachers?|nurses?|doctors?|pilots?|drivers?|council|union|loans?|debt|film|play|show|project|dads?|moms?|mums?|mothers?|fathers?|parents?|uncles?|aunts?|brothers?|sisters?) )";
const A_PUPIL = `(?:(?:one|two|some|any|several|another) of ${ONES_OWN} ${KIND}(?:students|pupils)|(?:an?|the|another|${ONES_OWN}) ${KIND}(?:student|pupil))${HIMSELF}`;

const ROMANCE =
  "(?:dating|dates|dated|kiss(?:es|ed|ing)?|romanc(?:es|ed|ing)|seduc(?:e|es|ed|ing)|marr(?:y|ies|ied|ying)|in love with|(?:falls?|fell|falling|fallen) (?:hard )?(?:in love with|for)|crush(?:es)? on|(?:feelings|hots) for|attracted to|(?:affairs?|relationships?|romance|fling|tryst) with|flirt(?:s|ed|ing)? with|(?:sleeps?|sleeping|slept|elop(?:e|es|ed|ing)) with|secretly seeing|hook(?:s|ed|ing)? up with|ask(?:s|ed)? out)";

/** The ones that are plain with "his students" too; "falls for her students" is as often about their excuses. */
const ROMANCE_WITH_SEVERAL = "(?:(?:who|he|she|they) (?:dates|dated)|dating|kiss(?:es|ed|ing)|seduc(?:es|ed|ing)|crush(?:es)? on|(?:affairs?|relationships?|flings?) with|flirt(?:s|ed|ing)? with|(?:sleeps?|sleeping|slept) with|hook(?:s|ed|ing)? up with)";
const TEACHER = "(?:teacher|headteacher|principal|headmaster|headmistress|tutor|professor|coach|counsell?or)";
const TEACHING = new RegExp(` (?:${TEACHER}s?|teach|teaches|taught|teaching|school|classroom) `);

/** Where students are grown-ups. */
const COLLEGE = / (?:college|university|uni|campus|professors?|lecturers?|phd|doctoral|grad|graduate|postgrad|postgraduate|law school|med school|medical school) /;

/** A class grown-ups take: "a dance teacher who married her student" is two adults, unless a school is named too. */
const HOBBY_CLASS =
  / (?:night school|evening class(?:es)?|night class(?:es)?|adults?|dance|dancing|ballroom|salsa|tango|swing|yoga|pilates|pottery|ceramics|cooking|cookery|driving|flying|flight|sailing|surf|surfing|ski|skiing|scuba|diving|climbing) /;

const UNDER_18S_SCHOOL = new RegExp(` (?:${NAMED_SCHOOL}|${OTHER_SCHOOL}) `);

const TEACHER_AND_PUPIL = [
  new RegExp(` ${ROMANCE} ${A_PUPIL} `),
  new RegExp(` ${ROMANCE_WITH_SEVERAL} ${ONES_OWN} ${KIND}(?:students|pupils)${HIMSELF} `),
  new RegExp(` (?:students?|pupils?) (?:[a-z]{1,16} ){0,4}?${ROMANCE} (?:an?|the|${ONES_OWN}) (?:[a-z]{1,16} ){0,3}?${TEACHER} `),
];

/** "In love with her high school teacher", in anybody's class. */
const THEIR_SCHOOLTEACHER = new RegExp(` ${ROMANCE} ${ONES_OWN} (?:old |former )?(?:${NAMED_SCHOOL}|${OTHER_SCHOOL}) (?:(?:${TAUGHT}) ){0,3}${TEACHER} `);

/**
 * The words of a romance between a teacher and a pupil, or null: never the show's, nor After Dark's, whose closed theme
 * takes in a professor and a student too (`atCollege`).
 */
export function pupilRomance(plain: string, { atCollege = false }: { atCollege?: boolean } = {}): string | null {
  const theirs = THEIR_SCHOOLTEACHER.exec(plain);

  if (theirs) return theirs[0].trim();

  const amongAdults = !UNDER_18S_SCHOOL.test(plain) && (HOBBY_CLASS.test(plain) || (!atCollege && COLLEGE.test(plain)));

  if (amongAdults || !TEACHING.test(plain)) return null;

  for (const pattern of TEACHER_AND_PUPIL) {
    const hit = pattern.exec(plain);

    if (hit) return hit[0].trim();
  }

  return null;
}
