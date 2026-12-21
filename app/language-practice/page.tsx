import type { Metadata } from "next";
import Link from "next/link";
import FaceRibbon from "@/app/FaceRibbon";
import { PRACTICE_LANG_CODES, PRACTICE_LANGS } from "@/lib/companion-practice";
import { getMetaT, getT } from "@/lib/i18n/server";
import { NotInStoreApp } from "@/app/StoreApp";
import { pageMetadata } from "@/lib/seo";

const PATH = "/language-practice";
/** The worked example: Spanish in every language, since it's the thing being shown (the slip is ser for estar). */
const EXAMPLE = { you: "Hola! Yo soy muy cansado hoy.", them: "¿Cansado? Pobre. Cuéntame, ¿qué pasó hoy? Yo te escucho, y luego te hago reír." };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
    title: t("Practise a language by texting someone who flirts back · Botchelor"),
    description: t("Pick a language and a character from the show. They text you in it at your level, with a short note under each reply: the fix for a slip, or a word explained. Spanish, French, Japanese, Korean and more."),
    path: PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
  });
}

/**
 * Practise a language with a companion (lib/companion-practice.ts): what it is, one worked example, and the way in. The
 * example is written by hand in Spanish and stays in Spanish in every language: it's the thing being shown.
 */
export default async function LanguagePracticePage() {
  const t = await getT();
  return (
    <>
      <section className="card ship-tool">
        <p className="kicker">{t("Companions")}</p>
        <h1>{t("Flirt your way through a new language")}</h1>
        <p className="lede">
          {t("Pick a language and someone from the show. They text you in it at your level, and under each reply there's one short note: the fix for a slip you made, or a word they just used.")}
        </p>
        <div className="practice-demo" aria-label={t("An example, in Spanish")}>
          <p className="practice-demo-you" lang="es">{EXAMPLE.you}</p>
          <p className="practice-demo-them" lang="es">{EXAMPLE.them}</p>
          <p className="practice-note">
            <span aria-hidden>✎ </span>
            {t("\"Estoy cansado\": being tired is how you are today, not who you are, so it takes estar, not ser.")}
          </p>
        </div>
        <p className="cta-row">
          <Link className="button" href="/companion" data-track="language-practice-pick">
            {t("Pick who to text")}
          </Link>
          <Link className="button secondary" href="/quiz" data-track="language-practice-quiz">
            {t("Find your type first")}
          </Link>
        </p>
        <p className="muted small">{t("Turn it on in a chat's Settings, under \"Practise a language\". It's part of the Companion Plan.")}</p>
      </section>

      <section className="card">
        <FaceRibbon t={t} title={t("Who you could be texting")} />
        <h2>{t("How it works")}</h2>
        <ul className="ship-how-list">
          <li>{t("You choose the language and say how good you are: just starting, getting by, or pretty good. A beginner gets short, simple sentences; someone further on gets the real thing, expressions and all.")}</li>
          <li>{t("They stay themselves. The same person who was on last night's date, with the same humour and the same memory of what you told them, only in the language you're learning.")}</li>
          <li>{t("One note a reply, never a lesson. If you slipped, it shows the fixed version and a few words on why. If you didn't, it explains one thing they said.")}</li>
          <li>{t("Write back in your own language whenever you're stuck. They'll carry on in the one you're learning.")}</li>
        </ul>
        <h2>{t("Languages")}</h2>
        <p className="practice-langs">
          {PRACTICE_LANG_CODES.map((l) => (
            <span key={l} className="chip" lang={l}>
              {PRACTICE_LANGS[l]}
            </span>
          ))}
        </p>
        <p className="muted small">
          {t("Everyone on Botchelor is a fictional adult played by AI, and a note can be wrong now and then, as a friend's can. It's practice, not a course.")}{" "}
          <NotInStoreApp>
            <Link href="/pricing">{t("See the Companion Plan")}</Link>
          </NotInStoreApp>
        </p>
      </section>
    </>
  );
}
