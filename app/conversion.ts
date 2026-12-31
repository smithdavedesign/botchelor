import { gaOff } from "@/lib/ga-guard";
import { queueEvent } from "./engagement";
import { sendFunnel } from "./funnel";

/**
 * The show's conversions, sent from the browser to GA4 as gtag events
 * when GA is loaded (mark them as key events in GA4), and to the GTM dataLayer when the container is loaded.
 * Props are small enums and booleans only — never a name, id, bio or anything a person typed.
 */
export type Conversion =
  | "character_created"
  | "date_started"
  // Stepped into a date with a cast member (app/step-in/StepInSetup.tsx): starting a date too, so it activates.
  | "step_in_started"
  | "prediction_made"
  | "character_rated"
  // The showcase's reels (app/showcase/reels): which call to action was tapped (date, see_all, after_dark, create).
  | "reel_cta"
  // After Dark's invite-only beta (lib/adult/invites.ts): a request sent. Never reaches Google (no GA on After Dark).
  | "ad_invite_requested"
  | "ad_taste_started"
  // The Sunday letter (lib/newsletter.ts): a sign-up sent, from the footer or /newsletter (place). Never the address.
  | "newsletter_signup"
  // An ask for a guest spot sent from /guest (lib/guest-requests.ts). Never the name, address or link.
  | "guest_request"
  // A question sent to Dear Botchelor (lib/advice.ts). Never its words.
  | "advice_question"
  // GA4's recommended names, so its reports and key-event suggestions pick them up.
  | "sign_up"
  | "begin_checkout"
  // A Buy or Subscribe the account wall turned away (a guest's 401): reason "account_required". begin_checkout counts
  // only the ones that reached Stripe, so the wall's loss is its own number.
  | "checkout_blocked"
  | "purchase";

type Props = Record<string, string | number | boolean>;
type DataLayerWindow = Window & { dataLayer?: Record<string, unknown>[]; gtag?: (...args: unknown[]) => void };

export function trackConversion(name: Conversion, props: Props = {}): void {
  try {
    const w = window as DataLayerWindow;
    // Nothing for Google from a tab that has shown After Dark (lib/ga-guard.ts; gtag.js would drop it anyway).
    if (!gaOff(w)) {
      // gtag is defined by the GA4 snippet (NEXT_PUBLIC_GA_ID set); a plain dataLayer object isn't a GA4 event.
      if (typeof w.gtag === "function") w.gtag("event", name, props);
      // Push only when GTM is on the page (NEXT_PUBLIC_GTM_ID set); otherwise there's no container to read it.
      if (Array.isArray(w.dataLayer)) w.dataLayer.push({ event: name, ...props });
    }
  } catch {
    /* ignore */
  }
  // Our own engagement log gets every conversion too, on every host (lib/engagement.ts).
  queueEvent(name, props);
  // Starting a date is the core action RepoHQ counts as activation (GROWTH.md), stepping into one too (no account
  // needed); the beacon sends it once per browser.
  if (name === "date_started" || name === "step_in_started") sendFunnel("activate");
}

/**
 * A Buy or Subscribe call's answer, counted: begin_checkout only when it opened Stripe (a 200 with Stripe's link), and
 * checkout_blocked {reason: "account_required"} when the account wall turned a guest away (a 401). Before 2026-11-30
 * begin_checkout went with the click, so "Clicked Buy" counted people the wall stopped and its loss never showed.
 */
export function trackCheckoutAnswer(status: number, data: Record<string, unknown>, props: Props): void {
  // A visitor's Buy (lib/guest-checkout.ts) says so, to tell how many of the checkouts come with no account.
  if (status === 200 && data.url) trackConversion("begin_checkout", data.guest === true ? { ...props, guest: true } : props);
  else if (status === 401 && data.error === "account_required") trackConversion("checkout_blocked", { reason: "account_required", ...props });
}

/** Sign in, then back to this very page (the account page's ?next=, a local path only): the date they were buying on. */
export function signinHere(): string {
  try {
    const here = `${location.pathname}${location.search}`;
    return here && here !== "/" ? `/account?next=${encodeURIComponent(here)}` : "/account";
  } catch {
    return "/account";
  }
}
