import { useRouter } from "next/navigation";
import { useState } from "react";
import { queueEvent } from "@/app/engagement";
import { useT } from "@/app/I18nProvider";
import type { ImportHandoff } from "@/lib/cai-export";
import { IMPORT_CAI_PATH, IMPORT_HANDOFF_KEY } from "@/lib/import-paths";

/** On to /import with whoever was picked, left in this tab only and read once there; `error` says why it couldn't. */
export function useBring() {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  function bring(left: ImportHandoff, counted: { made: boolean; messages: number }) {
    try {
      sessionStorage.setItem(IMPORT_HANDOFF_KEY, JSON.stringify(left));
    } catch {
      setError(t("This browser won't let one page hand them to the next (a private window?). Save the chat as text, then paste it in."));

      return;
    }

    queueEvent("export_brought", counted);
    router.push(IMPORT_CAI_PATH);
  }

  return { bring, error, setError };
}
