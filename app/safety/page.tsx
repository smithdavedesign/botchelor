import type { Metadata } from "next";
import Link from "next/link";
import { CRISIS_RESOURCES, referralsShown, type CrisisLine } from "@/lib/crisis";
import { getDb } from "@/lib/db";
import { pageMetadata } from "@/lib/seo";
import { stepInOpen } from "@/lib/step-in";
import { bringOn } from "@/lib/bring";
import { companionOpen } from "@/lib/companion-shared";
import { getLocale, getT, getMetaT } from "@/lib/i18n/server";
import { helpLinks } from "@/app/helpLinks";
import { HURT_RESOURCES, nearestFirst, UNDER_18_LINES } from "@/lib/help-lines";

// The live-date and companion paragraphs follow their switches (STEP_IN_OPEN, COMPANION_OPEN), read when the page is served.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();

  return pageMetadata({
  title: t("Safety and self-harm protocol · Botchelor"),
  description: t("Botchelor's characters are AI. What happens when someone's words suggest they might hurt themselves, and where to get help."),
  path: "/safety",
});
}

/**
 * The published self-harm protocol (New York's AI companion law; California SB 243; from 2027-01-01 Washington ch. 168
 * Laws of 2026 and Oregon ch. 85 Oregon Laws 2026), and the AI disclosure it rests on. The same text as
 * docs/safety-protocol.md; lib/crisis.ts does what it says. The legal pages link here. Washington and Oregon also ask
 * for last calendar year's number of crisis referrals in public: it's read from crisis_referrals as the page is served.
 */
export default async function SafetyPage() {
  const t = await getT();
  const locale = await getLocale();
  const liveDates = stepInOpen();
  const companions = companionOpen();
  // Last calendar year's referrals (UTC, as they're counted). Left out when it can't be read: no number beats a wrong one.
  const year = new Date().getUTCFullYear() - 1;

  const shown = await getDb()
    .then((db) => referralsShown(db, year))
    .catch(() => null);

  const lines = (help: readonly Pick<CrisisLine, "region" | "how">[]) => (
    <ul className="safety-help-lines">
      {nearestFirst(help, locale).map((l) => (
        <li key={l.region}>
          <strong>{t(l.region)}</strong>
          <span>{helpLinks(t(l.how))}</span>
        </li>
      ))}
    </ul>
  );

  // It says nothing about them is recorded, so nothing pressed on it is logged (app/engagement.ts, data-private).
  return (
    <article className="legal-page" data-private>
      <h1>{t("Safety")}</h1>

      {/* Help first (2026-11-13 live review: it sat under the protocol, ~1,000px down, on the one page someone in distress
          may open). The same lines lib/crisis.ts shows in the app; the legal pages link here as /safety#help. */}
      <section className="card safety-help" id="help" aria-labelledby="help-title">
        <h2 id="help-title">{t("Where to get help")}</h2>
        <p className="muted small">{t("Free, any hour. If you're in danger right now, call your local emergency number.")}</p>
        {lines(CRISIS_RESOURCES.lines)}
      </section>

      {/* Whoever said they're under 18 is sent here (app/safetyLink.tsx). */}
      <section className="card safety-help" id="under-18" aria-labelledby="under-18-title">
        <h2 id="under-18-title">{t("If you're under 18")}</h2>
        <p className="muted small">{t("These lines are for children and teenagers, and their help is free.")}</p>
        {lines(UNDER_18_LINES)}
      </section>

      {/* The card under a companion's reply to somebody who was hurt links here (lib/help-lines.ts). */}
      <section className="card safety-help" id="hurt" aria-labelledby="hurt-title">
        <h2 id="hurt-title">{t("If somebody hurt you")}</h2>
        <p className="muted small">
          {t("It isn't your fault, whoever did it and however long ago it was. These people know about exactly this, and their help is free. If you're in danger right now, call your local emergency number.")}
        </p>
        {lines(HURT_RESOURCES.lines)}
        {companions && (
          <p className="muted small">
            {t("When you tell a companion about it, they put everything else aside, and these lines stand under their reply. What the two of you say about it is left out of what the character remembers about you, out of its pictures and suggestions, and out of your list of chats, since somebody else may see your phone. Later the character knows only that you told them. A button under the reply deletes all of it, and replies about it aren't counted.")}
          </p>
        )}
      </section>

      <h2 id="ai">{t("You're talking with AI")}</h2>
      <p>
        {t("Every character on Botchelor, on the show and in After Dark, is fictional and written by an AI model, and so is every date, text, picture, video and voice. No person is on the other side of a character's messages. The site says so where you meet them, and every generated picture carries a machine-readable “AI-generated” mark.")}
      </p>
      <p>
        {t("Botchelor is for adults (18 and over). AI companion chatbots may not be suitable for some minors.")}
      </p>

      <h2 id="self-harm">{t("Self-harm protocol")}</h2>
      <p>
        {helpLinks(t("When you type to or about a character (a text's nudge, a note, a date's note, an After Dark steer or whisper, or an agent's text over MCP), your own words are checked against a short, conservative list of phrases that clearly say someone wants to hurt or kill themselves; the characters' own lines are never checked, so fiction doesn't set it off. If yours match, we show crisis resources right away, alongside whatever you were doing (nothing is blocked): in the US, call or text 988; in the UK and Ireland, call Samaritans on 116 123; anywhere else, findahelpline.com lists free helplines. We record nothing about you when this happens beyond an anonymous count that it happened. If you're in danger right now, call your local emergency number."))}
      </p>
      {liveDates && (
        <p id="live-dates">
          {t("On a live date, where you step in and talk with a cast member yourself, we do more. The character says it's an AI character at the start, every few lines and when you come back after a break, and the screen says so the whole time. Your lines are checked as above, and lines that might mean the same thing are checked again by a small AI model. If either check matches, the date pauses: the character says nothing more, the same crisis resources appear, and the date carries on only if you choose. The character's own lines are checked too, so it never talks about wanting to hurt itself. We count how often the resources were shown, by day, with nothing about who or what was said.")}
        </p>
      )}

      {companions && (
        <p id="companions">
          {t("Companions, where you talk one to one with a character, work the same way. The conversation starts with a line saying the character is AI and not a real person, and it says so again when you come back after a break and every three hours you keep talking. Every message you send, in texts or in a scene, and anything you write into what it remembers about you, is checked as on a live date, before the character sees it. If a check matches, the conversation pauses with the crisis resources, nothing you wrote there is kept, and the character says nothing more until you choose to carry on. The character's replies are checked too, and it is told to put your safety ahead of staying in character. A companion never keeps notes about your mental health, and you can see, change or delete everything it remembers about you.")}
        </p>
      )}

      {companions && (
        <p id="again">
          {helpLinks(t("If a conversation with a companion pauses a second time within a day, the help says more: it asks you to reach a person now, and adds lines you can write to if calling is too much (in the US, text HOME to 741741; in the UK, text SHOUT to 85258; in Ireland, text HELLO to 50808). To know that it's the second time, we keep the time of the pause with that conversation while it's paused and for up to two days after: a time, never what you wrote."))}
        </p>
      )}

      {(liveDates || companions) && (
        <p id="eating">
          {t("Eating disorders are part of this protocol. On a live date or with a companion, words about starving yourself, making yourself sick after eating or an eating disorder are read like the lines above, and the same help is shown.")}
        </p>
      )}

      {bringOn() && (
        <p id="bringing">
          {t("When you bring a character here from another app, what you write about them and the two of you is checked the same way. If a check matches, the crisis resources appear and those words aren't kept. If what's left is enough to make the character, they're kept, and your conversation with them opens paused.")}
        </p>
      )}

      {shown !== null && (
        <p id="count">
          {shown === 1
            ? t("In {year}, crisis resources were shown once across Botchelor. That is every time the help above appeared for anybody, anywhere, in that calendar year, counted with nothing about who.", { year })
            : t("In {year}, crisis resources were shown {n} times across Botchelor. That is every time the help above appeared for anybody, anywhere, in that calendar year, counted with nothing about who.", { year, n: shown })}
          {year === 2026 && <> {t("Some parts of the site began counting on November 8, 2026.")}</>}
        </p>
      )}

      <p>
        <a href="#help">{t("Where to get help")}</a> · <Link href="/">{t("Back to the show")}</Link>
      </p>
    </article>
  );
}
