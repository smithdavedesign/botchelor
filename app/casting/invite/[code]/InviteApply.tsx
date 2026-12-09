"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { trackConversion } from "@/app/conversion";
import { queueEvent } from "@/app/engagement";
import Icon from "@/app/Icon";
import { requestJson } from "@/app/request";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

type Credit = { handle: string; display_name: string };

/**
 * Applies one of the person's characters with the invite (POST /api/casting/invite/[code]): the terms are on the page
 * button, so pressing it is the consent. Without a creator name yet, two small optional fields set one (the credit on
 * its page and its casting card). `retry`: the same character's audition date, tried again.
 */
export default function InviteApply({
  code,
  characters,
  credit,
  lead,
  retry = false,
}: {
  code: string;
  characters: { id: string; name: string }[];
  credit: Credit | null;
  /** The lead's first name, when there's one to meet. */
  lead: string | null;
  retry?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [pick, setPick] = useState(characters[0]?.id ?? "");
  const [form, setForm] = useState<Credit>({ handle: "", display_name: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = characters.find((c) => c.id === pick) ?? characters[0];
  const first = chosen ? chosen.name.trim().split(/\s+/)[0] : "";
  const handle = form.handle.trim();
  const displayName = form.display_name.trim();
  // Both or neither: a creator page needs a handle and a name.
  const half = !credit && !retry && Boolean(handle) !== Boolean(displayName);

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      const res = await requestJson(`/api/casting/invite/${encodeURIComponent(code)}`, {
        character_id: pick,
        consent: true,
        ...(!credit && !retry && handle && displayName ? { credit: { handle, display_name: displayName } } : {}),
      });
      if (!res.ok) {
        setError(res.message);
        setBusy(false);
        return;
      }
      const date = res.data.date as { booked?: boolean; fresh?: boolean } | undefined;
      // The engagement log's own event (lib/engagement.ts), counted under the visit's source (an invite's is "invite").
      queueEvent(retry ? "casting_invite_retry" : "casting_invite_applied", { booked: Boolean(date?.booked) });
      // The show booked their audition date: a date started, for the funnel and its by-source table.
      if (date?.booked && date.fresh) trackConversion("date_started", { mode: "casting_invite" });
      router.refresh();
      setBusy(false);
    } catch {
      setError(t("That didn't reach the server. Try again in a moment."));
      setBusy(false);
    }
  }

  return (
    <form
      className="casting-invite-apply"
      onSubmit={(e) => {
        e.preventDefault();
        if (!half) void apply();
      }}
    >
      {!retry && characters.length > 1 && (
        <label>
          <span className="small">{t("Which character?")}</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!retry &&
        (credit ? (
          <p className="muted small">
            {fillNodes(t("We credit you as {link} (@{handle})."), { link: <Link href={`/creators/${credit.handle}`}>{credit.display_name}</Link>, handle: credit.handle })}
          </p>
        ) : (
          <fieldset className="casting-invite-credit">
            <legend className="small">{t("Your creator name (optional)")}</legend>
            <input type="text" maxLength={40} placeholder={t("Name to credit you by")} value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} aria-label={t("Name to credit you by")} />
            <input type="text" maxLength={24} placeholder={t("handle (letters, numbers, _)")} value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} aria-label={t("Handle for your creator page")} />
            <p className="muted small">{t("It goes on your character's page and its casting card, linked to your own creator page. Public, and never your login name or email. Leave it empty to stay unnamed.")}</p>
          </fieldset>
        ))}
      <button type="submit" className="primary" disabled={busy || !pick || half} data-track={retry ? "casting-invite-retry" : "casting-invite-apply"}>
        {busy ? (
          retry ? t("Booking…") : t("Applying…")
        ) : (
          <>
            <Icon name="rose" /> {retry ? (lead ? t("Book {first}'s date with {lead}", { first, lead }) : t("Book {first}'s date", { first })) : t("Apply with {first}", { first })}
          </>
        )}
      </button>
      {!retry && <p className="muted small">{t("Applying means you agree to the terms below.")}</p>}
      {half && <p className="muted small">{t("Fill in both the name and the handle, or neither.")}</p>}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
