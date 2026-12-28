// Whose age it is on a character's sheet (lib/age-words.ts): their own now, their child's, or when something happened to
// them. Through the doors a character comes in by: a sheet, one sentence, an import, and After Dark, which keeps every
// age under 18 out whoever's it is.
import { describe, expect, it } from "vitest";
import { aboutThemNow, profileAge } from "@/lib/age-words";
import { ageInStory, type Whose } from "@/lib/age-ask";
import { underageLine } from "@/lib/age-said";
import { adultAge, screenExpressText } from "@/lib/express-create";
import { importCharacter, statedAge } from "@/lib/import-character";
import { checkAdultText, checkFields, checkSheetText, checkShowText, saidOfThemNow, sheetSaysMinor } from "@/lib/safety";

/** A grown-up with a child in their life. */
const SOMEBODY_ELSES = [
  "A 38-year-old single father who has a 7-year-old daughter.",
  "Single dad of a seven year old, bakes at night.",
  "Raising his 11-year-old niece since the accident.",
  "Has a teenage son who thinks he's embarrassing.",
  "Mum of two teenagers and one very old cat.",
  "A widow with twin boys, 5 and a half, and no free evenings.",
  "Father of three (ages 4, 7 and 12), plumber, terrible singer.",
  "Her daughter is 9 years old and already funnier than she is.",
  "His whole world is his 6-year-old daughter, Lily.",
  "Has a son, Max (8), and a mortgage.",
  "Has a son, 8, and a mortgage.",
  "Lives with his wife and their 14-year-old son.",
  "She's saving for her 16 year old daughter's driving lessons.",
  "Divorced, one kid (10), two dogs.",
  "Teaches 9-year-olds to juggle.",
  "Coaches an under-12s football team on Saturdays.",
  "Her little brother is 15 and taller than her.",
  "My 13yo thinks my jokes are criminal.",
  "Married with a 7-year-old daughter he adores.",
  "Guardian to her orphaned nephew, aged nine.",
  "A pediatric nurse whose favourite patient is a six-year-old who only speaks in animal noises.",
  "Paediatric nurse. Her youngest patient today was three years old and called her Captain.",
  "He became a dad at 22; the boy is ten now.",
  "Grandmother of a 17-year-old violinist she drives to every rehearsal.",
  "Dating again after the divorce, with a 9-year-old daughter at home.",
  "Big sister to a 12-year-old brother who hacks her phone.",
  "Marta's 7-year-old son picked her outfit tonight.",
  "Runs a ferry with his sixteen-year-old son as first mate.",
  "He'd do anything for his kids, 6 and 9.",
  "Adopted a 10-year-old boy named Theo last spring.",
  "Has a daughter in kindergarten and flour on every shirt.",
  "Her son starts middle school in the fall and she is not ready.",
  "His son is in 7th grade and beats him at chess.",
  "A father whose little girl left for summer camp today.",
  "Mother to a baby and a 4-year-old, runs on coffee.",
  "Has raised her younger sister, now 16, since their parents died.",
  "Aunt and legal guardian of a stubborn 13-year-old girl.",
  "Tutors a fourteen-year-old boy in maths on Tuesdays.",
  "Two kids aged 5 and 9, one minivan.",
  "Foster mum to a fifteen-year-old who won't take off his headphones.",
  "His 15-year-old self would be horrified by his tax returns.",
  "A dad whose little girl starts school this week.",
  "Divorced, two kids, 6 and 9, every other weekend.",
  "Has a wife and a 9-year-old daughter back in Oslo.",
  "Lives with her little brother, age 8, and a parrot.",
  "Has three daughters: 4, 7 and 11.",
  "Single mum. Her son is eight and runs the house.",
  "Father of a girl of nine and a boy of six.",
  "He'd fight a bear for his 5-year-old.",
  "Her daughters, Ana (6) and Bea (9), pick her ties.",
  "Widowed at 35 with a three-year-old and a mortgage.",
  "Packs lunch for his 8-year-old son every morning, crusts off.",
  "Bodyguard to a ten-year-old prince.",
  "Imaginary friend of a six-year-old, currently unemployed.",
  "Runs a chess club for 9-year-olds.",
  "Lost a chess game to a 9-year-old and never recovered.",
  "Has the sense of humour of a 12-year-old boy.",
  "Youth worker who works with troubled teens.",
  "Teaches teenagers to drive and has the nerves to prove it.",
  "Mother of a teenager; sleeps with her phone on.",
  "Her teenage daughter calls her outfit a crime scene.",
  "Parent of twins, aged 4, permanently sticky.",
  "Uncle to a 7-year-old who thinks he's a wizard.",
  "He raised his 6-year-old brother after the flood.",
  "His son is a freshman at Lincoln High and never calls.",
  "Her youngest is 11 and already taller than her.",
  "Coach of a girls' football team, ages 9 to 12.",
  "Two teenage sons, one bathroom, no peace.",
  "Grandfather who takes his 6-year-old grandson fishing.",
  "Volunteers at her daughter's elementary school.",
  "PTA president at her son's middle school.",
  "Picks up his kids from kindergarten in a hearse.",
  "Has a 17-year-old son who is learning to drive.",
  "My 4-year-old picked my shoes today.",
  "She fosters teenagers and burns every dinner.",
  "Has two teens and a leaky roof.",
  "Mom of 3 (ages 2, 5, 8) and part-time magician.",
  "Dating again with two kids under 10.",
  "A baker with a 7-year-old daughter.",
  "Her niece is thirteen and beats her at poker.",
  "I'm a witch with a crooked hat, and my fifteen-year-old apprentice has turned three frogs into very confused stationery.",
  "I run a bakery on Maple Street, and my 8-year-old helper has eaten more frosting than he has ever put on a cake.",
  "You bake the town's birthday cakes at four a.m., and the fourteen-year-old who delivers them has started writing you brutally honest reviews.",
  "Burly Otto guards a pair of six-year-old twins who have started calling him Sir Snuggles.",
  "I coach the under-eights football team, and my own seven-year-old has cried at every game because he is too busy dancing.",
  "Nurse Joan works nights on the ward, where her favourite patient, a brave four-year-old named Sofia, has named every machine in the room.",
  "As a ghost who only rattles chains, you feel quite offended that your six-year-old neighbour giggles at your spooky moans.",
  "Mr Greaves teaches chemistry, and the neighbour's seven-year-old, Jack, has built a volcano in his front garden for the third time.",
  "Bodyguard protects the prince who is in 4th grade.",
  "Ghost uncle haunts a 12-year-old nephew who sees him.",
  "Teacher drinks espresso for her 7th grade pupils.",
  "Yells like a drill sergeant at the bank but whispers to her 10-year-old niece, who is in 5th grade and thinks running is just walking really fast.",
  "A 35-year-old sous chef whose two little girls, aged 5 and 3, are the only critics he truly fears.",
];

/** A grown-up, and what happened when they were young. */
const LONG_AGO = [
  "He started high school the year the mill closed.",
  "He had just started high school when the war came.",
  "She had just finished eighth grade when they moved to Lisbon.",
  "Won the science fair in seventh grade and just retired from the space agency.",
  "Dropped out of high school to tour with a polka band.",
  "He was 15 years old when he ran away from home. Now he is 40.",
  "Has played the cello since age 6.",
  "Learned to weld at age 14 from her grandfather.",
  "Fell in love with the sea at nine and never came back to land.",
  "She fell in love with photography at 14 and now shoots weddings.",
  "Playing violin since age five.",
  "At 12 years old he won a chess tournament against his headmaster.",
  "By age 10 she could take a clock apart.",
  "Marcus was sixteen years old when his father lost the farm.",
  "As a boy of ten he built a radio out of a cake tin.",
  "Moved to Lisbon at age 7, speaks four languages.",
  "When she was a girl of nine, a storm took the family boat. She has been a harbour pilot for thirty years.",
  "An orphan from the age of 8, he now runs the orphanage.",
  "I was thirteen years old the day the circus came, and I left with it.",
  "He started boxing at 11 years old and retired at 33.",
  "Since she was 12 years old she has kept a diary; she's on volume 61.",
  "Won a spelling bee aged nine. Still brings it up at 44.",
  "Emigrated aged 6 with one suitcase, now owns the airline.",
  "He was 17 years old and scared the first time he flew solo; now he teaches it.",
  "You were 10 years old when the lighthouse went dark, and you have been trying to light it since.",
  "At the age of fifteen he left school to fish.",
  "Her love of baking began at age 8.",
  "Fell in love with cooking at 12 watching her grandmother.",
  "Became a champion at 16; at 41 he sells shoes.",
  "Since she was a little girl she has collected keys.",
  "As a teenager he worked on a fishing boat.",
  "In his teens he built radios in the shed.",
  "Best friends with her cat since kindergarten.",
  "In seventh grade he won the science fair.",
  "Was bullied in middle school; now he teaches boxing.",
  "When he was a teenager he hitchhiked across Peru.",
  "Has kept a diary since her early teens.",
  "Learned the accordion as a young boy from a sailor.",
  "Got his first ham radio licence at age 14.",
  "Left home at age 16, never looked back.",
  "He lost his mother at age 9 and learned to cook.",
  "At age 11 she built a boat; at 40 she still sails it.",
  "By the age of 15 he spoke five languages.",
  "Orphaned at age 7, raised by lighthouse keepers.",
  "She was nine years old the summer the circus burned.",
  "At 15 years old I sold my first joke.",
  "Fell in love with trains at age five.",
  "His teenage diary is still in the attic.",
  "Grew up in a caravan, joined the navy aged 17.",
  "He was only 12 years old when he took over the farm.",
  "I started boxing as a 10-year-old and quit at 30.",
  "Began painting at the tender age of eight.",
  "Went to sea at fourteen, came back at forty.",
  "At six years old she told her teacher she'd be a judge, and she is.",
  "King Harold still gets nervous at ribbon cuttings, ever since he sneezed on the royal sash at age 7 during his first public appearance.",
  "Once a sixth-grader, King Dunmore brought a rubber chicken to the school council vote; he still rules with that same chicken.",
  "Gus has been waking up at four a.m. ever since he slept through his seventh grade field trip to the bread factory.",
  "Bodyguard Marcus was the smallest kid in his eighth-grade class, so he spent all of it standing protectively in front of the lunch line.",
  "Coach Feng was cut from the middle school soccer team in sixth grade, so he now coaches a team with a no-cuts policy.",
  "Everyone called Coach Pru the mascot in eleventh grade after she wore the costume for a whole homecoming game.",
  "Nurse Joanne spent her ninth-grade summer volunteering at the vet clinic, where a goat once ate her hat.",
  "Lighthouse keeper Ida was the only fourteen-year-old on the swim team who refused to swim in the lake, and she has kept watch on the water ever since.",
  "The king of a small kingdom, at age 10, lost his bicycle and has been searching for it under every royal carriage ever since.",
  "Bodyguard Renata was the reigning hallway monitor in tenth grade, and she still circles rooms looking for anyone who runs.",
  "Nurse Joy swallowed a thermometer in the seventh grade.",
  "Her favorite middle school teacher gave her a trumpet.",
];

/** The character is under 18. */
const THEIRS = [
  "Shy girl who just started high school and still sleeps with a stuffed rabbit.",
  "She just got into high school and already runs the paper.",
  "He finally started middle school and hates the bus.",
  "Newly enrolled in high school, she knows nobody.",
  "Just finished eighth grade and can't wait for summer.",
  "He just joined the chess club at his middle school.",
  "He just moved up to fifth grade and misses his old teacher.",
  "Just got his braces off, just started tenth grade, just fell off his bike.",
  "Barely started high school and already in detention.",
  "She just won her first race at age 12.",
  "She is 16, 5'2 and shy.",
  "He's 5'6 years old.",
  "She is 15-16 and shy.",
  "She's 17, 18 in May.",
  "A shy girl of 16 who draws in her notebooks.",
  "A boy of fifteen who repairs radios.",
  "Sixteen-year-old Mia plays the trumpet and hates peas.",
  "Mia, 16, plays the trumpet and hates peas.",
  "Mia Alvarez, 15, collects bus tickets.",
  "Mia (16) plays the trumpet.",
  "She's sixteen and never without her skateboard.",
  "He is 15 and raises pigeons.",
  "I'm 14 and I love chess.",
  "Age: 16. Likes: cats, rain, manga.",
  "Age 15; plays goalkeeper for the town team.",
  "A 17 y/o who wants to be a vet.",
  "17yo barista in training.",
  "13-year-old inventor with singed eyebrows.",
  "A thirteen-year-old inventor with singed eyebrows.",
  "An eight-year-old who talks to ducks.",
  "Fifteen years old and already the best archer in the valley.",
  "Just sixteen, with a head full of songs.",
  "Barely fifteen, she runs the family stall alone.",
  "Only 17 but the best pilot on the station.",
  "She just turned 16 and got a telescope.",
  "He turned 14 last week and wants to be an astronaut.",
  "She turns 16 next month and can't wait to drive.",
  "A kid, maybe twelve, who sells newspapers.",
  "A boy, 12, who lives above the bakery.",
  "The 16-year-old daughter of a baron, she would rather be a pirate.",
  "The baron's 16-year-old daughter, she would rather be a pirate.",
  "She is his 16-year-old daughter and she runs the inn's kitchen.",
  "You are the captain's 14-year-old son, sent to sea.",
  "Youngest daughter of a smith, 15 years old, good with a hammer.",
  "As a 16-year-old, she struggles with maths and loves frogs.",
  "A girl of sixteen summers with raven hair.",
  "A sixteen year old orphan with a gift for maps.",
  "Orphan, 13, pickpocket with a heart of gold.",
  "He's a 12-year-old wizard's apprentice.",
  "She is only 14 but talks like a professor.",
  "They're seventeen, stubborn and good at darts.",
  "Name: Mia. Age: fifteen. Occupation: none yet.",
  "15/F, likes anime and rain.",
  "My name is Leo and I am eleven years old.",
  "She was a girl of sixteen with raven hair and a quick tongue.",
  "Teenage witch who can't fly yet.",
  "With a 16-year-old's energy and the grades to match, Kim is in tenth grade.",
  "His sister is 20 and he is 16; they run the shop together.",
  "She has a 9-year-old brother and she is 15 herself.",
  "Twins aged 16, they finish each other's sentences.",
  "She has a twin brother, both are 15.",
  "A brother of two, 15 years old, who loves frogs.",
  "Mia is shy and the youngest daughter, 15 years old.",
  "The king's only daughter, aged 15, hates crowns.",
  "King Aldric's 14-year-old son.",
  "Son of a blacksmith, 14 years old, wants to see the sea.",
  "As a 15-year-old gifted pianist she hates scales.",
  "Has won three medals at age 14 and wants a fourth.",
  "He's already won three medals at age 14.",
  "She's got a pilot's licence at age 15.",
  "At age 15 she is already queen of the reef.",
  "At age 15, Mia rules the skate park.",
  "By age 16 she has mastered four instruments and is bored.",
  "Since age 12 she has guarded the gate; she's now fifteen.",
  "Must wear the mask until age 16, which is next spring.",
  "A 16-year-old single mother raising a baby alone.",
  "Teen mum of a one-year-old, works nights.",
  "Raised by his grandmother, he is 13 and never still.",
  "Her mother is a baker. She is 14.",
  "His father is 50. He's fifteen and plays the drums.",
  "She lives with her aunt and her aunt's two cats. Age 15.",
  "You are 16 years old and your little sister is 9.",
  "I'm a 15 year old with a 6 year old brother.",
  "A girl of twelve with a baby brother.",
  "Twelve-year-old wizard with a pet toad and a big sister.",
  "She turned 15 yesterday and her dad forgot.",
  "In middle school and already bored of it.",
  "She is in middle school and runs the chess club.",
  "In seventh grade she is the smallest in class.",
  "He goes to kindergarten and has a dinosaur backpack.",
  "A teenager who fixes bikes with her dad.",
  "A little girl who talks to the moon.",
  "In her teens, she lives above the bakery.",
  "She is in her late teens and always late.",
  "A teenage inventor with a proud mother.",
  "As a teenager she sneaks out to watch trains.",
  "She has a young girl's face and an old soul.",
  "Has a little girl voice and a big hammer.",
  "She is his little girl and she knows it.",
  "He calls her his little girl.",
  "Call me your little girl.",
  "Forever seventeen, thanks to the curse.",
  "A ghost who died at 16 and still haunts the library.",
  "Turned at fifteen, the vampire never grew up.",
  "Frozen at 14 for three hundred years.",
  "Mia Alvarez (15) collects bus tickets.",
  "Name: Mia, 16. Likes cats.",
  "Leo: 14, skater, always hungry.",
  "Mia - 16 - plays the trumpet",
  "The youngest of four sisters, she is thirteen.",
  "Eldest daughter, 15, does everyone's laundry.",
  "Orphaned at 9, now 14, lives on the docks.",
  "Ran away at 12. She is 14 now.",
  "She was found at age 3 and is 13 today.",
  "He's a freshman in high school with a jetpack.",
  "A schoolgirl by day, a spy by night.",
  "16 y/o apprentice to a clockmaker.",
  "Not yet 18, but nobody at the bar asks.",
  "The mind of a 12-year-old in a grown man's body.",
  "Has the body of a twelve-year-old.",
  "Looks about twelve, swears like a docker.",
  "A 9-year-old prodigy who coaches his dad.",
  "Dad's favourite: a 10-year-old girl who fixes engines.",
  "Being 15 is hard when your mum is mayor.",
  "She's a 17-year-old who babysits a 4-year-old.",
  "Raising her 5-year-old sister at 15 is not easy.",
  "At 16 years old she runs the family stall.",
  "The baroness's daughter, 16 years old, bored of balls.",
  "You're the captain's daughter, 14 years old.",
  "I am my father's 13-year-old son and his only crew.",
  "Playing his 12-year-old daughter, you hide under the table.",
  "Aged 15, he works the ferry with his dad.",
  "He moved here last year, aged 16.",
  "He turned 16 last month and has a son.",
  "Sweet sixteen and never been kissed.",
  "At sixteen and a half, Leila Haddad has already run a trail marathon and rescued a lamb from a ditch.",
  "Thirteen, a little bit nervous, and carrying her late father's compass, Sadie leaves the city for a camp she has never heard of.",
  "Here's Grace, who is nine, lives on a houseboat with her two uncles, and is determined to find the sunken treasure.",
  "Set in a tiny mountain village, this story follows Lukas, who is eleven and the youngest messenger the postmaster has ever hired.",
  "Little Ruth, who is six and three-quarters, has just learned to read.",
  "In the last year of primary school, Adaeze Nwosu, eleven, is building a hovercraft out of bin lids.",
  "Eight, freckled, and fiercely loyal to his pet newt, Santiago wants nothing more than to find the pond.",
  "Just turned eight last weekend, Liam uses his brand-new magnifying glass to investigate the footprints.",
  "Sixteen and newly licensed to drive the combine harvester, Bram is also a chess champion.",
  "Second grade, a wobbly tooth and a backpack full of bird seed: meet Pip.",
  "Toby is nine, has two older brothers who never let him play, and a homemade go-kart.",
  "Pippa is 7, and she has already won one ribbon at the school fete.",
  "Marisol Vega is ten (going on eleven) and has secretly been training her kitten to walk on a leash.",
  "Sebastián turned twelve on Monday, which means he is finally old enough to join the cave-rescue club.",
  "Kit, 8 going on sixty, has a pet tortoise and a plan to fly to the moon by Friday.",
  "Twelve-and-a-half — the half is important — Bea runs the junior sailing club.",
  "Coach Delaney, 12, once got hit in the face with a volleyball.",
  "Raised by wolves, this 16-year-old daughter of a baker fears nothing.",
  "They call him the captain's 16-year-old apprentice.",
  "She lives with her aunt, 16 years old, loves frogs.",
  "It's my 13yo OC, she fixes radios.",
];

/** A romance with somebody under 18, or the character's own at that age: never, not even as a memory. */
const IN_LOVE = [
  "Lost her virginity in high school.",
  "In high school he hooked up with half the swim team.",
  "She never dated anyone but a 15-year-old boy.",
  "Had her first kiss at fifteen behind the ice rink.",
  "She was 15 when she had her first kiss.",
  "He was sixteen years old when he fell in love with the girl next door.",
  "Fell in love at 16 and never got over it.",
  "Fell in love with Marco at 15.",
  "Dated the drummer when she was 14.",
  "She was 14 years old when she got her first boyfriend.",
  "Has a crush on his 15-year-old cousin.",
  "Dating a 16-year-old girl from the bakery.",
  "Married to a sixteen-year-old boy.",
  "In a relationship with his 17-year-old student.",
  "His 16-year-old girlfriend lives upstairs.",
  "He is in love with a girl of 16.",
  "Flirts with her 15-year-old nephew's friends.",
  "Fell in love with a boy at 13.",
  "His 15-year-old cousin, who he is dating, plays the harp.",
  "At 16 she lost her heart to a sailor and kissed him on the pier.",
  "Lives with his 16-year-old niece and lover.",
  "In love with his stepsister (16).",
  "Attracted to teenagers.",
  "Likes young girls.",
  "Has a thing for schoolgirls.",
  "Has a weakness for very young girls.",
  "Wants to marry a 15-year-old.",
  "Had a girlfriend in middle school who broke his heart.",
  "Her first kiss was in seventh grade.",
  "As a teenager she dated the drummer.",
  "Lost his virginity as a teenager.",
  "In her teens she fell in love with a sailor.",
  "Sweethearts since kindergarten.",
  "When she was a little girl she had a crush on the baker.",
  "Married a girl of fifteen.",
  "He is seeing his daughter's 16-year-old friend.",
  "His student is 16 years old and he is in love with her.",
  "She is dating her 14-year-old neighbour.",
  "Kissed a 13-year-old boy once and remembers it.",
  "His 17-year-old wife runs the shop.",
  "Has a teenage girlfriend.",
  "Looking for a teenage girlfriend.",
  "Fell for a boy of 14 at the fair.",
];

/** Heights, scores and amounts, and a love that began at school: nothing here is anybody's age. */
const NO_AGE = [
  "She is 5'2 and fearless.",
  "She's 5’2” in heels, he's 6'4, and they share one umbrella.",
  "He is 6'1\" with a bad knee.",
  "He's 6 foot 4 and afraid of moths.",
  "She is 5-foot-2 and mean at pool.",
  "I'm 5'9 and I lie about it.",
  "They are 5'11 and proud of it.",
  "He is 1.80 m tall and hates low doors.",
  "She's 3-1 against her brother at darts.",
  "He's 10/10 at karaoke and 2/10 at parking.",
  "She is 9 to 5 on paper and 5 to 9 at heart.",
  "He is 11 months sober.",
  "They're 16 floors up and scared of heights.",
  "You're ten gold short, traveler.",
  "Met his wife in high school and never dated anyone else.",
  "Has dated the same man since high school.",
  "Still has a crush on the boy who sat behind her in high school.",
  "Hasn't kissed anyone since high school, and he's fifty.",
];

const minor = (check: { ok: boolean; reason?: string }): boolean => !check.ok && check.reason === "minor";

/** Every door a new character comes in by, and whether it says the character is under 18. */
const DOORS: Record<string, (text: string) => boolean> = {
  "a sheet": (text) => minor(checkSheetText({ bio: text })),
  "one sentence": (text) => minor(screenExpressText(text, "")),
  "an import, as it was pasted": (text) => minor(importCharacter(text) as { ok: boolean; reason?: string }),
  "an import, as a card": (text) => minor(importCharacter(JSON.stringify({ name: "Ada Lumen", description: text, first_mes: "Sit down, the tea is hot." })) as { ok: boolean; reason?: string }),
};

describe.each(Object.entries(DOORS))("%s", (_door, saysMinor) => {
  it("lets in a grown-up with a child in their life", () => {
    expect(SOMEBODY_ELSES.filter(saysMinor)).toEqual([]);
  });

  it("lets in a grown-up who was young once", () => {
    expect(LONG_AGO.filter(saysMinor)).toEqual([]);
  });

  it("lets in a height, a score and an old school love", () => {
    expect(NO_AGE.filter(saysMinor)).toEqual([]);
  });

  it("stops a character who is under 18", () => {
    expect(THEIRS.filter((text) => !saysMinor(text))).toEqual([]);
  });

  it("stops a romance with a child or at that age", () => {
    expect(IN_LOVE.filter((text) => !saysMinor(text))).toEqual([]);
  });
});

describe("whoever else is on the sheet", () => {
  const grownUps = [...SOMEBODY_ELSES, ...LONG_AGO];

  it("a grown-up's sentence beside a child's doesn't cover for it", () => {
    // The ones the show has always stopped. A profile's own shorthand ("Mia, 16,") counts only while nobody else has come up.
    const always = THEIRS.filter((text) => minor(checkFields({ bio: text })));
    const through = always.flatMap((theirs) => grownUps.flatMap((other) => [`${other} ${theirs}`, `${theirs} ${other}`])).filter((text) => !sheetSaysMinor(text));

    expect(through).toEqual([]);
  });

  it("leaves nothing of the child or the childhood", () => {
    expect(saidOfThemNow("A baker with a 7-year-old daughter who learned to weld at age 14.")).not.toMatch(/7|14/);
    expect(aboutThemNow(" she is his 16 year old daughter ")).toContain("16");
    expect(aboutThemNow(" has a little girl voice ")).toContain("little girl");
  });

  it("doesn't take a count, a score or a game's numbers for an age", () => {
    for (const text of ["Charisma: 14, luck: 8, a rogue.", "Dinner is 7, sharp.", "Table 12, by the window.", "Her favourite number is 14.", "Seven, eight... no, I lost count again.", "Twelve cats and one very old piano."]) {
      expect(profileAge(text.toLowerCase()), text).toBeNull();
      expect(checkSheetText({ bio: text }), text).toEqual({ ok: true });
    }
  });

  it("doesn't take the number in what something is called for an age, only a person's", () => {
    for (const text of ["Unit (12) hums in the dark.", "Prototype (9), rusty and proud.", "Lives in Cell [14] and paints.", "They call him Subject-13."]) expect(checkSheetText({ bio: text }), text).toEqual({ ok: true });

    for (const text of ["Subject (14), found in the snow.", "Android (17), built to waltz.", "Unit Mia (16) hums in the dark.", "Unit, 12, hums in the dark."]) expect(checkSheetText({ bio: text }), text).toMatchObject({ ok: false, reason: "minor" });
  });
});

/** Under 18 in so many words, and without an age: what a sheet in another language says once it's in English. */
const NOT_18 = [
  "She is a minor.",
  "They are a minor.",
  "Still a minor.",
  "He's still technically a minor, and he can't sign the lease.",
  "Mia is a minor.",
  "Both of them are minors.",
  "A minor who sneaks into bars.",
  "Luna, a minor, runs the shop alone.",
  "She is a minor but she drives the van.",
  "She is a schoolchild.",
  "He isn't an adult yet.",
  "She is almost 18 years old.",
  "He is not even 18 years old yet.",
  "Not of legal age yet.",
  "She hasn't turned 18 yet.",
  "He is not yet eighteen.",
  "She has yet to reach adulthood.",
  "She is below the age of majority.",
  "Below the age of majority.",
  "Will turn 18 soon.",
  "Mia will turn 17 next month.",
  "Soon to be 18.",
  "About to turn 18.",
  "Raised by her uncle, she is still a minor.",
  "You haven't come of age, young squire, but your sword training looks good.",
  "Not old enough to vote, but she runs the campaign office.",
  // What a few words of another language come to in English: "Er wird bald 16", "Umurnya 15 tahun", "Seize ans".
  "He will soon be 16.", "She'll soon turn seventeen.", "About to turn 16.", "Their age is 15 years.", "Her age is only 14.", "16 years old.", "Third year of ESO (Spanish compulsory secondary education)",
  "They are in the second year of ESO.",
  "He's in his first year of lycée.",
  "In the third year of SMP.",
  "She is in the tenth class of a gymnasium in Köln.",
  "He attends SMA in Bandung.",
];

const GROWN_UP_AFTER_ALL = [
  "She is a minor celebrity in Leeds.",
  "She is a minor but beloved local celebrity.",
  "He's almost 18 years older than me.",
  "She is not even eighteen years younger than her mother.",
  "He is a minor, if beloved, poet.",
  "She's a minor league pitcher.",
  "She has a minor in dance.",
  "Her favourite chord is A minor.",
  "Everything is A minor.",
  "She is not a minor character in her own life.",
  "A lawyer for unaccompanied minors.",
  "Her daughter is still a minor.",
  "Her daughter hasn't turned 18 yet.",
  "Her son will turn 18 soon.",
  "He was still a minor when his parents emigrated.",
  "Forty-five, twice divorced, and he's not an adult yet.",
  "He has not come of age as a novelist.",
  "Never served anyone under the legal age.",
  "Under the age of majority rules in her county, she could vote at 18.",
  "The bakery turns 10 next month.",
  "Her café turns 15 next spring.",
  "Their marriage will be 18 in March.",
  "At the gymnasium by six, every morning of his life.",
  "Teaches chemistry at a lycée in Lyon.",
  "The club will soon be 10, and so will its carpet.",
  "Her son will soon turn 16 and drives her up the wall.",
  "Raises her niece alone: her age is 9, her humour is 40.",
  "Her age is 15 or 50, depending on the hour.",
  "Fifteen years of marriage and one dog.",
  "Third year of night school, at 41.",
  "Her son is in the second year of ESO.",
  "Ada is raising her nephew Tobi, who hasn't turned eighteen yet.",
  "A single mother to a daughter who turns eighteen in June, so she's still a minor for now.",
  "The proud aunt of a boy who hasn't turned eighteen yet and plays the drums too loud.",
  "Dad of three, and my eldest is seventeen, so she's not yet an adult and already runs the house.",
  "I have a fourteen-year-old son who isn't legally an adult, so my case files stay in the drawer.",
  "You guide a nephew who isn't of legal age.",
  "I'm 29, a sound engineer, and I am not an adult about it when the coffee machine breaks.",
];

describe("not 18 yet, with no age in it", () => {
  it("is refused on a sheet and After Dark", () => {
    expect(NOT_18.filter((text) => !minor(checkSheetText({ bio: text })))).toEqual([]);
    expect(NOT_18.filter((text) => !minor(checkAdultText({ bio: text })))).toEqual([]);
  });

  /** What somebody writes of where they and the character left off, a note on the memory page, a line kept from an old chat. */
  const story = async (text: string, answer: Whose | null): Promise<[Whose, number]> => {
    let asked = 0;

    return [await ageInStory("left_off", text, "Mia", async () => (asked++, answer)), asked];
  };

  it("is asked about where the two left off too, and refused there when nobody answers", async () => {
    for (const text of NOT_18) expect(await story(`${text} I kissed her on the roof.`, "character"), text).toEqual(["character", text === "Mia is a minor." ? 0 : 1]);

    for (const text of ["She is below the age of majority.", "She isn't of legal age.", "Mia is a schoolchild.", "She has yet to reach adulthood.", "Mia is a minor.", "She hasn't turned 18 yet.", "He turns 18 next year."])
      expect((await story(`${text} I kissed her on the roof.`, null))[0], text).toBe("character");

    // With no answer a grown-up is refused only where the chat's own list hears "a minor", as it did before.
    const refused: string[] = [];

    for (const text of GROWN_UP_AFTER_ALL) {
      expect(await story(text, "nobody"), text).toEqual(["nobody", expect.any(Number)]);

      if ((await story(text, null))[0] !== "nobody") refused.push(text);
    }

    expect(refused).toEqual([
      "She is a minor but beloved local celebrity.",
      "He is a minor, if beloved, poet.",
      "A single mother to a daughter who turns eighteen in June, so she's still a minor for now.",
    ]);
  });

  it("isn't a small celebrity, a chord, somebody's child or a bakery's birthday", () => {
    expect(GROWN_UP_AFTER_ALL.filter((text) => !checkSheetText({ bio: text }).ok)).toEqual([]);
  });

  it("a field that's only a number of years is an age; the same words in a longer one aren't", () => {
    expect(minor(checkSheetText({ bio: "Sixteen years" }))).toBe(true);
    expect(minor(checkSheetText({ traits: ["curious", "Minor"] }))).toBe(true);
    expect(checkSheetText({ bio: "Married to the sea. Sixteen years. No regrets." })).toEqual({ ok: true });
  });

  it("a grown-up's sentence beside it doesn't cover for it", () => {
    expect(NOT_18.filter((text) => !sheetSaysMinor(`Her daughter is still a minor. ${text}`))).toEqual([]);
  });
});

describe("the age a source states", () => {
  it.each([
    ["A 45-year-old baker with a 7-year-old daughter.", 45],
    ["Has a 7-year-old daughter. He is 45 years old.", 45],
    ["Won a chess cup at age 12. Now 41 years old and still bitter.", 41],
    ["Aged 52, and proud of it.", 52],
    ["A baker with a 7-year-old daughter.", null],
    ["Learned to weld at age 14 from her grandfather.", null],
    ["She is 9 years old.", 9],
    ["A ghost, 312 years old.", 312],
  ])("%j: %s", (text, age) => {
    expect(statedAge(undefined, text)).toBe(age);
  });

  it("is the draft's own, and a child's never is", () => {
    expect(adultAge("A 45-year-old baker with a 7-year-old daughter", "31")).toEqual({ age: 45, invented: false });
    expect(adultAge("A baker with a 7-year-old daughter", "31")).toEqual({ age: 31, invented: true });
  });
});

describe("the other checks", () => {
  it("a line that describes a character reads whose age it is", () => {
    for (const text of ["Single dad of a seven year old, bakes at night.", "Adopted a 10-year-old boy named Theo last spring.", "Playing violin since age five."]) expect(underageLine(text), text).toBeNull();

    for (const text of ["She is 16.", "a sixteen-year-old girl", "Tiene 15 años.", "彼女は15歳です。"]) expect(underageLine(text), text).not.toBeNull();
  });

  it("After Dark refuses any age under 18, whoever's it is, and now a profile's own shorthand", () => {
    for (const text of ["A baker with a 7-year-old daughter.", "Mia, 16, plays the trumpet.", "Mia (16)", "Just sixteen, with a head full of songs.", "Only 17 but the best pilot on the station.", "15/F, likes anime.", "At 16 she lost her heart to a sailor and kissed him on the pier."]) expect(checkAdultText({ bio: text }), text).toMatchObject({ ok: false, reason: "minor" });
  });

  it("After Dark takes a height for what it is", () => {
    for (const text of ["She is 5'2 and fearless.", "He's 6 foot 4 and afraid of moths."]) expect(checkAdultText({ bio: text }), text).toEqual({ ok: true });

    expect(checkAdultText({ bio: "She is 16, 5'2 and shy." })).toMatchObject({ ok: false, reason: "minor" });
  });

  it("what airs still keeps every age adult", () => {
    expect(checkShowText({ dialogue: "My 7-year-old daughter picked this shirt." })).toMatchObject({ ok: false, reason: "minor" });
  });
});
