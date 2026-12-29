"use client";

import { useState } from "react";
import CrisisNotice from "@/app/CrisisNotice";
import { useT } from "@/app/I18nProvider";
import { HURT_RESOURCES } from "@/lib/help-lines";

type Props = {
  /** The character's first name. */
  name: string;
  busy: boolean;
  onClose: () => void;
  /** Absent while messages can't be deleted one at a time (COMPANION_MESSAGE_DELETE=0). */
  onDelete?: () => void;
};

/**
 * Who can help, under the reply to somebody who was hurt (lib/hurt.ts), and a button that takes everything the two of
 * them said about it out of the chat, asked once: somebody else may pick up this phone.
 */
export default function HurtHelp({ name, busy, onClose, onDelete }: Props) {
  const t = useT();
  const [asking, setAsking] = useState(false);

  return (
    <CrisisNotice resources={HURT_RESOURCES} onClose={onClose} standing>
      {onDelete && !asking && (
        <button type="button" className="linklike small muted" onClick={() => setAsking(true)}>
          {t("Delete this from the chat")}
        </button>
      )}
      {onDelete && asking && (
        <div className="crisis-notice-ask small" role="group" aria-label={t("Delete this from the chat")}>
          <span>{t("Delete what the two of you said about this, for good? {name} won't remember it.", { name })}</span>
          <button type="button" className="button secondary small" onClick={onDelete} disabled={busy}>
            {t("Yes, delete")}
          </button>
          <button type="button" className="button-ghost small" onClick={() => setAsking(false)} disabled={busy}>
            {t("Keep")}
          </button>
        </div>
      )}
    </CrisisNotice>
  );
}
