"use client";

import { useT } from "@/app/I18nProvider";
import { bondLevelName, bondReachedLine, bondSinceWords, type Bond, type BondMark } from "@/lib/bond";

/**
 * How well the person and this character know each other (lib/bond.ts), the same in the show's companion and in After
 * Dark's Step in, so crossing from one to the other finds it where they left it: in the header, the level's name and a
 * thin bar toward the next, and on a tap or a key what it's made of. Quiet on purpose: never a banner, and it says
 * itself that it only goes up (no streak to keep, nothing to buy). A fold, not a script, so it works before the page
 * comes alive. `attr`: each product's data attribute (data-step-in-bond, data-companion-bond); `days` and `keptNote` its
 * own words (an evening in Step in, a day on the show; what can be deleted there). Its words are the site's language on
 * the show (docs/i18n.md) and English on After Dark's host, where useT is English.
 */
export function BondChip({ bond, name, attr, days = "evenings", keptNote, className }: { bond: Bond; name: string; attr: string; days?: "evenings" | "days"; keptNote: string; className?: string }) {
  const t = useT();
  const made = bondSinceWords(bond.since, t, { days });
  const level = bondLevelName(bond.level, t);
  const about = t("How well you and {name} know each other: {level}", { name, level });
  return (
    <details className={`stage-bond${className ? ` ${className}` : ""}`} {...{ [`data-${attr}`]: bond.level }}>
      <summary aria-label={`${about}. ${t("What it's made of")}`} title={about}>
        <span className="stage-bond-name">{level}</span>
        <span className="stage-bond-bar" aria-hidden="true">
          <span style={{ width: `${Math.round(bond.progress * 100)}%` }} />
        </span>
      </summary>
      <p className="muted small" {...{ [`data-${attr}-since`]: true }}>
        {made.length ? `${made.join(" · ")}.` : t("You and {name} have only just met.", { name })}
        {bond.kept ? ` ${keptNote}` : ""} {bond.next ? t("Next: {level}.", { level: bondLevelName(bond.level + 1, t) }) : t("That's as well as two people get to know each other here.")}{" "}
        {t("It comes from the time you spend together, and it only ever goes up.")}
      </p>
    </details>
  );
}

/** Said once, under the reply that crossed into a level: one line, never a modal, gone with the next reply. */
export function BondReached({ bond, name, attr, className }: { bond: Bond | null | undefined; name: string; attr: string; className?: string }) {
  const t = useT();
  if (!bond?.reached) return null;
  return (
    <p className={`stage-bond-up${className ? ` ${className}` : ""}`} role="status" {...{ [`data-${attr}-reached`]: bond.level }}>
      {bondReachedLine(name, bond.level, t)}
    </p>
  );
}

/**
 * The small mark a list shows beside a character the person knows: the level's name, nothing for strangers (lib/bond.ts
 * bondMark). The same on the show's companions list and Step in's lists; each names its own class (`.stage-bond-mark`
 * on the show, `.ad-bond-mark` in After Dark's palette).
 */
export function BondMarkTag({ mark, className }: { mark: BondMark | null | undefined; className: string }) {
  const t = useT();
  if (!mark) return null;
  return (
    <span className={className} data-bond-level={mark.level} title={t("How well you two know each other, from the time you've spent together")}>
      {bondLevelName(mark.level, t)}
    </span>
  );
}
