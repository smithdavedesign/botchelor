import { json, type Session } from "@/lib/http";
import { getMetaT } from "@/lib/i18n/server";
import { inTheirs, type Told } from "@/lib/i18n/translate";

/** A way on from a refusal: a link, whose label is said as the refusal is. */
type Way = { label: string; made?: Told["made"] };

type Refusal = Told & { ok: false; status: number; next?: readonly Way[] };

/**
 * What a page gets of a library's refusal: all of it but its status, said in the reader's language. The library keeps it
 * in English for agents and logs, with what it was made of (lib/i18n/translate.ts told).
 */
export async function refusalBody<R extends Refusal>(r: R) {
  const t = await getMetaT();
  const { ok: _ok, status: _status, made: _made, next, ...body } = r;
  const ways = next?.map(({ made, ...way }) => ({ ...way, label: inTheirs({ message: way.label, made }, t) }));

  return { ...body, message: inTheirs(r, t), ...(ways && { next: ways }) };
}

/** A library's refusal, as a route answers it. */
export const turnAway = async <R extends Refusal>(sess: Session | undefined, r: R): Promise<Response> => json(await refusalBody(r), r.status, sess);

/** A refusal of a route's own, in the reader's language. `words` are marked where they're written (`msg`). */
export const refuse = (sess: Session | undefined, status: number, error: string, words: string): Promise<Response> => turnAway(sess, { ok: false, status, error, message: words });
