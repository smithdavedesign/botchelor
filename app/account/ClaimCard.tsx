"use client";

import { useState } from "react";
import { requestJson } from "@/app/request";
import { useT } from "@/app/I18nProvider";
import { english, type T } from "@/lib/i18n/translate";

export type ClaimCardProps = { names: string[]; dates: number; conversations: number; pictures: number };

/** "Nell", "Nell and Sable", "Nell, Sable and 3 more". */
export function namesLine(names: string[], t: T = english): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return t("{a} and {b}", { a: names[0], b: names[1] });
  if (names.length === 3) return t("{a}, {b} and {c}", { a: names[0], b: names[1], c: names[2] });
  return t("{a}, {b} and {n} more", { a: names[0], b: names[1], n: names.length - 2 });
}

/** What comes with the characters, in words: only the kinds there are any of. */
export function comesWith(p: Pick<ClaimCardProps, "dates" | "conversations" | "pictures">, t: T = english): string {
  const parts = [
    p.dates ? (p.dates === 1 ? t("1 date") : t("{n} dates", { n: p.dates })) : "",
    p.conversations ? (p.conversations === 1 ? t("1 conversation") : t("{n} conversations", { n: p.conversations })) : "",
    p.pictures ? (p.pictures === 1 ? t("1 Studio picture") : t("{n} Studio pictures", { n: p.pictures })) : "",
  ].filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return t("{a} and {b}", { a: parts[0], b: parts[1] });
  return t("{a}, {b} and {c}", { a: parts[0], b: parts[1], c: parts[2] });
}

/** Where they go once the characters are in: the page that sent them here, or this one again with a line saying so (?claimed=). */
export const claimedHref = (brought: number, next: string | null = null): string => next ?? `/account?claimed=${brought}`;

/**
 * The one-time offer after signing in from a browser that had made characters without an account
 * (lib/account-claim.ts). Nothing moves until the button is pressed; "Not now" drops the offer. Which identity is
 * meant is in a cookie this page can't read: the buttons send no id. `next` is the page that sent them (a conversation
 * that comes with the characters: app/companion/[id]/noThread.ts).
 */
export default function ClaimCard({ names, dates, conversations, pictures, next = null }: ClaimCardProps & { next?: string | null }) {
  const t = useT();
  const [state, setState] = useState<"offer" | "busy" | "gone">("offer");
  const [error, setError] = useState<string | null>(null);
  const n = names.length;
  const withThem = comesWith({ dates, conversations, pictures }, t);
  // One character and nothing else: its name is said once. Otherwise who (and what comes with them), then the question.
  const ask =
    n === 1 && !withThem
      ? t("Bring {name} into this account?", { name: names[0] })
      : withThem
        ? t("{names}, with {things}. Bring them into this account?", { names: namesLine(names, t), things: withThem })
        : t("{names}. Bring them into this account?", { names: namesLine(names, t) });

  if (state === "gone") return null;

  const answer = async (body: { confirm: true } | { decline: true }) => {
    setState("busy");
    setError(null);
    const res = await requestJson("/api/me/claim", body).catch(() => null);
    if ("decline" in body) {
      setState("gone");
      return;
    }
    if (res?.ok) {
      // A whole page load either way: what an account holds is read on the server.
      window.location.assign(claimedHref(Number(res.data.characters) || n, next));
      return;
    }
    setError(res?.message ?? t("That didn't go through, and nothing was moved. Try again."));
    setState("offer");
  };

  return (
    <section className="card" data-claim-card>
      <h2>{n === 1 ? t("You made 1 character before signing in") : t("You made {n} characters before signing in", { n })}</h2>
      <p>{ask}</p>
      <p className="muted small">{t("Votes, predictions and free dates stay where they were, so nothing is counted twice. This offer lasts half an hour and is made once.")}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="account-actions">
        <button type="button" disabled={state === "busy"} onClick={() => answer({ confirm: true })}>
          {state === "busy" ? t("Bringing them in…") : n === 1 ? t("Bring {name} in", { name: names[0] }) : t("Bring them in")}
        </button>
        <button type="button" className="button-ghost" disabled={state === "busy"} onClick={() => answer({ decline: true })}>
          {t("Not now")}
        </button>
      </div>
    </section>
  );
}
