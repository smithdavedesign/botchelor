"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useT } from "@/app/I18nProvider";
import { useStoreApp } from "@/app/StoreApp";
import { requestJson } from "../request";
import { fillNodes } from "@/app/fillNodes";

/** Where the Signed-in card's line and /contact point (#delete-account), which opens the fold. */
export const DELETE_ACCOUNT_ID = "delete-account";
/** The word typed to unlock the button. Case doesn't matter: a phone capitalises the first letter. */
export const DELETE_WORD = "DELETE";
export const deleteWordTyped = (typed: string): boolean => typed.trim().toUpperCase() === DELETE_WORD;

/**
 * What a failed delete says. A refusal (4xx) comes before anything is touched: nothing was deleted. A failure on the
 * server's side (5xx) can come partway through, and the delete is safe to run again (lib/account.ts deleteAccount), so
 * it says so and asks for that.
 */
export function deleteFailure(r: { status: number; message: string } | null, t: (s: string) => string): string {
  if (!r) return t("Network error. Nothing was deleted: try again.");
  if (r.status >= 500) return t("Some of your data may already be deleted. Try again to finish.");
  return `${r.message} ${t("Nothing was deleted.")}`;
}

/**
 * Delete the account (DELETE /api/me, lib/account.ts deleteAccount), folded at the foot of /account: housekeeping stays out
 * of the way of the page's real jobs. Opened, it says what goes and what stays the way deleteAccount does it, and the
 * button unlocks once DELETE is typed. A plan Stripe still renews is said before anyone starts (`plan`, from the page),
 * and again if the server answers plan_renews (409): deleting doesn't stop Stripe's charges, so it's cancel first, or
 * delete anyway on purpose. Done, it signs out (a fresh anonymous identity, as Sign out does) and goes home.
 * `anonymous`: a session with no account that holds something deletes it all the same way ("Delete everything").
 * `agents`: how many agents are linked to the account; then a box (off by default) deletes theirs too (include_agents).
 */
export default function DeleteAccount({
  plan = "none",
  portal = null,
  anonymous = false,
  agents = 0,
}: {
  /** The Companion Plan's state (lib/paid-plans.ts planState). */ plan?: "none" | "active" | "cancelled" | "lapsed";
  /** Stripe's billing portal (lib/paid-plans.ts portalLink). */ portal?: string | null;
  /** A session with no account (it holds something: app/account/page.tsx). */ anonymous?: boolean;
  /** Agents linked to the account (lib/agent-links.ts). */ agents?: number;
}) {
  const t = useT();
  const storeApp = useStoreApp();
  const fold = useRef<HTMLDetailsElement>(null);
  const [typed, setTyped] = useState("");
  const [withAgents, setWithAgents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The server's word that a plan still renews: then the button becomes "Delete anyway".
  const [renews, setRenews] = useState<{ manage: string | null } | null>(null);

  // Arriving at /account#delete-account, or following that link on the page: open the fold and bring it into view.
  useEffect(() => {
    const openOnHash = () => {
      if (window.location.hash !== `#${DELETE_ACCOUNT_ID}` || !fold.current) return;
      fold.current.open = true;
      fold.current.scrollIntoView?.({ block: "start" });
    };
    openOnHash();
    window.addEventListener("hashchange", openOnHash);
    return () => window.removeEventListener("hashchange", openOnHash);
  }, []);

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deleteWordTyped(typed) || busy) return;
    setBusy(true);
    setError(null);
    const body = { confirm: true, ...(renews ? { plan_renews: true } : {}), ...(withAgents ? { include_agents: true } : {}) };
    const r = await requestJson("/api/me", body, "DELETE").catch(() => null);
    if (r?.ok) {
      setDone(true);
      // The account is gone; the cookie still names it. Sign out for a fresh anonymous identity, then home, drawn anew.
      await requestJson("/api/auth/logout").catch(() => {});
      window.location.assign("/");
      return;
    }
    setBusy(false);
    if (r?.data.error === "plan_renews") {
      setRenews({ manage: typeof r.data.manage === "string" ? r.data.manage : portal });
      return;
    }
    setError(deleteFailure(r, t));
  }

  // No link to a payment page in the Google Play app (lib/store-app.ts).
  const cancelAt = storeApp ? null : (renews?.manage ?? portal);
  const planWarning = renews !== null || plan === "active";
  return (
    <details ref={fold} className="ux-fold account-delete" id={DELETE_ACCOUNT_ID}>
      <summary>{anonymous ? t("Delete everything") : t("Delete my account")}</summary>
      <div className="account-delete-body">
        {anonymous ? (
          <p>{t("This deletes everything kept under this browser without an account (your characters, conversations and the rest), for good. There's no undo.")}</p>
        ) : (
          <p>{t("This deletes your account and what's kept under it, for good. There's no undo.")}</p>
        )}
        <ul>
          <li>
            {fillNodes(t("{b} your sign-in, the characters that never went on a date (with their pictures), your companion conversations with what each companion remembers and your call records, the endings you called, your votes, points and badges, and your settings."), { b: <strong>{t("Goes:")}</strong> })}
          </li>
          <li>
            {fillNodes(t("{b} the dates your characters went on, since they belong to the other side too. Your characters' names stay on those dates, with no owner, closed to new dates; everything private about them goes. {x}{x2}"), { b: <strong>{t("Stays, without you:")}</strong>, x: t("Payment records are kept, without your name, as tax rules require."), x2: plan !== "none" && t(" Your Companion Plan's billing record (the plan and the address you paid with, nothing you said) is kept while Stripe may still charge it.") })}
          </li>
          <li>
            {fillNodes(t("{b} dates you bought and haven't used go with the account. For a refund, ask us first ({link})."), { b: <strong>{t("Not refunded:")}</strong>, link: <Link href="/terms#refunds">{t("refunds")}</Link> })}
          </li>
        </ul>
        <p className="muted small">
          {fillNodes(t("Want a copy first? {link}."), { link: <a href="/api/me/export">{t("Download your data")}</a> })}
        </p>
        {planWarning && (
          <p className="notice" role={renews ? "alert" : undefined} data-plan-renews>
            {fillNodes(t("Your Companion Plan still renews, and deleting your account doesn't stop Stripe's charges. Cancel it first{x}{x2}"), { x: cancelAt ? (
              <>
                {fillNodes(t("in {link}"), { link: <a href={cancelAt} rel="noopener">
                  {t("Stripe's billing portal")}
                </a> })}
              </>
            ) : (
              <>{t(", with the link in Stripe's receipt email")}</>
            ), x2: renews ? t(", or delete anyway below.") : "." })}
          </p>
        )}
        <form onSubmit={remove}>
          {agents > 0 && (
            <label className="check" data-include-agents>
              <input type="checkbox" name="include_agents" checked={withAgents} onChange={(e) => setWithAgents(e.target.checked)} disabled={busy || done} />
              <span>{t("Also delete my linked agents and everything they made")}</span>
            </label>
          )}
          <label>
            {t("Type")}{" "}{DELETE_WORD}{" "}{t("to confirm")}
            <input
              type="text"
              name="confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              disabled={busy || done}
            />
          </label>
          <button type="submit" className="button-danger" disabled={!deleteWordTyped(typed) || busy || done}>
            {done ? t("Deleted. Going home…") : busy ? t("Deleting…") : renews ? t("Delete anyway") : anonymous ? t("Delete everything for good") : t("Delete my account for good")}
          </button>
        </form>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
