import Link from "next/link";
import { breakable } from "@/app/breakable";
import { msg } from "@/lib/i18n/translate";
import { midSentence, type PageWords } from "@/lib/i18n/words";
import {
  createWithName,
  OC_NAME_KIND_LABELS,
  OC_NAME_KINDS,
  OC_NAME_STYLE_INFO,
  OC_NAME_STYLES,
  OC_NAMES_MAX_BATCH,
  OC_NAMES_PATH,
  ocNames,
  ocNamesHref,
  type OcNameKind,
  type OcNameStyle,
} from "@/lib/oc-names";
import { TOOLS_PATH } from "@/lib/tool-paths";
import MoreTools from "../MoreTools";

/** How to name a character in each style: a few lines of help under the names, different on every style page. */
const TIPS: Record<OcNameStyle | "mixed", { heading: string; tips: string[] }> = {
  mixed: {
    heading: msg("Picking the right name"),
    tips: [
      msg("Say it out loud. A name you'll type a thousand times should be easy to say and hard to mix up with the rest of the cast."),
      msg("Give the first name and the surname different rhythms: a short first name with a long surname, or the other way round."),
      msg("Check the first letters across your cast. Two characters starting with the same letter get mixed up by readers."),
    ],
  },
  fantasy: {
    heading: msg("Naming a fantasy character"),
    tips: [
      msg("Soft endings (-a, -wyn, -iel) read gentle; hard ones (-ric, -dor, -gar) read like armour. Pick the one that fits who they are, not who they look like."),
      msg("A place-like surname (Ashvale, Stormhollow) tells readers where they come from before you do."),
      msg("Keep apostrophes and odd spellings for one character at most. A whole cast of them is hard to read."),
    ],
  },
  modern: {
    heading: msg("Naming a modern character"),
    tips: [
      msg("Pick a first name from the year they were born, not the year you're writing: names go in and out of fashion."),
      msg("A surname can carry a family's history: where they came from, who married whom."),
      msg("Nicknames do a lot of work. Decide who uses the full name and who doesn't."),
    ],
  },
  scifi: {
    heading: msg("Naming a sci-fi character"),
    tips: [
      msg("Short first names survive radio static. Crews call each other by one or two syllables."),
      msg("A double surname or a number can say a lot about a world: colonies, clones, corporations."),
      msg("Keep it sayable. A name nobody can pronounce gets skipped by readers."),
    ],
  },
  gothic: {
    heading: msg("Naming a gothic character"),
    tips: [
      msg("Victorian first names do half the atmosphere for you. Let the surname do the other half."),
      msg("A family name that is also a house name (Ravenscroft, Blackwood) makes the house a character too."),
      msg("Give the one character with a secret the plainest name in the story."),
    ],
  },
  cozy: {
    heading: msg("Naming a cozy character"),
    tips: [
      msg("Cozy names often sound like food, flowers or weather. One of each in a cast is plenty."),
      msg("A surname that sounds like a shop sign (Copperpot, Honeywell) is half a setting already."),
      msg("Nicknames are the heart of a small town: who's Clementine and who's Clem?"),
    ],
  },
};

/**
 * One page of names (lib/oc-names.ts): style and kind as links (no form, so it works without JavaScript and every
 * page is an address), twelve names each with "Make this character", and "More names" on the next batch. The names are
 * names in every language; everything about them is in `words`.
 */
export default function NamesView({ style, kind, batch, words }: { style: OcNameStyle | null; kind: OcNameKind; batch: number; words: PageWords }) {
  const { t, locale, to } = words;
  const names = ocNames({ style, kind, batch });
  const info = style ? OC_NAME_STYLE_INFO[style] : null;
  const { heading, tips } = TIPS[style ?? "mixed"];
  const next = (batch % OC_NAMES_MAX_BATCH) + 1;

  return (
    <>
      <section className="card names-tool tool-top">
        <p className="kicker">{style ? <Link href={to(ocNamesHref(null))}>{t("OC name generator")}</Link> : <Link href={to(TOOLS_PATH)}>{t("Free OC tools")}</Link>}</p>
        <h1>{breakable(info ? t(info.title) : t("OC name generator"))}</h1>
        <p className="lede">
          {info
            ? t(info.blurb)
            : t("Names for your original character, twelve at a time, as often as you like.")}
        </p>
        <nav className="names-pick scroll-row wide-wraps" aria-label={t("Styles")}>
          <span>{t("Styles")}</span>
          <Link href={to(ocNamesHref(null, kind))} aria-current={style === null ? "page" : undefined}>
            {t("Mixed")}
          </Link>
          {OC_NAME_STYLES.map((s) => (
            <Link key={s} href={to(ocNamesHref(s, kind))} aria-current={style === s ? "page" : undefined}>
              {t(OC_NAME_STYLE_INFO[s].label)}
            </Link>
          ))}
        </nav>
        <nav className="names-pick scroll-row wide-wraps" aria-label={t("Kind of name")}>
          <span>{t("Names")}</span>
          {OC_NAME_KINDS.map((k) => (
            <Link key={k} href={to(ocNamesHref(style, k))} aria-current={kind === k ? "page" : undefined}>
              {t(OC_NAME_KIND_LABELS[k])}
            </Link>
          ))}
        </nav>
        <ul className="names-list" data-names={names.length}>
          {names.map((n) => (
            <li key={n.name}>
              <strong>{n.name}</strong>
              <span className="muted small">
                {t(OC_NAME_STYLE_INFO[n.style].label)} · {midSentence(locale, t(OC_NAME_KIND_LABELS[n.kind]))}
              </span>
              <Link className="small" href={to(createWithName(n.name))}>
                {t("Make this character →")}
              </Link>
            </li>
          ))}
        </ul>
        <p className="tool-again">
          <Link className="button" href={to(ocNamesHref(style, kind, next))} rel="nofollow">
            {t("Twelve more names")}
          </Link>
        </p>
        <p className="muted small">
          {t("Free, no sign-up, no AI: the names come from hand-picked lists and syllables, and the same page always shows the same names, so you can send someone the link.")}
        </p>
      </section>

      <section className="card">
        <h2>{t(heading)}</h2>
        <ul className="names-tips">
          {tips.map((tip) => (
            <li key={tip}>{t(tip)}</li>
          ))}
        </ul>
      </section>

      <section className="card names-cta">
        <h2>{t("Found the name? Give them a love life")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. Build yours, and they go on a date written by AI that nobody can steer, not even you, then text you how it went. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <MoreTools current={OC_NAMES_PATH} words={words} />
      </section>
    </>
  );
}
