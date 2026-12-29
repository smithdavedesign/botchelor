"use client";

/**
 * The looks builder (lib/looks.ts): pick how they look one step at a time, from picture tiles. Two tabs, the same flow:
 * the show's, and After Dark's, whose body steps show explicit tiles and add steps (the bust and butt sizes). After
 * Dark's tab is there only for someone who can open it (2026-11-21 audit: the show asked strangers "Choose a bust size"
 * beside a locked 🌙 After Dark tab); everyone else sees the show's flow alone.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AiFiction } from "@/app/AiLabel";
import { useLocale, useT } from "@/app/I18nProvider";
import { useStoreApp } from "@/app/StoreApp";
import { ART_STYLE_LABEL, isArtStyle } from "@/lib/art-style";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { msg } from "@/lib/i18n/translate";
import { labelIn, midSentence, type Label } from "@/lib/i18n/words";
import {
  detailsFor,
  genderTileId,
  LOOK_DETAILS,
  looksAppearance,
  looksInWords,
  optionIn,
  optionsFor,
  stepsFor,
  tileId,
  type Gender,
  type LookDetail,
  type LookOption,
  type LookStep,
  type Looks,
  workOutfit,
} from "@/lib/looks";

type Props = {
  looks: Looks;
  setLooks: (l: Looks) => void;
  /** The Identity step's age: shown on the summary, and what their portrait is drawn at. */
  age: string;
  /** Tiles that have a picture (the rest show their label). */
  tiles: readonly string[];
  /** This viewer can open After Dark (an admin, or a subscriber with a passed age check). */
  afterDark: boolean;
  /** The appearance line the picks describe, each time they change. */
  onAppearance: (line: string) => void;
  onGender?: (g: Gender) => void;
  /** Their job (extras.occupation): "Work clothes" dresses them for it. Typed here when it's picked and still empty. */
  occupation?: string;
  setOccupation?: (job: string) => void;
};

/** The tab beside After Dark's. "Normal" alone is a reply's length in the catalogs (lib/companion-shared.ts). */
const SHOW_TAB: Label = { label: "Normal", whole: msg("Normal looks") }; // i18n-ok: its `whole` is translated

/**
 * The steps on a tab, without the age row (2026-10-31 UX audit, B4: it asked again for Identity's age and quietly changed
 * it). The portrait uses the sheet's age (lib/looks.ts looksPortraitPrompt). The bust size is After Dark's tab's alone.
 */
const flow = (gender: Gender, adTab: boolean) => stepsFor(gender, adTab).filter((s) => s.id !== "age" && (adTab || s.id !== "breasts"));

/** A step's current pick, wherever it's stored (After Dark's live under looks.after_dark). */
function current(looks: Looks, step: LookStep, adTab: boolean): string | undefined {
  if (step.id === "butt") return looks.after_dark?.butt;
  if (step.id === "outfit" && adTab) return looks.after_dark?.outfit;
  if (step.id === "age") return looks.age ? String(looks.age) : undefined;
  return looks[step.id as keyof Omit<Looks, "after_dark" | "age">] as string | undefined;
}

function choose(looks: Looks, step: LookStep, adTab: boolean, id: string): Looks {
  if (step.id === "butt" || (step.id === "outfit" && adTab)) return { ...looks, after_dark: { ...looks.after_dark, [step.id]: id } };
  if (step.id === "gender") {
    // A new gender: the picks that only fit the other one go.
    const g = id as Gender;
    const next: Looks = { ...looks, gender: g };
    for (const s of stepsFor(g === "man" ? "woman" : "man", true)) {
      const k = s.id as keyof Looks;
      if (s.id === "gender" || s.id === "age" || next[k] === undefined) continue;
      if (s.only && s.only !== g) delete next[k];
      else if (!optionsFor(s, g).some((o) => o.id === next[k])) delete next[k];
    }
    for (const d of LOOK_DETAILS) if (d.only && d.only !== g) delete next[d.id as keyof Looks];
    if (next.after_dark) {
      const { butt, grooming } = next.after_dark;
      next.after_dark = { ...(g === "woman" && butt ? { butt } : {}), ...(grooming ? { grooming } : {}) };
    }
    return next;
  }
  return { ...looks, [step.id]: id };
}

/** The chip that takes a detail off again. */
const NO_DETAIL: LookOption = { id: "", label: msg("None"), prompt: "" };

/** A finer detail's current pick (lib/looks.ts LOOK_DETAILS; After Dark's under looks.after_dark). */
function detailOf(looks: Looks, d: LookDetail): string | undefined {
  if (d.afterDark) return looks.after_dark?.[d.id as "grooming"];
  return looks[d.id as keyof Omit<Looks, "after_dark" | "age">] as string | undefined;
}

/** A detail picked, or taken off (`id` undefined: None). */
function chooseDetail(looks: Looks, d: LookDetail, id: string | undefined): Looks {
  if (d.afterDark) {
    const ad: NonNullable<Looks["after_dark"]> = { ...looks.after_dark, [d.id]: id };
    if (!id) delete ad[d.id as "grooming"];
    return { ...looks, after_dark: ad };
  }
  const next = { ...looks, [d.id]: id } as Looks;
  if (!id) delete next[d.id as keyof Looks];
  return next;
}

/** What a locked After Dark tile shows: the show's nearest tile, blurred. */
function lockedTile(gender: Gender, step: LookStep, option: string): string {
  if (step.id === "butt") return tileId(gender, "body", "curvy", false);
  if (step.id === "outfit") return tileId(gender, "outfit", "casual", false);
  return tileId(gender, step.id, option, false);
}

export default function LooksBuilder({ looks, setLooks, age, tiles, afterDark: afterDarkOpen, onAppearance, onGender, occupation = "", setOccupation }: Props) {
  const t = useT();
  const locale = useLocale();
  const [tab, setTab] = useState<"show" | "after_dark">("show");
  // Not in the Google Play app (lib/store-app.ts), whoever is looking.
  const storeApp = useStoreApp();
  const afterDark = afterDarkOpen && !storeApp;
  const adTab = tab === "after_dark";
  const locked = adTab && !afterDark;
  const gender: Gender = looks.gender ?? "woman";
  const steps = flow(gender, adTab);
  // A look already picked (editing, or back on this step): open on its summary, not an empty first step.
  const [i, setI] = useState(() => (looks.gender ? flow(looks.gender, false).length : 0));
  const at = Math.min(i, steps.length);
  const step = steps[at] as LookStep | undefined; // undefined: the summary
  // A tile listed as drawn whose picture won't load (its stored bytes went missing): its label, not a broken box.
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set());
  const have = new Set(tiles.filter((id) => !broken.has(id)));
  const work = workOutfit(occupation);
  const advance = useRef<number | null>(null);

  useEffect(() => () => {
    if (advance.current) window.clearTimeout(advance.current);
  }, []);

  // A dot, Previous, Next or Change look: the pick's own auto-advance (below) is dropped, or a tap within its 280 ms
  // landed one step further than asked (the audit, 2026-10-31).
  const go = (to: number | ((n: number) => number)) => {
    if (advance.current) window.clearTimeout(advance.current);
    advance.current = null;
    setI(to);
  };

  function pick(s: LookStep, id: string) {
    if (locked) return;
    const next = choose(looks, s, adTab, id);
    setLooks(next);
    onAppearance(looksAppearance(next));
    if (s.id === "gender") onGender?.(id as Gender);
    // Like the reference flow: a pick moves on by itself, after a beat to see it chosen.
    if (advance.current) window.clearTimeout(advance.current);
    advance.current = window.setTimeout(() => setI((n) => Math.min(n + 1, flow((next.gender ?? "woman") as Gender, adTab).length)), 280);
  }

  function pickDetail(d: LookDetail, id: string | undefined) {
    if (locked) return;
    const next = chooseDetail(looks, d, id);
    setLooks(next);
    onAppearance(looksAppearance(next));
  }

  const src = (id: string) => (have.has(id) ? `/api/looks/${id}` : null);

  return (
    <div className={`looks-builder${adTab ? " is-after-dark" : ""}`}>
      {afterDark && (
        <div className="looks-tabs" role="tablist" aria-label={t("Which looks")}>
          <button type="button" role="tab" aria-selected={!adTab} className={!adTab ? "chosen" : ""} onClick={() => setTab("show")}>
            {labelIn(t, SHOW_TAB)}
          </button>
          <button type="button" role="tab" aria-selected={adTab} className={adTab ? "chosen" : ""} onClick={() => setTab("after_dark")}>
            {t("🌙 After Dark")}
          </button>
        </div>
      )}

      <ol className="looks-dots" aria-label={t("Looks steps")}>
        {[...steps, null].map((s, n) => (
          <li key={s?.id ?? "done"}>
            <button
              type="button"
              className={n === at ? "current" : n < at ? "done" : ""}
              aria-label={s ? t(s.title) : t("Your look")}
              aria-current={n === at ? "step" : undefined}
              onClick={() => go(n)}
            />
          </li>
        ))}
      </ol>

      <div className={`looks-stage${locked ? " locked" : ""}`} aria-hidden={locked || undefined}>
        {step ? (
          <>
            <h3 className="looks-title">
              <span className="muted small">{t("Step {n} of {total}", { n: at + 1, total: steps.length })}</span>
              {t(step.title)}
            </h3>
            {/* Big tiles for the two first choices: two genders side by side, the three styles in one row. */}
            <ul className={`looks-grid${step.id === "gender" ? " two" : step.id === "style" ? " three" : ""}`}>
              {optionsFor(step, gender, adTab).map((o) => {
                const id = step.id === "gender" ? genderTileId(o.id as Gender) : tileId(gender, step.id, o.id, adTab && afterDark);
                // Locked: the show's tile, blurred. An explicit one is never sent to someone who can't open After Dark.
                const img = src(locked ? lockedTile(gender, step, o.id) : id);
                const chosen = current(looks, step, adTab) === o.id;
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      className={`looks-tile${chosen ? " chosen" : ""}${img ? "" : " no-img"}`}
                      aria-pressed={chosen}
                      onClick={() => pick(step, o.id)}
                      tabIndex={locked ? -1 : undefined}
                    >
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element -- the look's own picture, already sized by the asset route
                        <img src={img} alt="" loading="lazy" decoding="async" onError={() => setBroken((b) => new Set(b).add(id))} />
                      ) : (
                        // No picture drawn for this tile yet: a figure over the label, not an empty box.
                        <span className="looks-tile-fallback" aria-hidden>
                          {step.id === "gender" ? (o.id === "man" ? "👨" : "👩") : o.id === "work" ? "💼" : "👤"}
                        </span>
                      )}
                      <span className="looks-tile-label">
                        {chosen && <span aria-hidden>✓ </span>}
                        {optionIn(t, o, gender)}
                        {/* Their job's outfit, when the job's known: "Work clothes · Captain's uniform". */}
                        {o.id === "work" && work.id !== "work" && <span className="looks-tile-sub"> · {labelIn(t, work)}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {/* The example pictures were drawn by a model: one label for the grid, not one per tile. */}
            <AiFiction text={t("Example pictures are AI-generated.")} className="looks-ai-note" />
          </>
        ) : (
          <div className="looks-summary">
            <h3 className="looks-title">{t("Their look")}</h3>
            <p>{looksInWords(looks, { t, locale }) || t("Nothing picked yet: go back and choose.")}</p>
            <ul className="looks-chips">
              {steps
                .filter((s) => current(looks, s, adTab))
                .map((s) => {
                  const v = current(looks, s, adTab)!;
                  const o = optionsFor(s, gender, adTab).find((x) => x.id === v);
                  return (
                    <li key={s.id}>
                      <button type="button" className="chip" onClick={() => go(steps.indexOf(s))}>
                        {v === "work" ? labelIn(t, work) : o ? optionIn(t, o, gender) : isArtStyle(v) ? t(ART_STYLE_LABEL[v]) : v}
                      </button>
                    </li>
                  );
                })}
              {age && (
                <li>
                  <span className="chip chip-static" title={t("From their Identity step")}>
                    {t("{age}, from Identity", { age })}
                  </span>
                </li>
              )}
            </ul>
            {current(looks, steps.find((s) => s.id === "outfit") ?? steps[0], adTab) === "work" && setOccupation && (
              // Work clothes: their job picks the outfit (lib/looks.ts workOutfit), so ask for it here if it's not in yet.
              <label className="looks-job">
                <span className="looks-detail-title">{t("Their job")}</span>
                <input
                  value={occupation}
                  maxLength={60}
                  placeholder={t("Ship's captain, chef, astronaut…")}
                  onChange={(e) => setOccupation(e.target.value)}
                />
                <span className="muted small">
                  {work.id === "work"
                    ? t("Dressed in smart work clothes until their job says more.")
                    : t("Dressed for it: {outfit}.", { outfit: locale === DEFAULT_LOCALE ? work.label.toLowerCase() : midSentence(locale, labelIn(t, work)) })}
                </span>
              </label>
            )}
            {looks.gender && (
              // The finer details: fixed choices, no pictures, none needed (lib/looks.ts LOOK_DETAILS).
              <div className="looks-details">
                <h4>
                  {t("Finer details")} <span className="muted small">· {t("optional")}</span>
                </h4>
                {detailsFor(gender, adTab).map((d) => {
                  const v = detailOf(looks, d) ?? "";
                  const title = labelIn(t, { label: d.title, whole: d.whole });
                  return (
                    <div key={d.id} className="looks-detail" role="radiogroup" aria-label={title}>
                      <span className="looks-detail-title">{title}</span>
                      {[NO_DETAIL, ...d.options].map((o) => (
                        <button
                          key={o.id || "none"}
                          type="button"
                          role="radio"
                          aria-checked={v === o.id}
                          className={`chip${v === o.id ? " chip-on" : ""}`}
                          onClick={() => pickDetail(d, o.id || undefined)}
                          tabIndex={locked ? -1 : undefined}
                        >
                          {optionIn(t, o, gender)}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
            <p className="muted small">
              {t("This becomes their appearance line, and their portrait is drawn from it when you create them. Tap a pick to change it.")}
            </p>
            {looks.gender && (
              <button type="button" className="secondary small looks-change" onClick={() => go(0)}>
                {t("Change look")}
              </button>
            )}
          </div>
        )}
      </div>

      {locked && (
        <div className="looks-unlock">
          <p>
            <strong>🌙 {t("After Dark looks are for subscribers.")}</strong> {t("Spicier outfits, body details and uncensored pictures of the character you make.")}
          </p>
          <Link className="button" href="/after-dark/subscribe">
            {t("Subscribe to unlock")}
          </Link>
        </div>
      )}

      <div className="looks-nav">
        {/* Small text links, so they don't compete with the wizard's own Back and Next below. */}
        {/* Not on the summary: its chips and Change look go back to a step (David, 2026-11-11: Previous there felt
            like leaving the panel). */}
        {step && (
          <button type="button" className="link-button" onClick={() => go(Math.max(0, at - 1))} disabled={at === 0}>
            {t("← Previous")}
          </button>
        )}
        {step && (
          <button type="button" className="link-button" onClick={() => go((n) => Math.min(n + 1, steps.length))}>
            {current(looks, step, adTab) ? t("Next →") : t("Skip →")}
          </button>
        )}
      </div>
    </div>
  );
}
