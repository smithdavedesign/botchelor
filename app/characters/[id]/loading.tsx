import PageLoading from "@/app/PageLoading";

/** Shown the moment a link here is tapped, while the page loads (app/PageLoading.tsx). */
export default function CharacterLoading() {
  // As wide as the page from 1100px, so main doesn't widen under it when the page arrives.
  return <PageLoading shape="profile" label="Opening their page…" width="split" />;
}
