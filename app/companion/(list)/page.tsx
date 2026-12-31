import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import FaceRibbon from "@/app/FaceRibbon";
import SetHero from "@/app/SetHero";
import NotOpenYet from "@/app/NotOpenYet";
import CharactersTabs from "@/app/characters/CharactersTabs";
import CompanionsTabs from "@/app/companion/CompanionsTabs";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { sessionsSignable } from "@/lib/auth";
import { authFromCookieStore, signedIdentityFromCookieStore } from "@/lib/http";
import { castIn } from "@/lib/cast-words";
import { companionAllowed, listCompanions, type CompanionListItem } from "@/lib/companion";
import { castToStartWith, companionFilters, companionsList, type CompanionFilters } from "@/lib/companion-list";
import { companionAllowance, companionFreePerDay, type CompanionAllowance } from "@/lib/companion-plan";
import { COMPANION_GUEST_THREADS, COMPANION_TRIAL_DAYS, companionGuestReplies, companionGuestsOpen, companionOpen } from "@/lib/companion-shared";
import { shortName } from "@/lib/names";
import { planLink, planPrice } from "@/lib/paid-plans";
import { companionPreview, type CompanionPreview } from "@/lib/companion-preview";
import type { Db } from "@/lib/db";
import CompanionBrowser, { CompanionThreads, StartWithCast } from "@/app/companion/CompanionBrowser";
import CompanionPhone from "@/app/companion/CompanionPhone";
import TalkButton from "@/app/companion/TalkButton";
import PlanBand from "@/app/companion/PlanBand";
import { fillNodes } from "@/app/fillNodes";
import { pageMetadata } from "@/lib/seo";
import { getLocale, getT, getMetaT } from "@/lib/i18n/server";
import { NotInStoreApp } from "@/app/StoreApp";
import { HTML_LANG } from "@/lib/i18n/locales";
import { english, type T } from "@/lib/i18n/translate";

/** "$9.99 a month" with its "a month" in the reader's language. */
const priceIn = (price: string, t: T) => price.replace(/ a month$/, ` ${t("a month")}`);
/** The plan in half a sentence, its free trial first while there is one (2026-12-09 site audit, item 1). */
const planLine = (t: T) =>
  COMPANION_TRIAL_DAYS > 0
    ? t("The Companion Plan has no daily limit: a {n}-day free trial, then {price}.", { n: COMPANION_TRIAL_DAYS, price: priceIn(planPrice("companion"), t) })
    : t("The Companion Plan has no daily limit, {price}.", { price: priceIn(planPrice("companion"), t) });

/**
 * Indexed since the 2026-12-09 site audit (item 4): the paid product's own page was noindex, nofollow and off the
 * sitemap, so search could find the show and never the Companions. What it says signed out is the same for everyone.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("AI companions: text a character who remembers you · Botchelor"),
  description:
    t("Text one to one with the cast of an AI dating show. They remember what you tell them, you can see and change all of it, and they text you about their week on the show. Free to start."),
  path: "/companion",
});
}

/** A guest's free replies: all of them, or what's left. */
function freeReplies(left: number, cap: number, t: T): string {
  if (left < cap) return left === 1 ? t("1 free reply left") : t("{n} free replies left", { n: left });

  return left === 1 ? t("1 free reply") : t("{n} free replies", { n: left });
}

/** What talking costs, said before anyone starts (docs/companions.md: the price shown up front, the count in view). */
function PlanLine({ a, t = english, lang = "en-US" }: { a: CompanionAllowance; t?: T; lang?: string }) {
  if (a.admin) return <p className="companion-plan-line muted small">{t("Admin: no limit.")}</p>;
  if (a.unlimited) {
    return (
      <p className="companion-plan-line small">
        💬 <strong>{/* i18n-ok: the plan's name */}Companion Plan</strong>:{" "}
        {a.plan === "cancelled" && a.plan_ends
          ? t("no daily limit, until {date}.", { date: new Date(a.plan_ends).toLocaleDateString(lang, { month: "long", day: "numeric", timeZone: "UTC" }) })
          : t("no daily limit.")}{" "}
        <NotInStoreApp>
          <Link href="/companion/plan">{t("Your plan")}</Link>
        </NotInStoreApp>
      </p>
    );
  }
  return (
    <p className="companion-plan-line small">
      {t("Free: {n} replies a day across every companion ({left} left today).", { n: a.per_day, left: a.left ?? 0 })}
      {a.on_sale && (
        <NotInStoreApp>
          {" "}
          {fillNodes(t("{plan} has no daily limit, {price}.", { price: priceIn(a.price, t) }), {
            plan: <Link href="/companion/plan">{t("The Companion Plan")}</Link>,
          })}
        </NotInStoreApp>
      )}
    </p>
  );
}

/**
 * The phone's opener (lib/companion-preview.ts): the same for everyone and slow to change, so one copy kept for ten
 * minutes. A failure never costs the page; it shows without the phone.
 */
const phonePreview = (db: Db, t: T): Promise<CompanionPreview | null> => companionPreview(db, t).catch(() => null);

/**
 * The page's header for somebody new, on the show's confessional set: one of the cast is texting, and the button that
 * answers sits in their phone, right under their face. So a phone's first screen holds who it is, what they said and the
 * way to answer (2026-12-29: the button was 535 px below it, and below a laptop's too), then the words, and the fine
 * print last (2026-12-06 designer's-eye audit, item 1), for a keyboard and a screen reader too. With nobody texting, the
 * button stands with the words.
 */
function Hero({ preview, t, lede, action, children }: { preview: CompanionPreview | null; t: T; lede: string; action: ReactNode; children: ReactNode }) {
  const start = action ? <div id="companion-cta">{action}</div> : null;

  return (
    <SetHero
      set="confessional"
      flush={false}
      className="companion-set"
      area="companion-hero"
      kicker={t("Companions")}
      title={t("Talk with a character, one to one")}
      lede={lede}
      media={preview ? <CompanionPhone preview={preview}>{start}</CompanionPhone> : undefined}
      after={children}
    >
      {!preview && start}
    </SetHero>
  );
}

type HomeProps = {
  t: T;
  lang: string;
  threads: CompanionListItem[];
  others: CompanionListItem[];
  /** Whoever is texting at the top, for somebody without a conversation yet. */
  preview: CompanionPreview | null;
  /** The page's one loud button, for somebody new. */
  action: ReactNode;
  /** What a companion is, and that it's an AI character. */
  lede: string;
  /** What talking costs, and the links that go with it. */
  terms: ReactNode;
  /** The Companion Plan's band: for anyone who isn't on it. */
  band?: boolean;
  /** Talking to somebody else takes an account now. */
  signIn?: boolean;
  /** What the address asks the list for. */
  filters: CompanionFilters;
};

/**
 * One page, two openings. Somebody new meets one of the cast, texting, and the rest of the cast right after. Somebody
 * with conversations finds those first: they came back for them, and they used to start two phone screens down, under
 * the page's introduction and the plan's band (2026-12-29).
 */
function CompanionsHome({ t, lang, threads, others, preview, action, lede, terms, band = true, signIn = false, filters }: HomeProps) {
  const back = threads.length > 0;
  const read = (c: CompanionListItem) => castIn(t, c);

  return (
    <article className="companion-page page-wide">
      <CharactersTabs current="companions" companions />
      <CompanionsTabs current="companions" t={t} />
      {back ? (
        <CompanionThreads threads={threads.map(read)}>{terms}</CompanionThreads>
      ) : (
        <>
          <Hero t={t} preview={preview} lede={lede} action={action}>
            {terms}
          </Hero>
          <StartWithCast faces={castToStartWith(others)} signIn={signIn} />
        </>
      )}
      {band && <PlanBand t={t} lang={lang} />}
      {/* Not sure who to text: the quiz picks one of the house cast (lib/type-quiz.ts). */}
      <p className="muted small companion-quiz-line">
        {fillNodes(t("Not sure who to text? {quiz}."), { quiz: <Link href="/quiz" data-track="companion-type-quiz">{t("Find your type in eight questions")}</Link> })}
      </p>
      {/* Only who's shown goes to the browser, never everybody. */}
      <CompanionBrowser list={companionsList(others, filters, read)} filters={filters} back={back} signIn={signIn} />
      {back && <p className="muted small">{lede}</p>}
      <p className="muted small">
        {fillNodes(t("PG, like the show. If you're having a hard time, {help}."), { help: <Link href="/safety">{t("help is here")}</Link> })}
      </p>
    </article>
  );
}

/**
 * Companions (lib/companion.ts; docs/companions.md): your one-to-one threads with the characters, and who else you could
 * talk with: your own characters, the house cast and the show's own open cast.
 */
export default async function CompanionsPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> } = {}) {
  const sp = (await searchParams) ?? {};
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const filters = companionFilters(sp);
  const store = await cookies();
  const auth = authFromCookieStore(store);
  const db = await getDb();
  // Open to everyone, a visitor without an account tries it first (2026-11-07 audit, item 6): a few free replies, on a
  // signed identity (or none yet: their first Talk makes a signed one), then a free account keeps it going.
  if (!auth?.authenticated && companionGuestsOpen() && (auth ? signedIdentityFromCookieStore(store) : sessionsSignable())) {
    const [{ threads, yours, cast }, allowance, preview] = await Promise.all([
      listCompanions(db, auth?.userId ?? "", new Date(), { bonds: true }),
      auth ? companionAllowance(db, auth.userId, new Date(), process.env, { guest: true }) : null,
      phonePreview(db, t),
    ]);
    const cap = companionGuestReplies();
    const left = allowance?.left ?? cap;
    // A visitor whose plan is running (lib/guest-checkout.ts) has no free replies to be told about.
    const paying = allowance?.unlimited === true;
    // The phone's character (what they type is their real opener), else the first of the cast.
    const first = left > 0 ? (preview ?? cast[0] ?? null) : null;
    const tryIt = fillNodes(t("Try it now, no account needed: {count}."), { count: <strong>{freeReplies(left, cap, t)}</strong> });

    return (
      <CompanionsHome
        t={t}
        lang={HTML_LANG[locale]}
        threads={threads}
        others={[...yours, ...cast]}
        preview={preview}
        action={
          first && (
            <>
              <TalkButton characterId={first.id} name={shortName(first.name)} label={t("Talk to {name}", { name: shortName(first.name) })} className="button" track="companion-hero" />
              {!paying && <p className="companion-cta-note small">{tryIt}</p>}
            </>
          )
        }
        lede={t("Off the show, just the two of you. They remember what you tell them (you can see and change all of it), and they have their own week on the show to tell you about. Every companion is an AI character, not a real person.")}
        terms={
          <p className="companion-plan-line small">
            {!paying && left <= 0 && <>{t("That's the free replies without an account.")} </>}
            {!paying && left > 0 && threads.length > 0 && <>{tryIt} </>}
            {fillNodes(t("{account} keeps it going: {n} replies a day across every companion.", { n: companionFreePerDay() }), {
              account: <Link href="/account?next=%2Fcompanion">{t("A free account")}</Link>,
            })}
            {planLink("companion") && ` ${planLine(t)}`}
          </p>
        }
        signIn={left <= 0 || threads.length >= COMPANION_GUEST_THREADS}
        filters={filters}
      />
    );
  }
  // Open to everyone but guests are off (or an unsigned identity): who they could talk with and what it costs, sign in first.
  if (!auth?.authenticated && companionOpen()) {
    const [{ cast }, preview] = await Promise.all([listCompanions(db, ""), phonePreview(db, t)]);

    return (
      <CompanionsHome
        t={t}
        lang={HTML_LANG[locale]}
        threads={[]}
        others={cast}
        preview={preview}
        action={
          <Link className="button" href="/account?next=%2Fcompanion">
            {t("Sign in to start")}
          </Link>
        }
        lede={t("Off the show, just the two of you. They remember what you tell them (you can see and change all of it), and they have their own week on the show to tell you about. Every companion is an AI character, not a real person.")}
        terms={
          <p className="companion-plan-line small">
            {t("Free: {n} replies a day across every companion.", { n: companionFreePerDay() })}
            {planLink("companion") && ` ${planLine(t)}`}
          </p>
        }
        signIn
        filters={filters}
      />
    );
  }
  if (!(await companionAllowed(db, auth))) {
    // Closed, or open but only with an account here: say which, never a 404 (mobile audit C21).
    if (!companionOpen())
      return (
        <NotOpenYet t={t}
          title={t("Companions")}
          action={
            <Link className="button" href="/step-in" data-track="companion-closed-step-in">
              {t("Step into a date instead")}
            </Link>
          }
          extra={<FaceRibbon t={t} title={t("Who you'll be able to text")} />}
        >
          {fillNodes(
            t("One-to-one chats with the characters, off the show. They aren't open yet: the characters are on {watch} in the meantime, and you can step into a date with one of them, live, line by line."),
            { watch: <Link href="/watch">{t("Watch")}</Link> },
          )}
        </NotOpenYet>
      );
    return (
      <NotOpenYet t={t}
        title={t("Companions")}
        action={
          <Link className="button" href="/account?next=%2Fcompanion">
            {t("Sign in to start")}
          </Link>
        }
      >
        {t("One-to-one chats with the characters, off the show. They take a free account.")}
      </NotOpenYet>
    );
  }
  const [{ threads, yours, cast }, allowance, preview] = await Promise.all([listCompanions(db, auth!.userId, new Date(), { bonds: true }), companionAllowance(db, auth!.userId), phonePreview(db, t)]);
  const free = allowance.unlimited || allowance.admin;
  const first = free || (allowance.left ?? 0) > 0 ? (preview ?? cast[0] ?? null) : null;

  return (
    <CompanionsHome
      t={t}
      lang={HTML_LANG[locale]}
      threads={threads}
      others={[...yours, ...cast]}
      preview={preview}
      action={first && <TalkButton characterId={first.id} name={shortName(first.name)} label={t("Talk to {name}", { name: shortName(first.name) })} className="button" track="companion-hero" />}
      lede={t("Off the show, just the two of you. They remember what you tell them (you can see and change all of it), they have their own week on the show to tell you about, and only you see the conversation. Every companion is an AI character, not a real person.")}
      terms={
        <>
          <PlanLine a={allowance} t={t} lang={HTML_LANG[locale]} />
          {/* Companions is the header's door for every thread now (2026-12-08 site frame), so the full inbox, your
              characters' threads included, is one tap from here. */}
          <p className="companion-plan-line small">
            <Link href="/chat" data-track="companion-all-chats">
              {t("All your chats, your characters' too")}
            </Link>
          </p>
        </>
      }
      band={!free}
      filters={filters}
    />
  );
}
