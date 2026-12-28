"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Avatar from "@/app/Avatar";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import { useT } from "@/app/I18nProvider";
import { NotInStoreApp } from "@/app/StoreApp";
import { requestJson } from "@/app/request";
import { linkSafety } from "@/app/safetyLink";
import { textPath } from "@/lib/clip-text-path";
import type { CrisisResources } from "@/lib/crisis";
import { ENDING_LABELS } from "@/lib/rules";
import { PERSONA_ABOUT_MAX, PERSONA_NAME_MAX, PERSONA_PRONOUNS, type Persona } from "@/lib/step-in-shared";
import type { SeasonInto, YourSeasonSuitor, YourSeasonView } from "@/lib/your-season";

type Allowance = { played: number; may_start: boolean; plan: boolean };
type Next = { href: string; label: string; track: string };
const INTO: SeasonInto[] = ["women", "men", "everyone"];

/**
 * Your Season's page, start to finish (lib/your-season.ts): the form that starts one, then the six suitors, what comes
 * next (a date to pick, the round's roses, the last rose) and what the house is saying. Every press goes to
 * /api/your-season and the page shows what the server answers.
 */
export default function YourSeasonBoard({ initial, initialAllowance, persona }: { initial: YourSeasonView | null; initialAllowance: Allowance; persona: Persona | null }) {
  const t = useT();
  const router = useRouter();
  const [season, setSeason] = useState(initial);
  const [allowance, setAllowance] = useState(initialAllowance);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; next: Next[] } | null>(null);
  const [crisis, setCrisis] = useState<CrisisResources | null>(null);
  const [roses, setRoses] = useState<string[]>([]);
  const [again, setAgain] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // The start form.
  const [name, setName] = useState(persona?.name ?? "");
  const [pronouns, setPronouns] = useState(persona?.pronouns ?? "they/them");
  const [age, setAge] = useState(persona ? String(persona.age) : "");
  const [about, setAbout] = useState(persona?.about ?? "");
  const [into, setInto] = useState<SeasonInto>("everyone");

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const { ok, data, message } = await requestJson("/api/your-season", body);
      const help = crisisFrom(data);
      if (help) return setCrisis(help);
      if (!ok) return setError({ message, next: Array.isArray(data.next) ? (data.next as Next[]) : [] });
      if (typeof data.path === "string") return router.push(data.path);
      setSeason((data.season as YourSeasonView | null) ?? null);
      if (data.allowance) setAllowance(data.allowance as Allowance);
      setRoses([]);
      setAgain(false);
      setLeaving(false);
    } catch {
      setError({ message: t("That didn't work. Try again in a moment."), next: [] });
    } finally {
      setBusy(false);
    }
  }

  const problem = error && (
    <div className="stepin-refusal" role="alert">
      <p className="error">{linkSafety(t(error.message))}</p>
      {error.next.length > 0 && (
        <p className="cta-row">
          {error.next.map((n, i) => (
            <Link key={n.href} className={`button${i ? " secondary" : ""}`} href={n.href} data-track={n.track}>
              {n.label}
            </Link>
          ))}
        </p>
      )}
    </div>
  );

  if (!season || again) {
    return (
      <form
        className="stepin-form card"
        onSubmit={(e) => {
          e.preventDefault();
          void act({ action: "start", into, persona: { name: name.trim(), pronouns, age: Number(age), about: about.trim() } });
        }}
      >
        {crisis && <CrisisNotice resources={crisis} onClose={() => setCrisis(null)} />}
        <div className="stepin-persona">
          <label>
            {t("Your name on the season")}
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={PERSONA_NAME_MAX} placeholder={t("A first name or a nickname")} required autoComplete="nickname" />
          </label>
          <div className="stepin-persona-row">
            <label>
              {t("Pronouns")}
              <select value={pronouns} onChange={(e) => setPronouns(e.target.value)}>
                {PERSONA_PRONOUNS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Age")}
              <input type="number" inputMode="numeric" min={18} max={120} value={age} onChange={(e) => setAge(e.target.value)} required />
            </label>
          </div>
          <label>
            {t("One line about you")}
            <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={PERSONA_ABOUT_MAX} placeholder={t("Bakes too much bread, laughs at their own jokes")} required />
          </label>
          <p className="muted small">{t("Your suitors hear only this. Your season is private: it never airs.")}</p>
        </div>
        <fieldset className="stepin-as">
          <legend>{t("Who should court you?")}</legend>
          {INTO.map((i) => (
            <label key={i} className={`stepin-as-option${into === i ? " on" : ""}`}>
              <input type="radio" name="into" value={i} checked={into === i} onChange={() => setInto(i)} />
              <span>{i === "women" ? t("Women") : i === "men" ? t("Men") : t("Everyone")}</span>
            </label>
          ))}
        </fieldset>
        <p className="muted small">
          {allowance.played === 0 ? t("Your first season is free. Each date uses your daily free date, like any step-in date.") : t("A new season whenever you like comes with the Companion Plan.")}
        </p>
        {problem}
        <p className="cta-row">
          <button type="submit" className="button" disabled={busy} data-track="your-season-start">
            🌹 {t("Meet your six")}
          </button>
          {again && (
            <button type="button" className="link-button" onClick={() => setAgain(false)}>
              {t("Back")}
            </button>
          )}
        </p>
      </form>
    );
  }

  const next = season.next;
  const byId = new Map(season.suitors.map((s) => [s.id, s]));
  const firstOf = (id: string) => byId.get(id)?.first ?? "";
  const pickable = next.kind === "date" ? new Set(next.choices) : new Set<string>();
  const giving = next.kind === "ceremony" ? next : null;
  const toggle = (id: string) => {
    if (!giving) return;
    setRoses((r) => (giving.roses === 1 ? [id] : r.includes(id) ? r.filter((x) => x !== id) : r.length < giving.roses ? [...r, id] : r));
  };
  const winner = next.kind === "over" && next.winner ? byId.get(next.winner) : null;

  const card = (s: YourSeasonSuitor) => {
    const out = s.out !== null;
    return (
      <li key={s.id} className={`season-suitor card${out ? " out" : ""}${roses.includes(s.id) ? " rose" : ""}`} data-suitor={s.id}>
        <Avatar seed={s.id} name={s.name} house size={72} />
        <div className="season-suitor-who">
          <strong>{s.name}</strong>
          <span className="muted small">
            {winner?.id === s.id
              ? t("Your final rose")
              : out
                ? t("Sent home, round {n}", { n: s.out ?? 1 })
                : s.dates === 0
                  ? t("No date yet")
                  : s.dates === 1
                    ? t("1 date so far")
                    : t("{n} dates so far", { n: s.dates })}
          </span>
        </div>
        <div className="season-suitor-acts">
          {giving && !out && (
            <label className="check">
              <input type={giving.roses === 1 ? "radio" : "checkbox"} name="rose" checked={roses.includes(s.id)} onChange={() => toggle(s.id)} disabled={busy} />
              <span>🌹 {t("A rose")}</span>
            </label>
          )}
          {pickable.has(s.id) && (
            <button type="button" className="button small" disabled={busy} onClick={() => void act({ action: "date", with: s.id })} data-track="your-season-date">
              {t("Date {name}", { name: s.first })}
            </button>
          )}
          <a className="button-ghost small" href={`${textPath(s.id)}?utm_source=your-season`} data-track="your-season-text">
            {t("Text {name}", { name: s.first })}
          </a>
        </div>
      </li>
    );
  };

  return (
    <div className="season-board">
      {crisis && <CrisisNotice resources={crisis} onClose={() => setCrisis(null)} />}
      <section className="card season-next" aria-live="polite">
        <p className="kicker">{season.status === "done" ? t("Your season is over") : t("Round {n} of {of}", { n: season.round, of: season.rounds })}</p>
        {next.kind === "resume" && (
          <>
            <h2>{t("You're mid-date with {name}", { name: firstOf(next.with) })}</h2>
            <p className="cta-row">
              <Link className="button" href={`/step-in/${next.episode_id}`} data-track="your-season-resume">
                {t("Back to the date")}
              </Link>
            </p>
          </>
        )}
        {next.kind === "date" && (
          <>
            <h2>{next.left === 1 ? t("One more date, then the roses") : t("{n} dates, then the roses", { n: next.left })}</h2>
            <p>{t("Pick who you take out next. Text anyone in between: they know where they stand.")}</p>
          </>
        )}
        {giving && (
          <>
            <h2>{giving.final ? t("The last rose") : t("The rose ceremony")}</h2>
            <p>
              {giving.final
                ? t("Two left. One rose. Whoever gets it stays with you; the other goes home.")
                : t("You have {n} roses. Everyone without one goes home tonight.", { n: giving.roses })}
            </p>
            <p className="cta-row">
              <button type="button" className="button" disabled={busy || roses.length !== giving.roses} onClick={() => void act({ action: "ceremony", roses })} data-track="your-season-ceremony">
                🌹 {giving.final ? t("Give the last rose") : t("Hand out the roses ({n} of {of})", { n: roses.length, of: giving.roses })}
              </button>
            </p>
          </>
        )}
        {next.kind === "over" && (
          <>
            <h2>{winner ? t("You chose {name}", { name: winner.name }) : t("That's the season")}</h2>
            {winner && <p>{t("{name} remembers all of it: the dates, the roses, who went home. Pick up where you left off.", { name: winner.first })}</p>}
            <p className="cta-row">
              {winner && (
                <a className="button" href={`${textPath(winner.id)}?utm_source=your-season`} data-track="your-season-winner-text">
                  {t("Text {name}", { name: winner.first })}
                </a>
              )}
              {allowance.may_start ? (
                <button type="button" className="button secondary" onClick={() => setAgain(true)} data-track="your-season-again">
                  {t("Start a new season")}
                </button>
              ) : (
                <NotInStoreApp>
                  <Link className="button secondary" href="/pricing" data-track="your-season-plan">
                    {t("A new season comes with the Companion Plan")}
                  </Link>
                </NotInStoreApp>
              )}
            </p>
          </>
        )}
        {problem}
      </section>

      <ul className="season-suitors">{[...season.suitors.filter((s) => s.out === null), ...season.suitors.filter((s) => s.out !== null)].map(card)}</ul>

      {season.chatter.length > 0 && (
        <section className="card">
          <h2>{t("Meanwhile, in the house")}</h2>
          <ul className="season-chatter">
            {season.chatter.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}

      {season.dates.some((d) => d.done) && (
        <section className="card">
          <h2>{t("Your dates")}</h2>
          <ul className="season-dates">
            {season.dates
              .filter((d) => d.done)
              .map((d) => (
                <li key={d.episode_id}>
                  <Link href={`/episodes/${d.episode_id}`}>{t("Round {n}: {name}", { n: d.round, name: firstOf(d.with) })}</Link>
                  {d.ending && <span className="muted small"> · {t(ENDING_LABELS[d.ending])}</span>}
                </li>
              ))}
          </ul>
        </section>
      )}

      {season.status === "open" && (
        <p className="muted small">
          {leaving ? (
            <>
              {t("End this season now? Your dates and texts stay yours.")}{" "}
              <button type="button" className="link-button danger" disabled={busy} onClick={() => void act({ action: "leave" })} data-track="your-season-leave">
                {t("Yes, end it")}
              </button>{" "}
              <button type="button" className="link-button" onClick={() => setLeaving(false)}>
                {t("Keep going")}
              </button>
            </>
          ) : (
            <button type="button" className="link-button" onClick={() => setLeaving(true)}>
              {t("End this season")}
            </button>
          )}
        </p>
      )}
    </div>
  );
}
