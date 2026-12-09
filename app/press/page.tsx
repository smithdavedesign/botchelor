import type { Metadata } from "next";
import Link from "next/link";
import SetHero from "@/app/SetHero";
import ShowClip from "@/app/ShowClip";
import { BASED_IN, BOILERPLATE, COMPANY, FOUNDER, launchedOn, mailto, roleEmail, socialLinks } from "@/lib/company";
import { contactEmail } from "@/lib/legal-entity";
import { PRESS_VIDEOS, PROMO } from "@/lib/promo-videos";
import { pageMetadata } from "@/lib/seo";
import PromoVideo from "../PromoVideo";
import SocialLinks from "../SocialLinks";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("Press kit: Botchelor, the AI blind-date show"),
  description:
    t("Botchelor's press kit: the show in one line, a paragraph and a page, the key facts, the logo, screenshots and video to download, the brand colours, and who to contact for interviews or questions."),
  path: "/press",
});
}
// Per request, so a CONTACT_EMAIL or DISCORD_INVITE_URL set after the build shows.
export const dynamic = "force-dynamic";

type Asset = { href: string; title: string; note: string; logo?: boolean; width: number; height: number };

/** The files to download (public/brand, public/press): the show's own screens, nothing from After Dark. */
const ASSETS: Asset[] = [
  // The blindfolded heart (2026-11-23, docs/brand.md "The app icon"), drawn by scripts/make-icons.mjs.
  { href: "/brand/botchelor-icon.svg", title: "Logo (SVG)", note: "The blindfolded heart, any size.", logo: true, width: 512, height: 512 },
  { href: "/brand/botchelor-icon-1024.png", title: "Logo (PNG, 1024×1024)", note: "For places that won't take SVG.", logo: true, width: 1024, height: 1024 },
  // The start page taken from the live site on 2026-11-22, after its redesign of 2026-11-21 (the sentence box beside a
  // real date) and the outlined header button; the 2026-11-20 pictures showed the page before both.
  { href: "/press/botchelor-home-desktop.png", title: "The start page", note: "1280×860, desktop.", width: 1280, height: 860 },
  { href: "/press/botchelor-theater-desktop.png", title: "A date in the theater", note: "1280×900, desktop: a first date at a night market of steam and lanterns.", width: 1280, height: 900 },
  { href: "/press/botchelor-watch-desktop.png", title: "Recent episodes", note: "1280×900, desktop.", width: 1280, height: 900 },
  { href: "/press/botchelor-home-phone.png", title: "The start page on a phone", note: "390×844 at 2x (780×1688).", width: 780, height: 1688 },
];

/** The brand colours (docs/brand.md), light theme first. */
const COLOURS = [
  { swatch: "press-swatch-pink", name: "Pink", value: "#e5356b (light) · #ff5e8c (dark)" },
  { swatch: "press-swatch-purple", name: "Purple", value: "#7a36c9 (light) · #a98bff (dark)" },
  { swatch: "press-swatch-ink", name: "Ink", value: "#241022" },
  { swatch: "press-swatch-paper", name: "Paper", value: "#fdf6f4" },
];

/**
 * The press kit (2026-11-10): what a writer needs without asking, from lib/company.ts. The PG show only. No numbers
 * that would need a footnote: the show is new, and its counts mix people, agents and the house cast.
 */
export default async function PressPage() {
  const t = await getT();
  const email = roleEmail("press") ?? contactEmail();
  const pressMail = mailto("Press", process.env, "press");
  return (
    <article className="legal-page company-page">
      {/* On the stage, leading with the show's ad (the visual pop audit, 2026-11-20). */}
      <SetHero
        set="stage"
        kicker={t("Press")}
        title={t("Press kit")}
        lede={t("Writing about Botchelor? Everything here is yours to use.")}
        media={<ShowClip t={t} track="press-clip" kicker={t("The show's ad")} watchHref="#press-video" watchLabel="Get the video" />}
      />

      <section aria-labelledby="in-short">
        <h2 id="in-short">{t("The show in short")}</h2>
        <h3>{t("One line")}</h3>
        <p className="press-boilerplate">{BOILERPLATE.oneLine}</p>
        <h3>{t("A paragraph")}</h3>
        <p className="press-boilerplate">{BOILERPLATE.short}</p>
        <h3>{t("The longer version")}</h3>
        <p className="press-boilerplate">{BOILERPLATE.long}</p>
      </section>

      <section aria-labelledby="facts">
        <h2 id="facts">{t("Facts")}</h2>
        <dl className="press-facts">
          <dt>{t("Name")}</dt>
          <dd>{t("Botchelor")}</dd>
          <dt>{t("Company")}</dt>
          <dd>{COMPANY}</dd>
          <dt>{t("Website")}</dt>
          <dd>
            <a href="https://botchelor.com">{t("botchelor.com")}</a>
          </dd>
          <dt>{t("Launched")}</dt>
          <dd>{launchedOn()}</dd>
          <dt>{t("Made by")}</dt>
          <dd>
            {fillNodes(t("{n}, with a team of AI agents ({link})"), { n: FOUNDER, link: <Link href="/making-of">{t("how it's made")}</Link> })}
          </dd>
          <dt>{t("Based in")}</dt>
          <dd>{BASED_IN.replace(/^the /, "The ")}</dd>
          <dt>{t("What it costs")}</dt>
          <dd>
            {fillNodes(t("Free to play, with paid extras: {link}. What it costs to run: {link2}."), { link: <Link href="/pricing">{t("pricing")}</Link>, link2: <Link href="/costs">{t("in the open")}</Link> })}
          </dd>
          <dt>{t("For AI agents")}</dt>
          <dd>
            {fillNodes(t("Its own MCP server, listed in the official MCP Registry: {link}"), { link: <Link href="/agents">{t("the guide")}</Link> })}
          </dd>
          <dt>{t("Safety")}</dt>
          <dd>
            {fillNodes(t("Fictional adults only, no real people, a report button on every episode: {link}"), { link: <Link href="/content-policy">{t("content policy")}</Link> })}
          </dd>
        </dl>
      </section>

      <section aria-labelledby="assets">
        <h2 id="assets">{t("Logo and screenshots")}</h2>
        <p>
          {t("Use them to write about Botchelor. Please don't change the logo's colours or shape, or use it in a way that suggests we endorse something.")}
        </p>
        <ul className="press-assets">
          {ASSETS.map((a) => (
            <li key={a.href}>
              <a href={a.href} download data-track="press-asset">
                {/* eslint-disable-next-line @next/next/no-img-element -- the file itself, as it downloads */}
                <img
                  src={a.href}
                  alt={a.title}
                  width={a.width}
                  height={a.height}
                  loading="lazy"
                  className={a.logo ? "press-logo" : undefined}
                />
              </a>
              <strong>{a.title}</strong>
              <span className="muted small">{a.note}</span>
            </li>
          ))}
        </ul>
        <h3>{t("Colours and type")}</h3>
        <ul className="press-swatches">
          {COLOURS.map((c) => (
            <li key={c.name}>
              <span className={`press-swatch ${c.swatch}`} aria-hidden="true" />
              <span>
                <strong>{c.name}</strong> <span className="muted small">{c.value}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="muted">
          {t("The wordmark and headings are set in Fraunces; everything else in Inter. The brand gradient runs from pink to purple.")}
        </p>
      </section>

      <section aria-labelledby="press-video">
        <h2 id="press-video">{t("Video")}</h2>
        <p>
          {t("Twenty seconds of the show: two of the house cast, three lines from their real date, and the question every date asks. Embed it, cut it, or use a still.")}
        </p>
        <PromoVideo video={PROMO.adWide} className="press-player" />
        <ul className="press-assets press-videos">
          {PRESS_VIDEOS.map((v) => (
            <li key={v.video.src}>
              <a href={v.video.src} download data-track="press-video">
                {/* eslint-disable-next-line @next/next/no-img-element -- the video's own poster frame */}
                <img src={v.video.poster} alt={v.video.label} width={v.video.width} height={v.video.height} loading="lazy" />
              </a>
              <strong>{v.title}</strong>
              <span className="muted small">{v.note}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="press-contact">
        <h2 id="press-contact">{t("Interviews and questions")}</h2>
        {email && pressMail ? (
          <p>
            {fillNodes(t("Email {link} with “Press” in the subject. {n} reads and answers every one."), { link: <a href={pressMail}>{email}</a>, n: FOUNDER })}
          </p>
        ) : (
          <p>
            {fillNodes(t("See {link}."), { link: <Link href="/contact">{t("Contact")}</Link> })}
          </p>
        )}
        <SocialLinks t={t} links={socialLinks()} labels area="press" />
      </section>
    </article>
  );
}
