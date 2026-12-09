import PageLoading from "@/app/PageLoading";
import { getT } from "@/lib/i18n/server";

/** Shown the moment a link here is tapped, while the page loads (app/PageLoading.tsx). No redirect on this page, so the streamed 200 is safe. */
export default async function CompanionLoading() {
  const t = await getT();
  return <PageLoading shape="list" label={t("Loading the companions…")} width="wide" />;
}
