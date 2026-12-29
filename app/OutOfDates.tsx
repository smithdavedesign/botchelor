"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { signinHere, trackCheckoutAnswer } from "@/app/conversion";
import { sendFunnel } from "@/app/funnel";
import { requestJson } from "@/app/request";
import { useWords } from "@/app/I18nProvider";
import { wordsLocale } from "@/app/weekly-time";
import { useStoreApp } from "@/app/StoreApp";
import { fillNodes } from "@/app/fillNodes";
import { msg } from "@/lib/i18n/translate";
import type { Words } from "@/lib/i18n/words";

/** One pack on sale, as the 429 lists it (lib/catalog.ts onSale). */
export type WallPack = { sku: string; name: string; price_cents: number; episodes: number };

/** What the 429 episode_limit_reached body says about where to go next (app/api/episodes). */
export type OutOfDatesData = {
  resets_at: string;
  shop: string;
  packs: WallPack[];
  /** The Companion Plan's page, while companions and the plan are open. */
  plan?: string;
  /** This person's companion thread with the character they tried to send, if they have one. */
  thread?: string;
  /** Whether the Sunday letter takes addresses (the Plus tile's optional email). */
  newsletter?: boolean;
};

/** The wall's data from a refused booking, or null for any other refusal. */
export function outOfDatesFrom(data: Record<string, unknown>): OutOfDatesData | null {
  if (data.error !== "episode_limit_reached" || typeof data.resets_at !== "string") return null;
  const packs = Array.isArray(data.packs)
    ? (data.packs as unknown[]).filter(
        (p): p is WallPack =>
          typeof p === "object" && p !== null && typeof (p as WallPack).sku === "string" && typeof (p as WallPack).price_cents === "number" && typeof (p as WallPack).episodes === "number",
      )
    : [];
  return {
    resets_at: data.resets_at,
    shop: typeof data.shop === "string" ? data.shop : "/shop",
    packs,
    plan: typeof data.plan === "string" ? data.plan : undefined,
    thread: typeof data.thread === "string" ? data.thread : undefined,
    newsletter: data.newsletter === true,
  };
}

const price = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);

/** "Monday" (the week resets Monday 00:00 UTC, which is Sunday evening in the Americas: the viewer's own day). */
function resetDay(iso: string, { t, locale }: Words): string {
  const d = new Date(iso);

  return Number.isNaN(d.getTime()) ? t("Monday") : d.toLocaleDateString(wordsLocale(locale), { weekday: "long" });
}

/**
 * The wall where the free dates run out (2026-11-14, "money at the wall"): the one moment anyone has shown intent to
 * pay, so it sells there instead of pointing at the shop. One line says what's on offer, then one 18+ box and a button
 * per pack (the bigger one first), the character's own texts if the person has a thread with them, and the Plus tile.
 * Checkout works as the shop's Buy button does (app/shop/BuyButton.tsx): a pending order, then Stripe's own page.
 * Nothing here changes points, pairings or endings.
 */
export default function OutOfDates({ data: wall, first }: { data: OutOfDatesData; first: string }) {
  const words = useWords();
  const { t } = words;
  // In the Google Play app nothing is sold (lib/store-app.ts): the wall says when the free ones come back, and no more.
  const storeApp = useStoreApp();
  const data: OutOfDatesData = storeApp ? { ...wall, packs: [], plan: undefined } : wall;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signin, setSignin] = useState<string | null>(null);
  const packs = [...data.packs].sort((a, b) => b.episodes - a.episodes);
  const offer = packs.map((p, i) => t(i === 0 ? msg("{n} more dates {price}") : msg("{n} more {price}"), { n: p.episodes, price: price(p.price_cents) })).join(" · ");

  async function buy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // Which pack: the button that submitted (each is a submit button named sku); the first pack if a browser can't say.
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const sku = submitter?.value || packs[0]?.sku;
    if (!sku) return;
    sendFunnel("checkout");
    setBusy(sku);
    setError(null);
    setSignin(null);
    try {
      const { status, data: res, message } = await requestJson("/api/checkout", { sku, attest: form.get("attest") === "on" }, "POST", { reader: words });
      // begin_checkout only once Stripe's page is opening; the account wall is checkout_blocked (app/conversion.ts).
      trackCheckoutAnswer(status, res, { sku, place: "out_of_dates" });
      if (status === 200 && typeof res.url === "string") {
        window.location.assign(res.url);
        return;
      }
      setError(message);
      // Sign in, then straight back to the date they were on (not the shop).
      if (status === 401 && typeof res.signin === "string") setSignin(signinHere());
    } catch {
      setError(t("Network error. Try again."));
    }
    setBusy(null);
  }

  return (
    <div className="out-of-dates card" role="alert" data-out-of-dates>
      <p className="out-of-dates-head">
        <strong>{fillNodes(t("Out of free dates until {resetDay}."), { resetDay: resetDay(data.resets_at, words) })}</strong>
      </p>
      <p className="out-of-dates-offer">
        {offer && <span>{offer}</span>}
        {offer && data.thread && " · "}
        {data.thread && (
          <>
            {fillNodes(t("or {link} when the week resets"), { link: <Link href={data.thread}>{fillNodes(t("let {first} text you"), { first })}</Link> })}
          </>
        )}
        {!offer && !data.thread && (
          <>
            {fillNodes(t("Free dates come back {resetDay}. {link}"), { resetDay: resetDay(data.resets_at, words), link: storeApp ? null : <Link href={data.shop}>{t("The shop")}</Link> })}
          </>
        )}
      </p>
      {packs.length > 0 && (
        <form className="out-of-dates-buy" onSubmit={(e) => void buy(e)}>
          {/* One box gates every pack's button (the shop's Buy asks the same); the button pressed names the pack. */}
          <label className="check">
            <input type="checkbox" name="attest" required />
            <span>
              {fillNodes(t("I'm 18 or older and agree to the {link}."), { link: <Link href="/terms">{t("terms and refund policy")}</Link> })}
            </span>
          </label>
          <div className="out-of-dates-packs">
            {packs.map((p, i) => (
              <button key={p.sku} type="submit" name="sku" value={p.sku} className={i === 0 ? "primary" : "secondary"} disabled={busy !== null} data-wall-sku={p.sku}>
                {busy === p.sku ? t("Opening Stripe…") : `${t("{n} more dates", { n: p.episodes })} · ${price(p.price_cents)}`}
              </button>
            ))}
          </div>
          <p className="muted small">{t("Paid once on Stripe's own page. Dates add up and never expire; they never change points or endings.")}</p>
        </form>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
          {signin && (
            <>
              {" "}
              <Link href={signin}>{t("Sign in")}</Link>
            </>
          )}
        </p>
      )}
      {data.plan && (
        <p className="muted small">
          {fillNodes(t("Talk with {first} as much as you like meanwhile: {link}."), { first, link: <Link href={data.plan}>{t("the Companion Plan")}</Link> })}
        </p>
      )}
    </div>
  );
}
