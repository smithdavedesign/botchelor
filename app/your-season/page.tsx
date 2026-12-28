import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { getMetaT, getT } from "@/lib/i18n/server";
import { declaredMinor } from "@/lib/minor-flags";
import { pageMetadata } from "@/lib/seo";
import { savedPersona } from "@/lib/step-in";
import { stepInAccessFromCookies } from "@/lib/step-in-access";
import { seasonAllowance, SEASON_ROUNDS, SEASON_SUITORS, YOUR_SEASON_PATH, yourSeason } from "@/lib/your-season";
import { yourSeasonOpen } from "@/lib/your-season-switch";
import Under18Closed from "@/app/Under18Closed";
import YourSeasonBoard from "./YourSeasonBoard";

export const dynamic = "force-dynamic";

/** A person's own page: never indexed. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return {
    ...pageMetadata({ title: t("Your Season · Botchelor"), description: t("Be the lead of your own private season: six suitors, three rose ceremonies, and one of them is still texting you at the end."), path: YOUR_SEASON_PATH }),
    robots: { index: false, follow: true },
  };
}

/**
 * Your Season (lib/your-season.ts, docs/your-season.md): the person is the lead. Six of the house cast court them,
 * they date two a round, and after each round they hand out roses until one is left. Behind the 18+ gate like a
 * step-in date once it has started, and for accounts (a season lasts days). Closed (YOUR_SEASON=0, or step-in closed
 * to them): the site's not-found page.
 */
export default async function YourSeasonPage() {
  if (!yourSeasonOpen()) notFound();
  const t = await getT();
  const store = await cookies();
  const auth = authFromCookieStore(store);
  const db = await getDb();
  const access = await stepInAccessFromCookies(db, auth, store);
  if (!access) notFound();
  const member = access.kind === "member" ? access.userId : null;
  const [season, allowance, persona, under18] = member
    ? await Promise.all([yourSeason(db, member, t), seasonAllowance(db, member), savedPersona(db, member), declaredMinor(db, member)])
    : [null, { played: 0, may_start: true, plan: false }, null, false];

  if (under18) {
    return (
      <article className="stepin-setup your-season">
        <h1>{t("Your Season")}</h1>
        <Under18Closed t={t} />
      </article>
    );
  }
  return (
    <article className="stepin-setup your-season">
      <p className="kicker">{t("Your Season")}</p>
      <h1>{season?.status === "open" ? t("{name}, this is your season", { name: season.you }) : t("You're the lead this time")}</h1>
      {(!season || season.status !== "open") && (
        <p className="muted">
          {t("{n} of the show's cast court you. You take them on dates, two a round, and text them in between. After each of the {rounds} rounds you hand out roses, and whoever doesn't get one goes home. The last one standing is yours to keep texting, and they remember all of it.", { n: SEASON_SUITORS, rounds: SEASON_ROUNDS.length })}
        </p>
      )}
      {member ? (
        <YourSeasonBoard initial={season} initialAllowance={allowance} persona={persona} />
      ) : (
        <div className="card">
          <p>{t("A season lasts a few days, so it needs a free account to still be yours tomorrow.")}</p>
          <p className="cta-row">
            <Link className="button" href={`/account?next=${encodeURIComponent(YOUR_SEASON_PATH)}`} data-track="your-season-signup">
              {t("Make a free account")}
            </Link>
            <Link className="button secondary" href="/step-in" data-track="your-season-step-in">
              {t("Try one date first")}
            </Link>
          </p>
        </div>
      )}
      <p className="muted small">{t("Everyone on Botchelor is an AI character. Your season is private: nothing in it airs, and it changes nothing on the show.")}</p>
    </article>
  );
}
