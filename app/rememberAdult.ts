import { ADULT_COOKIE, ADULT_COOKIE_MAX_AGE } from "@/lib/age";

/**
 * Keeps a visitor's "I'm 18 or older" from a script, for a year: the gate's own yes (app/AgeGate.tsx) and the question
 * under a Text button (app/companion/TalkButton.tsx). The same name and life as the server's (lib/age.ts adultCookie);
 * a script can't set HttpOnly, which is the one difference.
 */
export function rememberAdult(): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ADULT_COOKIE}=1; Path=/; Max-Age=${ADULT_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}
