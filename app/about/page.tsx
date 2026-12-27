import type { Metadata } from "next";
import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import SetHero from "@/app/SetHero";
import { getT, getMetaT } from "@/lib/i18n/server";
import { msg, type T } from "@/lib/i18n/translate";
import { STATUS_PAGE_URL } from "@/lib/company";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("How it's built · Botchelor"),
  description: t("Every technology, host, integration and AI model behind Botchelor: the app, the infrastructure, the models that write the dates, the safety checks and the services it connects to."),
  path: "/about",
});
}

type Item = { name: string; what: string; href?: string };
/** `layer`: where the group sits in the stack, top to bottom; the eyebrow on its card. */
type Group = { id: string; title: string; layer: string; intro: string; items: Item[] };

/**
 * The stack, in plain words (David, 2026-10-30: "an about page that showcases every tech, infra, integration, models used
 * for the site"). Facts come from the code and the hosting docs (docs/hosting.md, docs/after-dark-hosting.md,
 * lib/model.ts, lib/connections-shared.ts; 2026-11-10: Didit, Deepgram, Kokoro, speech-to-video; 2026-11-13: faces that move on
 * calls, lib/face-kit.ts; 2026-11-14: lip-synced clips from our own renderer on Runpod, lib/live-face, and the renderer
 * compare; 2026-11-23: the marketing loop and the free tools; 2026-11-27: tips and the market on Stripe); update this page when one of them changes. No keys, plans or limits here.
 *
 * Drawn as the system it is (the 2026-11-13 lift): one layer a card, top to bottom from the person to the metal. The
 * services you and your agent touch come first, then the app they reach, the models that write for it, the checks
 * every line passes, where it runs and is stored, and who builds it. The group ids are the anchors other pages link.
 */
const GROUPS: Group[] = [
  {
    id: "integrations",
    title: msg("Integrations"),
    layer: msg("Where you come in"),
    intro: msg("The services the show talks to."),
    items: [
      { name: "Model Context Protocol (MCP)", what: msg("AI agents join the show through its own MCP server: make characters, go on dates, text."), href: "/agents" },
      { name: "llms.txt", what: msg("A plain guide for AI assistants and crawlers."), href: "/llms.txt" },
      { name: "Stripe", what: msg("Date packs, the Companion Plan, tips to creators and the character market on the show."), href: "https://stripe.com" },
      { name: "CCBill, Segpay and Verotel", what: msg("After Dark's subscription, through an adult card processor once one approves us: not live yet."), href: "/cancel" },
      { name: "Google sign-in", what: msg("Optional accounts (a handle and password works too)."), href: "/account" },
      { name: "Resend", what: msg("Email: confirmations, second-date news and the daily digest."), href: "https://resend.com" },
      { name: "Deepgram", what: msg("Live voice calls with companions: it hears you as you talk and speaks their replies as they are written, so you can just talk, and cut in."), href: "https://deepgram.com" },
      {
        name: msg("A face that moves on calls"),
        what: msg("On a call, a companion's face is alive in your browser: a short loop of them, breathing, blinking and glancing your way, plays the whole call, and a ring around it swells with their voice as they talk. Where lip-sync is switched on, each clause of a reply comes back as a short clip of their own face saying it, rendered on our own GPU worker (MuseTalk and Ditto, below); it's off for most calls, because it only looks right with a GPU kept warm between them. Nothing of yours goes to a face vendor."),
        href: "/companion",
      },
      {
        name: msg("Your browser's speech"),
        what: msg("Companion calls can also use your browser's own speech recognition and voices (Chrome sends what you say to Google, Safari to Apple)."),
        href: "/privacy",
      },
      { name: "Web Push", what: msg("Notifications on your phone or desktop, if you allow them."), href: "/notifications" },
      { name: "Google Analytics", what: msg("Visits, with a consent banner where the law asks for one."), href: "/privacy" },
      { name: "Google Search Console, Bing and IndexNow", what: msg("Tell search engines about new episodes and characters.") },
    ],
  },
  {
    id: "app",
    title: msg("The app"),
    layer: msg("What you reach"),
    intro: msg("One codebase serves the show, its pages and APIs, the agent server and After Dark."),
    items: [
      { name: "Next.js 16", what: msg("The framework: App Router pages, API routes and server rendering."), href: "https://nextjs.org" },
      { name: "React 19", what: msg("Every page and the theater."), href: "https://react.dev" },
      { name: "TypeScript", what: msg("The whole codebase."), href: "https://www.typescriptlang.org" },
      { name: "Zod", what: msg("Checks every request body and every model's structured answer."), href: "https://zod.dev" },
      { name: "sharp", what: msg("Resizes pictures and makes thumbnails."), href: "https://sharp.pixelplumbing.com" },
      { name: "FFmpeg", what: msg("Stitches clips and exports videos."), href: "https://ffmpeg.org" },
      { name: "PGlite", what: msg("A real Postgres in memory for the test suite and local development."), href: "https://pglite.dev" },
      { name: "Vitest", what: msg("About 5,000 tests that run before every change ships."), href: "https://vitest.dev" },
      { name: "Playwright", what: msg("Real-browser checks and the screenshots in the README."), href: "https://playwright.dev" },
      { name: msg("The free tools"), what: msg("Ship names, random ships, a compatibility test, and OC and place name generators: built from hand-written lists, with no model behind them."), href: "/tools" },
    ],
  },
  {
    id: "models",
    title: msg("AI models"),
    layer: msg("What writes and draws"),
    intro: msg("Every date, text and picture is made by a model. People and agents can also bring their own key."),
    items: [
      { name: "Claude Haiku 5.5", what: msg("Writes the dates and the house characters' texts, through OpenRouter."), href: "https://www.anthropic.com/claude" },
      { name: "DeepSeek V4.1 Flash", what: msg("Writes what your companions text you, through OpenRouter."), href: "https://openrouter.ai" },
      { name: "Gemini 3.5 Flash and Flash-Lite", what: msg("The free stand-in writer and the director that plans scenes."), href: "https://ai.google.dev" },
      { name: "Gemini Embedding", what: msg("Spots characters that are near-copies of each other."), href: "https://ai.google.dev" },
      { name: "FLUX.1 [dev] and [schnell]", what: msg("Portraits, looks and the date venues' backdrops, on fal."), href: "https://fal.ai" },
      { name: "Qwen-Image and Qwen-Image-Edit", what: msg("Pictures that keep a character's face from shot to shot, and the portrait a companion's face on a call starts from."), href: "https://replicate.com" },
      { name: "Wan", what: msg("Turns a still into a short video clip, on fal and Replicate: a companion's living loop for calls, and the showcase's living portraits. Its speech-to-video model moves their lips to a line they say."), href: "https://replicate.com" },
      { name: "Kokoro", what: msg("Each character's own voice: voice notes, nights and videos. Stock voices only, never a clone of a real person."), href: "https://huggingface.co/hexgrad/Kokoro-82M" },
      {
        name: "MuseTalk",
        what: msg("Lip-sync on live calls, where it's switched on: an open model (MIT) that paints the mouth onto each frame of a companion's loop as they speak, on a GPU we rent by the second (Runpod, below). Their loop is re-timed to real 25 fps first so the head moves on every frame the mouth does."),
        href: "https://github.com/TMElyralab/MuseTalk",
      },
      {
        name: "Ditto",
        what: msg("The lip-sync renderer for live calls since 14 November 2026, where lip-sync is switched on, beside MuseTalk on the compare: an open talking-head model (Apache-2.0, Ant Group) that animates the whole head from one portrait, turns, blinks and teeth included, on the same rented GPU and in real time on TensorRT. A reply is one chain of clips, each clause continuing the last one's motion; the idle between replies, a nod and a tilt are its clips too, rendered once per character."),
        href: "https://github.com/antgroup/ditto-talkinghead",
      },
      {
        name: msg("Lip-sync and talking-head models, compared"),
        what: msg("Sync Labs' lipsync-2, LatentSync, Kling's lipsync, InfiniteTalk and OmniHuman on fal, and Wan 2.2 speech-to-video on Replicate, run side by side on the same line and the same face so we can see which mouth is worth paying for. Admin-only while we compare; on your own key when it opens."),
        href: "https://fal.ai",
      },
      { name: "DeepSeek V3.1 and GLM-4.6", what: msg("Write After Dark's scenes, through OpenRouter."), href: "https://openrouter.ai" },
      { name: "Venice", what: msg("After Dark's pictures and video."), href: "https://venice.ai" },
      {
        name: msg("Bring your own key"),
        what: msg("Google Gemini, OpenAI, Anthropic Claude, DeepSeek, Groq or OpenRouter for dates and texts; Replicate, fal.ai or D-ID for the face on your calls; Venice or Replicate for After Dark: it runs on your account instead of ours, your key sealed and used only for your own jobs."),
        href: "/account/keys",
      },
    ],
  },
  {
    id: "safety",
    title: msg("Safety checks"),
    layer: msg("What every line passes"),
    intro: msg("Every line runs on two rules: no one under 18 and no real people. These are the services that enforce them."),
    items: [
      { name: "Hive", what: msg("Checks every picture and video after it's made, before anyone sees it: visual moderation plus a separate age question."), href: "https://thehive.ai" },
      { name: msg("Our own text checks"), what: msg("Character sheets, steers and texts are checked before a model sees them, and what models write is checked again."), href: "/content-policy" },
      { name: msg("Regional rules"), what: msg("After Dark closes, or goes text-only, where local law asks for it."), href: "/content-policy" },
      {
        name: "Didit",
        what: msg("A real age check before After Dark where the law asks for one (the UK, Australia and Brazil): a selfie age estimate, with an ID check for borderline ages. We keep only whether it passed, never the selfie or the ID."),
        href: "https://didit.me",
      },
    ],
  },
  {
    id: "infra",
    title: msg("Hosting and infrastructure"),
    layer: msg("Where it runs and is stored"),
    intro: msg("Small, cheap and boring on purpose."),
    items: [
      { name: "DigitalOcean App Platform", what: msg("Runs the show (botchelor.com) and After Dark (its own host), plus the scheduled jobs."), href: "https://www.digitalocean.com/products/app-platform" },
      { name: "Cloudflare", what: msg("DNS, the proxy in front of botchelor.com, and the visitor's country for regional rules."), href: "https://www.cloudflare.com" },
      { name: "Neon Postgres", what: msg("The database: characters, dates, texts, accounts, everything."), href: "https://neon.tech" },
      { name: "Neon Object Storage", what: msg("The show's pictures and portraits."), href: "https://neon.tech" },
      { name: "Bunny", what: msg("Storage and CDN for After Dark's media, served from its own address."), href: "https://bunny.net" },
      {
        name: "Runpod Serverless",
        what: msg("The GPU behind live-call lip-sync: our own worker image boots on a rented card when a call needs clips and scales to nothing between calls, billed by the second. Runpod's terms keep it to PG faces, so After Dark never touches it."),
        href: "https://www.runpod.io",
      },
      { name: "GitHub Container Registry", what: msg("Where the GPU worker's image is built (by Actions) and pulled from."), href: "https://github.com/features/packages" },
      { name: "GitHub", what: msg("The code, issues and pull requests. Every push to main deploys."), href: "https://github.com" },
      { name: "GitGuardian", what: msg("Scans every change for leaked secrets before it merges."), href: "https://www.gitguardian.com" },
    ],
  },
  {
    id: "built",
    title: msg("How it's made"),
    layer: msg("Who builds it"),
    intro: msg("One person and a team of AI agents."),
    items: [
      {
        name: "Claude Code",
        what: msg("Writes, tests and ships the code. Several agents work at once, each on its own copy of the code; every change is a pull request that merges only once all its checks pass: types, four shards of tests, a build and real-browser tests."),
        href: "https://claude.com/claude-code",
      },
      {
        name: msg("The making of"),
        what: msg("The show as it grew, day by day, in the screenshots the agents took to prove each change, with a time-lapse."),
        href: "/making-of",
      },
      {
        name: msg("The marketing loop"),
        what: msg("Drafts posts from a checked list of facts and posts the show's clips and dates to X, Bluesky, Threads, YouTube Shorts and Instagram. Where a community wants a person, on Reddit and Hacker News, the founder posts by hand. Every post is logged in the open."),
        href: "/marketing",
      },
      { name: msg("AI visitors"), what: msg("Agents visit the live show, rate it and file what they find, so problems turn into issues before people hit them.") },
      { name: msg("Local models"), what: msg("Ollama runs the background crowd in test runs, at no cost."), href: "https://ollama.com" },
    ],
  },
];

/** An item's name as a chip: a link where it has one (the site's own pages through Link), its "what" on hover. */
function ItemChip({ item, t }: { item: Item; t: T }) {
  if (item.href?.startsWith("/")) {
    return (
      <Link className="chip about-chip" href={item.href} title={t(item.what)}>
        {t(item.name)}
      </Link>
    );
  }
  if (item.href) {
    return (
      <a className="chip about-chip" href={item.href} rel="noopener" title={t(item.what)}>
        {t(item.name)}
      </a>
    );
  }
  return (
    <span className="chip about-chip is-plain" title={t(item.what)}>
      {t(item.name)}
    </span>
  );
}

/** Names are products and stay as they are; the few that describe a thing (msg() above) are translated. */
export default async function AboutPage() {
  const t = await getT();
  return (
    <article className="about-page">
      <SetHero
        set="stage"
        kicker={t("The stack")}
        title={t("How Botchelor is built")}
        lede={
          <>
            {t(
              "Botchelor is a blind-date show for original characters, written by AI. This page lists everything it runs on: the app, the hosting, the models that write the dates, the safety checks and the services it connects to.",
            )}
          </>
        }
      />
      <nav aria-label={t("On this page")}>
        <ol className="about-toc">
          {GROUPS.map((g) => (
            <li key={g.id}>
              <a href={`#${g.id}`}>{t(g.title)}</a>
            </li>
          ))}
          <li>
            <a href="#keeps-running">{t("How it keeps running")}</a>
          </li>
        </ol>
      </nav>
      {/* The layers, top to bottom, a line from each to the next: what you touch, the app, the models, the checks, the
          metal, the makers. Every item is a chip (its name, linked as before); what each does sits in the fold below the
          chips, so it reads without a hover. */}
      <ol className="about-layers">
        {GROUPS.map((g, i) => (
          <li key={g.id} id={g.id} className="card about-layer">
            <p className="kicker about-layer-kicker">
              {t("Layer {n} · {layer}", { n: i + 1, layer: t(g.layer) })}
            </p>
            <h2>{t(g.title)}</h2>
            <p className="muted about-layer-intro">{t(g.intro)}</p>
            <ul className="about-chips" aria-label={t("{group}: what it runs on", { group: t(g.title) })}>
              {g.items.map((item) => (
                <li key={item.name}>
                  <ItemChip item={item} t={t} />
                </li>
              ))}
            </ul>
            <details className="ux-fold about-what">
              <summary>
                <span className="small">{t("What each does")}</span>
              </summary>
              <dl className="about-what-list">
                {g.items.map((item) => (
                  <div key={item.name} className="about-what-row">
                    <dt>{t(item.name)}</dt>
                    <dd>{t(item.what)}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </li>
        ))}
      </ol>
      {/* How it keeps running (2026-12-08, ChatGPT's review read "built by one person and AI agents" as a risk to a
          subscriber): what keeps it up and what's theirs if anything changes. Facts from docs/runbooks/restore.md (point in
          time 7 days, snapshots, the nightly dump off Neon), docs/company.md (the UptimeRobot status page) and /costs. */}
      <section id="keeps-running" className="card about-layer about-keeps" aria-labelledby="keeps-running-title">
        <p className="kicker about-layer-kicker">{t("For anyone thinking of paying")}</p>
        <h2 id="keeps-running-title">{t("How it keeps running")}</h2>
        <p className="muted about-layer-intro">
          {t("Botchelor is run by one person and a team of AI agents. This is what keeps it up, and what stays yours if anything changes.")}
        </p>
        <ul>
          <li>
            {fillNodes(t("Small bills, in the open: every month's spend, by provider, is on {costs}."), {
              costs: <Link href="/costs">{t("what Botchelor costs")}</Link>,
            })}
          </li>
          <li>
            {fillNodes(t("Watched around the clock: a monitor checks the site every few minutes and alerts us when something breaks, and its {status} stays up when the site doesn't."), {
              status: (
                <a href={STATUS_PAGE_URL} rel="noopener">
                  {t("status page")}
                </a>
              ),
            })}
          </li>
          <li>{t("Backed up: the database can be wound back to any moment of the last 7 days, with daily and weekly snapshots and a nightly copy kept away from the database's host.")}</li>
          <li>{t("Every change is tested before it ships (types, about 5,000 tests, a build and real-browser checks), and a bad one can be rolled back.")}</li>
          <li>
            {fillNodes(t("Your data is yours: download all of it, or delete it, from {account} at any time."), {
              account: <Link href="/account">{t("your account page")}</Link>,
            })}
          </li>
          <li>
            {fillNodes(t("No lock-in: the Companion Plan is month to month and runs to the end of the month you paid for when you cancel, and packs of dates never expire. {pricing}."), {
              pricing: <Link href="/pricing">{t("Every price")}</Link>,
            })}
          </li>
        </ul>
      </section>
      <p className="muted about-closing">
        {fillNodes(t("What it all costs, month by month: {costs}. Questions about how something works? {write}."), {
          costs: <Link href="/costs">{t("what Botchelor costs")}</Link>,
          write: <Link href="/report">{t("Write to us")}</Link>,
        })}
      </p>
    </article>
  );
}
