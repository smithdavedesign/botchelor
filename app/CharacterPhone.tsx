import IntentLink from "@/app/IntentLink";
import Avatar from "@/app/Avatar";
import When from "@/app/When";
import type { CharacterPhoneView } from "@/lib/character-phone";
import CharacterPhoneHear from "./CharacterPhoneHear";
import { english, type T } from "@/lib/i18n/translate";

/**
 * The top of the home page for someone with a character (lib/character-phone.ts): their character's phone. Its last
 * texts to them (a tap opens the thread), the open question as chips that lead into the thread, what is next for the
 * character, and one action. Their other characters are a row under it, each a way into its own thread.
 *
 * A server component: the only script is the "Hear from" button (./CharacterPhoneHear.tsx). Nothing here books or
 * sends anything but that button, and that button is the one the verdict card already has.
 */
/** `t`: the page's translator (docs/i18n.md); English when none is passed. */
export default function CharacterPhone({ phone, t = english }: { phone: CharacterPhoneView; t?: T }) {
  const { character: c, first } = phone;
  const texts = (
    <ol className="char-phone-texts">
      {phone.texts.map((m) => (
        <li key={m.id} className={`chat-bubble${m.photo ? " char-phone-photo" : ""}`}>
          {m.photo && <span aria-hidden="true">📷 </span>}
          {m.text}
        </li>
      ))}
    </ol>
  );
  return (
    <section id="phone" className="card char-phone" aria-labelledby="char-phone-title" data-track-area="home-phone">
      <header className="char-phone-head">
        <Avatar seed={c.id} name={c.name} hue={c.hue} portraitSrc={c.portrait} size={56} round eager />
        <div className="char-phone-who">
          <p className="kicker">{t("Your character")}</p>
          <h2 id="char-phone-title">{c.name}</h2>
        </div>
        {phone.unread && (
          <span className="char-phone-new">
            <span className="char-phone-dot" aria-hidden="true" />
            {t("New text")}
          </span>
        )}
      </header>

      <div className="char-phone-screen">
        {phone.texts.length > 0 ? (
          phone.threadHref ? (
            <IntentLink className="char-phone-thread" href={phone.threadHref} aria-label={t("Open {name}'s texts", { name: first })} data-track="home-phone-thread">
              {texts}
              <span className="char-phone-when muted">
                <When iso={phone.texts[phone.texts.length - 1].at} />
              </span>
            </IntentLink>
          ) : (
            texts
          )
        ) : (
          <p className="char-phone-empty muted">{phone.empty}</p>
        )}
        {phone.chips.length > 0 && (
          // The question as chips (lib/companion-offers.ts): each leads into the thread, where the tap does the thing.
          <div className="char-phone-chips" role="group" aria-label={t("What {name} is asking", { name: first })}>
            {phone.chips.map((chip) => (
              <IntentLink key={chip.label} className="chip char-phone-chip" href={chip.href} data-track="home-phone-chip">
                {chip.label}
              </IntentLink>
            ))}
          </div>
        )}
      </div>

      {phone.next.length > 0 && (
        <ul className="list char-phone-next" aria-label={t("What's next for {name}", { name: first })}>
          {phone.next.map((n) => (
            <li key={n.key}>
              <span className="char-phone-next-label" aria-hidden="true">
                {t("Next")}
              </span>
              <span>
                {n.href ? (
                  <IntentLink href={n.href} data-track={`home-phone-next-${n.key}`}>
                    {n.text}
                  </IntentLink>
                ) : (
                  n.text
                )}
                {n.at && (
                  <>
                    {" "}
                    <When iso={n.at} style="date" />
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="cta-row char-phone-actions">
        {phone.action.kind === "hear" ? (
          <CharacterPhoneHear episodeId={phone.action.episodeId} label={phone.action.label} />
        ) : (
          <IntentLink className="button" href={phone.action.href} data-track={`home-phone-${phone.action.kind}`}>
            {phone.action.label}
          </IntentLink>
        )}
        {/* The quieter second: "Hear from" beside "Watch" (the date comes first), else the thread. */}
        {phone.secondary &&
          (phone.secondary.kind === "hear" ? (
            <CharacterPhoneHear episodeId={phone.secondary.episodeId} label={phone.secondary.label} quiet />
          ) : (
            <IntentLink className="button-ghost" href={phone.secondary.href} data-track="home-phone-thread">
              {phone.secondary.label}
            </IntentLink>
          ))}
      </p>

      {phone.others.length > 0 && (
        <nav className="char-phone-others" aria-label={t("Your other characters")}>
          <span className="muted small">{t("Your other characters")}</span>
          <ul className="list">
            {phone.others.map((o) => (
              <li key={o.character.id}>
                <IntentLink href={o.href} data-track="home-phone-other">
                  <Avatar seed={o.character.id} name={o.character.name} hue={o.character.hue} portraitSrc={o.character.portrait} size={32} round decorative />
                  <span>{o.character.name.trim().split(/\s+/)[0]}</span>
                  {o.unread && <span className="char-phone-dot" role="img" aria-label={t("New text")} />}
                </IntentLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </section>
  );
}
