"use client";

import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import { CAI_GUIDE_PATH } from "@/lib/import-paths";

/**
 * /import's quiet line to the Character.AI guide (lib/cai-guide.ts): under the three steps for a visitor who came in by
 * ?from=cai, at the foot of the page for anyone else. The page shows it only while CAI_GUIDE is on.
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
