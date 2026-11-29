"use client";

import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import { CAI_GUIDE_PATH } from "@/lib/cai-guide";

/**
 * /import's quiet line to the Character.AI guide (lib/cai-guide.ts) for a visitor who didn't come in by ?from=cai (that
 * view has its own, under the three steps). In the page's language from the layout's provider, so the page itself
 * reads no cookies. The page shows it only while CAI_GUIDE is on.
 */
export default function CaiGuideLine() {
  const t = useT();
  return (
    <p className="muted small">
      {fillNodes(t("Saving your Character.AI characters first? {guide}."), {
        guide: <Link href={CAI_GUIDE_PATH}>{t("How to save them and your chats")}</Link>,
      })}
    </p>
  );
}
