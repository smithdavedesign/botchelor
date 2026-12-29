import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import SetHero from "@/app/SetHero";
import LeadFace from "./LeadFace";
import Avatar from "@/app/Avatar";
import FaceLoop from "@/app/FaceLoop";
import Tilt from "@/app/motion/Tilt";
import { AUDITION_MIN_DATES, auditionPicks, castingBoard, type AuditionPick } from "@/lib/auditions";
import { auditionWords } from "@/lib/audition-words";
import { isInsider } from "@/lib/crowd-threshold";
import { getDb, type Db } from "@/lib/db";
import { HTML_LANG } from "@/lib/i18n/locales";
import { getLocale, getMetaT, getT } from "@/lib/i18n/server";
import { msg, type T } from "@/lib/i18n/translate";
import { authFromCookieStore, userIdFromCookieStore } from "@/lib/http";
import { portraitPathSql } from "@/lib/portrait-sql";
import { HOUSE_MIN, SURVIVORS, leadOverride, seasonCastCards, seasonCastSize, seasonMonth, suitorPicks, suitorQueue, type CastCard } from "@/lib/season-cast";
import { seasonWords } from "@/lib/season-clock";
import { seasonFormat, type SeasonFormatDef } from "@/lib/season-format";
import { seasonFormatSlug } from "@/lib/season-format-store";
import { seasonPageLiveOn } from "@/lib/season-page";
import { seasonPath } from "@/lib/season-ref";
import { pageMetadata } from "@/lib/seo";
import CastingBoard from "./CastingBoard";
import OpenSlots from "./OpenSlots";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";

const DESCRIPTION = "People's own characters, auditioning for next month's cast on Botchelor. Vote for the one you want on the show.";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({ title: t("Casting: who's on next month's Botchelor"), description: DESCRIPTION, path: "/casting" });
}

const day = (iso: string, lang: string) => new Date(iso).toLocaleDateString(lang, { month: "long", day: "numeric", timeZone: "UTC" });

/** A face in a taken slot: this month's cast member, or a lead format's lead. */
type SlotCard = Pick<CastCard, "id" | "name" | "hue" | "fan" | "portrait" | "archetype">;

/** The lead's card when they aren't on this month's cast (the admin can pick any public house character). */
async function leadCard(db: Db, id: string): Promise<SlotCard | null> {
  const { rows } = await db.query<{ id: string; name: string; hue: number | null; portrait: string | null }>(
    `select c.id, c.name, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait from characters c where c.id = $1`,
    [id],
  );
  const r = rows[0];
  return r ? { id: r.id, name: r.name, hue: r.hue ?? 200, fan: false, portrait: r.portrait, archetype: msg("From the house") } : null;
}

/**
 * No auditions yet: the places as slots, so the empty board still shows what's being cast for (the lift, 2026-11-13: one
 * plain box over a blank column). This month's cast in the taken slots, the open places as dashed empty ones, and the
 * one step: make a character to audition, or go to your own when you have one.
 *
 * On a lead format (The Botchelor) next month isn't this month's cast: it is the lead and the suitors. The lead, when
 * picked, has a slot of their own marked as the lead, then the suitors' places; nobody from this month's cast sits in
 * one (visual audit 2026-11-20: Nell, December's lead, filled a slot under "No suitors yet", as if applying to date herself).
 * Once the producers have picked the suitors (`picked`, the line-up the season page shows), it says so, and how an
 * applicant still gets in: approved applicants with the most votes go first when casting closes, so each one takes a
 * place from the picks (lib/season-cast.ts suitorQueue).
 */
function CastingSlots({ label, month, cast, lead, size, open, picks, def, picked, closes, t }: { label: string; month: string; cast: SlotCard[]; lead: SlotCard | null; size: number; open: number; picks: AuditionPick[] | null; def: SeasonFormatDef; picked: number; closes: string; t: T }) {
  const hasOwn = (picks?.length ?? 0) > 0;
  const words = auditionWords(def.lead);
  const taken = def.lead ? [] : cast.slice(0, size);
  return (
    <section className="card casting-empty" aria-labelledby="casting-empty-title">
      <h2 id="casting-empty-title">{def.lead && picked > 0 ? t("{n} suitors are picked for {month}", { n: picked, month: label }) : <>{fillNodes((def.lead ? t("No suitors yet for {label}") : t("No auditions yet for {label}")), { label })}</>}</h2>
      <p className="muted">
        {def.lead && picked > 0 ? (
          t(
            "{month} is {title}: one lead, and {n} suitors picked from the house cast. When casting closes on {day}, an approved applicant with the most votes takes a place from one of them: press an open place and pick one of your characters.",
            { month: label, title: def.title, n: picked, day: closes },
          )
        ) : def.lead ? (
          <>
            {fillNodes((open === 1 ? t("Be the first: press an open place and pick one of your characters. {label} is {title}: one lead from the house, and {open} place for people's characters as the suitors, with a rose ceremony every Sunday.") : t("Be the first: press an open place and pick one of your characters. {label} is {title}: one lead from the house, and {open} places for people's characters as the suitors, with a rose ceremony every Sunday.")), { label, title: def.title, open })}
          </>
        ) : (
          <>
            {fillNodes((open === 1 ? t("Be the first: press an open place and pick one of your characters. Next month has {size} places; the {n} most loved of this month's cast stay on, and {open} place is open to people's characters.") : t("Be the first: press an open place and pick one of your characters. Next month has {size} places; the {n} most loved of this month's cast stay on, and {open} places are open to people's characters.")), { size, n: SURVIVORS, open })}
          </>
        )}
      </p>
      <ul className="casting-slots" aria-label={def.lead ? t("{month}'s lead, and the suitors' open places", { month }) : t("This month's cast, and next month's open places")}>
        {def.lead && lead && (
          <Tilt as="li" className="casting-slot is-taken is-lead tap-card" max={5}>
            <FaceLoop id={lead.id} radius={56 * 0.28}>
              <Avatar seed={lead.id} name={lead.name} hue={lead.hue} house={!lead.fan} portraitSrc={lead.portrait} size={56} decorative />
            </FaceLoop>
            <span className="casting-slot-text">
              <Link className="stretch" href={`/characters/${lead.id}`}>
                <strong>{lead.name}</strong>
              </Link>
              <span className="muted small">{t("{archetype} · {month}'s lead", { archetype: t(lead.archetype), month })}</span>
            </span>
          </Tilt>
        )}
        {taken.map((c) => (
          <Tilt as="li" key={c.id} className="casting-slot is-taken tap-card" max={5}>
            <FaceLoop id={c.id} radius={56 * 0.28}>
              <Avatar seed={c.id} name={c.name} hue={c.hue} house={!c.fan} portraitSrc={c.portrait} size={56} decorative />
            </FaceLoop>
            <span className="casting-slot-text">
              <Link className="stretch" href={`/characters/${c.id}`}>
                <strong>{c.name}</strong>
              </Link>
              <span className="muted small">{fillNodes(t("{archetype} · on this month's cast"), { archetype: t(c.archetype) })}</span>
            </span>
          </Tilt>
        ))}
        {/* The open places are buttons: a press picks one of your characters and puts it up (app/casting/OpenSlots.tsx). */}
        <OpenSlots count={open} picks={picks} noun={def.lead ? words.noun : null} label={label} />
      </ul>
      <p className="cta-row">
        {hasOwn ? (
          <Link href="/account" className="button" data-track="casting-empty-yours">
            {t("Your characters")}
          </Link>
        ) : (
          <>
            <Link href="/create" className="button" data-track="casting-empty-create">
              {t("Make a character to audition")}
            </Link>
            {/* The rule the button can't say (the 2026-11-22 audit: it was only in the rail, below the fold on a phone). */}
            <span className="muted small">{fillNodes(t("It can audition after {n} public dates or with an audition tape, so voters have something to judge."), { n: AUDITION_MIN_DATES })}</span>
          </>
        )}
      </p>
    </section>
  );
}

/**
 * Casting (/casting): next month's auditions (lib/auditions.ts), most votes first. People's characters only: the
 * shortlisted ones with the most votes take the open places on the cast when the month starts.
 */
export default async function CastingPage() {
  const store = await cookies();
  const viewer = userIdFromCookieStore(store);
  const auth = authFromCookieStore(store);
  const db = await getDb();
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const [board, insider] = await Promise.all([castingBoard(db, viewer), isInsider(db, viewer)]);
  const label = seasonWords(board.season_id, t, HTML_LANG[locale]);
  const month = seasonMonth(board.season_id, locale);
  const closes = day(board.closes_at, HTML_LANG[locale]);
  // Next season's format (lib/season-format.ts): on The Botchelor the open places are the lead's suitors (lib/ceremony.ts).
  const def = seasonFormat(await seasonFormatSlug(db, board.season_id).catch(() => null));
  const words = auditionWords(def.lead);
  const size = def.lead ? def.lead.places : seasonCastSize();
  const open = def.lead ? def.lead.places - 1 : Math.max(0, size - HOUSE_MIN);
  // Only an empty board draws the slots, so a board with auditions costs nothing more.
  const [cast, own, leadId] = board.auditions.length
    ? [[], [], null]
    : await Promise.all([
        seasonCastCards(db).catch(() => [] as CastCard[]),
        // Their own characters, each with what stands between it and an audition, for the open places' picker.
        viewer ? auditionPicks(db, { userId: viewer, authenticated: auth?.authenticated === true }).catch(() => []) : Promise.resolve(null),
        // A lead format's lead, once picked on /admin/season (lib/season-cast.ts leadOverride; else it's known on the 1st).
        def.lead ? leadOverride(db, board.season_id).catch(() => null) : Promise.resolve(null),
      ]);
  const lead = leadId ? (cast.find((c) => c.id === leadId) ?? (await leadCard(db, leadId).catch(() => null))) : null;
  // The producers' line-up, as the season page shows it (lib/season-page.ts preseasonSuitors): only once they've picked.
  const picked =
    def.lead && leadId && (await suitorPicks(db, board.season_id).catch(() => [])).length
      ? (await suitorQueue(db, board.season_id, leadId, open).catch(() => [] as string[])).length
      : 0;
  // The page as the design system draws it (all-screens board, 2026-11-11): the auditions, and beside them how a
  // character gets in and how to put one up. The rules are lib/season-cast.ts pickCast's, in words.
  return (
    <article className="casting-page page-wide">
      {/* On the stage, where the cast is chosen (the visual pop audit, 2026-11-20). */}
      <SetHero
        set="stage"
        kicker={t("Casting · {label}", { label })}
        title={def.lead ? t("Who dates the lead on {title}?", { title: def.title }) : t("Who's on next month's show?")}
        // The question's answer, once the lead is picked: their face, big and moving (app/casting/LeadFace.tsx).
        media={def.lead && lead ? <LeadFace t={t} lead={lead} month={month} /> : undefined}
        // "Vote for the one you want to watch" only once there's someone to vote for, and the season's name as a name, not
        // a possessive (the 2026-11-22 audit: "December 2026's The Botchelor" over an empty board).
        lede={
          def.lead
            ? board.auditions.length
              ? t("These are characters people made, applying to be the suitors on {title} in {label}: one lead from the house, and a rose ceremony every Sunday. Vote for the one you want to watch: one vote a viewer, and voting again moves it.", { title: def.title, label })
              : t("Characters people made apply here to be the suitors on {title} in {label}: one lead from the house, and a rose ceremony every Sunday. Once they do, you vote for the one you want to watch.", { title: def.title, label })
            : board.auditions.length
              ? t("These are characters people made, auditioning for the {label} cast. Vote for the one you want to watch: one vote a viewer, and voting again moves it.", { label })
              : t("Characters people made audition here for the {label} cast. Once they do, you vote for the one you want to watch.", { label })
        }
      >
        {/* The lead season's own page (docs/season-page.md): one quiet line, for whoever came to vote not knowing the show. */}
        {def.lead && seasonPageLiveOn() && (
          <p className="small casting-what">
            <Link href={seasonPath(board.season_id)} data-track="casting-season-page">
              {fillNodes(t("What is {title}? →"), { title: def.title })}
            </Link>
          </p>
        )}
      </SetHero>
      <div className="casting-layout">
        <div className="casting-main">
          {board.auditions.length ? <CastingBoard board={board} viewer={viewer} insider={insider} /> : <CastingSlots label={label} month={month} cast={cast} lead={lead} size={size} open={open} picks={own} def={def} picked={picked} closes={closes} t={t} />}
        </div>
        <aside className="casting-rail" aria-label={t("How casting works")}>
          {/* Open casting's prize (lib/casting-prize.ts), when this season has one: what it is, and the three things it asks for. */}
          {board.prize && (
            <section className="card casting-prize" aria-labelledby="casting-prize-head">
              <h2 id="casting-prize-head">{t("🏆 ${usd} for the most-voted tape", { usd: board.prize.usd })}</h2>
              <ol>
                <li>{t("Make a character and film its audition tape on its page. The first tape is free.")}</li>
                <li>{t("Audition it for {month}, post the tape somewhere public with #BotchelorCasting #contest, and paste the link to your post on its page.", { month: label })}</li>
                <li>{t("The shortlisted audition with the most votes from signed-in accounts when {month} starts on {day} wins.", { month: label, day: closes })}</li>
              </ol>
              <p className="small">
                {t("Free to enter, 18 and over.")} <Link href="/casting/rules">{t("Read the rules")}</Link>
              </p>
            </section>
          )}
          <section className="card casting-rules">
            <h2>{def.lead ? t("How a character becomes a suitor") : t("How a character gets in")}</h2>
            {def.lead ? (
              <ol>
                <li>
                  {fillNodes(t("{label} runs as {b}: one lead from the house cast and {b2}, people's own characters first."), { label, b: <strong>{def.title}</strong>, b2: <strong>{fillNodes(t("{open} suitors"), { open })}</strong> })}
                </li>
                <li>{t("The lead is last season's most reviewed survivor. The suitors date the lead all week, in turn.")}</li>
                <li>
                  {fillNodes(t("When the month starts on {day}, the {b} applicants with the most votes take the suitors' places; the producers' picks from the house cast, then the house's own agent-made characters, fill whatever is left."), { day: closes, b: <strong>{t("shortlisted")}</strong> })}
                </li>
                <li>{t("Every Sunday a rose ceremony sends two home: one by the audience's vote, one by how the lead's dates went. The last Sunday is the final rose.")}</li>
                <li>{t("Votes and reviews never change a date, the odds or anyone's points.")}</li>
              </ol>
            ) : (
              <ol>
                <li>
                  {fillNodes(t("Each season is a month, and its cast has {b}. Anyone can date a cast member by name, all month."), { b: <strong>{fillNodes(t("{size} places"), { size })}</strong> })}
                </li>
                <li>
                  {fillNodes(t("The last season's {b} stay on, by their reviews."), { b: <strong>{fillNodes(t("{n} most loved"), { n: SURVIVORS })}</strong> })}
                </li>
                <li>
                  {fillNodes(t("When the month starts on {day}, the {b} auditions with the most votes take up to {open} of the open places."), { day: closes, b: <strong>{t("shortlisted")}</strong>, open })}
                </li>
                <li>{t("House newcomers fill whatever is left.")}</li>
                <li>{t("Votes and reviews never change a date, the odds or anyone's points.")}</li>
              </ol>
            )}
          </section>
          <section className="card casting-yours">
            <h2>{t("Got a character?")}</h2>
            <p className="small">
              {fillNodes(t("Open its page and press {em}. People's own characters only, with {n} public dates first, or an audition tape filmed on its page, so voters have something to judge. You can withdraw it at any time."), { em: <em>{def.lead ? words.verb : t("Audition for {label}", { label })}</em>, n: AUDITION_MIN_DATES })}
            </p>
            <Link href="/account" className="button secondary small">
              {t("Your characters")}
            </Link>
            {/* Guest spots (lib/guest-requests.ts): the way in for a creator whose people would come to watch. */}
            <p className="small muted">
              {fillNodes(t("People already follow your characters? {guest}."), { guest: <Link href="/guest" data-track="casting-guest">{t("Ask for a guest spot")}</Link> })}
            </p>
          </section>
        </aside>
      </div>
    </article>
  );
}
