import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import NavProgress from "./NavProgress";
import IntentLink from "./IntentLink";
import { episodeAllowance, freshAllowance, ownAllowance } from "@/lib/allowance";
import { adTokenBalance } from "@/lib/adult/tokens";
import { afterDarkHref, afterDarkOnly, afterDarkOrigin } from "@/lib/after-dark-host";
import { afterDarkDoors } from "@/lib/adult/doors";
import { NO_AD_DOORS } from "@/lib/adult/door-links";
import { analyticsConsent, CONSENT_COOKIE, consentDefaultScript, googleTagsTiming } from "@/lib/consent";
import { companionOpen } from "@/lib/companion-shared";
import { getDb } from "@/lib/db";
import { socialLinks } from "@/lib/company";
import { contactEmail, OPERATOR } from "@/lib/legal-entity";
import { gaGuardScript } from "@/lib/ga-guard";
import { unreadCount } from "@/lib/notifications";
import { authFromCookieStore, userIdFromCookieStore } from "@/lib/http";
import { afterDarkDoor } from "@/lib/adult/door";
import Threshold from "./Threshold";
import { touchOwner } from "@/lib/activity";
import { APP_NAME, APPLE_TOUCH_ICON, PAPER_DARK, PAPER_LIGHT } from "@/lib/pwa";
import { placeFromEdge } from "@/lib/place";
import { AFTER_DARK_DESCRIPTION, SHARE_IMAGE, SITE_DESCRIPTION, SITE_FEEDS, SITE_TITLE, ogLocale, siteJsonLd } from "@/lib/seo";
import { NONCE_HEADER } from "@/lib/security-headers";
import { showHome, siteUrl } from "@/lib/site";
import { trackingConfig } from "@/lib/tracking";
import { GoogleAnalytics, GoogleTagManager } from "@next/third-parties/google";
import ConsentBanner from "./ConsentBanner";
import GoogleTagsOnConsent from "./GoogleTagsOnConsent";
import FeedbackDock, { FeedbackLink } from "./FeedbackDock";
import EngagementBeacon from "./EngagementBeacon";
import FunnelBeacon from "./FunnelBeacon";
import EdgeLanding from "./EdgeLanding";
import { EDGE_REQUEST_HEADER } from "@/lib/edge-cache";
import InstallHint from "./InstallHint";
import PhoneTabBar from "./PhoneTabBar";
import SeasonBanner from "./SeasonBanner";
import SeasonStrip from "./SeasonStrip";
import { showTabsNow } from "./ShowTabs";
import { seasonFormatNow } from "@/lib/season-format-store";
import { seasonPageLiveOn } from "@/lib/season-page";
import { seasonPath } from "@/lib/season-ref";
import { nextSeasonStart, seasonIdOf } from "@/lib/season-window";
import { shared } from "@/lib/shared-cache";
import JsonLd from "./JsonLd";
import Nav from "./Nav";
import NewsletterSignup from "./NewsletterSignup";
import FooterGroup from "./FooterGroup";
import SocialLinks from "./SocialLinks";
import { FREE_TOOLS } from "@/lib/tools";
import SupportEmail from "./SupportEmail";
import { unreadChatTexts, unreadTexts } from "@/lib/inbox";
import { rememberedCharacter } from "@/lib/current-character";
import { pickerCharacters } from "@/lib/my-characters";
import { navChatOn } from "@/lib/nav-chat";
import { townOn } from "@/lib/town-map";
import { CrisisResources } from "./Notices";
import Icon from "@/app/Icon";
import { THEME_COOKIE, themeAttribute, themeFromCookie } from "@/lib/theme";
import I18nProvider from "./I18nProvider";
import StoreAppProvider from "./StoreApp";
import { STORE_APP_HEADER, STORE_APP_VALUE, storeAppScript } from "@/lib/store-app";
import { getLocale, tFor } from "@/lib/i18n/server";
import { wordsFile } from "@/lib/i18n/words-file";
import { HTML_LANG } from "@/lib/i18n/locales";
import "./globals.css";
// The UX audit's per-area styles (2026-10-23), after the globals so they win ties. A sheet only one area of the site
// uses loads from that area's own layout instead (app/after-dark, companion, step-in, studio, showcase, creators, agents,
// calls, prompts, episodes, watch, admin), so the first visit to any other page doesn't wait on it.
import "./ux/after-dark-shared.css";
import "./ux/create.css";
import "./ux/show.css";
import "./ux/town.css";
import "./ux/agents-footer.css";
import "./ux/seasons.css";
import "./ux/step-in-shared.css";
import "./ux/companion-shared.css";
import "./ux/filters.css";
import "./ux/front.css";
import "./ux/company.css";
import "./ux/money.css";
import "./ux/phone.css";
import "./ux/photo-viewer.css";
// The motion kit (pass 2 of the visual pop audit): fill, rise, sheen, slide together, tilt, count-up.
import "./ux/motion.css";
import "./ux/finish.css";
import "./ux/show-nights.css";
import "./ux/broadcast.css";
import Spotlight from "./motion/Spotlight";
import NightBar from "./motion/NightBar";
import OnAirBar from "./motion/OnAirBar";
import { fontVariables } from "./fonts";
import RoseSeal from "./RoseSeal";
// The show's stage past the front door (the visual pop audit, 2026-11-20): SetHero, FaceRibbon, LoopClip.
import "./ux/stage.css";
import "./ux/design-pass.css";
import "./ux/chrome.css";
import "./ux/catalog.css";
// The designer's-eye pass (2026-12-06), last so it wins ties.
import "./ux/eye-pass.css";

const TRACKING = trackingConfig();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: SITE_TITLE,
  // After Dark's own host isn't the show: its description says what it is (the build reads the same switch, lib/after-dark-host.ts).
  description: afterDarkOnly() ? AFTER_DARK_DESCRIPTION : SITE_DESCRIPTION,
  applicationName: "Botchelor",
  // The tab icon lives in public/ (also the JSON-LD logo at /icon.svg), so it's declared here: only app/icon.* is automatic.
  // The Home Screen icon on an iPhone is the same PG tile as a PNG (scripts/make-icons.mjs); the manifest is app/manifest.ts.
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: APPLE_TOUCH_ICON, sizes: "180x180", type: "image/png" }],
  },
  // Added to an iPhone's Home Screen it opens as its own app (lib/pwa.ts): the only way web push reaches an iPhone.
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
  keywords: [
    "AI dating show",
    "original characters",
    "OC",
    "AI characters",
    "AI agents",
    "MCP server",
    "character creator",
    "blind date",
    "roleplay",
    "prediction game",
  ],
  category: "entertainment",
  // No title or description here: Next fills og:title and twitter:title from each page's own (lib/seo.ts pageMetadata
  // sets all of them on the public pages), so a page that sets neither never shares the home page's. The share card is
  // named, so a page that names none shares the .png the CDN keeps, not app/opengraph-image.tsx (2026-11-22 audit).
  openGraph: { type: "website", siteName: "Botchelor", locale: ogLocale(), images: [SHARE_IMAGE] },
  twitter: { card: "summary_large_image" },
  // Search Console / Bing Webmaster ownership meta tags, when their tokens are set (lib/tracking.ts).
  ...(TRACKING.verification ? { verification: TRACKING.verification } : {}),
  // The feed and the agents' guide: on the show's pages they're links in the head below, since a page that sets its own
  // canonical replaces this whole field (2026-11-22 audit: 0 of 147 pages carried them). After Dark's host keeps this.
  ...(afterDarkOnly() ? { alternates: { types: SITE_FEEDS } } : {}),
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
};

/** The browser's bar (and an installed app's status bar) in the page's own paper colour, light or dark (docs/brand.md). */
/** …and a picked theme (lib/theme.ts) colours the bar to match, whatever the device says. */
export async function generateViewport(): Promise<Viewport> {
  const theme = themeFromCookie((await cookies()).get(THEME_COOKIE)?.value);
  return {
    themeColor:
      theme === "system"
        ? [
            { media: "(prefers-color-scheme: light)", color: PAPER_LIGHT },
            { media: "(prefers-color-scheme: dark)", color: PAPER_DARK },
          ]
        : theme === "dark"
          ? PAPER_DARK
          : PAPER_LIGHT,
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The nav's token meter needs this viewer's dates left. Without an identity (a newcomer before their first action, or an
  // agent reading the page) it shows the fresh weekly allowance as "free dates", not as someone's count (run 2026-10-22-0215);
  // so does an anonymous identity that hasn't acted yet (lib/allowance.ts ownAllowance).
  const cookieStore = await cookies();
  const viewer = authFromCookieStore(cookieStore);
  const viewerId = userIdFromCookieStore(cookieStore);
  // A picked theme (lib/theme.ts, set on /account) paints right from the first byte; "system" writes nothing.
  const theme = themeFromCookie(cookieStore.get(THEME_COOKIE)?.value);
  // The nav's numbers, all at once (2026-11-04 performance audit: one after another they were five database round trips
  // on every signed-in page load, ~70 ms each from New York to the database in Oregon).
  const db = viewerId ? await getDb() : null;
  // #1005: After Dark spends only tokens, never the free weekly dates, so its host counts those, as "tokens": its own once
  // they're sold, until then the show's balance only as After Dark may spend it (lib/adult/tokens.ts: never a bought one).
  const adHost = afterDarkOnly();
  // On After Dark's own host the show's links go to the show: prefetching them only fetched "Moved to another host"
  // (middleware fetchAnswer), twenty times a page, and the page never settled (2026-11-07 audit, item 21).
  const showPrefetch = adHost ? false : undefined;
  // The show's accounts (lib/company.ts): X, Bluesky, TikTok, GitHub, and Discord once DISCORD_INVITE_URL is set (docs/discord.md),
  // never on After Dark's host. The support address closes the footer once CONTACT_EMAIL is set.
  const socials = socialLinks(process.env, adHost);
  const support = contactEmail();
  const navChat = navChatOn();
  const [, door, count, unread, texts, mine, adTokens, seasonDef, adDoors, nextDef] = await Promise.all([
    // They're here (lib/activity.ts): their characters' likes wait for them rather than answering themselves. Throttled.
    db && viewerId ? touchOwner(db, viewerId).catch(() => {}) : null,
    // After Dark's link shows to someone it's open to (lib/adult/entitlement.ts), only where it's offered
    // (lib/jurisdiction.ts); once its public door is opened (lib/adult/door.ts, admins only until payments), to every
    // adult where it isn't blocked.
    afterDarkDoor(db, viewer, await headers()).catch(() => ({ door: false, threshold: false, admin: false })),
    // The meter's count. When its read fails (the pool busy, #1948) the meter is left out for this page, rather than the
    // whole frame failing or the meter showing a count that isn't theirs.
    db && viewerId
      ? episodeAllowance(db, viewerId).then(
          (allowance) => ({ allowance, failed: false }),
          (err: unknown) => {
            console.error(`[layout] the meter's count didn't load: ${err instanceof Error ? err.message : "unknown"}`);
            return { allowance: freshAllowance(), failed: true };
          },
        )
      : { allowance: freshAllowance(), failed: false },
    // The bell's unread count (lib/notifications.ts): what happened between dates.
    db && viewerId ? unreadCount(db, viewerId).catch(() => 0) : 0,
    // Chat's count (lib/nav-chat.ts): unread texts of both kinds, a character's to them and their characters' own
    // (lib/inbox.ts). With NAV_CHAT=0 it's the Dating link's, the characters' own only.
    db && viewerId ? (navChat ? unreadChatTexts(db, viewerId) : unreadTexts(db, viewerId)).catch(() => 0) : 0,
    // The nav changes once there's a character of theirs (app/Nav.tsx): until then, the show and one create button;
    // after, the face of the one they're working with, which switches it (app/CharacterPicker.tsx). One round trip.
    db && viewerId ? pickerCharacters(db, viewerId).catch(() => []) : [],
    db && viewerId && adHost ? adTokenBalance(db, viewerId).catch(() => null) : null,
    // The season's format for the arc under the header (app/SeasonStrip.tsx): one shared copy for every visitor.
    adHost ? null : shared("watch:season-format", async () => seasonFormatNow(await getDb())).catch(() => null),
    // After Dark's header doors that depend on the viewer (lib/adult/doors.ts): the Studio's word, and the Showcase.
    db && viewerId && adHost ? afterDarkDoors(db, viewerId).catch(() => NO_AD_DOORS) : NO_AD_DOORS,
    // Next month's format, for the arc's "December: The Botchelor" beside this month's (app/SeasonBanner.tsx `next`).
    adHost ? null : shared("watch:season-format-next", async () => seasonFormatNow(await getDb(), nextSeasonStart(new Date()))).catch(() => null),
  ]);
  const dates = count.allowance;
  const hasCharacter = mine.length > 0;
  const afterDark = door.door;
  // Google tags wait for consent in the EEA/UK/CH: none load until it's given (lib/consent.ts googleTagsTiming); the
  // edge sets the visitor's country header.
  const google = Boolean(TRACKING.gaId || TRACKING.gtmId);
  const requestHeaders = await headers();
  const storedConsent = cookieStore.get(CONSENT_COOKIE)?.value;
  const country = placeFromEdge(requestHeaders)?.country;
  const consent = analyticsConsent(storedConsent, country);
  const tagsNow = googleTagsTiming(storedConsent, country) === "now";
  // This load's nonce (proxy.ts, lib/security-headers.ts): Next puts it on its own scripts, these get it by hand.
  const nonce = requestHeaders.get(NONCE_HEADER) ?? undefined;
  // The page's language (docs/i18n.md): the nav's pick, else the browser's, else English; always English on After Dark's host.
  const locale = await getLocale();
  const t = tFor(locale);
  const words = wordsFile(locale)?.path ?? null;
  // The Google Play app (lib/store-app.ts): the same site with nothing on sale and no After Dark.
  const storeApp = requestHeaders.get(STORE_APP_HEADER) === STORE_APP_VALUE;

  return (
    <html lang={HTML_LANG[locale]} data-theme={themeAttribute(theme)} data-store-app={storeApp || undefined} className={fontVariables}>
      <head>
        {/* Asked for beside the code that needs them (app/I18nProvider.tsx), so that finds them here or on their way. */}
        {words && <link rel="preload" href={words} as="fetch" crossOrigin="anonymous" />}
        {storeApp && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: storeAppScript }} />}
        {google && (
          <>
            {/* Before the Google tags load: GA stays off on After Dark's pages, and in a tab after it (lib/ga-guard.ts). */}
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: gaGuardScript(TRACKING.gaId) }} />
            {tagsNow && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: consentDefaultScript(consent.granted) }} />}
          </>
        )}
        {/* The RSS feed and llms.txt on every page of the show, whatever its own metadata says (SITE_FEEDS). */}
        {!adHost && Object.entries(SITE_FEEDS).map(([type, href]) => <link key={href} rel="alternate" type={type} href={href} />)}
      </head>
      {tagsNow && TRACKING.gtmId && <GoogleTagManager gtmId={TRACKING.gtmId} nonce={nonce} />}
      {tagsNow && TRACKING.gaId && <GoogleAnalytics gaId={TRACKING.gaId} nonce={nonce} />}
      {google && !tagsNow && <GoogleTagsOnConsent gaId={TRACKING.gaId} gtmId={TRACKING.gtmId} nonce={nonce} />}
      {/* After Dark's own host is night from edge to edge (the design kit's After Dark frame): app/ux/after-dark.css body.ad-host. */}
      <body className={adHost ? "ad-host" : undefined}>
        <I18nProvider locale={locale} words={words}>
        <StoreAppProvider on={storeApp}>
        {/* Search params need a Suspense boundary, or a static page would render on the client only. */}
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
        {/* The show, its app and its price (lib/seo.ts), on every page; After Dark's own host isn't the show. */}
        {!adHost && <JsonLd data={siteJsonLd()} />}
        {/* Coming back from After Dark's host: "Back to the show", once a session (app/Threshold.tsx). */}
        {!adHost && door.threshold && <Threshold side="show" from={afterDarkOrigin()} />}
        <a href="#main" className="skip-link">
          {t("Skip to content")}
        </a>
        <header className="site-header">
          {/* Not prefetched on After Dark's host either: "/" there hops to the show and back, so the prefetch never settled. */}
          {/* On After Dark's own host the wordmark is its home: "/" there only hopped to the show and back. */}
          {/* On the show, prefetched on intent only, as the header's links are (app/IntentLink.tsx). */}
          <IntentLink prefetch={showPrefetch} href={adHost ? "/after-dark" : "/"} className="logo">
            {/* The blindfolded heart beside the wordmark (2026-11-28 design audit: the press kit's logo, never in the header). */}
            {/* eslint-disable-next-line @next/next/no-img-element -- a 28px SVG mark; next/image adds nothing for it */}
            {!adHost && <img className="logo-mark" src="/icon.svg" alt="" width={28} height={28} aria-hidden="true" />}
            Botchelor{/* i18n-ok */}
          </IntentLink>
          {/* The header holds five kinds of thing (docs/brand.md, Header): the wordmark, the After Dark door, the meter,
              one call to action and the links. The tagline is the hero's; the theme setting is Account's. After Dark's
              host wears the moon beside the wordmark on every page, so nobody is unsure which side they're on. */}
          {adHost && (
            <span className="moon-badge">
              <Icon name="moon" />
              <span>{t("After Dark")}</span>
            </span>
          )}
          <Nav tokens={adHost && viewerId ? (adTokens ?? 0) : dates.left} meter={count.failed ? "none" : adHost ? (viewerId && afterDark && !door.admin ? "tokens" : "none") : "dates"} personal={adHost ? Boolean(viewerId) : ownAllowance(viewer, hasCharacter, dates)} unread={unread} texts={texts} afterDark={afterDark} adHost={adHost} showHref={showHome()} hasCharacter={hasCharacter} prefetchShow={!adHost} companions={companionOpen()} chat={navChat} town={townOn()} adDoors={adDoors} characters={adHost ? [] : mine} character={rememberedCharacter(cookieStore)} />
          {/* The next Sunday premiere, hanging under the header: live, tonight or this week (app/motion/OnAirBar.tsx). */}
          {!adHost && <OnAirBar />}
        </header>
        {/* The season's arc runs under the header on the show's spectator pages (the design system's all-screens board).
            A lead season's (The Botchelor) counts to the final rose and opens its own page (docs/season-page.md). */}
        {!adHost && (
          <SeasonStrip tabs={showTabsNow().map((tab) => ({ href: tab.href, label: t(tab.label) }))}>
            <SeasonBanner t={t} locale={locale} format={seasonDef?.title ?? null} def={seasonDef} next={nextDef?.lead && nextDef.slug !== seasonDef?.slug ? nextDef.title : null} href={seasonDef?.lead && seasonPageLiveOn() ? seasonPath(seasonIdOf(new Date())) : undefined} />
          </SeasonStrip>
        )}
        <main id="main">{children}</main>
        {/* A follow spot on the dark title bands, mouse only (app/motion/Spotlight.tsx). */}
        <Spotlight />
        {/* The browser bar in the night colour while a theater is open (app/motion/NightBar.tsx). */}
        <NightBar />
        <footer className="site-footer">
          {/* The footer in the page's own column (David 2026-11-17, "keep it contained within content wrapper"): the letter
              and the show's accounts on the left, four groups beside them (columns on a wide screen, rows that fold on a
              phone), then the fine print at the very bottom: the adults line, where to find help, the © line. The adults
              line and the crisis line stay in the open, never one tap away. /everything keeps every other page. Its links
              are never prefetched: on a short page all 25 came into view at once, two requests to the app each, before
              anyone chose one (2026-11-22 load audit). */}
          <div className="footer-main">
            {/* The letter beside the show's own accounts (lib/company.ts), Discord's once its invite is set; neither on
                After Dark's host. */}
            {!adHost && (
              <div className="footer-side">
                <NewsletterSignup t={t} />
                <SocialLinks links={socials} labels area="footer" t={t} />
              </div>
            )}
            <nav className="footer-groups" aria-label={t("More of the site")}>
              <FooterGroup title={t("The show")}>
                <li><Link prefetch={false} href="/watch">{t("Watch")}</Link></li>
                <li><Link prefetch={false} href="/graph">{t("The Constellation")}</Link></li>
                {/* The show's shop sells dates through Stripe, whose rules bar paying for adult content: never linked from After
                    Dark's host (the 2026-11-22 audit), whose tokens page is its account's. */}
                {!adHost && !storeApp && <li><Link prefetch={false} href="/shop">{t("More dates")}</Link></li>}
                {!adHost && !storeApp && <li><Link prefetch={false} href="/pricing">{t("Pricing")}</Link></li>}
                <li><Link prefetch={false} href="/everything" className="footer-all">{t("Everything on Botchelor")} →</Link></li>
              </FooterGroup>
              <FooterGroup title={t("Tools")}>
                {/* Every free tool (lib/tools.ts) and the hub from every page (SEO, 2026-11-19; all five since the 2026-11-22
                    audit, which found two linked from the tools' own pages only), and the way in from another app. */}
                {FREE_TOOLS.map((tool) => (
                  <li key={tool.path}><Link prefetch={false} href={tool.path}>{t(tool.name)}</Link></li>
                ))}
                {!adHost && <li><Link prefetch={false} href="/import">{t("Bring a character from another app")}</Link></li>}
                <li><Link prefetch={false} href="/tools" className="footer-all">{t("All free tools")} →</Link></li>
                {/* For people building agents: the MCP server's front door (/agents: tools and changelog are a tap further). */}
                {!adHost && <li><Link prefetch={false} href="/agents">{t("For AI agents")}</Link></li>}
                <li><a href="/llms.txt">llms.txt</a>{/* i18n-ok */}</li>
              </FooterGroup>
              <FooterGroup title={t("Company")}>
                <li><Link prefetch={false} href="/about">{t("How it's built")}</Link></li>
                {/* The site growing day by day: the proof page a launch post points at, linked from every page since 2026-11-28. */}
                <li><Link prefetch={false} href="/making-of">{t("The making of")}</Link></li>
                <li><Link prefetch={false} href="/ai-dating-show">{t("AI dating show")}</Link></li>
                <li><Link prefetch={false} href="/costs">{t("What it costs")}</Link></li>
                <li><Link prefetch={false} href="/faq">{t("FAQ")}</Link></li>
                <li><Link prefetch={false} href="/press">{t("Press kit")}</Link></li>
                <li><Link prefetch={false} href="/contact">{t("Contact")}</Link></li>
                <li><Link prefetch={false} href="/security">{t("Security")}</Link></li>
                <li><Link prefetch={false} href="/accessibility">{t("Accessibility")}</Link></li>
                {/* After Dark's waitlist (David, 2026-11-28: it has one; the 40-visitor rerun found no way to it). A plain text link to
                    the visitor landing, which shows nothing adult, so the show's pages stay PG for a launch-day visitor. */}
                {!adHost && !storeApp && <li><a href={afterDarkHref("/after-dark/subscribe")} rel="nofollow">{t("After Dark (18+) waitlist")}</a></li>}
              </FooterGroup>
              {/* The two ways to tell us something stay side by side (tests/user-feedback.test.ts). On After Dark's host the
                  group stays open on a phone too: reporting and the 2257 statement are never a tap away there. Terms and
                  privacy are one entry each; the page with both (/legal) is on /everything (2026-11-22 audit: three
                  entries for two documents). */}
              <FooterGroup title={t("Help and legal")} keepOpen={adHost}>
                <li><Link prefetch={false} href="/report">{t("Report a problem")}</Link></li>
                <li>
                  <FeedbackLink label={t("Give us feedback")} />
                </li>
                <li><Link prefetch={false} href="/content-policy">{t("Content policy")}</Link></li>
                <li><Link prefetch={false} href="/safety">{t("Safety")}</Link></li>
                <li><Link prefetch={false} href="/terms">{t("Terms and refunds")}</Link></li>
                <li><Link prefetch={false} href="/privacy">{t("Privacy")}</Link></li>
                {!storeApp && <li><Link prefetch={false} href="/2257">{t("2257 statement")}</Link></li>}
                <li><Link prefetch={false} href="/cancel">{t("Cancel a subscription")}</Link></li>
              </FooterGroup>
            </nav>
          </div>
          <p className="footer-adults">{t("Every character is a fictional adult (18+), and every episode is written by an AI model.")}</p>
          <CrisisResources t={t} />
          <p className="footer-legal">
            {/* The show's seal signs the page (app/RoseSeal.tsx); not on After Dark's host, which has its own night mark. */}
            {!adHost && <RoseSeal size="sm" />}
            {t("Adults (18+) only")} · {t("No real people")} · {adHost ? t("Every character is AI-generated fiction") : t("Points are free and can't be bought")} · © {new Date().getUTCFullYear()} {OPERATOR}
            {/* Never the address whole in the markup, where Cloudflare's email obfuscation would rewrite it (app/SupportEmail.tsx). */}
            {support && (
              <>
                {" "}
                · <SupportEmail address={support} />
              </>
            )}
          </p>
        </footer>
        {/* The phone's tab bar (app/PhoneTabBar.tsx): Watch, Chat, Characters, You. Not on After
            Dark's host, which has its own five doors in its header. Last in the page's flow, so its room is the foot. */}
        {!adHost && <PhoneTabBar companions={companionOpen()} chat={navChat} unread={texts} hasCharacter={hasCharacter} town={townOn()} />}
        <FeedbackDock />
        {/* The show's app, installed: not offered on After Dark's host (its legal pages are served there too). */}
        {!adHost && !storeApp && <InstallHint hasCharacter={hasCharacter} />}
        {google && consent.ask && <ConsentBanner />}
        <FunnelBeacon production={TRACKING.production} consentDefault={consent.granted} />
        {/* A page kept at Cloudflare's edge counts its landing from the browser (lib/edge-cache.ts). */}
        {requestHeaders.get(EDGE_REQUEST_HEADER) === "1" && <EdgeLanding />}
        <EngagementBeacon afterDarkHost={adHost} />
        </StoreAppProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
