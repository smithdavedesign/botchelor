"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/app/I18nProvider";
import { useStoreApp } from "@/app/StoreApp";
import type { CompanionAllowance } from "@/lib/companion-plan";
import { mayResend, type TypedAddress } from "@/lib/companion-shared";
import { WayBackBox, type SendWayBack } from "./TextMe";

/**
 * A guest's free replies are gone (lib/companion-shared.ts). Until 2026-12-29 this was one link to the account page and
 * its four boxes, and no guest who met it ever made an account. Now it asks for one thing, here: where the character
 * should text them (lib/way-back.ts). An address brings a few more replies at once, and the link in its email keeps the
 * chat on any device and makes the address their account. Once those are gone too it says to open that email.
 *
 * Under the box, quietly: Google, and the account with a handle that was the only way before. Where no address can be
 * taken (WAY_BACK=0, or this server sends no email), the wall is what it was.
 */
export default function GuestWall({
  allowance,
  name,
  account,
  google,
  typed,
  busy,
  onSend,
}: {
  allowance: CompanionAllowance;
  name: string;
  /** The account page, coming back to this chat. */
  account: string;
  google: string | null;
  typed: TypedAddress | null;
  busy: boolean;
  onSend: SendWayBack;
}) {
  const t = useT();
  const storeApp = useStoreApp();
  const way = allowance.way_back;
  const [changing, setChanging] = useState(false);
  const [again, setAgain] = useState<{ text: string; error: boolean } | null>(null);
  const [sending, setSending] = useState(false);
  const spent = <strong>{t("That's your {n} free replies without an account.", { n: allowance.per_day })}</strong>;

  if (!way || (!way.open && !way.sent_to)) {
    return (
      <div className="companion-out" role="status" data-guest-wall="account">
        <p>
          {spent} {t("Make a free account to keep talking: this conversation is kept, and {name} remembers all of it.", { name })}
        </p>
        <p className="cta-row">
          <Link className="button" href={account} data-track="companion-guest-signup">
            {t("Keep talking with {name}", { name })}
          </Link>
        </p>
      </div>
    );
  }

  // The plan, for a visitor too (lib/guest-checkout.ts): quiet, under the wall's own ways on. Never in the store app,
  // where nothing is sold and no page that sells is linked (docs/android.md).
  const plan = allowance.plan_open && !storeApp && (
    <p className="text-me-ways">
      <Link className="linklike small" href="/companion/plan" data-track="companion-guest-plan">
        {t("or talk without a limit: the Companion Plan, {price}, no account needed", { price: allowance.price })}
      </Link>
    </p>
  );
  const others = (
    <p className="text-me-ways">
      {google && (
        <a className="linklike small" href={google} data-track="companion-guest-google">
          {t("or Continue with Google")}
        </a>
      )}
      <Link className="linklike small muted" href={account} data-track="companion-guest-signup">
        {t("Make an account with a handle")}
      </Link>
    </p>
  );

  async function sendAgain() {
    setSending(true);
    const wrong = await onSend({ again: true });
    setSending(false);
    setAgain(wrong ? { text: wrong, error: true } : { text: t("Sent again."), error: false });
  }

  // The link is out and its extra replies are gone: the way on is in their inbox.
  if (way.sent_to && !changing) {
    return (
      <div className="companion-out" data-guest-wall="sent">
        <p role="status">
          {spent} {t("Open the email we sent to {address} to keep talking with {name}.", { address: typed?.email ?? way.sent_to, name })}
        </p>
        <p className="text-me-ways">
          {mayResend(typed) && (
            <button type="button" className="linklike small" onClick={() => void sendAgain()} disabled={busy || sending} data-track="companion-way-back-again">
              {sending ? "…" : t("Send it again")}
            </button>
          )}
          {way.open && (
            <button type="button" className="linklike small" onClick={() => setChanging(true)} disabled={busy} data-track="companion-way-back-change">
              {t("Change the address")}
            </button>
          )}
        </p>
        {again && (
          <p className={again.error ? "error" : "muted small"} role={again.error ? "alert" : "status"}>
            {again.text}
          </p>
        )}
        {others}
        {plan}
      </div>
    );
  }

  return (
    <div className="companion-out" data-guest-wall="ask">
      <p role="status">
        {spent}{" "}
        {way.more > 0
          ? t("Where should {name} text you? You get {n} more replies now, and the link in the email keeps this chat.", { name, n: way.more })
          : t("Where should {name} text you? The link in the email keeps this chat.", { name })}
      </p>
      <WayBackBox
        button={way.more > 0 ? t("Keep talking") : t("Send me a link")}
        loud
        busy={busy}
        onSend={async (ask) => {
          const wrong = await onSend(ask);

          if (!wrong) setChanging(false);

          return wrong;
        }}
        track="companion-way-back-wall"
      />
      {others}
      {plan}
    </div>
  );
}
