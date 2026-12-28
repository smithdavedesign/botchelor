import type { Metadata } from "next";
import Link from "next/link";
import { breakable } from "@/app/breakable";
import { fillNodes } from "@/app/fillNodes";
import { RANDOM_SHIP_TOOL_PATH, SHIP_TOOL_PATH } from "@/lib/tools";
import ShipForm from "../../ship/ShipForm";
import MoreTools from "../MoreTools";
import JsonLd from "@/app/JsonLd";
import { pageMetadata, toolJsonLd } from "@/lib/seo";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await urlMetaT();

  return pageMetadata({
    title: t("OC ship name generator: blend two names into one · Botchelor"),
    description: t("A free ship name generator for original characters: type two names and get the ship names that blend them, best first, on a link you can share. No sign-up."),
    share: { title: t("OC ship name generator") },
    path: SHIP_TOOL_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });
}

/** What decides a ship name (lib/ship-names.ts), a rule to a line, with the names it makes of Juniper and Dex. */
const HOW = [
  { lead: msg("The start of one name, the end of the other."), text: msg("Junip + ex makes Junipex. Each name keeps at least two letters, so both are still in there.") },
  { lead: msg("Both ways round."), text: msg("Dex goes first too: Dex + iper makes Dexiper.") },
  {
    lead: msg("The easy ones to say come first."),
    text: msg("A blend that joins on a shared letter, or where a consonant meets a vowel, ranks above one that piles up consonants."),
  },
  { lead: msg("First names do the blending."), text: msg("With a two-word name, the first word is the one that blends.") },
];

/**
 * The OC ship name generator (lib/ship-names.ts): a page for people searching "ship name generator". Two names go
 * to their own shareable /ship/<a>/<b> page, which ends one click from /create.
 */
export default async function ShipNameGeneratorPage() {
  const words = await pageWords();
  const { t, to } = words;

  return (
    <>
      <section className="card ship-tool">
        <p className="kicker">{t("A free tool for original characters")}</p>
        <h1>{breakable(t("OC ship name generator"))}</h1>
        <p className="lede">{t("Type two names and get their ship names: the start of one blended into the end of the other, both ways round, best first.")}</p>
        <ShipForm t={t} />
        <p className="muted small">
          {fillNodes(
            t("Free, no sign-up. The same two names always make the same ship names, so the page they land on is a link you can share. Try {pair}. No pair in mind? The {tool} picks one."),
            {
              // i18n-ok: two names
              pair: <Link href="/ship/juniper/dex">Juniper × Dex</Link>,
              tool: <Link href={to(RANDOM_SHIP_TOOL_PATH)}>{t("random ship generator")}</Link>,
            },
          )}
        </p>
      </section>

      <section className="card">
        <h2>{t("How a ship name is made")}</h2>
        <ul className="ship-how-list">
          {HOW.map(({ lead, text }) => (
            <li key={lead}>
              <strong>{t(lead)}</strong> {t(text)}
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>{t("Original characters only")}</h2>
        <p>{t("It's made for OCs and fictional pairings. The names of well-known real people, and sexual words, don't make a ship.")}</p>
      </section>

      <section className="card ship-cta">
        <h2>{t("Got an OC? Send them on a blind date")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. Build yours, and they go on a date written by AI that nobody can steer, not even you, while friends guess how it ends. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <MoreTools current={SHIP_TOOL_PATH} words={words} />
        {/* The tool as a free web app under the tools hub, for search (lib/seo.ts toolJsonLd). */}
        <JsonLd data={toolJsonLd(SHIP_TOOL_PATH, words)} />
      </section>
    </>
  );
}
