import type { Metadata } from "next";
import Link from "next/link";
import { BETA_DAYS, getInvite, inviteSourceCounts, sourceLabel, verifyReviewToken } from "@/lib/adult/invites";
import { getDb } from "@/lib/db";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("Invite request · Botchelor"), robots: { index: false, follow: false } };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Where the invite request email's link lands (lib/adult/invites.ts): the request, and Approve or Decline. Buttons, not
 * an action on opening, so a mail scanner that opens links can't decide anything.
 */
export default async function InviteReview({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const p = await searchParams;
  const token = typeof p.t === "string" ? p.t : null;
  const userId = verifyReviewToken(token);
  const db = userId ? await getDb() : null;
  const invite = db && userId ? await getInvite(db, userId) : null;
  if (!token || !invite || p.invalid) {
    return (
      <>
        <h1>{t("Invite request")}</h1>
        <p className="error" role="alert">
          {t("That link doesn't work: it's expired or wasn't for a request we have.")}
        </p>
        <p className="muted small">{t("The newest request email has a working link; nothing was approved or declined.")}</p>
        <p>
          <Link className="button" href="/">
            {t("Back to the show")}
          </Link>
        </p>
      </>
    );
  }
  const done = typeof p.done === "string" ? p.done : null;
  // Every request so far by where it came from (the verdict card, an outreach link, the subscribe page itself).
  const bySource = db ? await inviteSourceCounts(db).catch(() => []) : [];
  return (
    <section data-invite-review>
      <h1>{t("Invite request")}</h1>
      <ul>
        <li>
          <strong>{invite.email}</strong>
        </li>
        <li className="muted small">{fillNodes(t("Account {user_id}"), { user_id: invite.user_id })}</li>
        <li>{fillNodes(t("Connecting from: {x}"), { x: invite.country ?? t("unknown") })}</li>
        <li>{fillNodes(t("Their note: {x}"), { x: invite.note ?? t("(none)") })}</li>
        <li data-invite-source>{fillNodes(t("Came from: {sourceLabel}"), { sourceLabel: sourceLabel(invite.source) })}</li>
        <li className="muted small">{fillNodes(t("Asked {toUTCString}"), { toUTCString: new Date(invite.requested_at).toUTCString() })}</li>
      </ul>
      {done === "approved" ? (
        <p className="notice notice-ok" data-invite-done="approved">
          {fillNodes((p.welcomed ? t("Approved: they have {n} days of After Dark. The welcome email is on its way.") : t("Approved: they have {n} days of After Dark. The welcome email didn't go out (email is off or capped): let them know yourself.")), { n: BETA_DAYS })}
        </p>
      ) : done === "declined" ? (
        <p className="notice" data-invite-done="declined">
          {t("Declined. Nothing was sent to them.")}
        </p>
      ) : invite.status !== "pending" ? (
        <p className="notice" data-invite-done={invite.status}>
          {fillNodes(t("Already {status}."), { status: invite.status })}
        </p>
      ) : (
        <form method="post" action={`/api/invites/review?t=${encodeURIComponent(token)}`}>
          <p>
            {fillNodes(t("Approving gives them {n} days free: scenes and pictures on you, video on them. The welcome email says so."), { n: BETA_DAYS })}
          </p>
          <button type="submit" name="action" value="approve" className="primary">
            {t("Approve")}
          </button>{" "}
          <button type="submit" name="action" value="decline">
            {t("Decline")}
          </button>
        </form>
      )}
      {bySource.length > 0 && (
        <p className="muted small" data-invite-sources>
          {fillNodes(t("Requests so far, by where they came from: {join}."), { join: bySource
            .map((s) => `${sourceLabel(s.source)} ${s.requests}${s.pending ? ` (${s.pending} waiting)` : ""}`)
            .join(" · ") })}
        </p>
      )}
    </section>
  );
}
