import PageLoading from "@/app/PageLoading";
import { getT } from "@/lib/i18n/server";

/** Shown the moment a link here is tapped, while the page loads (app/PageLoading.tsx). */
export default async function WatchRoomLoading() {
  const t = await getT();
  return <PageLoading shape="date" label={t("Opening the watch room…")} width="wide" />;
}
