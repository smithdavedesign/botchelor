import type { Metadata } from "next";
import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import { mailto } from "@/lib/company";
import { getT, getMetaT } from "@/lib/i18n/server";
import { contactEmail } from "@/lib/legal-entity";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
    title: t("Delete your Botchelor account"),
    description: t("How to delete your Botchelor account and everything in it, on the site or by email, and what is kept afterwards."),
    path: "/delete-account",
  });
}
// Per request, so a CONTACT_EMAIL set after the build shows without a redeploy.
export const dynamic = "force-dynamic";

/**
 * How to delete an account, open to anyone: Google Play asks for a page like this on the web, so someone who has taken the
 * app off their phone can still ask (docs/android.md). The delete itself is on /account (app/account/DeleteAccount.tsx,
 * lib/account.ts deleteAccount); what goes and what stays is said in that page's own words.
 */
export default async function DeleteAccountPage() {
  const t = await getT();
  const email = contactEmail();
  const mail = mailto("Delete my account");
  return (
    <article className="legal-page">
      <h1>{t("Delete your Botchelor account")}</h1>
      <p>{t("You can delete your account and everything in it yourself, on the site or in the Android app.")}</p>
      <ol>
        <li>{fillNodes(t("Sign in and open {account}."), { account: <Link href="/account#delete-account">{t("your account page")}</Link> })}</li>
        <li>{t("Open the part about deleting your account, at the foot of the page.")}</li>
        <li>{t("Type DELETE and press the button. It happens at once, and it can't be undone.")}</li>
      </ol>
      {email && mail && (
        <p>{fillNodes(t("Can't sign in? Email {email} from the address on the account and ask us to delete it."), { email: <a href={mail}>{email}</a> })}</p>
      )}
      <ul>
        <li>
          {fillNodes(t("{b} your sign-in, the characters that never went on a date (with their pictures), your companion conversations with what each companion remembers and your call records, the endings you called, your votes, points and badges, and your settings."), { b: <strong>{t("Goes:")}</strong> })}
        </li>
        <li>
          {fillNodes(t("{b} the dates your characters went on, since they belong to the other side too. Your characters' names stay on those dates, with no owner, closed to new dates; everything private about them goes. {x}{x2}"), { b: <strong>{t("Stays, without you:")}</strong>, x: t("Payment records are kept, without your name, as tax rules require."), x2: null })}
        </li>
      </ul>
      <p>{t("If you have a paid plan, cancel it first: deleting your account doesn't stop the payments.")} <Link href="/cancel">{t("How to cancel")}</Link></p>
      <p className="muted small">{fillNodes(t("The {privacy} says how long everything is kept."), { privacy: <Link href="/privacy">{t("privacy notice")}</Link> })}</p>
    </article>
  );
}
