"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { trackConversion } from "@/app/conversion";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";
import { refusedBy, type Refused } from "@/app/request";

type Option ={ character_id: string; name: string; partner_id: string; partner_name: string };

const firstName = (name: string) => name.split(/\s+/)[0] || name;

/**
 * Pick which of your characters goes to the double (each with the house date the show deals them), then both tables
 * book and you're taken to yours, playing.
 */
export default function TakeDoubleLink({ code, options, datesLeft }: { code: string; options: Option[]; datesLeft: number }) {
  const t = useT();
  const router = useRouter();
  const [pick, setPick] = useState(options[0]?.character_id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refused | null>(null);
  const chosen = options.find((o) => o.character_id === pick) ?? options[0];

  async function take() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/double-links/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ character_id: pick }),
      });
      const body = (await res.json().catch(() => ({}))) as { watch?: string };
      if (res.ok && body.watch) {
        // A double date taken through a friend's link is a date started, for the funnel and its by-source table.
        trackConversion("date_started", { mode: "double_link" });
        router.push(body.watch);
        return;
      }
      setError(refusedBy(body, t));
      setBusy(false);
    } catch {
      setError(refusedBy({}, t));
      setBusy(false);
    }
  }

  return (
    <form
      className="date-link-accept"
      onSubmit={(e) => {
        e.preventDefault();
        void take();
      }}
    >
      {options.length > 1 && (
        <label>
          <span className="small">{t("Who do you bring?")}</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            {options.map((o) => (
              <option key={o.character_id} value={o.character_id}>
                {fillNodes(t("{name}, with {firstName}"), { name: o.name, firstName: firstName(o.partner_name) })}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="submit" className="primary" disabled={busy || !pick || datesLeft < 1}>
        {busy ? t("Booking both tables…") : (options.length === 1 && chosen ? t("💞💞 Book the double as {firstName}", { firstName: firstName(chosen.name) }) : t("💞💞 Book the double"))}
      </button>
      <p className="muted small">
        {chosen ? t("{firstName}'s date is {partner_name}, from this season's cast. ", { firstName: firstName(chosen.name), partner_name: chosen.partner_name }) : ""}
        {datesLeft < 1
          ? t("It spends one of your dates, and you have none left right now.")
          : t("It spends one of your dates ({datesLeft} left).", { datesLeft })}
      </p>
      {error && (
        <p className="thread-action-error" role="alert">
          {error.text} {error.link && <Link href={error.link.href}>{error.link.label}</Link>}
        </p>
      )}
    </form>
  );
}
