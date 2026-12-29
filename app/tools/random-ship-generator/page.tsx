import type { Metadata } from "next";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import { breakable } from "@/app/breakable";
import { fillNodes } from "@/app/fillNodes";
import JsonLd from "@/app/JsonLd";
import { getDb } from "@/lib/db";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { openSentence, type Words } from "@/lib/i18n/words";
import { RANDOM_OC_GENRE_INFO, roleLine, tellOc } from "@/lib/random-oc";
import { nextShip, RANDOM_SHIP_PATH, randomShip, randomShipHref, readShipNumber, shipCast, type ShipSide } from "@/lib/random-ship";
import { ENDING_LABELS } from "@/lib/rules";
import { pageMetadata, toolJsonLd } from "@/lib/seo";
import { CHEMISTRY_TOOL_PATH, RANDOM_OC_TOOL_PATH, SHIP_TOOL_PATH, TOOLS_PATH } from "@/lib/tools";
import MoreTools from "../MoreTools";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const { lang, t } = await urlMetaT();

  const metadata = pageMetadata({
    title: t("Random ship generator: two characters, one click · Botchelor"),
    description: t("A free random ship generator: one click pairs two characters, from the show's cast or random OCs, with their ship name and how well they'd get on. No sign-up."),
    path: RANDOM_SHIP_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });

  // Another pair, or any other query, is the same tool: one page in search, the rest followed but not indexed.
  if (Object.keys(sp).length > 0) metadata.robots = { index: false, follow: true };

  return metadata;
}

/** One side of the pair: a show character's public face (their page a click away, their words as written), or a random OC's role. */
function Side({ side, words }: { side: ShipSide; words: Words }) {
  const { t } = words;

  if (side.kind === "cast") {
    const c = side.cast;

    return (
      <div className="rship-side" data-side="cast">
        <Avatar seed={c.id} name={c.name} portraitSrc={c.portrait} house={c.house} size={96} eager t={t} />
        <p className="muted small rship-from">{t("On the show")}</p>
        <h2 className="rship-who">
          <Link href={`/characters/${c.id}`}>{c.name}</Link>
        </h2>
        <ul className="random-oc-traits" aria-label={t("Traits")}>
          {c.traits.map((trait) => (
            <li key={trait}>{trait}</li>
          ))}
        </ul>
        {c.want && <p className="small rship-line">{t("Wants: {want}", { want: c.want })}</p>}
      </div>
    );
  }

  const oc = tellOc(side.oc, words);

  return (
    <div className="rship-side" data-side="oc">
      <Avatar seed={`random-oc-${oc.name}`} name={oc.name} size={96} eager t={t} />
      {/* The genre never splits at its hyphen ("Sci-" over "fi" in a phone's narrow card). */}
      <p className="muted small rship-from">
        {fillNodes(t("Random OC · {genre}"), { genre: <span className="rship-genre">{t(RANDOM_OC_GENRE_INFO[oc.genre].label)}</span> })}
      </p>
      <h2 className="rship-who">{oc.name}</h2>
      <ul className="random-oc-traits" aria-label={t("Traits")}>
        {oc.traits.map((trait) => (
          <li key={trait}>{trait}</li>
        ))}
      </ul>
      <p className="small rship-line">{t("{line}.", { line: openSentence(roleLine(oc, words)) })}</p>
    </div>
  );
}

/**
 * The random ship generator (lib/random-ship.ts): two characters, their ship name and their chemistry, one pair a page.
 * "Another pair" is the next address (no form, so it works without JavaScript and every pair is a link), and the way
 * into the show is the pair's ship page, or /create with the OC in it.
 */
export default async function RandomShipGeneratorPage({ searchParams }: Props) {
  const sp = await searchParams;
  const n = readShipNumber(sp.pair);
  const words = await pageWords();
  const { t, to } = words;
  const ship = randomShip(n, await shipCast(getDb), words);
  const { score, ending, reasons } = ship.chemistry;
  const fromShow = ship.a.kind === "cast" || ship.b.kind === "cast";

  return (
    <>
      <section className="card ship-tool rship-tool tool-top">
        <p className="kicker">
          <Link href={to(TOOLS_PATH)}>{t("Free OC tools")}</Link>
        </p>
        <h1>{breakable(t("Random ship generator"))}</h1>
        <p className="lede">
          {t("Two characters, their ship name and how well they'd get on.")}
        </p>

        <div className="rship" data-pair={n} data-mode={ship.mode}>
          {/* What the click made comes first: under two whole characters it was past the end of the screen. */}
          {ship.ships.length > 0 ? (
            <p className="rship-name">
              <span className="kicker">{t("Their ship name")}</span>
              <strong data-ship-name={ship.ships[0].name}>{ship.ships[0].name}</strong>
              {ship.ships.length > 1 && <span className="muted small">{t("or {names}", { names: ship.ships.slice(1, 4).map((s) => s.name).join(", ") })}</span>}
            </p>
          ) : (
            <p className="muted rship-name">{t("No blend of these two names reads like a ship name.")}</p>
          )}

          <div className="rship-pair">
            <Side side={ship.a} words={words} />
            <span className="rship-x" aria-hidden="true">
              ×
            </span>
            <Side side={ship.b} words={words} />
          </div>

          <div className={`chem-score chem-${ending}`} data-score={score} data-ending={ending}>
            <p className="chem-score-num">
              <strong>{score}</strong>
              <span>{t("/100 chemistry")}</span>
            </p>
            <meter min={0} max={100} low={40} high={65} optimum={100} value={score} aria-label={t("Chemistry score")} />
            <p className="chem-ending">{fillNodes(t("On paper: {ending}"), { ending: <strong>{t(ENDING_LABELS[ending])}</strong> })}</p>
          </div>
          {reasons.length > 0 && (
            <ul className="rship-why">
              {reasons.slice(0, 2).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          <p className="muted small">
            {fromShow
              ? t("For fun: read from their traits and what they want (a show character's dealbreaker stays private). On the show, the date engine decides every ending.")
              : t("For fun: read from their traits, wants and dealbreakers. On the show, the date engine decides every ending.")}
          </p>

          {/* nofollow: a crawler has no reason to walk a thousand pairs, or into the builder (robots.txt keeps it off
              /create's addresses anyway). */}
          <p className="tool-again">
            <Link className="button" href={to(randomShipHref(nextShip(n)))} rel="nofollow" data-track="random-ship-more">
              {t("Another pair")}
            </Link>
          </p>
          <p className="rship-in">
            <Link className="button secondary" href={to(ship.wayIn.href)} rel="nofollow" data-track="random-ship-in" data-track-kind={ship.wayIn.kind}>
              {ship.wayIn.label}
            </Link>
          </p>
          {ship.fullHref && (
            <p className="small rship-in">
              <Link href={to(ship.fullHref)} rel="nofollow" data-track="random-ship-full">
                {t("Why they'd click, or wouldn't: the full reading →")}
              </Link>
            </p>
          )}
        </div>
      </section>

      <section className="card">
        <h2>{t("How it picks a ship")}</h2>
        <ul className="ship-how-list">
          <li>
            <strong>{t("Two characters, one click.")}</strong>{" "}
            {fillNodes(t("Some come from the show's cast: characters whose dates have aired, as their own pages show them. The rest come from the {tool}."), {
              tool: <Link href={to(RANDOM_OC_TOOL_PATH)}>{t("random OC generator")}</Link>,
            })}
          </li>
          <li>
            {fillNodes(t("{what} is the best blend of their first names, from the {tool}."), {
              what: <strong>{t("Their ship name")}</strong>,
              tool: <Link href={to(SHIP_TOOL_PATH)}>{t("ship name generator")}</Link>,
            })}
          </li>
          <li>
            {fillNodes(
              t("{what} comes from the {tool}: shared traits, a want the other one meets, the words that warm a date up or cool it down. A show character's dealbreaker stays private, so it's left out."),
              {
                what: <strong>{t("Their chemistry")}</strong>,
                tool: <Link href={to(CHEMISTRY_TOOL_PATH)}>{t("ship compatibility test")}</Link>,
              },
            )}
          </li>
          <li>
            <strong>{t("No AI and no sign-up.")}</strong> {t("Each pair has its own link, so you can send one to a friend.")}
          </li>
        </ul>
      </section>

      <section className="card ship-cta">
        <h2>{t("Got a ship of your own?")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. Make yours, and they go on a date written by AI that nobody can steer, not even you, while friends guess how it ends. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <MoreTools current={RANDOM_SHIP_PATH} words={words} />
      </section>

      {/* The tool as a free web app under the tools hub, for search (lib/seo.ts toolJsonLd). */}
      <JsonLd data={toolJsonLd(RANDOM_SHIP_PATH, words)} />
    </>
  );
}
