"use client";

import { useParams } from "next/navigation";
import { useT } from "@/app/I18nProvider";

/**
 * #2680 (the 2026-12-04-0946 run: "episode web pages are client-rendered, so curl/agents see no transcript"): a line
 * only a screen reader or a plain fetch reads, in the loading shell a fetch gets first, pointing at the date as data.
 * The JSON is the viewer's own view (/api/episodes/<id>), so it shows nothing the page wouldn't.
 */
export default function AgentHint() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  return <p className="sr-only">{t("Reading this as an agent? The date plays in the browser; its lines are at /api/episodes/{id} (JSON) or the MCP tool get_episode.", { id })}</p>;
}
