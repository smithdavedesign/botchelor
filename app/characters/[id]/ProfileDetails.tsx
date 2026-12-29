import { FACT_IDEAS, promptLabel, SAMPLE_LINES, TEXT_DETAILS, type CharacterExtras } from "@/lib/extras";
import { kindLabel, kindName } from "@/lib/kinds";
import { tellRows } from "@/lib/tell-lines";
import { wholeSentences } from "@/lib/whole-sentences";
import type { ReactNode } from "react";
import IncomingText from "@/app/companion/IncomingText";
import type { Locale } from "@/lib/i18n/locales";
import { english, type T } from "@/lib/i18n/translate";
import { labelIn, midSentence, rowIn } from "@/lib/i18n/words";

type Row = [label: string, value: string];

/** The rows somebody filled in. */
const filled = (rows: [string, string | undefined][]): Row[] => rows.filter((r): r is Row => Boolean(r[1]));

/** A fact's label: one of the builder's ideas in the reader's language, words of its maker's own as they wrote them. */
const factLabel = (label: string, t: T): string => (FACT_IDEAS.some((idea) => idea === label) ? t(label) : label);

function Facts({ rows }: { rows: readonly Row[] }) {
  if (!rows.length) return null;
  return (
    <dl className="profile-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A character's optional details, laid out like a dating profile (lib/extras.ts), their past first. Only what was filled
 * in, and no card at all when the one above it (page.tsx) has said everything there is. `name` and `pronouns` are the
 * character's, for their tells ("When he's nervous", lib/tell-lines.ts).
 */
export default function ProfileDetails({
  extras: e,
  owner = false,
  name = "",
  pronouns = null,
  hello = null,
  t = english,
  locale = "en",
}: {
  extras: CharacterExtras;
  owner?: boolean;
  name?: string;
  pronouns?: string | null;
  /**
   * Their face, for "How they say hello" as a text arriving from them (the 2026-11-28 showcase pass), and the way to
   * answer it when this viewer may text them (a Reply button, or a sign-in link); null: no button.
   */
  hello?: { id: string; hue: number | null; portrait: string | null; reply: ReactNode | null } | null;
  /** The page's language (docs/i18n.md). */
  t?: T;
  locale?: Locale;
}) {
  const facts = (e.facts ?? []).filter((f) => owner || !f.private);
  // What they're here for, their type, sign, love language and interests are the basics on the card above (page.tsx).
  // Not "🧑 Human", the default nearly everyone has (2026-11-28 design audit: it read odd on an AI cast member's page).
  const drawnTo = rowIn(locale, (e.drawn_to ?? []).map((k) => midSentence(locale, t(kindName(k, "many")))));
  const chips = [e.kind === "human" ? null : kindLabel(e, t), drawnTo ? `💘 ${t("Into {kinds}", { kinds: drawnTo })}` : null].filter((c): c is string => Boolean(c));
  const prompts = e.prompts ?? [];
  const details = filled([
    [t("Their world"), e.world],
    [t("Who they'd bring home"), e.family],
    [labelIn(t, TEXT_DETAILS.style), e.style],
    [t("Signature item"), e.signature_item],
    [t("Quirk"), e.quirk],
    [t("Catchphrase"), e.catchphrase],
    [t("Hidden talent"), e.hidden_talent],
    [t("Pet peeve"), e.pet_peeve],
    [t("Guilty pleasure"), e.guilty_pleasure],
    [t("Go-to order"), e.go_to_order],
    [t("Walk-on music"), e.walk_on_music],
  ]);
  const spoken = Object.keys(e.lines ?? {}).length > 0 || (e.never_says ?? []).length > 0;
  const tells = e.tells ? tellRows(e.tells, pronouns, name, e.language, t) : [];
  const onADate = filled([
    [t("Ideal first date"), e.ideal_first_date],
    [`💚 ${t("Green flag")}`, e.green_flag],
    [`🚩 ${t("Red flag they ignore")}`, e.red_flag],
  ]);

  if (!e.backstory && !spoken && ![chips, prompts, details, tells, facts, onADate].some((part) => part.length)) return null;

  return (
    <section className="card profile-details">
      <h2>{t("The profile")}</h2>
      {e.backstory && (
        <div className="profile-story">
          <h3>{t("Backstory")}</h3>
          <p>{wholeSentences(e.backstory, TEXT_DETAILS.backstory.max)}</p>
        </div>
      )}
      {chips.length > 0 && (
        <ul className="chips">
          {chips.map((c) => (
            <li className="chip" key={c}>
              {c}
            </li>
          ))}
        </ul>
      )}

      {prompts.length > 0 && (
        <div className="profile-prompts">
          {prompts.map((p) => (
            <figure key={p.id} className="profile-prompt">
              <figcaption>{t(promptLabel(p.id))}</figcaption>
              <blockquote>{p.answer}</blockquote>
            </figure>
          ))}
        </div>
      )}

      <Facts rows={details} />

      {spoken ? (
        <>
          <h3 className="section">{t("In their own words")}</h3>
          {hello && e.lines?.hello && (
            <IncomingText id={hello.id} name={name} hue={hello.hue} portrait={hello.portrait} lines={[e.lines.hello]} meta={t("How they say hello")} className="is-light profile-hello">
              {hello.reply}
            </IncomingText>
          )}
          <div className="profile-prompts">
            {SAMPLE_LINES.filter((l) => e.lines?.[l.id] && !(hello && l.id === "hello")).map((l) => (
              <figure key={l.id} className="profile-prompt">
                <figcaption>{t(l.label)}</figcaption>
                <blockquote>{e.lines![l.id]}</blockquote>
              </figure>
            ))}
          </div>
          {e.never_says?.length ? (
            <p className="muted">
              <strong>{t("Would never say:")}</strong> {rowIn(locale, e.never_says.map((x) => t("“{word}”", { word: x })))}
            </p>
          ) : null}
        </>
      ) : null}

      {tells.length > 0 && (
        <>
          <h3 className="section">{t("Their tells")}</h3>
          <Facts rows={tells} />
        </>
      )}

      {facts.length > 0 && (
        <>
          <h3 className="section">{t("More about them")}</h3>
          <dl className="profile-facts">
            {facts.map((f, i) => (
              <div key={`${f.label}-${i}`}>
                <dt>
                  {factLabel(f.label, t)}
                  {f.private && (
                    <span className="muted" title={t("Private: only you see this. It shapes them on dates and is never shown or said outright.")}>
                      {" "}
                      🔒
                    </span>
                  )}
                </dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
          {owner && facts.some((f) => f.private) && <p className="muted small">🔒 {t("Private facts are yours alone: they shape your character on dates and never appear on the card.")}</p>}
        </>
      )}

      {onADate.length > 0 && (
        <>
          <h3 className="section">{t("On a date")}</h3>
          <Facts rows={onADate} />
        </>
      )}
    </section>
  );
}
