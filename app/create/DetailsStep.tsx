"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { fillNodes } from "@/app/fillNodes";
import { useLocale, useT } from "@/app/I18nProvider";
import { english, msg, type T } from "@/lib/i18n/translate";
import { labelIn, type Label } from "@/lib/i18n/words";
import { LANGUAGE_CODES, languageNameIn } from "@/lib/language";
import {
  hobbyIn,
  ideasIn,
  LOVE_LANGUAGES,
  MAX_HOBBIES,
  MAX_PROMPTS,
  pickFrom,
  PROFILE_MIN_INTERESTS,
  PROFILE_MIN_PROMPTS,
  PROFILE_PROMPTS,
  PROMPT_IDEAS,
  STAR_SIGNS,
  SUGGESTIONS,
  TEXT_DETAILS,
  type CharacterExtras,
  type PromptId,
  type TextDetail,
} from "@/lib/extras";
import { ARCHETYPES, DRAWN_TO_MAX, GOALS, KIND_FIELD, KIND_LABEL_MAX, KINDS } from "@/lib/kinds";
import { PROMPT_ANSWER_MAX } from "@/lib/field-limits";
import { FieldIssue, invalidProps, useIssues } from "./FieldIssue";

export type SetExtras = (update: (prev: CharacterExtras) => CharacterExtras) => void;

const PLACEHOLDERS: Partial<Record<TextDetail, string>> = {
  occupation: msg("Lighthouse keeper"),
  hometown: msg("a fishing village"),
  family: msg("Her nan, who runs the bakery and trusts nobody"),
  world: msg("Ours, or a floating sky-city, a starship, an elven court"),
  backstory: msg("Grew up above her parents' bakery, ran away to sea at 19, came home to take over the ovens and has been too busy to date since"),
  style: msg("Thrifted cardigans and mismatched socks"),
  signature_item: msg("a yellow raincoat"),
  go_to_order: msg("Two desserts, no main"),
  walk_on_music: msg("A kazoo cover of a sea shanty"),
  quirk: msg("Names every houseplant after a retired detective"),
  catchphrase: msg("“That's a problem for future me.”"),
  hidden_talent: msg("Can fold a fitted sheet"),
  pet_peeve: msg("Lukewarm tea"),
  guilty_pleasure: msg("Reading the last page first"),
  ideal_first_date: msg("A night market with too many snacks"),
  green_flag: msg("Remembers small details"),
  red_flag: msg("Owns a gong"),
};

/** The dice's name for each detail it has ideas for, whole: "an", "a" or neither is for each language to say. */
export const DICE_NAMES: Partial<Record<TextDetail, string>> = {
  occupation: msg("Suggest an occupation"),
  hometown: msg("Suggest a hometown"),
  family: msg("Suggest who they'd bring home"),
  style: msg("Suggest a style"),
  signature_item: msg("Suggest a signature item"),
  go_to_order: msg("Suggest a go-to order"),
  walk_on_music: msg("Suggest walk-on music"),
  quirk: msg("Suggest a quirk"),
  catchphrase: msg("Suggest a catchphrase"),
  hidden_talent: msg("Suggest a hidden talent"),
  pet_peeve: msg("Suggest a pet peeve"),
  guilty_pleasure: msg("Suggest a guilty pleasure"),
  ideal_first_date: msg("Suggest an ideal first date"),
  green_flag: msg("Suggest a green flag"),
  red_flag: msg("Suggest a red flag they ignore"),
};

/** A question on their profile: "Prompt" alone is what a picture is made from, elsewhere on the site. */
const PROMPT: Label = { label: "Prompt", whole: msg("Profile prompt") }; // i18n-ok: its `whole` is translated

/** The first group: "The basics" alone names a set of questions elsewhere. */
const BASICS: Label = { label: "The basics", whole: msg("The basics about them") }; // i18n-ok: its `whole` is translated

/** One free-text detail with its 🎲 (which draws a fresh idea into this field). */
export function DetailField({ k, extras, setExtras }: { k: TextDetail; extras: CharacterExtras; setExtras: SetExtras }) {
  const t = useT();
  const { max } = TEXT_DETAILS[k];
  const set = (v: string) => setExtras((p) => ({ ...p, [k]: v }));
  const key = `extra_${k}`;
  const invalid = invalidProps(useIssues()(key), key);
  const example = PLACEHOLDERS[k];
  const placeholder = example && t("e.g. {example}", { example: t(example) });
  const dice = DICE_NAMES[k];

  return (
    <label className="detail-field">
      {labelIn(t, TEXT_DETAILS[k])}
      <span className="detail-row">
        {max > 200 ? (
          <textarea name={key} maxLength={max} rows={4} placeholder={placeholder} value={extras[k] ?? ""} onChange={(e) => set(e.target.value)} {...invalid} />
        ) : (
          <input type="text" name={key} maxLength={max} placeholder={placeholder} value={extras[k] ?? ""} onChange={(e) => set(e.target.value)} {...invalid} />
        )}
        {dice && (
          <button type="button" className="dice" aria-label={t(dice)} title={t("Suggest one")} onClick={() => set(pickFrom(ideasIn(t, k)))}>
            🎲
          </button>
        )}
      </span>
      <FieldIssue k={key} />
    </label>
  );
}

function Group({ title, filled, children, open = false, issues = 0 }: { title: string; filled: number; children: ReactNode; open?: boolean; issues?: number }) {
  const t = useT();
  // Open from the start when it's needed, already has something in it, or has something to fix. Only at the start:
  // Surprise me filling a group shows in its count, and doesn't unfold every group at once (2026-10-31 UX audit).
  const [initial] = useState(open || filled > 0 || issues > 0);

  return (
    <details className="detail-group" open={initial}>
      <summary>
        {title} {filled > 0 && <span className="badge">{filled}</span>}
        {issues > 0 && <span className="badge badge-issue">{t("{n} to fix", { n: issues })}</span>}
      </summary>
      {children}
    </details>
  );
}

const filledOf = (e: CharacterExtras, keys: (keyof CharacterExtras)[]) =>
  keys.filter((k) => {
    const v = e[k];

    return Array.isArray(v) ? v.length > 0 : Boolean(typeof v === "string" ? v.trim() : v);
  }).length;

/**
 * Fills every blank text detail (and empty hobbies, and enough prompts for a dating profile) with an idea in the reader's
 * language; never touches what's already written. The hobbies stay in English: what two characters have in common is
 * found by comparing them (lib/dating.ts sharedInterests).
 */
export function surpriseFill(e: CharacterExtras, t: T = english): CharacterExtras {
  const out: CharacterExtras = { ...e };

  for (const k of Object.keys(TEXT_DETAILS) as TextDetail[]) if (!out[k]?.trim() && SUGGESTIONS[k]) out[k] = pickFrom(ideasIn(t, k));

  if (!out.hobbies?.length) {
    const picks = new Set<string>();

    while (picks.size < 3) picks.add(pickFrom(SUGGESTIONS.hobbies ?? []));
    out.hobbies = [...picks];
  }

  // The swipe deck needs two answered prompts: start any that are missing from the ideas (lib/extras.ts PROMPT_IDEAS).
  const answered = (out.prompts ?? []).filter((p) => p.answer.trim());
  const used = new Set(answered.map((p) => p.id));
  const ideas = (Object.keys(PROMPT_IDEAS) as PromptId[]).filter((id) => !used.has(id));

  while (answered.length < PROFILE_MIN_PROMPTS && ideas.length) {
    const id = ideas.splice(Math.floor(Math.random() * ideas.length), 1)[0];
    answered.push({ id, answer: t(pickFrom(PROMPT_IDEAS[id] ?? [])) });
  }

  out.prompts = answered;

  return out;
}

/**
 * The dating-profile step (lib/extras.ts): what the deck needs comes first (two answered prompts, two interests), then
 * the optional groups, folded. The 🎲 buttons draw ideas, and "Surprise me" fills only the blanks.
 */
export default function DetailsStep({ extras, setExtras, name }: { extras: CharacterExtras; setExtras: SetExtras; name: string }) {
  const t = useT();
  const locale = useLocale();
  const issue = useIssues();
  // A group's count of texts to fix (app/create/sheet-issues.ts keys), for its badge.
  const toFix = (keys: string[]) => keys.filter((k) => issue(k)).length;
  const [hobbyDraft, setHobbyDraft] = useState("");
  const hobbies = extras.hobbies ?? [];
  const hobbiesSaid = hobbies.map((h) => hobbyIn(t, h));
  const prompts = extras.prompts ?? [];
  const usedPrompts = new Set(prompts.map((p) => p.id));
  const answeredPrompts = prompts.filter((p) => p.answer.trim()).length;
  const needs = { prompts: PROFILE_MIN_PROMPTS, interests: PROFILE_MIN_INTERESTS };
  // The two prompts the deck needs are there to answer when the step opens, not behind "+ Add a prompt" (2026-10-31 UX
  // audit). Empty ones never save (normaliseExtras drops them).
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    setExtras((p) => {
      const have = p.prompts ?? [];

      if (have.length >= PROFILE_MIN_PROMPTS) return p;
      const used = new Set(have.map((q) => q.id));
      const add = PROFILE_PROMPTS.filter((o) => !used.has(o.id))
        .slice(0, PROFILE_MIN_PROMPTS - have.length)
        .map((o) => ({ id: o.id, answer: "" }));

      return { ...p, prompts: [...have, ...add] };
    });
  }, [setExtras]);

  function addHobby(h: string) {
    const v = h.trim().slice(0, 30);
    const said = hobbyIn(t, v).toLowerCase();

    if (!v || hobbies.length >= MAX_HOBBIES || hobbiesSaid.some((x) => x.toLowerCase() === said)) return;
    setExtras((p) => ({ ...p, hobbies: [...(p.hobbies ?? []), v] }));
    setHobbyDraft("");
  }

  const removeHobby = (h: string) => setExtras((p) => ({ ...p, hobbies: (p.hobbies ?? []).filter((x) => x !== h) }));
  const setPrompt = (i: number, patch: Partial<{ id: PromptId; answer: string }>) =>
    setExtras((p) => ({ ...p, prompts: (p.prompts ?? []).map((q, j) => (j === i ? { ...q, ...patch } : q)) }));

  const addPrompt = () => {
    const next = PROFILE_PROMPTS.find((p) => !usedPrompts.has(p.id));

    if (next && prompts.length < MAX_PROMPTS) setExtras((p) => ({ ...p, prompts: [...(p.prompts ?? []), { id: next.id, answer: "" }] }));
  };

  const removePrompt = (i: number) => setExtras((p) => ({ ...p, prompts: (p.prompts ?? []).filter((_, j) => j !== i) }));

  return (
    <fieldset className="wizard-fields">
      <legend className="wizard-legend">{t("Their dating profile")}</legend>
      <p className="muted">
        {name
          ? t("What the swipe deck shows. {name} needs {prompts} answered prompts and {interests} interests; the rest is optional. It shapes how they talk, never how a date ends.", { name, ...needs })
          : t("What the swipe deck shows. They need {prompts} answered prompts and {interests} interests; the rest is optional. It shapes how they talk, never how a date ends.", needs)}
      </p>
      <p>
        <button type="button" className="secondary small" onClick={() => setExtras((p) => surpriseFill(p, t))}>
          {t("🎲 Surprise me — fill the blanks")}
        </button>
      </p>

      {/* What the deck needs, first, with how far along it is. */}
      <p className="detail-section-label" role="status">
        {answeredPrompts >= PROFILE_MIN_PROMPTS && hobbies.length >= PROFILE_MIN_INTERESTS
          ? t("✓ Ready for the swipe deck")
          : fillNodes(t("Needed for the swipe deck: {prompts} prompts answered · {interests} interests"), {
              prompts: (
                <strong>
                  {Math.min(answeredPrompts, PROFILE_MIN_PROMPTS)}/{PROFILE_MIN_PROMPTS}
                </strong>
              ),
              interests: (
                <strong>
                  {Math.min(hobbies.length, PROFILE_MIN_INTERESTS)}/{PROFILE_MIN_INTERESTS}
                </strong>
              ),
            })}
      </p>
      <Group title={t("Profile prompts")} filled={answeredPrompts} open issues={toFix(prompts.map((_, i) => `extra_prompt_${i}`))}>
        <p className="muted small">{t("Answer {n} (up to {max}) in their voice: they're the heart of their card.", { n: PROFILE_MIN_PROMPTS, max: MAX_PROMPTS })}</p>
        {prompts.map((p, i) => (
          <div key={i} className="prompt-edit">
            <label>
              {labelIn(t, PROMPT)}
              <select value={p.id} onChange={(e) => setPrompt(i, { id: e.target.value as PromptId })}>
                {PROFILE_PROMPTS.filter((o) => o.id === p.id || !usedPrompts.has(o.id)).map((o) => (
                  <option key={o.id} value={o.id}>
                    {t(o.label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Their answer")}
              <textarea name={`extra_prompt_${i}`} maxLength={PROMPT_ANSWER_MAX} rows={2} placeholder={t("Their answer, in their own words")} value={p.answer} onChange={(e) => setPrompt(i, { answer: e.target.value })} {...invalidProps(issue(`extra_prompt_${i}`), `extra_prompt_${i}`)} />
            </label>
            <FieldIssue k={`extra_prompt_${i}`} />
            <button type="button" className="link-button danger prompt-remove" onClick={() => removePrompt(i)}>
              {t("Remove this prompt")}
            </button>
          </div>
        ))}
        {prompts.length < MAX_PROMPTS && (
          <button type="button" className="secondary small" onClick={addPrompt}>
            {t("+ Add a prompt")}
          </button>
        )}
      </Group>

      <Group title={t("Interests")} filled={hobbies.length} open issues={toFix(hobbies.map((_, i) => `hobby_${i}`))}>
        <label htmlFor="hobby-input">
          {t("Add an interest")} <span className="muted">{t("(at least {min}, up to {max})", { min: PROFILE_MIN_INTERESTS, max: MAX_HOBBIES })}</span>
        </label>
        {hobbies.length > 0 && (
          <ul className="chips">
            {hobbies.map((h, i) => (
              // A chip has no input: one that won't pass is marked, focusable for "go to it", and named below.
              <li key={h} className={`chip chip-removable${issue(`hobby_${i}`) ? " chip-issue" : ""}`} data-issue={`hobby_${i}`} tabIndex={issue(`hobby_${i}`) ? -1 : undefined}>
                {hobbiesSaid[i]}
                <button type="button" aria-label={t("Remove {name}", { name: hobbiesSaid[i] })} onClick={() => removeHobby(h)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {hobbies.map((h, i) => issue(`hobby_${i}`) && (
          <span key={h} id={`issue-hobby_${i}`} className="field-issue">
            {issue(`hobby_${i}`)} {t("Remove it with ×.")}
          </span>
        ))}
        {hobbies.length < MAX_HOBBIES && (
          <span className="detail-row">
            <input
              id="hobby-input"
              type="text"
              maxLength={30}
              placeholder={t("Type one and press Enter")}
              value={hobbyDraft}
              onChange={(e) => setHobbyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addHobby(hobbyDraft);
                }
              }}
            />
            {/* Full height, like the input beside it (--control-h), not a small pill next to a 44px field. */}
            <button type="button" className="secondary" onClick={() => addHobby(hobbyDraft)}>
              {t("Add")}
            </button>
          </span>
        )}
        <div className="voice-picks" role="group" aria-label={t("Hobby ideas")}>
          {(SUGGESTIONS.hobbies ?? [])
            .filter((h) => !hobbiesSaid.includes(t(h)))
            .slice(0, 8)
            .map((h) => (
              <button key={h} type="button" className="look-chip" disabled={hobbies.length >= MAX_HOBBIES} onClick={() => addHobby(h)}>
                + {t(h)}
              </button>
            ))}
        </div>
      </Group>

      <p className="detail-section-label">{t("Optional: it all shows on their card")}</p>
      <Group title={labelIn(t, BASICS)} filled={filledOf(extras, ["occupation", "hometown", "family", "world", "backstory", "star_sign", "love_language", "language"])} issues={toFix(["extra_occupation", "extra_hometown", "extra_family", "extra_world", "extra_backstory"])}>
        <DetailField k="occupation" extras={extras} setExtras={setExtras} />
        <DetailField k="hometown" extras={extras} setExtras={setExtras} />
        <DetailField k="family" extras={extras} setExtras={setExtras} />
        <DetailField k="world" extras={extras} setExtras={setExtras} />
        <DetailField k="backstory" extras={extras} setExtras={setExtras} />
        <div className="detail-pair">
          <label>
            {t("Star sign")}
            <select name="extra_star_sign" value={extras.star_sign ?? ""} onChange={(e) => setExtras((p) => ({ ...p, star_sign: (e.target.value || undefined) as CharacterExtras["star_sign"] }))}>
              <option value="">—</option>
              {STAR_SIGNS.map((s) => (
                <option key={s} value={s}>
                  {t(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Love language")}
            <select
              name="extra_love_language"
              value={extras.love_language ?? ""}
              onChange={(e) => setExtras((p) => ({ ...p, love_language: (e.target.value || undefined) as CharacterExtras["love_language"] }))}
            >
              <option value="">—</option>
              {LOVE_LANGUAGES.map((s) => (
                <option key={s} value={s}>
                  {t(s)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          {t("Speaks")}
          <select
            name="extra_language"
            value={extras.language ?? ""}
            onChange={(e) => setExtras((p) => ({ ...p, language: (e.target.value || undefined) as CharacterExtras["language"] }))}
          >
            <option value="">{t("The language you write their sheet in")}</option>
            {LANGUAGE_CODES.map((code) => (
              <option key={code} value={code}>
                {languageNameIn(locale, code)}
              </option>
            ))}
          </select>
          <span className="muted small">{t("Their dates and texts are in this language. After Dark stays in English for now.")}</span>
        </label>
      </Group>

      <Group title={t("Type and what they want")} filled={filledOf(extras, ["kind", "archetype", "here_for", "drawn_to"])} issues={toFix(["extra_kind_label"])}>
        <div className="detail-pair">
          <label>
            {labelIn(t, KIND_FIELD)}
            <select
              name="extra_kind"
              value={extras.kind ?? ""}
              onChange={(e) => setExtras((p) => ({ ...p, kind: (e.target.value || undefined) as CharacterExtras["kind"], ...(e.target.value === "other" ? {} : { kind_label: undefined }) }))}
            >
              <option value="">—</option>
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.emoji} {labelIn(t, k)}
                </option>
              ))}
            </select>
          </label>
          {extras.kind === "other" && (
            <label>
              {t("Which is…")}
              <input
                type="text"
                name="extra_kind_label"
                maxLength={KIND_LABEL_MAX}
                placeholder={t("e.g. {example}", { example: t("a lighthouse spirit") })}
                value={extras.kind_label ?? ""}
                onChange={(e) => setExtras((p) => ({ ...p, kind_label: e.target.value }))}
                {...invalidProps(issue("extra_kind_label"), "extra_kind_label")}
              />
              <FieldIssue k="extra_kind_label" />
            </label>
          )}
        </div>
        <div className="detail-pair">
          <label>
            {t("The type they play")}
            <select
              name="extra_archetype"
              value={extras.archetype ?? ""}
              onChange={(e) => setExtras((p) => ({ ...p, archetype: (e.target.value || undefined) as CharacterExtras["archetype"] }))}
            >
              <option value="">—</option>
              {ARCHETYPES.map((a) => (
                <option key={a.id} value={a.id}>
                  {t(a.label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Here for")}
            <select
              name="extra_here_for"
              value={extras.here_for ?? ""}
              onChange={(e) => setExtras((p) => ({ ...p, here_for: (e.target.value || undefined) as CharacterExtras["here_for"] }))}
            >
              <option value="">—</option>
              {GOALS.map((g) => (
                <option key={g.id} value={g.id}>
                  {t(g.label)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="drawn-to">
          <legend>
            {t("Drawn to")} <span className="muted">{t("(up to {max}; they show up a little earlier in the swipe deck, nobody's hidden)", { max: DRAWN_TO_MAX })}</span>
          </legend>
          <ul className="chips">
            {KINDS.filter((k) => k.id !== "other").map((k) => {
              const on = (extras.drawn_to ?? []).includes(k.id as never);
              const full = (extras.drawn_to ?? []).length >= DRAWN_TO_MAX;

              return (
                <li key={k.id}>
                  <button
                    type="button"
                    className={on ? "chip chip-on" : "chip"}
                    aria-pressed={on}
                    disabled={!on && full}
                    onClick={() =>
                      setExtras((p) => {
                        const cur = p.drawn_to ?? [];
                        const next = on ? cur.filter((x) => x !== k.id) : [...cur, k.id as (typeof cur)[number]];

                        return { ...p, drawn_to: next.length ? next : undefined };
                      })
                    }
                  >
                    {k.emoji} {labelIn(t, k)}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      </Group>

      <Group title={t("Favourites")} filled={filledOf(extras, ["go_to_order", "walk_on_music"])} issues={toFix(["extra_go_to_order", "extra_walk_on_music"])}>
        <DetailField k="go_to_order" extras={extras} setExtras={setExtras} />
        <DetailField k="walk_on_music" extras={extras} setExtras={setExtras} />
      </Group>

      <Group title={t("Quirks")} filled={filledOf(extras, ["quirk", "catchphrase", "hidden_talent", "pet_peeve", "guilty_pleasure"])} issues={toFix(["extra_quirk", "extra_catchphrase", "extra_hidden_talent", "extra_pet_peeve", "extra_guilty_pleasure"])}>
        <DetailField k="quirk" extras={extras} setExtras={setExtras} />
        <DetailField k="catchphrase" extras={extras} setExtras={setExtras} />
        <DetailField k="hidden_talent" extras={extras} setExtras={setExtras} />
        <DetailField k="pet_peeve" extras={extras} setExtras={setExtras} />
        <DetailField k="guilty_pleasure" extras={extras} setExtras={setExtras} />
      </Group>

      <Group title={t("On a date")} filled={filledOf(extras, ["ideal_first_date", "green_flag", "red_flag"])} issues={toFix(["extra_ideal_first_date", "extra_green_flag", "extra_red_flag"])}>
        <DetailField k="ideal_first_date" extras={extras} setExtras={setExtras} />
        <DetailField k="green_flag" extras={extras} setExtras={setExtras} />
        <DetailField k="red_flag" extras={extras} setExtras={setExtras} />
      </Group>
    </fieldset>
  );
}
