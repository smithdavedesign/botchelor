/**
 * The sign-in page (app/account/page.tsx), opened on "Sign in" and coming back to `path` after it: for a page only its
 * owner can open, met signed out (an email's or a push's link, in whatever browser that opened). How the visit got here
 * (the email's utm tags, lib/email.ts emailLink) goes along, so the log still counts it as the email's. Pure.
 */
export function signInHref(path: string, query: Record<string, string | string[] | undefined> = {}): string {
  const q = new URLSearchParams({ next: path, signin: "1" });

  for (const [k, v] of Object.entries(query)) if (k.startsWith("utm_") && typeof v === "string") q.set(k, v);

  return `/account?${q}`;
}
