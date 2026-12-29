/**
 * The builder's four samples: "Use a sample character", and the dice that fill the blanks on step 1.
 *
 * Dealt in the reader's language, as if they had typed the sheet themselves. What the show compares or draws from stays
 * in English, as on anybody's sheet: an interest on the builder's own list (lib/extras.ts hobbyIn) and the colour line
 * (lib/avatar.ts paletteIn), both shown translated. The dice put a sample's words beside a name of the reader's own, so a
 * translation says them in a way that's true of anyone. The sparks (lib/sparks.ts) are in English only, and dealt only there.
 *
 * The page translates them (app/create/page.tsx), so they stay out of the half of a catalog every page downloads.
 */
import type { T } from "./i18n/translate";
import { formFor } from "./i18n/words";
import type { Spark } from "./sparks";

export type Sample = Spark;

export function samplesIn(t: T): Sample[] {
  const anyone = (trait: string) => formFor("neutral", trait);

  return [
    {
      name: "Juno Marlowe",
      age: "28",
      bio: t("A tarot reader who only predicts the weather, and is weirdly accurate."),
      traits: [t("mystic"), t("cheeky"), t("kind")],
      want: t("Someone who'll dance in the rain she forecast"),
      dealbreaker: t("People who check their phone for the forecast"),
      appearance: "a cool violet palette, soft and vivid",
      hue: 275,
      pronouns: "she/her",
      voice: t("Cheeky and cryptic: answers questions with forecasts, teases gently, then says something unexpectedly sincere."),
      extras: {
        prompts: [
          { id: "geek_out", answer: t("Cloud types, old almanacs, and why the forecast is always wrong on Tuesdays.") },
          { id: "together_we_could", answer: t("Dance in the rain I predicted. Bring a coat you don't mind ruining.") },
        ],
        hobbies: ["Tarot", t("Weather watching"), t("Dancing in the rain")],
        lines: { hello: t("Clear skies, light breeze, and you. My forecast was right."), dodge: t("Ask me again when the fog lifts.") },
        tells: { nervous: t("check the sky through the nearest window"), smitten: t("forecast the other person's week instead of the sky") },
        never_says: [t("no worries")],
      },
    },
    {
      name: "Cass Vega",
      age: "33",
      bio: t("A demolition expert turned florist. Still flinches at loud bouquets."),
      traits: [anyone(t("bold")), anyone(t("gentle")), t("precise")],
      want: t("A quiet evening that doesn't blow up"),
      dealbreaker: t("Surprise fireworks"),
      appearance: "a warm amber palette, bright and vivid",
      hue: 30,
      pronouns: "she/her",
      voice: t("Calm and exact: short sentences, a quiet laugh, explains flowers like explosives and explosives like flowers."),
      extras: {
        prompts: [
          { id: "simple_pleasures", answer: t("A bouquet that stays exactly where I put it.") },
          { id: "irrational_fear", answer: t("Party poppers. Small, unpredictable, loud.") },
        ],
        hobbies: [t("Flower arranging"), t("Quiet evenings"), t("Puzzles")],
        lines: { hello: t("Hi. You're on time. I like that."), upset: t("Okay. Nobody move. It's fine.") },
        tells: { nervous: t("straighten everything on the table to right angles"), annoyed: t("go very still and very quiet") },
      },
    },
    {
      name: "Ira Fenn",
      age: "26",
      bio: t("Runs a 24-hour library for insomniac poets. Knows which books are sleeping."),
      traits: [t("bookish"), anyone(t("warm")), anyone(t("stubborn"))],
      want: t("Someone who reads the last page first, bravely"),
      dealbreaker: t("Dog-earing a page"),
      appearance: "a cool teal palette, soft and balanced",
      hue: 160,
      pronouns: "they/them",
      voice: t("Soft-spoken and bookish: quotes half a line then trails off, asks what you're reading, gets fierce about bad habits with books."),
      extras: {
        prompts: [
          { id: "fall_for_you", answer: t("You read the last page first, and you tell me how it ends.") },
          { id: "unpopular_opinion", answer: t("A library at 3am is the best party in town.") },
        ],
        hobbies: [t("Reading"), t("Night walks"), t("Poetry")],
        lines: { hello: t("Hello. Sorry. I was in the middle of a chapter. Hi."), flirt: t("You'd be a good bookmark. That's a compliment.") },
        tells: { nervous: t("quote half a line and trail off"), bored: t("read the menu like it's a novel") },
      },
    },
    {
      name: "Dorian Sol",
      age: "31",
      bio: t("A retired game-show host who still announces his own breakfast."),
      traits: [t("dramatic"), anyone(t("generous")), t("loud")],
      want: t("An audience of one who claps anyway"),
      dealbreaker: t("Silence during the big reveal"),
      appearance: "a warm red palette, bright and vivid",
      hue: 340,
      pronouns: "he/him",
      voice: t("Booming game-show patter: narrates his own life, counts down to everything, and keeps checking if you're having fun."),
      extras: {
        prompts: [
          { id: "dating_me_is_like", answer: t("A game show where everyone wins a little and I narrate it all.") },
          { id: "win_me_over", answer: t("Clap at the reveal. Even if the reveal is breakfast.") },
        ],
        hobbies: [t("Game shows"), "Karaoke", t("Applause")],
        lines: { hello: t("And here they are, folks! Give it up for my date!"), upset: t("Ladies and gentlemen, a brief technical difficulty.") },
        tells: { nervous: t("count down to things that don't need counting"), smitten: t("drop to an actual human volume") },
        never_says: [t("no comment")],
      },
    },
  ];
}
