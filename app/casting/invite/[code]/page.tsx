import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import { AUDITION_BLOCKS, auditionSeasonId } from "@/lib/auditions";
import { hasAccount } from "@/lib/auth";
import { castingLead, type Casting } from "@/lib/casting";
import { INVITE_TERMS, invitePath } from "@/lib/casting-invite-shared";
import { castingDateWith, creditOf, inviteBlocks, inviteView, loadInvite, type InviteView } from "@/lib/casting-invites";
import { getDb, type Db } from "@/lib/db";
import { getLocale, getT, getMetaT } from "@/lib/i18n/server";
import { authFromCookieStore, type Auth } from "@/lib/http";
import { shortName } from "@/lib/names";
import { seasonMonth } from "@/lib/season-cast";
import { seasonFormat, type SeasonFormatDef } from "@/lib/season-format";
import { seasonFormatSlug } from "@/lib/season-format-store";
import { seasonWords } from "@/lib/season-clock";
import { seasonLabel } from "@/lib/season-window";
import Icon from "@/app/Icon";
import InviteApply from "./InviteApply";
import InviteCookie from "./InviteCookie";
import { fillNodes } from "@/app/fillNodes";
import { IMPORT_CASTING_PATH } from "@/lib/import-paths";
import type { T } from "@/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

// A code is private: never indexed, never in the sitemap, and nothing about the code in the preview.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return {
  title: t("You're invited to The Botchelor · Botchelor"),
  description: t("A casting invite: your original character, straight onto Botchelor's dating show."),
  robots: { index: false, follow: false },
};
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const count = (n: number) => WORDS[n] ?? String(n);

/** A code that can't be used (closed, unknown, expired, used): one friendly line and the way to the casting. */
function Gone({ code, state, t }: { code: string; state: "closed" | "invalid" | "expired" | "used"; t: T }) {
  const words = {
    closed: { title: t("Creator invites are closed right now"), line: t("The casting is still open the usual way.") },
    invalid: { title: t("We can't find that invite"), line: t("Check the link, or ask whoever sent it. The casting is open to everyone too.") },
    expired: { title: t("This invite has expired"), line: t("Ask whoever sent it for a new one. The casting is open to everyone too.") },
    used: { title: t("This invite has been used"), line: t("Each invite is for one character. Ask whoever sent it for another, or see the casting.") },
  }[state];
  return (
    <article className="page-narrow casting-invite" data-invite-state={state}>
      <InviteCookie code={code} keep={false} />
      <p className="kicker">
        {fillNodes(t("{icon} Casting invite"), { icon: <Icon name="rose" /> })}</p>
      <h1>{words.title}</h1>
      <p className="muted">{words.line}</p>
      <p>
        <Link className="button" href="/casting">
          {t("See the casting")}
        </Link>
      </p>
    </article>
  );
}

/** The terms, above the button that applies, with the site's own. */
function Terms({ t }: { t: T }) {
  return (
    <section className="card casting-invite-terms" aria-labelledby="invite-terms">
      <h2 id="invite-terms">{t("The terms")}</h2>
      <p className="small">{INVITE_TERMS}</p>
      <p className="small muted">
        {fillNodes(t("The site's own rules apply too: {link} · {link2}"), { link: <Link href="/terms">{t("Terms")}</Link>, link2: <Link href="/content-policy">{t("Content policy")}</Link> })}
      </p>
    </section>
  );
}

/** The offer, in the words of the phase: next month's lead before the season, this month's (a walk-on) during it. */
function Offer({ casting, def, label, t }: { casting: Casting | null; def: SeasonFormatDef; label: string; t: T }) {
  const suitors = def.lead ? `${count(def.lead.places - 1)} suitors` : null;
  if (!casting) {
    return (
      <p className="lede">
        {fillNodes(t("Botchelor's cast for {label} is being picked now, and the audience votes. Your character skips the usual three-date wait and goes straight onto the shortlist."), { label })}
      </p>
    );
  }
  const first = shortName(casting.lead.name);
  return (
    <>
      <div className="casting-invite-lead card">
        <Avatar seed={casting.lead.id} name={casting.lead.name} hue={casting.lead.hue} house portraitSrc={casting.lead.portrait} size={72} />
        <p>
          {fillNodes(t("{b} is the lead{x}: one lead from the house{x2}, a rose ceremony every Sunday, and the audience votes."), { b: <strong>{casting.lead.name}</strong>, x: casting.phase === "season" ? <> {fillNodes(t("of {title} in {month}, on now"), { title: def.title, month: casting.month })}</> : null, x2: suitors ? <>, {suitors}</> : null })}
        </p>
      </div>
      <p className="lede">
        {casting.phase === "season" ? (
          <>
            {fillNodes(t("Your character skips the usual three-date wait: it goes straight on a date with {first} as a walk-on, and onto the shortlist for {label}."), { first, label })}
          </>
        ) : (
          <>{fillNodes(t("Your character skips the usual three-date wait and goes straight on an audition date with {first}."), { first })}</>
        )}
      </p>
    </>
  );
}

/**
 * The person who used this invite: how their application stands, and the date with the lead (or its retry). Read here
 * and returned as markup (not an async component), so the page renders in one pass.
 */
async function yours(db: Db, code: string, view: Extract<InviteView, { state: "yours" }>, auth: Auth) {
  const season = auditionSeasonId(new Date(view.used_at));
  const characterId = view.character_id;
  const [character, audition, casting] = await Promise.all([
    characterId ? db.query<{ name: string }>(`select name from characters where id = $1 and owner_id = $2`, [characterId, auth.userId]).then((r) => r.rows[0] ?? null) : null,
    characterId ? db.query<{ status: string }>(`select status from cast_auditions where season_id = $1 and character_id = $2`, [season, characterId]).then((r) => r.rows[0]?.status ?? null) : null,
    castingLead(db).catch(() => null),
  ]);
  const date = casting && characterId ? await castingDateWith(db, characterId, casting).catch(() => null) : null;
  const label = seasonLabel(season);
  const first = character ? shortName(character.name) : "Your character";
  const standing = audition === "approved" || audition === "open";
  const lead = casting ? shortName(casting.lead.name) : null;
  return (
    <article className="page-narrow casting-invite" data-invite-state="yours">
      <InviteCookie code={code} keep={false} />
      <p className="kicker">
        <Icon name="rose" /> Your casting invite</p>
      <h1>{standing ? `${first} is in` : `${first}'s application`}</h1>
      <p className="lede">
        {audition === "approved"
          ? `Shortlisted for ${label}: the audience's votes decide the places when ${label} starts.`
          : audition === "open"
            ? `Applied for ${label}: the audience's votes decide the places when ${label} starts.`
            : audition === "rejected"
              ? `${first} wasn't picked for ${label} this time.`
              : `${first} was withdrawn, so its application isn't in any more.`}
      </p>
      {standing &&
        (date ? (
          <p>
            <Link className="button primary" href={`/episodes/${date.id}?play=1`}>
              ▶ {date.status === "ready" ? `Watch ${first}'s date with ${lead}` : `${first}'s date with ${lead} is being filmed: watch`}
            </Link>
          </p>
        ) : casting && characterId ? (
          <>
            <p className="small">The audition date with {lead} isn&apos;t booked yet.</p>
            <InviteApply code={code} characters={[{ id: characterId, name: character?.name ?? first }]} credit={null} lead={lead} retry />
          </>
        ) : (
          <p className="muted small">No lead is taking audition dates right now; its application stands, and this page books the date once one is.</p>
        ))}
      <p className="small">
        {characterId && character && <Link href={`/characters/${characterId}`}>{first}&apos;s page</Link>}
        {characterId && character && " · "}
        <Link href="/casting">See the casting</Link>
      </p>
    </article>
  );
}

/**
 * A creator invite (lib/casting-invites.ts; docs/casting-invites.md): the offer, the terms, and the one next step. Public
 * and PG (no 18+ wall: proxy.ts UNGATED_PREFIXES), never indexed. A signed-in owner with characters that can apply
 * picks one; anyone else makes one (/create comes back here) or brings one (/import), and signs in to apply, as an
 * audition asks. The code is remembered across that detour (InviteCookie). Reading the page changes nothing.
 */
export default async function CastingInvitePage({ params }: Props) {
  const { code } = await params;
  const db = await getDb();
  const t = await getT();
  const auth = authFromCookieStore(await cookies());
  // Whose it is (and its retry) only on a signed-in session: an account applied it.
  const read = await loadInvite(db, code).then((row) => ({ row }), () => null);
  const view = inviteView(read?.row ?? null, auth?.authenticated ? auth.userId : null);
  // A code we've never made is a real 404 (2026-11-22 audit); a read that failed keeps the friendly page.
  if (view.state === "invalid" && read) notFound();
  if (view.state === "yours" && auth) return await yours(db, code, view, auth);
  if (view.state !== "open") return <Gone t={t} code={code} state={view.state === "yours" ? "used" : view.state} />;

  const now = new Date();
  const season = auditionSeasonId(now);
  const [casting, signedIn, mine, credit] = await Promise.all([
    castingLead(db, now).catch(() => null),
    auth?.authenticated ? hasAccount(db, auth.userId).catch(() => false) : false,
    auth
      ? db
          .query<{ id: string; name: string }>(`select id, name from characters where owner_id = $1 and not is_house order by created_at desc limit 6`, [auth.userId])
          .then((r) => r.rows)
          .catch(() => [])
      : [],
    auth?.authenticated ? creditOf(db, auth.userId).catch(() => null) : null,
  ]);
  const def = seasonFormat(await seasonFormatSlug(db, casting?.season_id ?? season).catch(() => null));
  // Signed in: which of theirs can apply, and what stands in the way of the rest.
  const checked = signedIn && auth ? await Promise.all(mine.map(async (c) => ({ ...c, blocks: await inviteBlocks(db, auth, c.id, now).catch(() => ["not_yours" as const]) }))) : [];
  const ready = checked.filter((c) => !c.blocks.length);
  const notYet = checked.filter((c) => c.blocks.length && !c.blocks.includes("not_yours"));
  const label = seasonWords(season, t, await getLocale());
  const lead = casting ? shortName(casting.lead.name) : null;
  const path = invitePath(code);
  const title = casting?.phase === "season" ? `You're invited to ${def.title}` : def.lead ? `You're invited to ${def.title} in ${seasonMonth(casting?.season_id ?? season)}` : `You're invited to ${seasonMonth(casting?.season_id ?? season)}'s Botchelor`;
  const makeOrBring = (
    <p className="cta-row">
      <Link className="button primary" href={`/create?next=${encodeURIComponent(path)}`} data-track="casting-invite-create">
        {t("Make your character")}
      </Link>{" "}
      <Link className="button-ghost" href={IMPORT_CASTING_PATH} data-track="casting-invite-import">
        {t("Bring your character")}
      </Link>
    </p>
  );
  return (
    <article className="page-narrow casting-invite" data-invite-state="open">
      <InviteCookie code={code} keep expiresAt={view.expires_at} />
      <p className="kicker">
        {fillNodes(t("{icon} A casting invite from Botchelor"), { icon: <Icon name="rose" /> })}</p>
      <h1>{title}</h1>
      <Offer t={t} casting={casting} def={def} label={label} />
      <p className="small muted">
        {t("Applying with this invite puts it on the shortlist at once (the show can still say no). A public, PG character you made or brought here, with a portrait; no dates needed first.")}
      </p>
      {/* The next step before the terms (the 2026-11-20 mobile audit, C17): the buttons were on the second screen, under
          the terms box. One primary (Make) and one quiet (Bring); applying still means agreeing to the terms below. */}
      <section className="casting-invite-action" aria-label={t("Apply")}>
        {!signedIn ? (
          mine.length ? (
            <>
              <p>{t("Applying needs an account, as auditions do: it's how we reach you.")}</p>
              <p className="cta-row">
                <Link className="button primary" href={`/account?next=${encodeURIComponent(path)}`} data-track="casting-invite-signin">
                  {t("Sign in to apply")}
                </Link>
              </p>
            </>
          ) : (
            <>
              <p>{t("Start with your character: make one here, or bring one you already have (from Character.AI, a card or your own notes).")}</p>
              {makeOrBring}
              <p className="small muted">
                {fillNodes(t("Applying needs an account, as auditions do. {link}"), { link: <Link href={`/account?next=${encodeURIComponent(path)}`}>{t("Already have one? Sign in")}</Link> })}
              </p>
            </>
          )
        ) : ready.length ? (
          <>
            <InviteApply code={code} characters={ready.map(({ id, name }) => ({ id, name }))} credit={credit && !credit.hidden ? credit : null} lead={lead} />
            <p className="small muted">
              {fillNodes(t("Or {link} for it."), { link: <Link href={`/create?next=${encodeURIComponent(path)}`}>{t("make a new one")}</Link> })}
            </p>
          </>
        ) : (
          <>
            {notYet.length > 0 && (
              <ul className="small casting-invite-blocks">
                {notYet.map((c) => (
                  <li key={c.id}>
                    <Link href={`/characters/${c.id}`}>{c.name}</Link>: {t(AUDITION_BLOCKS[c.blocks[0]])}
                  </li>
                ))}
              </ul>
            )}
            <p>{notYet.length ? t("Or start a new one:") : t("Start with your character: make one here, or bring one you already have.")}</p>
            {makeOrBring}
          </>
        )}
      </section>
      <Terms t={t} />
    </article>
  );
}
