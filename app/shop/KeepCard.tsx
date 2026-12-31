import Link from "next/link";
import type { T } from "@/lib/i18n/translate";

/**
 * For a visitor who bought with no account (lib/guest-checkout.ts): what they bought lives on this browser's cookie,
 * and making an account here keeps it. Both ways make an account of this same visitor, so nothing has to move. Shown on
 * the shop once something is paid, and on the way back from Stripe before the payment has landed.
 */
export default function KeepCard({ t, google, units }: { t: T; google: boolean; units: string }) {
  const next = encodeURIComponent("/shop");

  return (
    <section className="card keep-card" aria-labelledby="keep-what-you-bought">
      <h2 id="keep-what-you-bought">{t("Keep what you bought")}</h2>
      <p>{t("Your {units} are in this browser only. Make an account here and they follow you to any device you sign in on.", { units })}</p>
      <p className="cta-row">
        {google && (
          <a className="button-google" href={`/api/auth/google/start?next=${next}`}>
            {t("Continue with Google")}
          </a>
        )}
        <Link className={google ? "button secondary" : "button"} href={`/account?next=${next}`} data-track="keep-make-account">
          {t("Create account")}
        </Link>
      </p>
      <p className="muted small">{t("Without one, clearing this browser's cookies loses them. If that happens, write to us with your Stripe receipt.")}</p>
    </section>
  );
}
