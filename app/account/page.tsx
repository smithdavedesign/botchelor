import type { Metadata } from "next";
import WritingStylePicker from "@/app/WritingStylePicker";
import { storedStyles, stylesOpen } from "@/lib/writing-style";
import { cookies } from "next/headers";
import Link from "next/link";
import { BadgeList } from "@/app/Badges";
import { UnblockButton } from "@/app/watch/WatchActions";
import { safeFrom } from "@/lib/age";
import { getDb } from "@/lib/db";
import { userIdFromCookieStore } from "@/lib/http";
import { listMyLeagues } from "@/lib/leagues";
import { listBlocks } from "@/lib/people";
import { backingBadges } from "@/lib/backing";
import { listMyBadges, tryCloseDueSeasons, type Badge } from "@/lib/seasons";
import AccountPanel from "./AccountPanel";
import DeleteAccount from "./DeleteAccount";
import PersonaCard from "./PersonaCard";
import { getPersona, scenePersonaOn } from "@/lib/persona";
import ClaimCard from "./ClaimCard";
import { offerForPage } from "@/lib/account-claim";
import { UnlinkAgentButton } from "./AgentLinks";
import Icon from "@/app/Icon";
import ThemeSetting from "@/app/ThemeSetting";
import { THEME_COOKIE, themeFromCookie } from "@/lib/theme";
import { linkedAgents } from "@/lib/agent-links";
import { accessHere } from "@/lib/adult/place";
import { afterDarkHref } from "@/lib/after-dark-host";
import { authFromCookieStore, type Auth } from "@/lib/http";
import { billingOn, subscriptionState } from "@/lib/adult/billing";
import type { Db } from "@/lib/db";
import CharacterName from "@/app/CharacterName";
import { companionOpen } from "@/lib/companion-shared";
import { planState, portalLink } from "@/lib/paid-plans";
import { getLocale, getT, getMetaT } from "@/lib/i18n/server";
import { NotInStoreApp } from "@/app/StoreApp";
import { moneyOn } from "@/lib/money/switches";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";

/** "October 24, 2026", in UTC. */
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

/** What the After Dark card shows, or null for no card: where it isn't offered, or for someone it's never been open to. */
async function afterDarkCard(db: Db, auth: Auth | null) {
  const here = await accessHere(db, auth);
  if (here.mode === "blocked" || !auth?.authenticated) return null;
  const sub = await subscriptionState(db, auth.userId);
  if (!here.entitled.ok && sub.status === "none") return null;
  return { open: here.entitled.ok, sub, billing: billingOn() };
}
/**
 * Whether a session with no account holds anything (a character, a companion conversation, a purchase): then its copy
 * and its delete are offered too, as an account's are (GET /api/me/export and DELETE /api/me already take its session).
 * Never an id with a sign-in: that's an account, used signed in (lib/auth.ts needsSignIn).
 */
async function anonymousHolds(db: Db, userId: string): Promise<boolean> {
  const { rows } = await db.query<{ holds: boolean }>(
    `select (exists (select 1 from characters where owner_id = $1)
             or exists (select 1 from companion_threads where user_id = $1)
             or exists (select 1 from orders where user_id = $1))
            and not exists (select 1 from accounts where user_id = $1
                              and (handle is not null or email is not null or google_sub is not null or password_hash is not null)) as holds`,
    [userId],
  );
  return rows[0]?.holds === true;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("Account · Botchelor"), robots: { index: false, follow: false } };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AccountPage({ searchParams }: { searchParams: SearchParams }) {
  // ?next= (the shop's "sign in to buy"): where to go once signed in. A local path only.
  const params = await searchParams;
  const raw = params.next;
  // Back from an email confirmation link (app/api/email/confirm).
  const emailConfirmed = params.email === "confirmed" || params.email === "invalid" ? params.email : null;
  const next = typeof raw === "string" && safeFrom(raw) !== "/" ? safeFrom(raw) : null;
  // Back from bringing characters in (app/account/ClaimCard.tsx): how many, for the line at the top. A count only.
  const claimed = typeof params.claimed === "string" && /^[1-9]\d{0,2}$/.test(params.claimed) ? Number(params.claimed) : 0;
  // What used to sit on "Episodes & leagues" and is only this viewer's (David, 2026-10-18): their league badges and the
  // creators they blocked (their dates were already here, in AccountPanel). Everything public moved to Watch.
  const viewerId = userIdFromCookieStore(await cookies());
  const db = await getDb();
  // Writing styles (lib/writing-style.ts): the Companion Plan's, and admins'. Started here and read at the end: it is
  // three round trips in a row on its own (admin, admin again, the plan), which took the page past its budget when they
  // ran after everything else (tests/perf-pages.test.ts, "account (owner)").
  const showStyleRead = viewerId
    ? stylesOpen(db, viewerId, "show")
        .then(async (open) => (open ? (await storedStyles(db, viewerId)).show : null))
        .catch(() => null)
    : Promise.resolve(null);
  const [leagues, blocks] = viewerId ? await Promise.all([listMyLeagues(db, viewerId), listBlocks(db, viewerId)]) : [[], []];
  // Agents linked to a real account (lib/agent-links.ts): never shown to an anonymous cookie.
  const auth = authFromCookieStore(await cookies());
  // Who they are in scenes (lib/persona.ts): an account's, for the scenes they play themselves. Started here and read
  // at the end, so it rides beside the reads below instead of adding a round trip of its own (tests/perf-pages.test.ts).
  const personaOn = Boolean(auth?.authenticated) && scenePersonaOn();
  const personaRead = personaOn && auth ? getPersona(db, auth.userId).catch(() => null) : Promise.resolve(null);
  // A session with no account that holds something gets its copy and its delete (anonymousHolds). Read at the end, beside the rest.
  const anonRead = auth && !auth.authenticated ? anonymousHolds(db, auth.userId).catch(() => false) : Promise.resolve(false);
  const agents = auth?.authenticated ? await linkedAgents(db, auth.userId) : [];
  // What this browser made before signing in, offered once (lib/account-claim.ts). Read only for a browser that holds
  // the signed offer, so the page costs nothing more for everyone else.
  const claim = await offerForPage(db, auth, await cookies());
  // A season that ended since anyone last looked is closed here, so the viewer's new badges show (M4).
  let badges: Badge[] = [];
  if (viewerId && leagues.length) {
    await tryCloseDueSeasons(db);
    badges = await listMyBadges(db, viewerId);
  }
  // Season badges from backing a cast member who ended it coupled (lib/backing.ts).
  const backingWins = viewerId ? await backingBadges(db, viewerId).catch(() => []) : [];
  const afterDark = await afterDarkCard(db, auth);
  // The Companion Plan (lib/paid-plans.ts): its state and where to cancel, for anyone who ever had it.
  const companionPlan = auth?.authenticated && companionOpen() ? await planState(db, auth.userId, "companion") : null;
  // Appearance (lib/theme.ts): the pick this browser holds, so the radios open on it.
  const theme = themeFromCookie((await cookies()).get(THEME_COOKIE)?.value);
  const showStyle = await showStyleRead;
  const persona = await personaRead;
  const anonHolds = await anonRead;
  const t = await getT();
  return (
    <>
      <h1>{t("Your account")}</h1>
      {claimed > 0 && (
        <p className="notice notice-ok" role="status" data-claimed>
          {claimed === 1 ? t("Your character is in this account now") : t("{n} characters are in this account now", { n: claimed })}: <a href="#your-characters">{t("your characters")}</a>.
        </p>
      )}
      {claim && <ClaimCard {...claim} next={next} />}
      <AccountPanel next={next} signIn={params.signin === "1"} emailConfirmed={emailConfirmed} persona={personaOn} />
      {auth?.authenticated && (moneyOn("tips") || moneyOn("marketplace")) && (
        <p data-earnings-link>
          <Link href="/earnings">{t("Your earnings")}</Link>
        </p>
      )}
      <ThemeSetting initial={theme} />
      {showStyle && <WritingStylePicker side="show" initial={showStyle} price="included with your plan" />}
      {personaOn && <PersonaCard initial={persona} />}

      {/* After Dark: for an account it's open to, or one with a subscription (lib/adult/billing.ts), never where it isn't offered. */}
      {afterDark && (
        <section className="card" data-after-dark-card>
          <h2>
            {fillNodes(t("{icon} After Dark"), { icon: <Icon name="moon" /> })}
          </h2>
          <p className="muted">{t("The private adult season. Switch your characters in and out there.")}</p>
          {afterDark.sub.status === "active" && (
            <p data-subscription="active">{fillNodes(t("Subscribed: renews monthly{x}."), { x: afterDark.sub.periodEnd ? t(", next on {day}", { day: day(afterDark.sub.periodEnd) }) : "" })}</p>
          )}
          {afterDark.sub.status === "cancelled" && (
            <p data-subscription="cancelled">
              {fillNodes(t("Cancelled: no more charges. Open until {x}."), { x: afterDark.sub.periodEnd ? day(afterDark.sub.periodEnd) : t("the end of the month") })}
            </p>
          )}
          {afterDark.sub.status === "lapsed" && <p data-subscription="lapsed">{t("Your subscription has ended.")}</p>}
          {afterDark.open ? (
            <Link className="button" href={afterDarkHref("/after-dark")}>
              {t("Open After Dark")}
            </Link>
          ) : (
            afterDark.billing && (
              <Link className="button" href={afterDarkHref("/after-dark/subscribe")}>
                {t("Subscribe again")}
              </Link>
            )
          )}
          {afterDark.sub.status === "active" && (
            <p className="muted small">
              {afterDark.sub.cancelUrl && (
                <>
                  <a href={afterDark.sub.cancelUrl} rel="noopener noreferrer" target="_blank" data-cancel-processor>
                    {fillNodes(t("Cancel with {x}"), { x: afterDark.sub.processor === "ccbill" ? t("CCBill") : afterDark.sub.processor === "segpay" ? t("Segpay") : t("Verotel") })}
                  </a>
                  {" · "}
                </>
              )}
              <Link href="/cancel">{t("How to cancel")}</Link>
            </p>
          )}
        </section>
      )}

      {companionPlan && companionPlan.status !== "none" && (
        <section className="card" data-companion-plan-card>
          <h2>
            {fillNodes(t("{icon} Companion Plan"), { icon: <Icon name="chat" /> })}
          </h2>
          {companionPlan.status === "active" && <p>{companionPlan.period_end ? t("On: renews monthly, next on {day}.", { day: day(companionPlan.period_end) }) : t("On: renews monthly.")}</p>}
          {companionPlan.status === "cancelled" && <p>{companionPlan.period_end ? t("Cancelled: no more charges. It runs until {day}.", { day: day(companionPlan.period_end) }) : t("Cancelled: no more charges. It runs until the end of the month.")}</p>}
          {companionPlan.status === "lapsed" && <p>{t("Your plan has ended.")}</p>}
          <p className="muted small">
            <NotInStoreApp instead={<Link href="/cancel">{t("How to cancel")}</Link>}>
              <Link href="/companion/plan">{t("Your plan")}</Link>
              {companionPlan.status !== "lapsed" && portalLink() && (
                <>
                  {" · "}
                  <a href={portalLink()!} rel="noopener">
                    {companionPlan.status === "cancelled" ? t("Keep it going, or change your card") : t("Cancel or change your card")}
                  </a>
                </>
              )}
            </NotInStoreApp>
          </p>
        </section>
      )}

      {(badges.length > 0 || backingWins.length > 0) && (
        <section>
          <h2>{t("Your badges")}</h2>
          <p className="muted">
            {t("The top 3 in each league earn one when a season closes. Badges are free and carry no prizes.")} <Link href="/calls#leagues">{t("The leagues")}</Link>
          </p>
          {backingWins.length > 0 && (
            <ul className="list">
              {backingWins.map((w) => (
                <li key={w.season_id} className="card">
                  {fillNodes(t("{span} You backed {link}, and they ended {label} coupled."), { span: <span aria-hidden="true">🏅</span>, link: <Link href={`/characters/${w.character_id}`}><strong>{w.name}</strong></Link>, label: w.label })}
                </li>
              ))}
            </ul>
          )}
          {badges.length > 0 && <BadgeList t={t} locale={await getLocale()} badges={badges} />}
        </section>
      )}

      {agents.length > 0 && (
        <section id="agents">
          <h2>{t("Your agents")}</h2>
          <p className="muted">
            {t("AI agents that play Botchelor for you and linked themselves here (they call link_account). You see what they made; they get no access to your account.")}
          </p>
          <ul className="list">
            {agents.map((a) => (
              <li key={a.agent_id} className="card">
                <p>
                  <strong>{a.client ?? t("An agent")}</strong>{" "}
                  <span className="muted small">
                    {a.last_seen
                      ? t("linked {day}, last seen {seen}", { day: a.linked_at.slice(0, 10), seen: a.last_seen.slice(0, 10) })
                      : t("linked {day}", { day: a.linked_at.slice(0, 10) })}
                  </span>
                </p>
                {a.characters.length ? (
                  <p>
                    {a.characters.map((c, i) => (
                      <span key={c.id}>
                        {i > 0 && ", "}
                        <CharacterName character={c} />
                      </span>
                    ))}
                  </p>
                ) : (
                  <p className="muted">{t("No characters yet.")}</p>
                )}
                <details>
                  <summary>{t("Its agent id")}</summary>
                  <p className="muted small">
                    {t("If your agent loses track of who it is, give it this: it passes it as agent_id to pick up where it left off.")}
                  </p>
                  <code>{a.agent_id}</code>
                </details>
                <UnlinkAgentButton agentId={a.agent_id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {blocks.length > 0 && (
        <section>
          <h2>{t("Blocked creators")}</h2>
          <p className="muted">{t("Listed by the episode or character you blocked them from; they stay anonymous.")}</p>
          <ul className="list">
            {blocks.map((block) => (
              <li key={block.share_path} className="card">
                <Link href={block.share_path}>{block.title}</Link> <UnblockButton target={block.episode_id ? { episode_id: block.episode_id } : { character_id: block.character_id as string }} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Playing without an account, with something made: a copy of it, and deleting it all (the fold below). */}
      {anonHolds && (
        <section className="card" data-anonymous-data>
          <h2>{t("Your data")}</h2>
          <p className="muted">{t("You're playing without an account, so what you made is kept under this browser. Download a copy, or delete it all at the foot of this page.")}</p>
          <a href="/api/me/export" className="button-ghost">
            {t("Download your data")}
          </a>
        </section>
      )}

      {/* Deleting the account (DELETE /api/me), last on the page and folded: an account's, or what a session with no account holds. */}
      {auth?.authenticated && <DeleteAccount plan={companionPlan?.status ?? "none"} portal={portalLink()} agents={agents.length} />}
      {!auth?.authenticated && anonHolds && <DeleteAccount anonymous />}
    </>
  );
}
