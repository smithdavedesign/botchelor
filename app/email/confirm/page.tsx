import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirm your email · Botchelor", robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The link in the email that confirms an address for an account's notifications (lib/email.ts startEmailOptIn). A
 * button, not a confirmation on opening: until 2026-12-29 the link itself turned email on, and a mail scanner that
 * opens every link confirmed an address its owner never saw, which then got a character's texts. Not behind the 18+
 * gate (proxy.ts lets /email/ through), so it works on whatever device the email is read on.
 */
export default async function ConfirmEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const p = await searchParams;
  // One token or none: a link with two is nobody's.
  const token = Array.isArray(p.t) ? null : (p.t ?? null);

  return (
    <article className="legal-page">
      <h1>Emails from Botchelor</h1>
      {p.done ? (
        <p className="notice" role="status">
          Done. Emails come to this address now. You can turn them off on your <Link href="/account">account page</Link>, or with the link at the
          foot of any of them.
        </p>
      ) : p.invalid || !token ? (
        <p className="notice">
          That link doesn&apos;t work any more: they last two days and work once. If email isn&apos;t on yet, turn it on again on your{" "}
          <Link href="/account">account page</Link>.
        </p>
      ) : (
        <form method="post" action={`/api/email/confirm?t=${encodeURIComponent(token)}`}>
          <p>Send emails to this address when your characters text, plan a second date, or move up a stage?</p>
          <button type="submit" className="primary">
            Yes, email me here
          </button>
        </form>
      )}
    </article>
  );
}
