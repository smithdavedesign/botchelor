"use client";

import { useState } from "react";
import { useLocale, useT } from "@/app/I18nProvider";
import { msg, type T } from "@/lib/i18n/translate";
import { labelIn, midSentence, type Label } from "@/lib/i18n/words";
import { shortName } from "@/lib/names";
import {
  LINE_SUGGESTIONS,
  MAX_NEVER_SAYS,
  NEVER_SAY_MAX,
  NEVER_SAY_SUGGESTIONS,
  SAMPLE_LINE_MAX,
  SAMPLE_LINES,
  TELL_MAX,
  TELL_SUGGESTIONS,
  TELLS,
  pickFrom,
  type CharacterExtras,
  type SampleLineId,
  type TellId,
} from "@/lib/extras";
import type { SetExtras } from "./DetailsStep";
import { FieldIssue, invalidProps, useIssues } from "./FieldIssue";
import SpokenVoicePicker from "./SpokenVoicePicker";

/**
 * Voices to start from. Each is saved in English in every language, since the sheet's reader knows those words
 * (lib/temperament.ts sheetSignals), and read in the reader's own (voiceIn).
 */
export const VOICE_IDEAS = [
  { label: msg("Dry & deadpan"), voice: msg("Dry and deadpan: short sentences, long pauses, never laughs at their own jokes.") },
  { label: msg("Bubbly & fast"), voice: msg("Bubbly and fast: exclamation marks, happy tangents, says yes before hearing the plan.") },
  { label: msg("Smooth flirt"), voice: msg("Smooth and teasing: easy compliments, a raised eyebrow in every line, recovers fast when caught out.") },
  { label: msg("Nerdy & precise"), voice: msg("Precise and a little nerdy: starts small, then explains something perfectly if you ask a follow-up.") },
  { label: msg("Shy, warms up"), voice: msg("Shy at first: short careful answers that get longer and warmer once they trust you.") },
  { label: msg("Big & theatrical"), voice: msg("Big and theatrical: dramatic pauses, grand gestures, turns small moments into scenes.") },
  { label: msg("Blunt & practical"), voice: msg("Blunt and practical: says exactly what they mean, asks how things work, no small talk.") },
] as const;

const VOICE_LINES: ReadonlySet<string> = new Set(VOICE_IDEAS.map((v) => v.voice));

/** How they talk, as the reader reads it: an idea's line in their language while it's untouched, anything typed as it is. */
export const voiceIn = (t: T, voice: string): string => (VOICE_LINES.has(voice) ? t(voice) : voice);

/** The box for how they talk: "Their voice" elsewhere is how they sound out loud. */
const THEIR_VOICE: Label = { label: "Their voice", whole: msg("How they talk") }; // i18n-ok: its `whole` is translated

/**
 * How they talk: the one-line voice, then the voice kit (lib/extras.ts) — sample lines the actor matches, words
 * they'd never say, and the tells each act of a date surfaces when it fits (lib/personality.ts). All optional;
 * all public on their card; none of it changes how a date ends.
 */
export default function VoiceStep({
  voice,
  setVoice,
  extras,
  setExtras,
  name,
}: {
  voice: string;
  setVoice: (v: string) => void;
  extras: CharacterExtras;
  setExtras: SetExtras;
  name: string;
}) {
  const t = useT();
  const locale = useLocale();
  const [neverDraft, setNeverDraft] = useState("");
  // The texts that won't pass the show's check (app/create/sheet-issues.ts keys).
  const issue = useIssues();
  // Which groups start open: those with something in them (so also anything to fix). Read once, so clearing a field
  // doesn't fold its group shut.
  const [startOpen] = useState(() => ({
    lines: Object.values(extras.lines ?? {}).some((v) => v?.trim()),
    never: (extras.never_says ?? []).length > 0,
    tells: Object.values(extras.tells ?? {}).some((v) => v?.trim()),
  }));
  const who = shortName(name);
  const never = extras.never_says ?? [];

  const setLine = (id: SampleLineId, v: string) => setExtras((p) => ({ ...p, lines: { ...p.lines, [id]: v } }));
  const setTell = (id: TellId, v: string) => setExtras((p) => ({ ...p, tells: { ...p.tells, [id]: v } }));
  function addNever(raw: string) {
    const v = raw.trim().slice(0, NEVER_SAY_MAX);
    if (!v || never.length >= MAX_NEVER_SAYS || never.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    setExtras((p) => ({ ...p, never_says: [...(p.never_says ?? []), v] }));
    setNeverDraft("");
  }
  const removeNever = (v: string) => setExtras((p) => ({ ...p, never_says: (p.never_says ?? []).filter((x) => x !== v) }));

  return (
    <fieldset className="wizard-fields">
      <legend className="wizard-legend">{t("How do they talk?")}</legend>
      <p className="muted">
        {t("Optional, but it's the single biggest lever for a date that sounds like a particular person instead of a witty narrator. Pick a starting point or write your own.")}
      </p>
      <div className="voice-picks" role="group" aria-label={t("Voice ideas")}>
        {VOICE_IDEAS.map((v) => (
          <button key={v.label} type="button" className={`look-chip${voice === v.voice ? " chosen" : ""}`} onClick={() => setVoice(v.voice)}>
            {t(v.label)}
          </button>
        ))}
      </div>
      <label>
        {labelIn(t, THEIR_VOICE)}
        <textarea
          maxLength={200}
          rows={3}
          placeholder={t("e.g. {example}", { example: t("Dry and deadpan: short sentences, long pauses, never laughs at their own jokes.") })}
          name="voice"
          value={voiceIn(t, voice)}
          onChange={(e) => setVoice(e.target.value)}
          {...invalidProps(issue("voice"), "voice")}
        />
      </label>
      <FieldIssue k="voice" />

      {/* How they sound out loud: a stock voice to pick, while VOICE_PICKER is on (lib/voice-picks.ts). */}
      <SpokenVoicePicker extras={extras} setExtras={setExtras} />

      <details className="detail-group" open={startOpen.lines}>
        <summary>{t("Sound like them")}</summary>
        <p className="muted small">
          {who
            ? t("A few lines exactly as {name} would say them. On a date the AI matches their rhythm and word choice — and never just reads them out.", { name: who })
            : t("A few lines exactly as they would say them. On a date the AI matches their rhythm and word choice — and never just reads them out.")}
        </p>
        {SAMPLE_LINES.map((l) => (
          <label key={l.id} className="detail-field">
            {t(l.label)}
            <span className="detail-row">
              <input
                type="text"
                name={`line_${l.id}`}
                maxLength={SAMPLE_LINE_MAX}
                placeholder={t("e.g. {example}", { example: t("“{word}”", { word: t(LINE_SUGGESTIONS[l.id][0]) }) })}
                value={extras.lines?.[l.id] ?? ""}
                onChange={(e) => setLine(l.id, e.target.value)}
                {...invalidProps(issue(`line_${l.id}`), `line_${l.id}`)}
              />
              <button type="button" className="dice" aria-label={t("Suggest: {what}", { what: midSentence(locale, t(l.label)) })} title={t("Suggest one")} onClick={() => setLine(l.id, t(pickFrom(LINE_SUGGESTIONS[l.id])))}>
                🎲
              </button>
            </span>
            <FieldIssue k={`line_${l.id}`} />
          </label>
        ))}
      </details>

      <details className="detail-group" open={startOpen.never}>
        <summary>
          {who ? t("Things {name} would never say", { name: who }) : t("Things they would never say")} {never.length > 0 && <span className="badge">{never.length}</span>}
        </summary>
        {never.length > 0 && (
          <ul className="chips">
            {never.map((v, i) => (
              <li key={v} className={`chip chip-removable${issue(`never_${i}`) ? " chip-issue" : ""}`} data-issue={`never_${i}`} tabIndex={issue(`never_${i}`) ? -1 : undefined}>
                {t("“{word}”", { word: v })}
                <button type="button" aria-label={t("Remove {name}", { name: v })} onClick={() => removeNever(v)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {never.map((v, i) => issue(`never_${i}`) && (
          <span key={v} id={`issue-never_${i}`} className="field-issue">
            {issue(`never_${i}`)} {t("Remove it with ×.")}
          </span>
        ))}
        {never.length < MAX_NEVER_SAYS && (
          <span className="detail-row">
            <input
              type="text"
              aria-label={t("A phrase they'd never say")}
              maxLength={NEVER_SAY_MAX}
              placeholder={t("Type one and press Enter")}
              value={neverDraft}
              onChange={(e) => setNeverDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addNever(neverDraft);
                }
              }}
            />
            <button type="button" className="secondary" onClick={() => addNever(neverDraft)}>
              {t("Add")}
            </button>
          </span>
        )}
        <div className="voice-picks" role="group" aria-label={t("Never-say ideas")}>
          {NEVER_SAY_SUGGESTIONS.map((s) => t(s)).filter((s) => !never.includes(s)).slice(0, 6).map((s) => (
            <button key={s} type="button" className="look-chip" disabled={never.length >= MAX_NEVER_SAYS} onClick={() => addNever(s)}>
              + {t("“{word}”", { word: s })}
            </button>
          ))}
        </div>
      </details>

      <details className="detail-group" open={startOpen.tells}>
        <summary>{t("Their tells")}</summary>
        <p className="muted small">
          {who
            ? t("Habits that slip out when they feel something. Each part of a date brings out the one that fits how it's going for {name}: nerves at the start, then whatever the night turns into.", { name: who })
            : t("Habits that slip out when they feel something. Each part of a date brings out the one that fits how it's going for them: nerves at the start, then whatever the night turns into.")}
        </p>
        {TELLS.map((tell) => (
          <label key={tell.id} className="detail-field">
            {t(tell.label)}
            <span className="detail-row">
              <input
                type="text"
                name={`tell_${tell.id}`}
                maxLength={TELL_MAX}
                placeholder={t("e.g. {example}", { example: t(TELL_SUGGESTIONS[tell.id][0]) })}
                value={extras.tells?.[tell.id] ?? ""}
                onChange={(e) => setTell(tell.id, e.target.value)}
                {...invalidProps(issue(`tell_${tell.id}`), `tell_${tell.id}`)}
              />
              <button type="button" className="dice" aria-label={t("Suggest: {what}", { what: midSentence(locale, t(tell.label)) })} title={t("Suggest one")} onClick={() => setTell(tell.id, t(pickFrom(TELL_SUGGESTIONS[tell.id])))}>
                🎲
              </button>
            </span>
            <FieldIssue k={`tell_${tell.id}`} />
          </label>
        ))}
      </details>
    </fieldset>
  );
}
