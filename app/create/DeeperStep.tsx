"use client";

import { useT } from "@/app/I18nProvider";
import { msg, type Vars } from "@/lib/i18n/translate";
import {
  BAGGAGE_IDEAS,
  BAGGAGE_MAX,
  HIDING_CHARS,
  HIDING_IDEAS,
  HOT_TAKE_CHARS,
  HOT_TAKE_IDEAS,
  MAX_HIDING,
  MAX_HOT_TAKES,
  MOODS,
  WINS_THEM_OVER_IDEAS,
  WINS_THEM_OVER_MAX,
  type CharacterExtras,
} from "@/lib/extras";
import type { SetExtras } from "./DetailsStep";
import { FieldIssue, invalidProps, useIssues } from "./FieldIssue";
import DepthMeter from "./DepthMeter";
import DialsField from "./DialsField";
import TemperamentField from "./TemperamentField";

/** What the step says about them: with their name in it, and for a character who has none yet. */
const SAYS = {
  intro: [msg("What makes a date with {name} more than small talk. Every answer is used on their dates; skip any of it."), msg("What makes a date with them more than small talk. Every answer is used on their dates; skip any of it.")],
  further: [msg("Where a date with {name} goes further"), msg("Where a date with them goes further")],
  opening: [msg("An opening line: how {name} says hello, the first thing a date hears."), msg("An opening line: how they say hello, the first thing a date hears.")],
  scenario: [msg("A scenario: {name}'s ideal first date, a scene their dates can start from."), msg("A scenario: their ideal first date, a scene their dates can start from.")],
  secrets: [
    msg("{n} things {name} is hiding, below: each one a date draws out comes out on air, so their story unfolds over dates."),
    msg("{n} things they're hiding, below: each one a date draws out comes out on air, so their story unfolds over dates."),
  ],
  takes: [
    msg("Opinions {name} really holds. On a date they argue for them, and when one collides with the other person's, the night has a fight worth watching. On their card."),
    msg("Opinions they really hold. On a date they argue for them, and when one collides with the other person's, the night has a fight worth watching. On their card."),
  ],
  hiding: [
    msg("🔒 Only {name} knows. They guard these on every date, hint and dodge; when a date really draws one out, it slips, and shows on their page once that date airs."),
    msg("🔒 Only they know. They guard these on every date, hint and dodge; when a date really draws one out, it slips, and shows on their page once that date airs."),
  ],
  slipped: [
    msg("A secret that's already slipped out on one of {name}'s dates can't be taken back: it stays out, even if you change or remove it here."),
    msg("A secret that's already slipped out on one of their dates can't be taken back: it stays out, even if you change or remove it here."),
  ],
  baggage: [
    msg("🔒 Only {name} knows. It shapes how fast they open up and what makes them flinch, and comes out only if a date earns it."),
    msg("🔒 Only they know. It shapes how fast they open up and what makes them flinch, and comes out only if a date earns it."),
  ],
  wins: [
    msg("🔒 Only {name} knows. They never ask for it; when the other person does it, it lands, and it counts when {name} decides about a second date."),
    msg("🔒 Only they know. They never ask for it; when the other person does it, it lands, and it counts when they decide about a second date."),
  ],
  mood: [
    msg("How {name} plays a date. When the other person plays it the other way, the date makes something of it. On their card."),
    msg("How they play a date. When the other person plays it the other way, the date makes something of it. On their card."),
  ],
} as const;

/**
 * "Go deeper" (optional, David 2026-11-01): what makes a date with them more than small talk. Each one is used on their
 * dates, and the step says how:
 *   - hot takes (extras.hot_takes, public): opinions they argue for; two that collide become the night's friction.
 *   - what they're hiding (their own secrets, lib/cast-secrets.ts, private): carried onto each date to guard or hint at;
 *     one a date draws out of them slips, and shows as out on their page once that date airs.
 *   - their last relationship and what really wins them over (extras.baggage / wins_them_over, private): how fast they
 *     open up, and what lands on them when the other does it.
 *   - fun or serious (extras.mood, on the card): how they play a date; a mismatch is planned in.
 * Every list grows from blank rows or the idea chips, which only ever fill a blank. Nothing here is needed to save.
 *
 * It opens with where a date goes further (PRD styles-and-storylines phase 6): an opening line (Voice's hello), a
 * scenario (Dating profile's ideal first date) and three secrets that come out over dates, each ticked once written,
 * and the sheet's length against the 400–999-word sweet spot (app/create/DepthMeter.tsx).
 */
export default function DeeperStep({
  extras,
  setExtras,
  hiding,
  setHiding,
  hidingOut = [],
  name,
  words,
  jump,
}: {
  extras: CharacterExtras;
  setExtras: SetExtras;
  hiding: string[];
  setHiding: (next: string[]) => void;
  /** Editing: the secrets that already slipped out on a date. They stay, whatever the list says (setOwnSecrets). */
  hidingOut?: string[];
  name: string;
  /** The whole sheet's length in words (lib/sheet-words.ts). */
  words: number;
  /** Opens the step that holds a suggestion (the wizard's own step change). */
  jump?: (to: "voice" | "details") => void;
}) {
  const t = useT();
  const who = name.trim().split(/\s+/)[0];
  const say = ([named, unnamed]: readonly [string, string], vars?: Vars) => t(who ? named : unnamed, { name: who, ...vars });
  const takes = extras.hot_takes ?? [];
  const setTakes = (next: string[]) => setExtras((p) => ({ ...p, hot_takes: next.length ? next : undefined }));
  const setText = (k: "baggage" | "wins_them_over", v: string) => setExtras((p) => ({ ...p, [k]: v || undefined }));
  const secrets = hiding.filter((h) => h.trim()).length;
  const further: { done: boolean; what: string; to?: { step: "voice" | "details"; label: string } }[] = [
    { done: Boolean(extras.lines?.hello?.trim()), what: say(SAYS.opening), to: { step: "voice", label: t("Write it in Voice") } },
    { done: Boolean(extras.ideal_first_date?.trim()), what: say(SAYS.scenario), to: { step: "details", label: t("Write it in Dating profile") } },
    { done: secrets >= MAX_HIDING, what: say(SAYS.secrets, { n: MAX_HIDING }) },
  ];

  return (
    <fieldset className="wizard-fields deeper">
      <legend className="wizard-legend">{t("Go deeper (optional)")}</legend>
      <p className="muted">{say(SAYS.intro)}</p>

      <div className="deeper-further">
        <p className="deeper-further-title">{say(SAYS.further)}</p>
        <ul className="deeper-further-list">
          {further.map((f) => (
            <li key={f.what} data-done={f.done ? "yes" : "no"}>
              <span aria-hidden>{f.done ? "✓" : "○"}</span> <span className="sr-only">{f.done ? t("Done:") : t("To do:")} </span>
              {f.what}{" "}
              {!f.done && f.to && jump && (
                <button type="button" className="link-button" onClick={() => jump(f.to!.step)}>
                  {f.to.label}
                </button>
              )}
            </li>
          ))}
        </ul>
        <DepthMeter words={words} />
      </div>

      <ListField
        icon="🔥"
        title={t("Hot takes")}
        hint={say(SAYS.takes)}
        items={takes}
        set={setTakes}
        max={MAX_HOT_TAKES}
        maxLength={HOT_TAKE_CHARS}
        ideas={HOT_TAKE_IDEAS}
        placeholder={t("e.g. {example}", { example: t(HOT_TAKE_IDEAS[0]) })}
        field="hot_take"
        words={{ ideas: t("Hot takes ideas"), row: (n) => t("hot take {n}", { n }), remove: (n) => t("Remove hot take {n}", { n }), add: t("+ Add a hot take") }}
      />

      <ListField
        icon="🤫"
        title={t("What they're hiding")}
        hint={say(SAYS.hiding)}
        items={hiding}
        set={setHiding}
        max={MAX_HIDING}
        maxLength={HIDING_CHARS}
        ideas={HIDING_IDEAS}
        placeholder={t("e.g. {example}", { example: t(HIDING_IDEAS[0]) })}
        field="hiding"
        words={{ ideas: t("What they're hiding ideas"), row: (n) => t("secret {n}", { n }), remove: (n) => t("Remove secret {n}", { n }), add: t("+ Add a secret") }}
        locked={hidingOut}
        lockedNote={say(SAYS.slipped)}
      />

      <TextField
        icon="💔"
        title={t("Their last relationship")}
        hint={say(SAYS.baggage)}
        value={extras.baggage ?? ""}
        set={(v) => setText("baggage", v)}
        maxLength={BAGGAGE_MAX}
        ideas={BAGGAGE_IDEAS}
        ideasLabel={t("Their last relationship ideas")}
        field="baggage"
        placeholder={t("e.g. {example}", { example: t("Engaged once, for eleven days.") })}
      />

      <TextField
        icon="💘"
        title={t("What really wins them over")}
        hint={say(SAYS.wins)}
        value={extras.wins_them_over ?? ""}
        set={(v) => setText("wins_them_over", v)}
        maxLength={WINS_THEM_OVER_MAX}
        ideas={WINS_THEM_OVER_IDEAS}
        ideasLabel={t("What really wins them over ideas")}
        field="wins_them_over"
        placeholder={t("e.g. {example}", { example: t("Someone who's kind to the waiter.") })}
      />

      <DialsField extras={extras} setExtras={setExtras} who={who} />

      <TemperamentField extras={extras} setExtras={setExtras} who={who} />

      <fieldset className="deeper-group drawn-to">
        <legend>🎲 {t("Here for fun, or taking it seriously?")}</legend>
        <p className="muted small">{say(SAYS.mood)}</p>
        <ul className="chips">
          {MOODS.map((m) => {
            const on = extras.mood === m.id;

            return (
              <li key={m.id}>
                <button
                  type="button"
                  name={`mood_${m.id}`}
                  className={on ? "chip chip-on" : "chip"}
                  aria-pressed={on}
                  onClick={() => setExtras((p) => ({ ...p, mood: on ? undefined : m.id }))}
                >
                  {t(m.label)}
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>
    </fieldset>
  );
}

/** What a list's parts are called: the idea chips together, a row by its number, its Remove, and the button that adds one. */
type ListWords = { ideas: string; row: (n: number) => string; remove: (n: number) => string; add: string };

/** A short list (hot takes, secrets): a row each, idea chips that fill the first blank (or add one), up to `max`. */
function ListField({
  icon,
  title,
  hint,
  items,
  set,
  max,
  maxLength,
  ideas,
  placeholder,
  field,
  words,
  locked = [],
  lockedNote,
}: {
  icon: string;
  title: string;
  hint: string;
  items: string[];
  set: (next: string[]) => void;
  max: number;
  maxLength: number;
  ideas: readonly string[];
  placeholder: string;
  field: string;
  words: ListWords;
  /** Rows that can't change (a secret already out): shown read-only, with no Remove. */
  locked?: readonly string[];
  lockedNote?: string;
}) {
  const t = useT();
  const issue = useIssues();
  const isLocked = (item: string) => locked.some((l) => l.trim().toLowerCase() === item.trim().toLowerCase());
  const used = new Set(items.map((item) => item.trim().toLowerCase()));
  const blank = items.findIndex((item) => !item.trim());
  const full = blank < 0 && items.length >= max;

  const addIdea = (idea: string) => {
    if (blank >= 0) set(items.map((item, i) => (i === blank ? idea : item)));
    else if (items.length < max) set([...items, idea]);
  };

  return (
    <fieldset className="deeper-group">
      <legend>
        {icon} {title}
      </legend>
      <p className="muted small">{hint}</p>
      {locked.length > 0 && lockedNote && (
        <p className="muted small deeper-locked" role="note">
          {lockedNote}
        </p>
      )}
      <div className="chips" role="group" aria-label={words.ideas}>
        {ideas
          .map((idea) => t(idea))
          .filter((idea) => !used.has(idea.toLowerCase()))
          .slice(0, 4)
          .map((idea) => (
            <button key={idea} type="button" className="look-chip" disabled={full} onClick={() => addIdea(idea)}>
              + {idea}
            </button>
          ))}
      </div>
      <ul className="fact-list">
        {items.map((item, i) => (
          <li key={i} className="fact-row deeper-row">
            <label className="detail-field">
              <span className="sr-only">{words.row(i + 1)}</span>
              <input
                type="text"
                name={`${field}_${i}`}
                maxLength={maxLength}
                placeholder={placeholder}
                value={item}
                readOnly={isLocked(item)}
                onChange={(e) => set(items.map((x, j) => (j === i ? e.target.value : x)))}
                {...invalidProps(issue(`${field}_${i}`), `${field}_${i}`)}
              />
              <FieldIssue k={`${field}_${i}`} />
            </label>
            {isLocked(item) ? (
              <span className="muted small">{t("🔓 Out on a date")}</span>
            ) : (
              <button type="button" className="link-button danger" aria-label={words.remove(i + 1)} onClick={() => set(items.filter((_, j) => j !== i))}>
                {t("Remove")}
              </button>
            )}
          </li>
        ))}
      </ul>
      <p>
        <button type="button" className="secondary small" disabled={items.length >= max} onClick={() => set([...items, ""])}>
          {words.add}
        </button>{" "}
        <span className="muted small" role="status">
          {t("{n} of {max}", { n: items.filter((item) => item.trim()).length, max })}
        </span>
      </p>
    </fieldset>
  );
}

/** One private line with its idea chips (shown only while it's blank). */
function TextField({
  icon,
  title,
  hint,
  value,
  set,
  maxLength,
  ideas,
  ideasLabel,
  field,
  placeholder,
}: {
  icon: string;
  title: string;
  hint: string;
  value: string;
  set: (v: string) => void;
  maxLength: number;
  ideas: readonly string[];
  ideasLabel: string;
  field: string;
  placeholder: string;
}) {
  const t = useT();
  const issue = useIssues();

  return (
    <fieldset className="deeper-group">
      <legend>
        {icon} {title}
      </legend>
      <p className="muted small">{hint}</p>
      {!value.trim() && (
        <div className="chips" role="group" aria-label={ideasLabel}>
          {ideas.slice(0, 3).map((idea) => (
            <button key={idea} type="button" className="look-chip" onClick={() => set(t(idea))}>
              + {t(idea)}
            </button>
          ))}
        </div>
      )}
      <label className="detail-field">
        <span className="sr-only">{title}</span>
        <textarea name={field} rows={2} maxLength={maxLength} placeholder={placeholder} value={value} onChange={(e) => set(e.target.value)} {...invalidProps(issue(field), field)} />
        <FieldIssue k={field} />
      </label>
    </fieldset>
  );
}
