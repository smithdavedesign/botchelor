"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signinHere, trackCheckoutAnswer } from "@/app/conversion";
import { sendFunnel } from "@/app/funnel";
import { useT } from "@/app/I18nProvider";
import { startCheckout } from "@/app/shop/start-checkout";

/**
 * Subscribe (app/api/plans/checkout): both boxes ticked, then off to Stripe's page. The renewal terms are said above the
 * boxes and agreed to here, before paying (California's auto-renewal law).
 */
export function PlanCheckout({ price, trialDays = 0, year }: { price: string; trialDays?: number; year?: { price: string; save: number } | null }) {
  const t = useT();
  // Monthly or yearly (lib/paid-plans.ts PlanSpec.year), when the year is on sale; the boxes and the button say the one picked.
  const [term, setTerm] = useState<"month" | "year">("month");
  const shown = term === "year" && year ? year.price : price;
  const [adult, setAdult] = useState(false);
  const [renews, setRenews] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signin, setSignin] = useState<string | null>(null);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    // Intent to pay, for RepoHQ's funnel (app/funnel.ts), as the shop's Buy click counts.
    sendFunnel("checkout");
    setBusy(true);
    setError(null);
    setSignin(null);
    try {
      const { ok, status, data, message } = await startCheckout("/api/plans/checkout", { plan: "companion", term: year ? term : "month", attest: adult, renews });
      // The plan in the funnel (app/conversion.ts): begin_checkout once Stripe's page is opening, or the account wall.
      trackCheckoutAnswer(status, data, { sku: "companion_plan", place: "companion_plan" });
      if (ok && typeof data.url === "string") {
        window.location.href = data.url;
        return;
      }
      setError(message);
      // Signed out since the page loaded: sign in and come straight back here.
      if (status === 401) setSignin(signinHere());
    } catch {
      setError(t("Network error. Nothing was charged. Try again."));
    }
    setBusy(false);
  }
  return (
    <form className="plan-checkout" onSubmit={go}>
      {year && (
        <fieldset className="plan-terms">
          <legend className="sr-only">{t("How often to pay")}</legend>
          <label className="check">
            <input type="radio" name="plan-term" value="month" checked={term === "month"} onChange={() => setTerm("month")} />
            <span>{t("Monthly: {price}", { price })}</span>
          </label>
          <label className="check">
            <input type="radio" name="plan-term" value="year" checked={term === "year"} onChange={() => setTerm("year")} data-track="companion-plan-year" />
            <span>
              {t("Yearly: {price}", { price: year.price })} <strong className="plan-save">{t("save {n}%", { n: year.save })}</strong>
            </span>
          </label>
        </fieldset>
      )}
      <label className="check">
        <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
        <span>{t("I'm 18 or older.")}</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={renews} onChange={(e) => setRenews(e.target.checked)} />
        <span>
          {trialDays > 0
            ? t("I understand that after the {n}-day free trial it renews automatically at {price} until I cancel.", { n: trialDays, price: shown })
            : t("I understand it renews automatically at {price} until I cancel.", { price: shown })}
        </span>
      </label>
      <p className="cta-row">
        <button type="submit" className="button" disabled={busy || !adult || !renews} data-track="companion-plan-subscribe">
          {busy ? t("Opening Stripe…") : trialDays > 0 ? t("Subscribe: {n}-day free trial", { n: trialDays }) : t("Subscribe: {price}", { price: shown })}
        </button>
      </p>
      {error && (
        <p className="error small">
          {error}
          {signin && (
            <>
              {" "}
              <Link href={signin}>{t("Sign in")}</Link>
            </>
          )}
        </p>
      )}
    </form>
  );
}

/** Back from Stripe: waits (up to a minute) for the webhook to start the plan, then shows it. */
export function PlanWait() {
  const t = useT();
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    let tries = 0;
    const timer = setInterval(async () => {
      tries++;
      const res = await fetch("/api/plans").catch(() => null);
      const data = (await res?.json().catch(() => null)) as { plans?: { plan: string; active: boolean }[] } | null;
      if (data?.plans?.some((p) => p.plan === "companion" && p.active)) {
        clearInterval(timer);
        router.replace("/companion/plan");
        router.refresh();
      } else if (tries >= 20) {
        clearInterval(timer);
        setGaveUp(true);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <p className="plan-wait" role="status">
      {gaveUp
        ? t("Stripe hasn't told us about the payment yet. It can take a few minutes; refresh this page in a bit. If you were charged and it doesn't start, reply to Stripe's receipt and we'll sort it out.")
        : t("Thanks! Your plan starts as soon as Stripe confirms the payment, usually within seconds…")}
    </p>
  );
}
