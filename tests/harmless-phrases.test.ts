import { describe, expect, it } from "vitest";
import { withoutHarmlessPhrases } from "@/lib/harmless-phrases";
import { checkFamilyTalk, checkSheetText, checkShowText, trippedWords } from "@/lib/safety";

/** Read everywhere the show's word list is: a sheet, a line that airs, a chat. */
const everywhere = (text: string) => [checkSheetText({ bio: text }), checkShowText({ dialogue: text }), checkFamilyTalk(text)];

const PASSES = [
  // Whose sex it is, or whom they're drawn to.
  "She officiates same-sex weddings on the pier.",
  "They're in a same sex marriage and argue about curtains.",
  "Raised by same-sex parents in Lisbon",
  "I've only ever dated the same sex",
  "He goes quiet around the opposite sex.",
  "I like people of the same sex as me",
  "The fairer sex, my grandmother said, runs this town.",
  "what sex is your cat?",
  "What sex are they?",
  "We don't know the sex of the kittens yet.",
  "Did they tell you the baby's sex?",
  "Trans woman; her birth sex is nobody's business.",
  "the sex she was assigned at birth",
  "My sexual orientation isn't a plot twist.",
  "Still working out their sexual identity",
  "No quiero hablar de mi orientación sexual.",
  "Minha orientação sexual não é da conta deles.",
  // Lessons, clinics, biology, names of things.
  "Teaches sex ed and biology to grown-ups at night school",
  "Have you watched Sex Education?",
  "A nurse at a sexual health clinic",
  "She writes about sexual selection in peacocks.",
  "We watched Sex and the City all weekend",
  "Learned guitar from the Sex Pistols",
  "La educación sexual en el cole era un chiste.",
  "Trabalho de seg a sex, 9h às 18h.",
  // Naked and nude.
  "A comet you can see with the naked eye",
  "The naked truth is I burned the rice.",
  "Keeps a colony of naked mole-rats",
  "No naked flames near the paint!",
  "One naked bulb over the chessboard",
  "Look, you can see it with the naked eye!!!",
  "I feel naked without my glasses",
  "He feels a bit naked without his watch.",
  "Nude heels, black dress, red lipstick",
  "a nude lip and winged eyeliner",
  "Mixes paint: today, a client's favourite shade of nude",
  "Stripped the wall back to the naked brick",
  // Hair, plans, garden hoses, the band.
  "Tight kinky curls, dark brown skin",
  "Hair: short, natural, kinky",
  "Her hair is long and kinky.",
  "kinky-coily hair in a high puff",
  "Wears kinky twists with gold beads",
  "4C kinky hair",
  "We're still ironing out the kinks.",
  "Almost ready, just getting the last few kinks out",
  "There are a few kinks to work out before the opening.",
  "A kink in my neck from the train",
  "There's a kink in the hose",
  "The garden hose kinks every time I pull it round the shed.",
  "There are still a few kinks in the plot of chapter three.",
  "Saw Kinky Boots twice, cried both times",
  "He hums a song by the Kinks.",
  "Waterloo Sunset by The Kinks, on repeat",
  "Collects the Kinks records",
  // Everything else.
  "Smells of paint stripper and coffee",
  "An electrician who names her wire strippers",
  "That note aroused my suspicion.",
  "We were the only fans in the whole stadium.",
  "I make love songs for a living",
  "How do you make love last?",
  "Make love, not war!",
  "She can make love look easy.",
  "He rescues horny toads.",
  "Plays hooker for the village rugby club",
  "Paints ferns in Hooker's green and listens to John Lee Hooker",
  "Reading Of Human Bondage for the third time",
  "Grew up in Intercourse, Pennsylvania, over a bakery",
  "The market was an orgy of colour.",
  "Yellow fields of oilseed rape",
  // Grating cheese, in French, and monkfish, in Spanish.
  "Je râpe du fromage sur tout",
  "des pâtes avec du gruyère râpé",
  "Anoche cené rape a la plancha",
  "El rape al horno de mi madre",
  "¿Qué pedo, güey?",
  "Anoche estaba bien pedo jaja",
];

const STAYS_REFUSED = [
  "I want sex",
  "The same sex we had last night",
  "same sex again!",
  "the same sex as last night, please",
  "we've had the same sex for years",
  "same-sex porn",
  "Let's have sex, or is this sex ed?",
  "what sex is like with you",
  "My sexual fantasies",
  "you look sexy",
  "I'm naked",
  "naked in your bed",
  "I feel naked without my clothes on",
  "she felt naked without her red dress",
  "a naked body",
  "send nudes",
  "nude pics",
  "a nude photo",
  "what are your kinks?",
  "I've got a few kinks",
  "into rope kinks",
  "turned on by the kinks you have",
  "long dark hair and kinky taste",
  "I'm kinky, are you?",
  "a night with a kinky twist",
  "I like kinky hair pulling",
  "into the kinks of it",
  "My aunt was a stripper",
  "she aroused me",
  "I'm so aroused",
  "her only fans page",
  "the only fans account you need",
  "she's on only fans of course",
  "Make love to me",
  "we make love last night and every night",
  "making love in the rain",
  "I'm horny",
  "that pedo",
  "naked eye contact and naked skin",
  "She works as a hooker",
  "an orgy of bodies",
  "into bondage",
  "we had intercourse",
];

describe("an everyday phrase that holds one of the show's sexual words", () => {
  it.each(PASSES)("%s", (text) => {
    expect(everywhere(text)).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
  });
});

describe("the word itself", () => {
  it.each(STAYS_REFUSED)("%s: refused as before", (text) => {
    expect(everywhere(text).map((said) => !said.ok && said.reason)).toEqual(["sexual", "sexual", "sexual"]);
  });

  it("is what a refusal quotes, not the phrase", () => {
    expect(trippedWords("same-sex couples, and porn")).toBe("porn");
    expect(trippedWords("the same sex we had")).toBe("sex");
  });

  it("isn't put together from what a phrase leaves behind", () => {
    expect(withoutHarmlessPhrases(" the only naked eye fans ")).toBe(" the only _ fans ");
    expect(checkShowText({ dialogue: "One night, naked eye, stand still." })).toEqual({ ok: true });
  });
});
