import PageLoading from "@/app/PageLoading";
import AgentHint from "./AgentHint";

/** Shown the moment a link here is tapped, while the page loads (app/PageLoading.tsx). */
export default function EpisodeLoading() {
  return (
    <>
      <AgentHint />
      <PageLoading shape="date" label="Opening the date…" width="wide" />
    </>
  );
}
