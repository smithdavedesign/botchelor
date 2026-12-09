import PageLoading from "@/app/PageLoading";
import { getT } from "@/lib/i18n/server";

/** Shown the moment a link here is tapped, while the page loads (app/PageLoading.tsx). */
export default async function CharactersLoading() {
  const t = await getT();
  return <PageLoading shape="list" label={t("Loading the characters…")} width="wide" />;
}
