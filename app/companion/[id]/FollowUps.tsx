"use client";

import { useT } from "@/app/I18nProvider";
import PushToggle from "@/app/notifications/PushToggle";
import type { FollowUpsInput, FollowUpsView } from "@/lib/follow-up-texts";
import { deviceTimeZone, HOURS_OF_DAY, hourLabel } from "@/lib/quiet-hours";

/**
 * Settings, under "Let {name} text you first" (lib/follow-up-texts.ts): whether this character may ask how a plan went,
 * on the evening of its day. Once it's on: the quiet hours all their companions keep to, in this device's time zone (sent
 * with every save), and this browser's notifications, when they're off and could be on.
 */
export default function FollowUps({ first, value, busy, pushKey, onSave }: { first: string; value: FollowUpsView; busy: boolean; pushKey: string | null; onSave: (next: FollowUpsInput) => void }) {
  const t = useT();
  const save = (hours: Partial<FollowUpsInput>) => onSave({ on: true, ...hours, time_zone: deviceTimeZone() });

  const hours = (name: "quiet_from" | "quiet_to", label: string, chosen: number) => (
    <select aria-label={label} value={chosen} disabled={busy} onChange={(e) => save({ [name]: Number(e.target.value) })}>
      {HOURS_OF_DAY.map((h) => (
        <option key={h} value={h}>
          {hourLabel(h)}
        </option>
      ))}
    </select>
  );

  return (
    <div className="follow-ups" data-follow-ups={value.on ? "on" : "off"}>
      <label className="check">
        <input type="checkbox" checked={value.on} disabled={busy} onChange={(e) => (e.target.checked ? save({}) : onSave({ on: false }))} data-track="companion-follow-ups-switch" />
        <span>{t("Let {name} ask how your plans went", { name: first })}</span>
      </label>
      <p className="muted small">
        {t("Mention a day that's coming up, like an interview on Friday, and {name} texts that evening to ask. One a day at most, and {name} stops if you leave two unanswered.", { name: first })}
      </p>
      {value.on && (
        <>
          <div className="follow-ups-quiet">
            <span className="small">{t("Quiet hours")}</span>
            {hours("quiet_from", t("Quiet hours start"), value.quiet_from)}
            <span aria-hidden="true">–</span>
            {hours("quiet_to", t("Quiet hours end"), value.quiet_to)}
          </div>
          <p className="muted small">{t("Your time zone: {zone}", { zone: value.time_zone.replace(/_/g, " ") })}</p>
          {pushKey && (
            <PushToggle
              publicKey={pushKey}
              prompt
              emailFallback
              place="companion"
              title={t("Tell me when {name} texts", { name: first })}
              body={t("A notification on this device, even with the site closed.")}
            />
          )}
        </>
      )}
    </div>
  );
}
