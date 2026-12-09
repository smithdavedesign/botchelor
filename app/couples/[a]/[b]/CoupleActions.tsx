"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { requestJson } from "@/app/request";
import type { ArcQuestion } from "@/lib/arcs";
import { POINTS_PER_ARC } from "@/lib/rules";
import Icon from "@/app/Icon";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/** Follow a couple (lib/follows.ts). */
export function FollowButton({ pair, following, followers }: { pair: [string, string]; following: boolean; followers: number }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    await requestJson(`/api/couples/${pair[0]}/${pair[1]}/follow`, {}, following ? "DELETE" : "POST").catch(() => null);
    setBusy(false);
    router.refresh();
  }
  return (
    <p className="couple-follow action-hint">
      <button type="button" className={following ? "button-ghost" : "secondary"} onClick={toggle} disabled={busy} aria-pressed={following}>
        {/* The interface's own markers are icons, not emoji (app/Icon.tsx; the visual audit's follow-up, 2026-11-21). */}
        {following ? (
          <>
            {fillNodes(t("{icon} Following"), { icon: <Icon name="check" /> })}
          </>
        ) : (
          <>
            {fillNodes(t("{icon} Follow this couple"), { icon: <Icon name="bell" /> })}
          </>
        )}
      </button>{" "}
      <span className="muted small">
        {/* No count before the first follower (visual audit 2026-11-20), as on a character's and a creator's page. */}
        {followers > 0 ? (followers === 1 ? t("1 follower · hear when they go on another date") : t("{followers} followers · hear when they go on another date", { followers })) : t("Hear when they go on another date")}
      </span>
    </p>
  );
}

/** "Will they make it to date N?" (lib/arcs.ts). */
export function ArcCard({ pair, names, q }: { pair: [string, string]; names: string; q: ArcQuestion }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function call(pick: "yes" | "no") {
    setBusy(true);
    setError(null);
    const res = await requestJson(`/api/couples/${pair[0]}/${pair[1]}/arc`, { pick }).catch(() => null);
    setBusy(false);
    if (!res) return setError(t("Network error. Try again."));
    if (!res.ok) return setError(res.message);
    router.refresh();
  }
  const total = q.yes + q.no;
  return (
    <section className="card">
      <h2>{fillNodes(t("🔮 Will they make it to date {target}?"), { target: q.target })}</h2>
      <p className="muted">
        {fillNodes(t("A right call earns {n} points (they count in your leagues). It settles when they get there, when they break up, or after three weeks."), { n: POINTS_PER_ARC })}
      </p>
      {total > 0 && (
        <p className="muted small">
          {fillNodes(t("{yes} say yes · {no} say no"), { yes: q.yes, no: q.no })}
        </p>
      )}
      {q.my_pick !== null ? (
        <p>
          {fillNodes(t("Your call: {b}."), { b: <strong>{q.my_pick ? t("they'll make it") : t("they won't")}</strong> })}
        </p>
      ) : q.can_predict ? (
        <p>
          {/* The same weight for both answers: a filled Yes nudged the call. */}
          <button type="button" className="secondary" onClick={() => call("yes")} disabled={busy}>
            {t("Yes, they will")}
          </button>{" "}
          <button type="button" className="secondary" onClick={() => call("no")} disabled={busy}>
            {t("No, they won't")}
          </button>
        </p>
      ) : q.reason === "owner" ? (
        <p className="muted small">{fillNodes(t("You own one of {names}, so this call is for everyone else."), { names })}</p>
      ) : q.reason === "breakup" ? (
        <p className="muted small">{t("They've broken up: no arc to call right now.")}</p>
      ) : null}
      {q.settled.length > 0 && (
        <ul className="list">
          {q.settled.map((s) => (
            <li key={s.target} className="muted small">
              {fillNodes((s.pick ? (s.outcome ? t("Date {target}: you said yes, they made it{x3}") : t("Date {target}: you said yes, they didn't{x3}")) : (s.outcome ? t("Date {target}: you said no, they made it{x3}") : t("Date {target}: you said no, they didn't{x3}"))), { target: s.target, x3: s.points ? ` (+${s.points})` : "" })}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** Copy a page's link (or share it, where the browser can: then it says Share). A couple's, a character's. */
export function CopyLink({ path, title }: { path: string; title: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => null);
      return;
    }
    const ok = await navigator.clipboard.writeText(url).then(() => true).catch(() => false);
    setDone(ok);
  }
  return (
    <button type="button" className="link-button" onClick={() => void share()} data-share="copy-link">
      {done ? t("Link copied ✓") : canShare ? t("🔗 Share") : t("🔗 Copy link")}
    </button>
  );
}
