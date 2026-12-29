"use client";

import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import { FACT_IDEAS, FACT_LABEL_MAX, FACT_VALUE_MAX, MAX_FACTS, type CharacterExtras, type CharacterFact } from "@/lib/extras";
import { msg } from "@/lib/i18n/translate";
import { formFor } from "@/lib/i18n/words";
import type { SetExtras } from "./DetailsStep";
import { FieldIssue, invalidProps, useIssues } from "./FieldIssue";

type FactIdea = (typeof FACT_IDEAS)[number];

// A value's example that fits the row's label (#1109: every row's hint was about an allergy, whichever chip made it).
const FACT_EXAMPLES: Record<FactIdea, string> = {
  "A fear": msg("deep water, though they swim daily"),
  "A guilty pleasure": msg("reality shows about auctions"),
  "Their worst habit": msg("finishing other people's sentences"),
  "A secret": msg("they failed their driving test four times"),
  Collects: msg("hotel keycards from places they never stayed"),
  "Can't cook": msg("anything but eggs"),
  "Always carries": msg("a folding ruler"),
  "Allergic to": msg("coriander, which they'll deny"),
  "Best memory": msg("a power cut at their tenth birthday"),
  "Biggest regret": msg("not writing back to an old friend"),
  "Would never": msg("lend a book"),
  "Lucky number": msg("eleven"),
  "Childhood nickname": msg("Bean"),
  "Hates the sound of": msg("a spoon on a cup"),
  "Dream job": msg("lighthouse keeper"),
};

/**
 * "More about them": up to MAX_FACTS facts of the creator's own, each a label and a value, public (on the card) or
 * private (only the character itself, on its dates). A date brings out a few per act (lib/extras.ts factsForAct),
 * so a long list never turns into a recited one.
 */
export default function FactsStep({ extras, setExtras, name }: { extras: CharacterExtras; setExtras: SetExtras; name: string }) {
  const t = useT();
  const facts = extras.facts ?? [];
  const issue = useIssues();
  const who = name.trim().split(/\s+/)[0];
  const set = (next: CharacterFact[]) => setExtras((p) => ({ ...p, facts: next }));
  const update = (i: number, patch: Partial<CharacterFact>) =>
    set(
      facts.map((f, j) => {
        if (j !== i) return f;
        const merged = { ...f, ...patch };

        if (!merged.private) delete merged.private;

        return merged;
      }),
    );

  /** The idea a label is, as the reader's language says it or in English (a sheet begun on the site in English). */
  const ideaOf = (label: string) => {
    const said = label.trim().toLowerCase();

    return FACT_IDEAS.find((idea) => idea.toLowerCase() === said || t(idea).toLowerCase() === said);
  };

  // A secret is private by nature (the audit, 2026-10-31: "+ A secret" left 🔒 unchecked, so it went on the card).
  const add = (idea?: FactIdea) => facts.length < MAX_FACTS && set([...facts, { label: idea ? t(idea) : "", value: "", private: idea === "A secret" || undefined }]);
  const remove = (i: number) => set(facts.filter((_, j) => j !== i));
  const used = new Set(facts.map((f) => ideaOf(f.label)));

  /** What a row's value could be: the example that fits its label, none for a label of their own, an allergy before there's one. */
  const exampleFor = (label: string) => {
    const idea = label.trim() ? ideaOf(label) : "Allergic to";

    return idea ? t("e.g. {example}", { example: formFor("neutral", t(FACT_EXAMPLES[idea])) }) : "";
  };

  return (
    <fieldset className="wizard-fields">
      <legend className="wizard-legend">{who ? t("More about {name} (optional)", { name: who }) : t("More about them (optional)")}</legend>
      <p className="muted">
        {who
          ? t("A fear, a secret, what they collect: anything else that makes {name} who they are, up to {max}. Each date brings out a few, and they shape how it goes, never how it ends.", { name: who, max: MAX_FACTS })
          : t("A fear, a secret, what they collect: anything else that makes them who they are, up to {max}. Each date brings out a few, and they shape how it goes, never how it ends.", { max: MAX_FACTS })}
      </p>

      <div className="chips" role="group" aria-label={t("Fact ideas")}>
        {FACT_IDEAS.filter((idea) => !used.has(idea)).slice(0, 10).map((idea) => (
          <button key={idea} type="button" className="look-chip" disabled={facts.length >= MAX_FACTS} onClick={() => add(idea)}>
            + {t(idea)}
          </button>
        ))}
      </div>

      <ul className="fact-list">
        {facts.map((f, i) => (
          <li key={i} className="fact-row">
            <label className="detail-field">
              <span className="sr-only">{t("Fact {n} label", { n: i + 1 })}</span>
              <input
                type="text"
                name={`fact_label_${i}`}
                maxLength={FACT_LABEL_MAX}
                placeholder={t("e.g. {example}", { example: t("Allergic to") })}
                value={f.label}
                onChange={(e) => update(i, { label: e.target.value })}
                {...invalidProps(issue(`fact_label_${i}`), `fact_label_${i}`)}
              />
              <FieldIssue k={`fact_label_${i}`} />
            </label>
            <label className="detail-field">
              <span className="sr-only">{t("Fact {n} value", { n: i + 1 })}</span>
              <input
                type="text"
                name={`fact_value_${i}`}
                maxLength={FACT_VALUE_MAX}
                placeholder={exampleFor(f.label)}
                value={f.value}
                onChange={(e) => update(i, { value: e.target.value })}
                {...invalidProps(issue(`fact_value_${i}`), `fact_value_${i}`)}
              />
              <FieldIssue k={`fact_value_${i}`} />
            </label>
            <label className="fact-private">
              <input type="checkbox" name={`fact_private_${i}`} checked={Boolean(f.private)} onChange={(e) => update(i, { private: e.target.checked || undefined })} />
              {t("🔒 Private")}
            </label>
            <button type="button" className="link-button danger" aria-label={t("Remove fact {n}", { n: i + 1 })} onClick={() => remove(i)}>
              {t("Remove")}
            </button>
          </li>
        ))}
      </ul>
      {/* What 🔒 means, beside the toggles once there are some (2026-10-31 UX audit: the intro was two paragraphs). */}
      {facts.length > 0 && (
        <p className="muted small">
          {fillNodes(
            who
              ? t("Facts go on {name}'s card. {private} ones only {name} knows: they shape their dates and are never shown or said outright.", { name: who })
              : t("Facts go on their card. {private} ones only they know: they shape their dates and are never shown or said outright."),
            { private: <strong>{t("🔒 Private")}</strong> },
          )}
        </p>
      )}

      <p>
        <button type="button" className="secondary small" disabled={facts.length >= MAX_FACTS} onClick={() => add()}>
          {t("+ Add a fact")}
        </button>{" "}
        <span className="muted small" role="status">
          {t("{n} of {max}", { n: facts.length, max: MAX_FACTS })}
        </span>
      </p>
    </fieldset>
  );
}
