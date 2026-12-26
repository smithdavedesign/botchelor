import { assetLinks } from "@/lib/store-app";

/** /.well-known/assetlinks.json: the Android app and this site are the same owner's (lib/store-app.ts, docs/android.md). */
export const dynamic = "force-dynamic";

export function GET(): Response {
  const links = assetLinks();
  if (!links) return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(JSON.stringify(links, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
