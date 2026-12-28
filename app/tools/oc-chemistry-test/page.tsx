import type { Metadata } from "next";
import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import { CHEMISTRY_EXAMPLE, CHEMISTRY_TEST_PATH, chemistryResultHref, SCORE_BANDS } from "@/lib/chemistry-test";
import ChemistryForm from "./ChemistryForm";
import NamesForm from "./NamesForm";
import MoreTools from "../MoreTools";
import JsonLd from "@/app/JsonLd";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { msg, type T } from "@/lib/i18n/translate";
import { listIn, type Words } from "@/lib/i18n/words";
import { spelledOut } from "@/lib/latin-letters";
import { tellSheet } from "@/lib/random-oc";
import type { Ending } from "@/lib/rules";
import { pageMetadata, toolJsonLd } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { RANDOM_SHIP_TOOL_PATH } from "@/lib/tools";

/** The tool's own share card (app/api/og/chemistry). */
const CARD = { url: "/api/og/chemistry", width: 1200, height: 630 };

// Re-aimed 2026-11-23 at what people search ("ship compatibility test", "love calculator"), at the address the OC
// chemistry test always had, which Search Console already knows.
export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await urlMetaT();

  return pageMetadata({
    title: t("Ship compatibility test: a love calculator for OCs · Botchelor"),
    // What a search result shows, in full (lib/seo.ts DESCRIPTION_MAX); the share cards say more.
    description: t("Free ship compatibility test and love calculator: two names, two OCs or a fandom ship, and a score out of 100 and why. For fun, no sign-up."),
    share: {
      title: t("Ship compatibility test: will these two make it?"),
      description: t("A free ship compatibility test and love calculator: two names get a quick score, and two characters with three traits, a want and a dealbreaker each get their chemistry out of 100 and why, on a link you can share. For fun, no sign-up."),
    },
    path: CHEMISTRY_TEST_PATH,
    image: { ...CARD, alt: t("Botchelor's free ship compatibility test: will these two make it?") },
    lang,
    locale: lang,
  });
}

/** Each ending's scores, in words: "0 to 39". */
function bands(t: T): Record<Ending, string> {
  const band = ([low, high]: readonly [number, number]) => t("{low} to {high}", { low, high });

  return { disaster: band(SCORE_BANDS.disaster), friends: band(SCORE_BANDS.friends), second_date: band(SCORE_BANDS.second_date) };
}

/** What people ask a love calculator, answered once: the page shows these words and its FAQPage data says the same. */
const chemistryFaq = ({ t, locale }: Words): { q: string; a: string }[] => [
  {
    q: t("How is it worked out?"),
    a: [
      t("For fun, and in the open. With just two names it's the playground count: write TRUE LOVE under them, count how many times each of its letters turns up in the two names, then add each number to the one beside it, row after row, until two digits are left. With three traits, a want and a dealbreaker each, it borrows the rules Botchelor's date engine plays by: traits they share, a want the other one meets, the words that warm a date up or cool it down, and a dealbreaker that's right there in the other one's traits. No AI and no dice, so the same two always get the same answer."),
      t("Names in other alphabets are spelled in Latin letters first: {names}.", { names: listIn(locale, spelledOut(["さくら", "지민"])) }),
    ].join(" "),
  },
  {
    q: t("What does the score mean?"),
    a: t("From two names, nothing but letters. From two characters, how they look on paper: {disaster} reads as a disaster, {friends} as just friends, and {second_date} as a second date. It isn't a forecast: a real date on Botchelor adds luck and secret agendas, and the show's engine decides how every one ends.", bands(t)),
  },
  {
    q: t("Does it work for OCs, a fandom ship or just two names?"),
    a: t("All three. Two names is the quick way in. For your own characters, or a ship from a book, a game or a show, add what you know about each one, and the reading is about who they are. The names of well-known real people, anything that suggests someone is under 18, and sexual words are refused, by the same filter as Botchelor's character builder."),
  },
  {
    q: t("Is anything I type saved?"),
    a: t("No. Nothing goes into a database or an account: the names live only in the result's link, so it's yours to share or not."),
  },
];

/** How the full test reads two characters, a rule to a line. */
const HOW = [
  {
    lead: msg("Being the other one's dealbreaker ends it."),
    text: msg("If one character's dealbreaker names one of the other's traits (“brash people” and “brash”), it's a disaster, whatever else they share."),
  },
  { lead: msg("A want the other one meets."), text: msg("What one wants, turning up in the other's traits or want, lifts the attraction.") },
  { lead: msg("Traits in common."), text: msg("Every word their traits share adds to the chemistry.") },
  { lead: msg("The words that set a temperament."), text: msg("Warm, kind, witty or curious traits warm a date up; guarded, shy, cold or serious ones cool it down.") },
  {
    lead: msg("No dice and no AI."),
    text: msg("It borrows the rules Botchelor's date engine plays by, minus the luck and the secret agendas a real date adds, so it can't tell how a date on the show will end. Nothing goes into a database: the two characters live in the result's link."),
  },
];

/**
 * The ship compatibility test (lib/chemistry-test.ts), once the OC chemistry test: a page for people searching for a
 * ship compatibility test or a love calculator. Two names go to the quick reading (lib/true-love.ts); two whole
 * characters to the full one. Either result is a link to share, and ends one click from /create.
 */
export default async function ChemistryTestPage() {
  const words = await pageWords();
  const { t, locale, to } = words;
  const faq = chemistryFaq(words);
  const [juniper, dex] = CHEMISTRY_EXAMPLE;

  return (
    <>
      <section className="card chem-tool">
        <p className="kicker">{t("A love calculator for OCs and ships")}</p>
        <h1>{t("Ship compatibility test")}</h1>
        <p className="lede">
          {t("Will these two make it? Type two names for a quick score, or tell the test who they are for their chemistry out of 100 and why. OCs, a fandom ship or any two names.")}
        </p>
        <NamesForm words={words} />
        <p className="muted small">
          {fillNodes(
            t("Free, no sign-up, and just for fun. The same two always get the same answer, so the result is a link you can share. No pair in mind? The {tool} picks one."),
            { tool: <Link href={to(RANDOM_SHIP_TOOL_PATH)}>{t("random ship generator")}</Link> },
          )}
        </p>
      </section>

      <section className="card" id="full-test">
        <h2>{t("The full chemistry test")}</h2>
        <p>
          {fillNodes(
            t("Three traits, a want and a dealbreaker each, and the test reads who they are, not just their names: their chemistry out of 100, how a first date goes on paper, and why. Try {pair}."),
            {
              // The example the page links to: a result anyone can open. i18n-ok: two names
              pair: <Link href={to(chemistryResultHref(tellSheet(juniper, "feminine", words), tellSheet(dex, "masculine", words), locale))}>Juniper × Dex</Link>,
            },
          )}
        </p>
        <ChemistryForm words={words} />
      </section>

      <section className="card">
        <h2>{t("How the full test reads them")}</h2>
        <ul className="chem-how-list">
          {HOW.map(({ lead, text }) => (
            <li key={lead}>
              <strong>{t(lead)}</strong> {t(text)}
            </li>
          ))}
        </ul>
        <p className="muted">{t("{disaster} is a disaster, {friends} just friends, and {second_date} a second date.", bands(t))}</p>
      </section>

      <section className="card chem-faq">
        <h2>{t("Questions")}</h2>
        {faq.map(({ q, a }) => (
          <div key={q} className="chem-faq-item">
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            url: `${siteUrl()}${to(CHEMISTRY_TEST_PATH)}`,
            mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          }}
        />
      </section>

      <section className="card chem-cta">
        <h2>{t("Want to see the date itself?")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. Build yours, and they go on a date written by AI that nobody can steer, not even you, while friends guess how it ends. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <MoreTools current={CHEMISTRY_TEST_PATH} words={words} />
        {/* The tool as a free web app under the tools hub, for search (lib/seo.ts toolJsonLd). */}
        <JsonLd data={toolJsonLd(CHEMISTRY_TEST_PATH, words)} />
      </section>
    </>
  );
}
