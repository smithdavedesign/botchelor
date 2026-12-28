"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Avatar from "./Avatar";
import { refusalLinkOf, requestJson, type Refused } from "./request";
import type { CastDatePrize as Prize } from "@/lib/cast-date";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * The weekly earned slot's prize card on the cast tab (lib/cast-date.ts): pick which of your characters goes, pick a
 * season cast member, book it — on the show, on the producers. Booked, it points at the date for a week.
 */
export default function CastDatePrize({ prize }: { prize: Prize }) {
  const t = useT();
  const router = useRouter();
  const [mine, setMine] = useState<string | null>(prize.characters[0]?.id ?? null);
  const [cast, setCast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refused | null>(null);

  if (prize.booked) {
    return (
      <section id="cast-date" className="card notice cast-date-won" data-track-area="cast-date-won">
        <p className="kicker">{t("The producers were watching")}</p>
        <h2>{t("Your date with the cast is booked")}</h2>
        <p>
          {fillNodes(t("The cameras are on it. {link}"), { link: <Link href={prize.booked.path}>{t("Watch the date →")}</Link> })}
        </p>
      </section>
    );
  }

  const book = async () => {
    if (!mine || !cast) return;
    setBusy(true);
    setError(null);
    try {
      const res = await requestJson("/api/cast-date", { character_id: mine, cast_id: cast });
      if (!res.ok) setError({ text: res.message, link: refusalLinkOf(res.data, t) });
      else router.push(String(res.data.path ?? "/account#your-dates"));
    } catch {
      setError({ text: t("Network error. Try again.") });
    } finally {
      setBusy(false);
    }
  };
  const castName = prize.cast.find((c) => c.id === cast)?.name;

  return (
    <section id="cast-date" className="card notice cast-date-won" data-track-area="cast-date-won" aria-labelledby="cast-date-head">
      <p className="kicker">{t("The producers were watching")}</p>
      <h2 id="cast-date-head">{t("You've earned a date with the cast")}</h2>
      <p className="small">
        {fillNodes(t("You were one of last week's most active viewers. One date between your character and a season cast member you pick, on the show, on us. Book it by {day}."), { day: day(prize.expires_at) })}
      </p>
      {prize.characters.length === 0 ? (
        <p className="small">
          {fillNodes(t("First you need someone to send. {link}, then come back here: the prize keeps until {day}."), { link: <Link href="/create">{t("Make a character")}</Link>, day: day(prize.expires_at) })}
        </p>
      ) : (
        <>
          {prize.characters.length > 1 && (
            <>
              <h3 className="small">{t("Who goes")}</h3>
              <ul className="cast-preview-faces back-cast-faces">
                {prize.characters.map((c) => (
                  <li key={c.id}>
                    <button type="button" aria-pressed={mine === c.id} disabled={busy} onClick={() => setMine(c.id)} title={t("Send {name}", { name: c.name })}>
                      <Avatar seed={c.id} name={c.name} hue={c.hue} size={48} portraitSrc={c.portrait} decorative />
                      <span className="small">{c.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h3 className="small">{prize.characters.length > 1 ? t("Who they meet") : t("Who {name} meets", { name: prize.characters[0].name })}</h3>
          <ul className="cast-preview-faces back-cast-faces">
            {prize.cast.map((c) => (
              <li key={c.id}>
                <button type="button" aria-pressed={cast === c.id} disabled={busy} onClick={() => setCast(c.id)} title={t("A date with {name}", { name: c.name })}>
                  <Avatar seed={c.id} name={c.name} hue={c.hue} house size={48} portraitSrc={c.portrait} decorative />
                  <span className="small">{c.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy || !mine || !cast} onClick={() => void book()} data-track="cast-date-book">
            {busy ? t("Booking…") : castName ? t("Book the date with {castName}", { castName }) : t("Pick a cast member")}
          </button>
          {error && (
            <p className="error small">
              {error.text} {error.link && <Link href={error.link.href}>{error.link.label}</Link>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
