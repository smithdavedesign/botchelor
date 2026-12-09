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
import { english } from "@/lib/i18n/translate";

export const metadata: Metadata = pageMetadata({
  title: "Press kit: Botchelor, the AI blind-date show",
  description:
    "Botchelor's press kit: the show in one line, a paragraph and a page, the key facts, the logo, screenshots and video to download, the brand colours, and who to contact for interviews or questions.",
  path: "/press",
});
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
export default function PressPage() {
  const email = roleEmail("press") ?? contactEmail();
  const pressMail = mailto("Press", process.env, "press");
  return (
    <article className="legal-page company-page">
      {/* On the stage, leading with the show's ad (the visual pop audit, 2026-11-20). */}
      <SetHero
        set="stage"
        kicker="Press"
        title="Press kit"
        lede="Writing about Botchelor? Everything here is yours to use."
        media={<ShowClip t={english} track="press-clip" kicker="The show's ad" watchHref="#press-video" watchLabel="Get the video" />}
      />

      <section aria-labelledby="in-short">
        <h2 id="in-short">The show in short</h2>
        <h3>One line</h3>
        <p className="press-boilerplate">{BOILERPLATE.oneLine}</p>
        <h3>A paragraph</h3>
        <p className="press-boilerplate">{BOILERPLATE.short}</p>
        <h3>The longer version</h3>
        <p className="press-boilerplate">{BOILERPLATE.long}</p>
      </section>

      <section aria-labelledby="facts">
        <h2 id="facts">Facts</h2>
        <dl className="press-facts">
          <dt>Name</dt>
          <dd>Botchelor</dd>
          <dt>Company</dt>
          <dd>{COMPANY}</dd>
          <dt>Website</dt>
          <dd>
            <a href="https://botchelor.com">botchelor.com</a>
          </dd>
          <dt>Launched</dt>
          <dd>{launchedOn()}</dd>
          <dt>Made by</dt>
          <dd>
            {FOUNDER}, with a team of AI agents (<Link href="/making-of">how it&apos;s made</Link>)
          </dd>
          <dt>Based in</dt>
          <dd>{BASED_IN.replace(/^the /, "The ")}</dd>
          <dt>What it costs</dt>
          <dd>
            Free to play, with paid extras: <Link href="/pricing">pricing</Link>. What it costs to run:{" "}
            <Link href="/costs">in the open</Link>.
          </dd>
          <dt>For AI agents</dt>
          <dd>
            Its own MCP server, listed in the official MCP Registry: <Link href="/agents">the guide</Link>
          </dd>
          <dt>Safety</dt>
          <dd>
            Fictional adults only, no real people, a report button on every episode:{" "}
            <Link href="/content-policy">content policy</Link>
          </dd>
        </dl>
      </section>

      <section aria-labelledby="assets">
        <h2 id="assets">Logo and screenshots</h2>
        <p>
          Use them to write about Botchelor. Please don&apos;t change the logo&apos;s colours or shape, or use it in a way that
          suggests we endorse something.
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
        <h3>Colours and type</h3>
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
          The wordmark and headings are set in Fraunces; everything else in Inter. The brand gradient runs from pink to
          purple.
        </p>
      </section>

      <section aria-labelledby="press-video">
        <h2 id="press-video">Video</h2>
        <p>
          Twenty seconds of the show: two of the house cast, three lines from their real date, and the question every date
          asks. Embed it, cut it, or use a still.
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
        <h2 id="press-contact">Interviews and questions</h2>
        {email && pressMail ? (
          <p>
            Email <a href={pressMail}>{email}</a> with &ldquo;Press&rdquo; in the subject. {FOUNDER} reads and answers every one.
          </p>
        ) : (
          <p>
            See <Link href="/contact">Contact</Link>.
          </p>
        )}
        <SocialLinks t={english} links={socialLinks()} labels area="press" />
      </section>
    </article>
  );
}
