import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import ShareLink from "@/app/ShareLink";
import JsonLd from "@/app/JsonLd";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { canonicalShipPath, nameFromSegment, shipError, shipMerge, shipPair, shipPath, type ShipBlend, type ShipMerge, type ShipPair } from "@/lib/ship-names";
import ShipForm from "../../ShipForm";
import MoreTools from "@/app/tools/MoreTools";
import { compatibilityHref, RANDOM_SHIP_TOOL_PATH, SHIP_TOOL_PATH, TOOLS_PATH } from "@/lib/tools";
import { getDb } from "@/lib/db";
import { createWithName } from "@/lib/oc-names";
import { STAGE_LABELS } from "@/lib/relationship-stages";
import { shipCouple, type ShipCouple } from "@/lib/ship-couple";
import Petals from "@/app/motion/Petals";
import RoseSeal from "@/app/RoseSeal";
import { getMetaLocale, getMetaT, pageWords } from "@/lib/i18n/server";

type Props = { params: Promise<{ a: string; b: string }> };

/** The longest run a name can't wrap inside: its longest word (a name wraps only between words, never mid-word). */
const longestWord = (name: string) => Math.max(...name.split(/[\s-]+/).map((w) => [...w].length));
const longestOf = (names: readonly { name: string }[]) => Math.max(0, ...names.map((n) => longestWord(n.name)));

/**
 * The best name, built in front of you (pass 2 of the 2026-11-20 visual pop audit, app/ux/motion.css): the two names
 * side by side, the letters each gives up falling away, what's left meeting in the middle. The given-up letters are
 * generated content (globals.css .ship-keep-a::after), so the text in the page, for search and screen readers, is the
 * ship name alone, and at rest or under reduced motion that's all there is.
 */
function MergedName({ blend, merge }: { blend: ShipBlend; merge: ShipMerge | null }) {
  if (!merge) return <strong>{blend.name}</strong>;

  return (
    <strong>
      <span className="ship-keep-a" data-drop={merge.dropA} style={{ "--drop-len": [...merge.dropA].length } as CSSProperties}>
        {merge.keepA}
      </span>
      <span className="ship-keep-b" data-drop={merge.dropB} style={{ "--drop-len": [...merge.dropB].length } as CSSProperties}>
        {merge.keepB}
      </span>
    </strong>
  );
}

async function load(params: Props["params"]): Promise<ShipPair> {
  const { a, b } = await params;

  return shipPair(nameFromSegment(a), nameFromSegment(b));
}

/** In the reader's language, like the page: a result has one address (lib/tool-paths.ts), and a search engine or a scraper reads it in English. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [t, locale, pair] = await Promise.all([getMetaT(), getMetaLocale(), load(params)]);

  // Refused or unreadable: the generator's title, nothing of what was typed, and kept out of search.
  if (!pair.ok) return { title: t("OC ship name generator · Botchelor"), robots: { index: false, follow: false } };
  const [a, b] = [pair.a.display, pair.b.display];
  const best = (n: number) => pair.names.slice(0, n).map((ship) => ship.name).join(", ");
  let title = t("{display} × {display2} ship names", { display: a, display2: b });

  if (pair.names.length > 2) title = t("{a} × {b} ship names: {names} and more", { a, b, names: best(2) });
  else if (pair.names.length) title = t("{a} × {b} ship names: {names}", { a, b, names: best(2) });

  return pageMetadata({
    title: t("{title} · Botchelor", { title }),
    description: pair.names.length
      ? t("Ship names for {a} and {b}: {names}. From Botchelor's free OC ship name generator.", { a, b, names: best(4) })
      : t("Ship names for {a} and {b}. From Botchelor's free OC ship name generator.", { a, b }),
    share: { title },
    // One address for search whichever order the names were typed in (lib/ship-names.ts canonicalShipPath).
    path: canonicalShipPath(pair.a, pair.b),
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    locale,
  });
}

/**
 * A pair's ship names (lib/ship-names.ts), at an address anyone can share: the same names for everyone, every time.
 * It ends on the show's own offer, a blind date for the first of the two, one click into /create.
 */
export default async function ShipPage({ params }: Props) {
  const words = await pageWords();
  const { t, to } = words;
  const pair = await load(params);

  if (!pair.ok) {
    return (
      <section className="card ship-tool">
        <p className="kicker">
          <Link href={to(SHIP_TOOL_PATH)}>{t("OC ship name generator")}</Link>
        </p>
        <h1>{t("No ship names for that pair")}</h1>
        <p className="error" role="alert">
          {shipError(pair.error, t)}
        </p>
        <ShipForm t={t} />
      </section>
    );
  }

  const { a, b, names } = pair;
  const longest = longestOf(names);

  // Two of the show's own who've dated on air (lib/ship-couple.ts): the page leads with them, not with a new character.
  // Only a nicety: a database that's slow or down leaves the names page as it always was.
  const couple: ShipCouple | null = await getDb()
    .then((db) => shipCouple(db, a.display, b.display))
    .catch(() => null);

  return (
    <>
      <section className="card ship-tool">
        <p className="kicker">
          <Link href={to(SHIP_TOOL_PATH)}>{t("OC ship name generator")}</Link>
        </p>
        <h1>{t("{display} × {display2} ship names", { display: a.display, display2: b.display })}</h1>
        {couple && (
          <p className="ship-couple">
            <span className="kicker">{t("On the show")}</span>{" "}
            <Link href={couple.path} data-track="ship-couple">
              <strong>{`${couple.a.name} × ${couple.b.name}`}</strong>
            </Link>
            {(couple.dates === 1 ? t("{x}, {dates} date aired.", { x: couple.stage ? `: ${t(STAGE_LABELS[couple.stage])}` : "", dates: couple.dates }) : t("{x}, {dates} dates aired.", { x: couple.stage ? `: ${t(STAGE_LABELS[couple.stage])}` : "", dates: couple.dates }))}
          </p>
        )}
        {names.length > 0 ? (
          <>
            <p className="muted">{t("Best first. Each one keeps a piece of both names.")}</p>
            {/* Each name sizes down to fit its tile by its longest word (--len); a list with a long one takes fewer
                columns (data-long), so "Barnabuniper" never breaks as "Barnabunipe / r" (visual audit 2026-11-20). */}
            <ol className="ship-names" data-long={longest > 14 ? "2" : longest > 10 ? "1" : undefined}>
              {names.map((n, i) => (
                <li key={n.name} data-ship-name={n.name} style={{ "--len": longestWord(n.name) } as CSSProperties}>
                  {i === 0 ? <MergedName blend={n} merge={shipMerge(a, b, n)} /> : <strong>{n.name}</strong>}
                  <span className="ship-how">{`${n.head} + ${n.tail}`}</span>
                  {i === 0 && (
                    <span className="ship-stamp" aria-hidden="true">
                      {t("Top pick")}
                    </span>
                  )}
                  {/* The show's seal pressed beside the stamp (app/RoseSeal.tsx). */}
                  {i === 0 && <RoseSeal size="sm" className="ship-seal" />}
                  {i === 0 && <Petals delay={1.95} />}
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p>{t("No blend of these two reads like a name. Try another spelling, or another name.")}</p>
        )}
        <ShareLink path={shipPath(a, b)} label={t("Link to these ship names")} />
        {/* The other two ship tools (2026-11-23): this pair on the compatibility test (a result is no page for search, so
            not for crawlers), and a pair picked at random. */}
        <p className="small ship-more">
          <Link href={compatibilityHref(a.display, b.display)} rel="nofollow" data-track="ship-compat">
            {t("How compatible are {display} and {display2}?", { display: a.display, display2: b.display })}
          </Link>
          {" · "}
          <Link href={to(RANDOM_SHIP_TOOL_PATH)} data-track="ship-random">
            {t("Get a random ship")}
          </Link>
        </p>
      </section>

      <section className="card">
        <h2>{t("Try another pair")}</h2>
        <ShipForm t={t} a={a.display} b={b.display} secondary />
      </section>

      {couple ? (
        // A real couple: their dates first, the blind date for a character of your own second.
        <section className="card ship-cta">
          <h2>{t("Watch {x} and {x2}", { x: couple.a.name.split(/\s+/)[0], x2: couple.b.name.split(/\s+/)[0] })}</h2>
          <p>{t("Every date they've had on the show, how each one ended, and where they stand now. Nobody wrote it in advance.")}</p>
          <p className="cta-row">
            <Link className="button" href={couple.path} data-track="ship-couple-cta">
              {t("See their dates")}
            </Link>
            <Link className="button-ghost" href={to(createWithName(a.display))}>
              {t("Make your own {display}", { display: a.display })}
            </Link>
          </p>
          <MoreTools current={SHIP_TOOL_PATH} words={words} />
        </section>
      ) : (
        <section className="card ship-cta">
          <h2>{t("Send them on a blind date")}</h2>
          <p>
            {t("Give {display} a blind date to go with the ship name: AI writes it, nobody can steer it (not even you), and friends guess how it ends. Free, no sign-up.", { display: a.display })}
          </p>
          <Link className="button" href={to(createWithName(a.display))}>
            {t("Send {display} on a blind date", { display: a.display })}
          </Link>
          <MoreTools current={SHIP_TOOL_PATH} words={words} />
        </section>
      )}
      {/* Its place under the free tools, at the pair's one address (2026-11-22 audit: ship pages had no page-level data). */}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Botchelor", path: to("/") },
          { name: t("Free OC tools"), path: to(TOOLS_PATH) },
          { name: t("Ship name generator"), path: to(SHIP_TOOL_PATH) },
          { name: `${a.display} × ${b.display}`, path: canonicalShipPath(a, b) },
        ])}
      />
    </>
  );
}
