import { isLocale } from "@/lib/i18n/locales";
import { wordsFile } from "@/lib/i18n/words-file";

const FILE = /^([a-z]{2})-[0-9a-f]{12}\.json$/;

/**
 * The words client components show in one language (lib/i18n/words-file.ts). A page from before the last deploy names a
 * file that's gone: it gets today's words, which are its own but for a few, and doesn't keep them under the old address.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  const { file } = await params;
  const lang = FILE.exec(file)?.[1];
  const words = isLocale(lang) ? wordsFile(lang) : null;

  if (!words) return new Response("Not found", { status: 404 });

  return new Response(words.body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": words.path === `/i18n/${file}` ? "public, max-age=31536000, immutable" : "no-store",
    },
  });
}
