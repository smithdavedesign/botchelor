"use client";

import type { ReactNode } from "react";
import type { CrisisResources } from "@/lib/crisis";
import { nearestFirst } from "@/lib/help-lines";
import { useLocale, useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";
import { helpLinks } from "@/app/helpLinks";

/**
 * The resources from a reply, or null when there are none or they aren't shaped right: `crisis_resources` (lib/crisis.ts),
 * or `hurt_resources`, which a chat's refusal brings for somebody who was hurt (lib/hurt.ts).
 */
export function crisisFrom(data: unknown, field: "crisis_resources" | "hurt_resources" = "crisis_resources"): CrisisResources | null {
  // SAFETY: a reply of ours or nothing; what's read of it is checked in the next line.
  const c = (data as { crisis_resources?: CrisisResources; hurt_resources?: CrisisResources } | null)?.[field];

  return c && typeof c.message === "string" && Array.isArray(c.lines) ? c : null;
}

type Props = {
  resources: CrisisResources;
  onClose?: () => void;
  /** What a refusal says first, in the reader's language already. */
  said?: string;
  /** It stands in a thread under what it's for, and is read in its turn: no alarm. */
  standing?: boolean;
  /** What else can be done, under the lines. */
  children?: ReactNode;
};

/**
 * Shown when someone's own words read as wanting to hurt themselves (lib/crisis.ts, the self-harm protocol at /safety):
 * who to call or text, and that the characters are AI. Calm and dismissible; nothing else on the page changes. Nothing
 * pressed in it is logged (app/engagement.ts, data-private), as /safety says. The help for somebody who was hurt is the
 * same card (app/companion/[id]/HurtHelp.tsx).
 */
export default function CrisisNotice({ resources, onClose, said, standing = false, children }: Props) {
  const t = useT();
  const locale = useLocale();

  return (
    <aside className="crisis-notice" role={standing ? undefined : "alert"} aria-label={t("Help is available")} data-private>
      {said && <p>{said}</p>}
      <p>{t(resources.message)}</p>
      <ul>
        {nearestFirst(resources.lines, locale).map((l) => (
          <li key={l.region}>{fillNodes(t("{region}: {link}"), { region: <strong>{t(l.region)}</strong>, link: helpLinks(t(l.how)) })}</li>
        ))}
      </ul>
      <p className="muted small">
        {fillNodes(t("If you're in danger right now, call your local emergency number. {link}{x}"), { link: <a href={resources.protocol}>{t("How we handle this")}</a>, x: onClose && (
          <>
            {" · "}
            <button type="button" className="button-ghost small" onClick={onClose}>
              {t("Close")}
            </button>
          </>
        ) })}
      </p>
      {children}
    </aside>
  );
}
