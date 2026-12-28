/** Client-side JSON calls to the app's own API, with the error body turned into one readable line. */
import type { T } from "@/lib/i18n/translate";

type ErrorBody = {
  error?: string;
  message?: string;
  field?: string;
  issues?: { field: string; message: string }[];
  character_name?: string;
  partner_name?: string;
};

export function describeError(data: ErrorBody): string {
  // The API's own words are for agents (they name its tools and the date's id); a person gets the plain version, and the
  // page that shows it links the date (`watch_path`). 2026-11-14 feedback: "a new user will think it broke".
  if (data.error === "date_in_progress" && data.character_name && data.partner_name) {
    return `${data.character_name} is still on a date with ${data.partner_name}, so nothing was booked or spent. Watch that one first, then send them out again.`;
  }
  if (data.error === "content_rejected") return `${data.message ?? "That was rejected."} (Check: ${data.field}.)`;
  if (data.issues?.length) return data.issues.map((i) => `${i.field}: ${i.message}`).join(" ");
  return data.message ?? "Something went wrong. Try again.";
}

/**
 * A refusal's field messages alone, without the field names describeError puts before them ("email: …"): for a small form
 * whose messages already say which box they're about (the Sunday letter's, app/NewsletterForm.tsx). Null when it has none.
 */
export function issueWords(data: Record<string, unknown>): string | null {
  const issues = Array.isArray(data.issues) ? (data.issues as { message?: unknown }[]) : [];
  const words = issues.map((i) => i?.message).filter((m): m is string => typeof m === "string" && m.length > 0);
  return words.length ? words.join(" ") : null;
}

/** A refusal's "Watch it" link: a date still being filmed (date_in_progress) names its page. */
export function watchLinkOf(data: Record<string, unknown>): { href: string; label: string } | undefined {
  return data.error === "date_in_progress" && typeof data.watch_path === "string" && data.watch_path.startsWith("/episodes/")
    ? { href: data.watch_path, label: "Watch it" }
    : undefined;
}

/** Where a refusal points, in the reader's words: the date to watch, or the page that settles it (lib/brought-gate.ts). */
export function refusalLinkOf(data: Record<string, unknown>, t: T): { href: string; label: string } | undefined {
  const watch = watchLinkOf(data);
  if (watch) return { href: watch.href, label: t("Watch it") };
  const { href, link } = data;

  return typeof href === "string" && href.startsWith("/characters/") && typeof link === "string" ? { href, label: link } : undefined;
}

/** What a small form says when its route refuses: the route's own sentence, and where it points. */
export type Refused = { text: string; link?: ReturnType<typeof refusalLinkOf> };

export const refusedBy = (data: Record<string, unknown>, t: T): Refused => ({
  text: typeof data.message === "string" ? data.message : t("That didn't work; try again in a moment."),
  link: refusalLinkOf(data, t),
});

export type ApiResult = { ok: boolean; status: number; data: Record<string, unknown>; message: string };

/**
 * `timeoutMs`: give up after this long (the call then rejects with a TimeoutError), so a long job's button never spins
 * past the server's own limit (2026-10-25: a Studio shoot "spinning forever").
 */
export async function requestJson(url: string, body: unknown = {}, method: "POST" | "DELETE" | "PATCH" | "PUT" = "POST", opts: { timeoutMs?: number; headers?: Record<string, string> } = {}): Promise<ApiResult> {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json", ...opts.headers },
    body: JSON.stringify(body),
    ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data, message: describeError(data as ErrorBody) };
}
