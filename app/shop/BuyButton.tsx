"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { signinHere, trackCheckoutAnswer } from "@/app/conversion";
import { sendFunnel } from "@/app/funnel";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";
import { startCheckout } from "./start-checkout";

/**
 * Starts buying one item: the server stores a pending order and answers with the owner's Stripe Payment
 * Link for it, and the browser goes there. `label` is the button text (STRIPE_PRICE_LABEL). The shop always shows it,
 * off while no Payment Link is set (app/shop/page.tsx; the UX audit's "a shop that always shows Buy"). `place` says
 * where the click came from (the shop, or the out-of-dates wall) on the begin_checkout event. `quiet`: the outlined
 * button, for every pack but the one the page leads with (one loud button a page). `episodeId`: the date whose film is
 * bought (lib/bought-films.ts).
 */
export default function BuyButton({
  sku,
  label,
  disabled,
  place = "shop",
  quiet = false,
  episodeId,
}: {
  sku: string;
  label: string;
  disabled: boolean;
  place?: string;
  quiet?: boolean;
  episodeId?: string;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signin, setSignin] = useState<string | null>(null);
  const [owned, setOwned] = useState(false);

  async function buy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    setSignin(null);
    setOwned(false);
    try {
      const { status, data, message } = await startCheckout("/api/checkout", { sku, attest: form.get("attest") === "on", ...(episodeId ? { episode_id: episodeId } : {}) });
      // begin_checkout only once Stripe's page is opening; the account wall is checkout_blocked (app/conversion.ts).
      trackCheckoutAnswer(status, data, { sku, place });
      if (status === 200 && typeof data.url === "string") {
        window.location.assign(data.url);
        return;
      }
      setError(message);
      // Buying needs an account (the server says so even if this page was loaded signed in and signed out since).
      // Back to this page once signed in.
      if (status === 401 && typeof data.signin === "string") setSignin(signinHere());
      // Bought before, perhaps in another tab: the film is on its own page.
      setOwned(data.error === "already_yours");
    } catch {
      setError(t("Network error. Try again."));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={buy}>
      <label className="check">
        <input type="checkbox" name="attest" required disabled={disabled} />
        <span>
          {fillNodes(t("I'm 18 or older and agree to the {terms}."), { terms: <Link href="/terms">{t("terms and refund policy")}</Link> })}
        </span>
      </label>
      {/* Intent to pay, for RepoHQ's funnel (app/funnel.ts): every Buy click, counted on the click itself, since the
          required checkbox stops the form's submit until it's ticked. */}
      <button type="submit" className={quiet ? "secondary" : undefined} disabled={busy || disabled} onClick={() => sendFunnel("checkout")}>
        {busy ? t("Opening Stripe…") : label}
      </button>
      {error && (
        <p className="error">
          {error}
          {signin && (
            <>
              {" "}
              <Link href={signin}>{t("Sign in")}</Link>
            </>
          )}
          {owned && (
            <>
              {" "}
              <Link href="/films">{t("Your films")}</Link>
            </>
          )}
        </p>
      )}
    </form>
  );
}
