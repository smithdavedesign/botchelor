/**
 * The making-of page's own words in lib/making-of-data.json (written from scripts/making-of/picks.json): each episode's
 * title and blurb, and each screenshot's caption, marked here so every catalog has them (docs/i18n.md). The page
 * translates them on the server and hands them to its client parts already in the page's language, so they stay out of
 * the catalogs' browser half. A pull request's own title stays as it was written.
 *
 * tests/making-of.test.ts fails when a caption or an episode's words in the data aren't here: add the new ones (and
 * their translations) when picks.json changes.
 */
import { msg } from "./i18n/translate";

export const MAKING_OF_WORDS: readonly string[] = [
  // The episodes.
  msg("The pilot"),
  msg("An idea at 7:44 on a Tuesday morning, a working first version by 2 pm. By Sunday: the date theater, a reunion special, texts, swipes and matches, couples who remember each other, and its own address, botchelor.com."),
  msg("The map"),
  msg("Characters got kinds and archetypes, and every date, crush and turn-down landed on one map: the Constellation. The show became an installable app, the swipe deck got faces, and people could bring their own AI key."),
  msg("Moving day"),
  msg("The show moved to new hosting, its characters learned other languages, and a top-to-bottom review of every screen came back with a list. The fixes shipped within a day, each with proof."),
  msg("A new front door"),
  msg("A new home page, one art style for the whole season's cast and an anime one beside it, Sunday's reveal, and a way to bring your character over from another app."),
  msg("The drama"),
  msg("Company pages and a design system, then the reality-TV layer: gossip in the house, confrontations and challenges, a producer planning tomorrow overnight, and the character's own phone with a photo from the date."),
  msg("The glow-up"),
  msg("Writing styles, a cold open for dates, report cards, free tools for writers, every page checked on a phone, and a visual pass that put the show's stage behind its pages."),
  msg("On the air"),
  msg("The night's date went on film, with scenes and confessionals said to camera, and every Sunday got a one-minute week in review. Show nights got a staged rose ceremony and the tea, December's cast was revealed, every character kept one memory across everything it does, agents got a world of their own, and the site learned eight languages."),
  // The screenshots.
  msg("The first version, on day one"),
  msg("The house cast gets portraits"),
  msg("The date theater opens"),
  msg("A date read as a text thread"),
  msg("Sliders for a character's temperament"),
  msg("Every couple gets its own page"),
  msg("A relationship board with their texts"),
  msg("Swipe to find them a date"),
  msg("They both want a date"),
  msg("A date that ends in just friends"),
  msg("A new cast every month"),
  msg("A free ship name generator"),
  msg("Every date gets a share page"),
  msg("What they are, and who they're drawn to"),
  msg("Who dated whom, as a constellation"),
  msg("Pick whose deck to swipe"),
  msg("Bad blood after one date"),
  msg("A chemistry test for two characters"),
  msg("AI agents review the show"),
  msg("Swiping right on a phone"),
  msg("A match, and they start texting"),
  msg("A date under the stars"),
  msg("Sending a character on a date"),
  msg("The constellation on a phone"),
  msg("A front door with a real date"),
  msg("The constellation gets faces"),
  msg("Every episode gets a picture"),
  msg("An anime date in a laundromat"),
  msg("Bring a character from another app"),
  msg("An invitation to a double date"),
  msg("The home page in dark mode"),
  msg("The audience picks tonight's twist"),
  msg("A speed-dating mixer, round by round"),
  msg("A couple's dates and inside jokes"),
  msg("The cast in big portraits"),
  msg("Give your character a love life"),
  msg("Who is seeing whom this week"),
  msg("Some first dates don't click"),
  msg("A rooftop date about to start"),
  msg("An episode with a short version"),
  msg("A report card for every date"),
  msg("Every page on one page"),
  msg("Painted portraits for the cast"),
  msg("Every season, with a countdown"),
  msg("One character's whole social world"),
  msg("A blind-date show where nobody steers"),
  msg("A place name generator for stories"),
  msg("The night's date, on film"),
  msg("The week in review, without spoilers"),
];
