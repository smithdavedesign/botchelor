import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { fillNodes } from "@/app/fillNodes";
import ShareLink from "@/app/ShareLink";
import {
  CHEMISTRY_TEST_PATH,
  chemistryQuery,
  chemistryResultHref,
  createPairHref,
  errorPlace,
  namesQuery,
  namesResultHref,
  pairFormValues,
  readChemistry,
  readNamePair,
  typedIn,
  type ChemistryError,
  type ChemistryForm as FormValues,
} from "@/lib/chemistry-test";
import { chemistryTypedIn } from "@/lib/chemistry-words";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { getMetaLocale, getMetaT, pageWords } from "@/lib/i18n/server";
import { msg, type T } from "@/lib/i18n/translate";
import { listIn, midSentence, openSentence, type PageWords } from "@/lib/i18n/words";
import { spelledOut } from "@/lib/latin-letters";
import { shortName } from "@/lib/names";
import { ENDING_LABELS } from "@/lib/rules";
import { shipPair, shipPath } from "@/lib/ship-names";
import { RANDOM_SHIP_TOOL_PATH } from "@/lib/tools";
import { TRUE_LOVE, trueLove } from "@/lib/true-love";
import ChemistryForm from "../ChemistryForm";
import NamesForm from "../NamesForm";
import MoreTools from "../../MoreTools";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The tool's name since 2026-11-23 (lib/tools.ts), at the address the OC chemistry test always had. */
const TOOL_NAME = msg("Ship compatibility test");

/**
 * In the reader's language, like the page. Its canonical and its share link are the plain address (lib/i18n/paths.ts
 * LOCALIZED_RESULTS), which a search engine or a scraper reads in English.
 */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [t, locale, sp] = await Promise.all([getMetaT(), getMetaLocale(), searchParams]);
  const typed = typedIn(sp);
  const names = readNamePair(sp);

  if (names?.ok) {
    const { a, b } = names;
    const { score } = trueLove(a, b);
    const title = t("{a} × {b}: {score}% on the love calculator", { a, b, score });
    const description = t("The playground TRUE LOVE count for {a} and {b} comes to {score}%. Just for fun, from Botchelor's free ship compatibility test.", { a, b, score });
    const href = namesResultHref(a, b, typed);
    const card = { url: `/api/og/chemistry?${namesQuery(a, b, typed)}`, width: 1200, height: 630, alt: t("{a} × {b}: {score}% on Botchelor's love calculator", { a, b, score }) };

    return {
      title: t("{title} · Botchelor", { title }),
      description,
      alternates: { canonical: href },
      // A result is a link to share; the names people type stay out of search (the tool is the page to find).
      robots: { index: false, follow: true },
      openGraph: { type: "website", siteName: "Botchelor", title, description, url: href, images: [card] },
      twitter: { card: "summary_large_image", title, description, images: [card.url] },
    };
  }

  const read = names ? null : readChemistry(sp);

  // Refused or incomplete: the tool's title, nothing of what was typed, and kept out of search.
  if (!read?.ok) return { title: t("{title} · Botchelor", { title: t(TOOL_NAME) }), robots: { index: false, follow: false } };
  const { a, b } = read;
  const { score, ending, reasons } = chemistryTypedIn(typed, a, b, { t, locale });
  const title = t("{a} × {b}: {score}/100 chemistry, {ending} on paper", { a: a.name, b: b.name, score, ending: midSentence(locale, t(ENDING_LABELS[ending])) });
  const description = t("{reasons} From Botchelor's free ship compatibility test.", { reasons: reasons.join(" ") });
  const href = chemistryResultHref(a, b, typed);

  const card = {
    url: `/api/og/chemistry?${chemistryQuery(a, b, typed)}`,
    width: 1200,
    height: 630,
    alt: t("{a} × {b}: {score}/100 on Botchelor's ship compatibility test", { a: a.name, b: b.name, score }),
  };

  return {
    title: t("{title} · Botchelor", { title: `${title} · ${t(TOOL_NAME)}` }),
    description,
    alternates: { canonical: href },
    // A result is a link to share; what people typed stays out of search (the tool is the page to find).
    robots: { index: false, follow: true },
    openGraph: { type: "website", siteName: "Botchelor", title, description, url: href, images: [card] },
    twitter: { card: "summary_large_image", title, description, images: [card.url] },
  };
}

/** What's wrong with the two, in words: the filter's own message and where, or a field's shape. */
function errorText(error: ChemistryError, form: FormValues, t: T): string {
  const place = errorPlace(error, form, t);
  const { message } = error;

  return error.kind === "rejected" ? t("{message} Check {place}.", { message, place }) : openSentence(t("{place}: {message}", { place, message }));
}

/** The tool's name over the page, a link back to it. */
function ToolKicker({ words: { t, to } }: { words: PageWords }) {
  return (
    <p className="kicker">
      <Link href={to(CHEMISTRY_TEST_PATH)}>{t(TOOL_NAME)}</Link>
    </p>
  );
}

/**
 * The pair's ship name, from the ship name generator (a link to their ship page, not for crawlers: what someone typed
 * isn't a page to find), and the random ship generator: the result's links to the ship tools.
 */
function ShipLinks({ a, b, words: { t, to } }: { a: string; b: string; words: PageWords }) {
  const pair = shipPair(shortName(a), shortName(b));
  const top = pair.ok ? pair.names[0] : undefined;

  return (
    <p className="small chem-more">
      {pair.ok && top && (
        <>
          {fillNodes(t("Their ship name: {name}"), {
            name: (
              <Link href={shipPath(pair.a, pair.b)} rel="nofollow" data-track="chem-ship-names">
                {top.name}
              </Link>
            ),
          })}
          {" · "}
        </>
      )}
      <Link href={to(RANDOM_SHIP_TOOL_PATH)} data-track="chem-random-ship">
        {t("Get a random ship")}
      </Link>
    </p>
  );
}

/** Two names, read the playground way (lib/true-love.ts), with every row of the working. */
function NamesResult({ a, b, typed, words }: { a: string; b: string; typed: Locale; words: PageWords }) {
  const { t, locale, to } = words;
  const { rows, score } = trueLove(a, b);
  const spelled = spelledOut([a, b]);
  const working = rows.map((row) => row.join(" ")).reduce((before, row) => t("{before}, then {row}", { before, row }));

  return (
    <>
      <section className="card chem-tool chem-result">
        <ToolKicker words={words} />
        <h1>{`${a} × ${b}`}</h1>
        <div className="chem-score chem-letters" data-score={score} data-mode="names">
          <p className="chem-score-num">
            <strong>{`${score}%`}</strong>
            <span>{t("by the letters")}</span>
          </p>
          <meter min={0} max={100} value={score} aria-label={t("Love calculator score")} />
          <p className="chem-ending">{t("The playground TRUE LOVE count, just for fun.")}</p>
        </div>
        <h2 className="chem-why">{t("How the letters add up")}</h2>
        <p>
          {t("Write TRUE LOVE under the two names and count how many times each of its letters turns up in them. Then add each number to the one beside it, row after row, until two digits are left (13 counts as 1 + 3).")}
          {spelled.length > 0 && ` ${t("Names in other alphabets are spelled in Latin letters first: {names}.", { names: listIn(locale, spelled) })}`}
        </p>
        <div className="true-love" role="img" aria-label={t("The working: {rows}. That makes {score}.", { rows: working, score })}>
          <p className="true-love-row true-love-head">
            {[...TRUE_LOVE].map((letter, i) => (
              <span key={i}>{letter}</span>
            ))}
          </p>
          {rows.map((row, i) => (
            <p key={i} className="true-love-row" data-row={i}>
              {row.map((n, j) => (
                <span key={j}>{n}</span>
              ))}
            </p>
          ))}
        </div>
        <p className="muted small">{t("Letters are only letters: they can't know anything about two people, or two characters.")}</p>
        <ShareLink path={namesResultHref(a, b, typed)} label={t("Link to this result")} />
        <ShipLinks a={a} b={b} words={words} />
      </section>

      <section className="card">
        <h2>{t("Now tell the test who they are")}</h2>
        <p>
          {t("Give {first} and {second} three traits, a want and a dealbreaker each, and the test reads who they are instead of their letters: their chemistry out of 100, and why.", {
            first: shortName(a),
            second: shortName(b),
          })}
        </p>
        <ChemistryForm words={words} values={{ a_name: a, b_name: b }} />
      </section>

      <section className="card chem-cta">
        <h2>{t("Want to see a real date?")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. Make one, and they go on a date written by AI that nobody can steer, not even you, while friends guess how it ends. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <MoreTools current={CHEMISTRY_TEST_PATH} words={words} />
      </section>
    </>
  );
}

/**
 * A pair's chemistry (lib/chemistry-test.ts), at an address anyone can share: the same answer for everyone, every
 * time, with no model and nothing stored. Two names and nothing else get the quick reading, the playground TRUE LOVE
 * count (lib/true-love.ts). Either ends on the show itself: the full one's "Send {first} on a real date" opens /create
 * with both characters in.
 */
export default async function ChemistryResultPage({ searchParams }: Props) {
  const sp = await searchParams;
  const words = await pageWords();
  const { t, locale, to } = words;
  const typed = typedIn(sp);
  const names = readNamePair(sp, t);

  if (names?.ok) return <NamesResult a={names.a} b={names.b} typed={typed} words={words} />;

  if (names) {
    return (
      <section className="card chem-tool">
        <ToolKicker words={words} />
        <h1>{t("Check those two names")}</h1>
        <p className="error" role="alert">
          {errorText(names.error, names.form, t)}
        </p>
        <NamesForm words={words} a={names.form.a_name ?? ""} b={names.form.b_name ?? ""} />
      </section>
    );
  }

  const read = readChemistry(sp, t);

  if (!read.ok && read.empty) redirect(to(CHEMISTRY_TEST_PATH));

  // The boxes come back filled in, so they're read again in the language they were typed in; English is read on any page.
  const formIn = typed === DEFAULT_LOCALE ? locale : typed;

  if (!read.ok) {
    return (
      <section className="card chem-tool">
        <ToolKicker words={words} />
        <h1>{t("Check those two characters")}</h1>
        <p className="error" role="alert">
          {errorText(read.error, read.form, t)}
        </p>
        <ChemistryForm words={words} values={read.form} typed={formIn} />
      </section>
    );
  }

  const { a, b } = read;
  const { score, ending, reasons } = chemistryTypedIn(typed, a, b, words);
  const first = shortName(a.name);

  return (
    <>
      <section className="card chem-tool chem-result">
        <ToolKicker words={words} />
        <h1>{`${a.name} × ${b.name}`}</h1>
        <div className={`chem-score chem-${ending}`} data-score={score} data-ending={ending}>
          <p className="chem-score-num">
            <strong>{score}</strong>
            <span>{t("/100 chemistry")}</span>
          </p>
          <meter min={0} max={100} low={40} high={65} optimum={100} value={score} aria-label={t("Chemistry score")} />
          {/* "On paper" (2026-11-23, was "Predicted ending"): the test reads five fields; the engine decides a real date. */}
          <p className="chem-ending">{fillNodes(t("On paper: {ending}"), { ending: <strong>{t(ENDING_LABELS[ending])}</strong> })}</p>
        </div>
        <h2 className="chem-why">{t("Why")}</h2>
        <ol className="chem-reasons">
          {reasons.map((reason) => (
            <li key={reason} data-reason>
              {reason}
            </li>
          ))}
        </ol>
        <p className="muted small">{t("For fun: a real date adds luck and secret agendas, and on Botchelor the engine decides how it ends.")}</p>
        <ShareLink path={chemistryResultHref(a, b, typed)} label={t("Link to this result")} />
        <ShipLinks a={a.name} b={b.name} words={words} />
      </section>

      <section className="card chem-cta">
        <h2>{t("That was the test. The date is the show.")}</h2>
        <p>
          {t("The test reads five fields. On Botchelor, {first} goes on a real blind date, written by AI and steered by nobody, not even you, while friends guess how it ends. The builder opens with {first}'s fields in and {second}'s one click away. Free to start, no sign-up.", {
            first,
            second: shortName(b.name),
          })}
        </p>
        {/* The small print before the button, and the button promising only what it does (2026-11-22 audit: "Watch the real
            date" promised the one date the line under it ruled out). */}
        <p className="muted small">
          {t("Two characters made by the same person don't date each other, so {name} meets this season's house cast, a match from the swipe deck, or a blind date.", { name: first })}
        </p>
        <Link className="button" href={to(createPairHref(a, b))}>
          {t("Send {name} on a real date", { name: first })}
        </Link>
        <MoreTools current={CHEMISTRY_TEST_PATH} words={words} />
      </section>

      <section className="card">
        <h2>{t("Try another pair")}</h2>
        <ChemistryForm words={words} values={pairFormValues(a, b)} typed={formIn} again />
      </section>
    </>
  );
}
