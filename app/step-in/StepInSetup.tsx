"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "@/app/Avatar";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import { trackConversion } from "@/app/conversion";
import type { CrisisResources } from "@/lib/crisis";
import { PERSONA_ABOUT_MAX, PERSONA_NAME_MAX, PERSONA_PRONOUNS, type Persona } from "@/lib/step-in-shared";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";
import { refusalLinkOf } from "@/app/request";
import { linkSafety } from "@/app/safetyLink";

type Mine = { id: string; name: string; hue: number | null; portrait: string | null };
/** Where a refusal sends them (lib/step-in.ts StepInNext): each a link under the sentence. */
type Next = { href: string; label: string; track: string };

/** A refusal: one plain sentence, then the ways on (make a character, an account, the shop), each its own tap target. */
function Refusal({ message, next, role }: { message: string; next: Next[]; role: "alert" | "status" }) {
  return (
    <div className="stepin-refusal" role={role}>
      <p className="error">{linkSafety(message)}</p>
      {next.length > 0 && (
        <p className="cta-row">
          {next.map((n, i) => (
            <Link key={n.href} className={`button${i ? " secondary" : ""}`} href={n.href} data-track={n.track}>
              {n.label}
            </Link>
          ))}
        </p>
      )}
    </div>
  );
}

/**
 * Who you come as (one of your characters, or yourself), how long a date, then the one filled button: Step in.
 * `attest`: the 18+ gate hasn't asked this visitor (the page is open without it), so its box is in the form, as the
 * builder's is; the start sets the gate's cookie. `blocked`: they can't start now, and it says why and what to do.
 */
export default function StepInSetup({
  castId,
  castFirst,
  characters,
  persona,
  resumeId,
  cost,
  blocked,
  lengths,
  attest = false,
}: {
  castId: string;
  castFirst: string;
  characters: Mine[];
  persona: Persona | null;
  resumeId: string | null;
  cost: string;
  blocked: { message: string; next: Next[] } | null;
  lengths: { speed_date: number; classic: number };
  attest?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [as, setAs] = useState<"you" | string>(characters.length && !persona ? characters[0].id : "you");
  const [name, setName] = useState(persona?.name ?? "");
  const [pronouns, setPronouns] = useState(persona?.pronouns ?? "they/them");
  const [age, setAge] = useState(persona ? String(persona.age) : "");
  const [about, setAbout] = useState(persona?.about ?? "");
  const [length, setLength] = useState<"speed_date" | "classic">("speed_date");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; next: Next[] } | null>(null);
  const [adult, setAdult] = useState(false);
  const [crisis, setCrisis] = useState<CrisisResources | null>(null);

  if (resumeId) {
    return (
      <p className="cta-row">
        <button type="button" className="button" onClick={() => router.push(`/step-in/${resumeId}`)} data-track="step-in-resume">
          {fillNodes(t("Back to your date with {castFirst}"), { castFirst })}
        </button>
      </p>
    );
  }

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const who = as === "you" ? { persona: { name: name.trim(), pronouns: pronouns.trim(), age: Number(age), about: about.trim() } } : { character_id: as };
      const body = { with: castId, format: length, ...who, ...(attest ? { attest: adult } : {}) };
      const res = await fetch("/api/step-in", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as { path?: string; message?: string; resumed?: boolean; next?: Next[] } | null;
      const help = crisisFrom(data);
      if (help) {
        setCrisis(help);
        return;
      }
      if (!res.ok || !data?.path) {
        const finish = data ? refusalLinkOf(data, t) : undefined;
        setError({ message: data?.message ? t(data.message) : t("That didn't work. Try again in a moment."), next: finish ? [{ ...finish, track: "step-in-finish" }] : Array.isArray(data?.next) ? data.next : [] });
        return;
      }
      // Stepping into a date is starting one: the funnel's "Started a date" and RepoHQ's activation (app/conversion.ts).
      if (!data.resumed) trackConversion("step_in_started", { as: as === "you" ? "you" : "character", length });
      router.push(data.path);
    } catch {
      setError({ message: t("That didn't work. Try again in a moment."), next: [] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stepin-form card" onSubmit={start}>
      {crisis && <CrisisNotice resources={crisis} onClose={() => setCrisis(null)} />}
      <fieldset className="stepin-as">
        <legend>{t("Who are you on this date?")}</legend>
        <label className={`stepin-as-option${as === "you" ? " on" : ""}`}>
          <input type="radio" name="as" value="you" checked={as === "you"} onChange={() => setAs("you")} />
          <span>{t("🙋 Me, as myself")}</span>
        </label>
        {characters.map((c) => (
          <label key={c.id} className={`stepin-as-option${as === c.id ? " on" : ""}`}>
            <input type="radio" name="as" value={c.id} checked={as === c.id} onChange={() => setAs(c.id)} />
            <Avatar seed={c.id} name={c.name} hue={c.hue} house={false} portraitSrc={c.portrait} size={28} />
            <span>{c.name}</span>
          </label>
        ))}
      </fieldset>

      {as === "you" && (
        <div className="stepin-persona">
          <label>
            {t("Your name on the date")}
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
          <p className="muted small">{fillNodes(t("{castFirst} hears only this. Use a first name or a nickname: if you air the date, it shows."), { castFirst })}</p>
        </div>
      )}

      <fieldset className="stepin-length">
        <legend>{t("How long?")}</legend>
        <label className={`stepin-as-option${length === "speed_date" ? " on" : ""}`}>
          <input type="radio" name="length" checked={length === "speed_date"} onChange={() => setLength("speed_date")} />
          <span>{fillNodes(t("A quick one ({ceil} lines each)"), { ceil: Math.ceil(lengths.speed_date / 2) })}</span>
        </label>
        <label className={`stepin-as-option${length === "classic" ? " on" : ""}`}>
          <input type="radio" name="length" checked={length === "classic"} onChange={() => setLength("classic")} />
          <span>{fillNodes(t("A full date ({ceil} lines each)"), { ceil: Math.ceil(lengths.classic / 2) })}</span>
        </label>
      </fieldset>

      {attest && !blocked && (
        <label className="check stepin-attest">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} required />
          <span>{t("I'm 18 or over. Botchelor is an 18+ show.")}</span>
        </label>
      )}
      <p className="muted small">{cost}</p>
      {/* Known before they try (a note on the page), or the answer to a try (announced). */}
      {blocked ? <Refusal message={blocked.message} next={blocked.next} role="status" /> : error && <Refusal message={error.message} next={error.next} role="alert" />}
      {!blocked && (
        <p className="cta-row">
          <button type="submit" className="button" disabled={busy} data-track="step-in-start">
            {busy ? t("Setting the scene…") : t("Step in with {castFirst}", { castFirst })}
          </button>
        </p>
      )}
    </form>
  );
}
