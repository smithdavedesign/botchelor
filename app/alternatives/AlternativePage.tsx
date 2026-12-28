import type { Metadata } from "next";
import Link from "next/link";
import AlternativeApps from "@/app/alternatives/AlternativeApps";
import AlternativeNote from "@/app/alternatives/AlternativeNote";
import FaceRibbon from "@/app/FaceRibbon";
import JsonLd from "@/app/JsonLd";
import SetHero from "@/app/SetHero";
import ShowClip from "@/app/ShowClip";
import { ALTERNATIVE_APPS, appsItemList, listedApps, noteFor, type AlternativeApp } from "@/lib/alternative-apps";
import { ALTERNATIVES, alternativeFaq, alternativePath, alternativeWords, type Alternative } from "@/lib/alternatives";
import { bringOn } from "@/lib/bring";
import { caiGuideOn } from "@/lib/cai-guide";
import { CAI_GUIDE_PATH, IMPORT_CAI_PASTE_PATH, IMPORT_CAI_PATH, IMPORT_PATH, IMPORT_SWITCHING_PATH } from "@/lib/import-paths";
import { HISTORY_ITEMS_MAX, importMemoriesOn } from "@/lib/import-history";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { fillNodes } from "@/app/fillNodes";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { english, type T } from "@/lib/i18n/translate";

/** Both routes' metadata (app/alternatives/character-ai, app/alternatives/[slug]): the words the list makes, or the earlier ones. */
export function alternativeMetadata(alt: Alternative, now: Date = new Date()): Metadata {
  const { title, description } = alternativeWords(alt, { now });
  return pageMetadata({ title, description, path: alternativePath(alt.slug) });
}

/**
 * A landing page for people moving their characters out of a chat app (searches like "<app> alternative"): what
 * Botchelor is, plainly, and the way in (/import). It names the app to say what you can bring from it and uses none of
 * its marks. Under the hero, the apps people use instead (app/alternatives/AlternativeApps.tsx), each fact from that
 * app's own site, nothing compared, and on the Character.AI page a dated note above them (AlternativeNote.tsx);
 * ALTERNATIVES_LIST=0 takes both away and brings back the earlier heading. One template for every app in
 * lib/alternatives.ts. `apps` and `now` are for tests: the pages list lib/alternative-apps.ts, as of the request.
 */
export default function AlternativePage({ alt, apps = ALTERNATIVE_APPS, now = new Date(), t = english, locale = DEFAULT_LOCALE }: { alt: Alternative; apps?: readonly AlternativeApp[]; now?: Date; t?: T; locale?: Locale }) {
  const base = siteUrl();
  const path = alternativePath(alt.slug);
  const faq = alternativeFaq(alt);
  const list = listedApps(alt.slug, process.env, apps);
  const note = noteFor(alt.slug, now);
  const importHref = alt.importHref ?? IMPORT_PATH;
  const { heading } = alternativeWords(alt, { apps });
  // /import opens on the short form: who they are, where the two left off, and the character texts first.
  const short = bringOn();
  // Where this page says to paste them, the paste box is open: with Character.AI's own steps above it, from its page.
  const pasteBox = importHref === IMPORT_CAI_PATH ? IMPORT_CAI_PASTE_PATH : IMPORT_SWITCHING_PATH;
  const pasteHref = short ? pasteBox : IMPORT_PATH;

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Botchelor", path: "/" },
            { name: "Bring your character", path: IMPORT_PATH },
            { name: `Moving from ${alt.name}`, path },
          ], base),
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            url: `${base}${path}`,
            mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          },
          ...(list ? [appsItemList(`${alt.name} alternatives`, list, base)] : []),
        ]}
      />
      {/* The booth set behind the words and the show itself in a phone beside them (the visual pop audit, 2026-11-20). */}
      <SetHero
        set="booth"
        kicker={t("Moving your characters?")}
        title={heading}
        lede={
          <>
            {short
              ? fillNodes(t("{lede} Say who they are and where you two left off, and they text you first."), { lede: alt.lede })
              : fillNodes(t("{lede} Paste them in, and they get a life here: dates on a show, and one-to-one talks."), { lede: alt.lede })}
          </>
        }
        media={<ShowClip t={t} track="alternative-clip" />}
      >
        {!short && alt.now && <p>{alt.now}</p>}
        <p>
          <Link className="button" href={importHref} data-track="alternative-import">
            {t("Bring your character")}
          </Link>
        </p>
        <p className="muted small">{short ? t("Free to start. Nothing is saved until you press “{button}” there.", { button: t("Have them text me") }) : t("Free to start. Nothing is saved until you press Create.")}</p>
      </SetHero>
      {/* Right under the hero, before the ribbon: the dated note, if this page has one, then what people searching
          "<app> alternatives" came for. */}
      {note && <AlternativeNote t={t} note={note} importHref={short ? pasteHref : importHref} guideHref={caiGuideOn() ? CAI_GUIDE_PATH : undefined} />}
      {list && <AlternativeApps t={t} locale={locale} alt={alt} apps={list} now={now} />}
      <FaceRibbon t={t} title={t("Who your character could meet")} />

      <section className="card">
        <h2>{t("What your character does here")}</h2>
        <ul className="import-how-list">
          <li>
            {fillNodes(t("{b} Your character meets other people's characters and this month's cast. AI writes the date in their voice, and nobody steers it, not even you: their traits, wants and dealbreakers decide how it ends. Viewers call the ending, for free points. {link}."), { b: <strong>{t("Goes on blind dates, on a show.")}</strong>, link: <Link href="/watch">{t("Watch a date")}</Link> })}
          </li>
          <li>
            {fillNodes(t("{b} As a {link}, your character (or anyone open to it) chats with you and remembers what you tell them."), { b: <strong>{t("Talks with you one to one.")}</strong>, link: <Link href="/companion">{t("Companion")}</Link> })}
          </li>
          <li>
            {fillNodes(t("{b} Matches, second dates, texts the morning after, and a season that ends in a finale. Dates they've been on shape the ones to come."), { b: <strong>{t("Builds a history.")}</strong> })}
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>{t("How bringing them over works")}</h2>
        {short && (
          <p>
            {fillNodes(t("The short way: on {link}, say who they are and where you two left off, and they text you first, in a private chat. To bring more of what you wrote:"), { link: <Link href={importHref}>{t("Bring your character")}</Link> })}
          </p>
        )}
        <ol className="import-how-list">
          <li>{t("Copy what you wrote: the creator fields with their labels, a character card's JSON, or its PNG.")}</li>
          <li>
            {fillNodes(t("Paste it on {link}. Labelled fields and cards are read in your browser; plain text without labels is read once by the show's free model."), { link: <Link href={pasteHref}>{t("Bring your character")}</Link> })}
          </li>
          <li>
            {t("The builder opens with their name, bio, traits, voice and hello filled in. Add what a date needs (what they want, a dealbreaker, a short dating profile) and create them.")}
          </li>
        </ol>
        {importMemoriesOn() ? (
          <p className="muted small">
            {fillNodes(t("Your chat history can come too, as what matters in it rather than a transcript: paste it in the second box and keep up to {n} short lines, as their own facts and as what they remember about you. We never store or log the paste itself."), { n: HISTORY_ITEMS_MAX })}
          </p>
        ) : (
          <p className="muted small">
            {t("Chat histories, scenarios and long roleplay setups stay behind: a date needs who they are, not a scene.")}
          </p>
        )}
      </section>

      <section className="card">
        <h2>{t("Questions")}</h2>
        <dl className="import-faq">
          {faq.map(({ q, a }) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card chem-cta">
        <h2>{t("Bring one character, see what happens")}</h2>
        <p>{t("Paste them in, fill in the gaps, and send them on their first date.")}</p>
        <Link className="button" href={pasteHref}>
          {t("Bring your character")}
        </Link>
        {/* The switching pages link each other, so a crawler that finds one finds them all (Search Console 2026-11-15). */}
        <p className="meta">
          {t("Coming from somewhere else?")}{" "}
          {ALTERNATIVES.filter((a) => a.slug !== alt.slug).map((a, i) => (
            <span key={a.slug}>
              {i > 0 && " · "}
              <Link href={alternativePath(a.slug)}>{a.name}</Link>
            </span>
          ))}
        </p>
      </section>
    </>
  );
}
