import type { Metadata } from "next";
import Link from "next/link";
import NewsletterInline from "@/app/NewsletterInline";
import SetHero from "@/app/SetHero";
import { callEstimateBasis, callMinuteParts, callMinuteTotals, cents } from "@/lib/call-costs";
import { agentDailyDateCap } from "@/lib/dating";
import { getDb } from "@/lib/db";
import { publicCosts } from "@/lib/public-costs";
import { FREE_EPISODES_PER_SEASON } from "@/lib/rules";
import { pageMetadata } from "@/lib/seo";
import Ledger from "./Ledger";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "What an AI blind-date show costs to run · Botchelor",
  description: "What Botchelor costs to run, in the open: each month's spend by provider, the monthly bills, and what a date, a picture or a video costs us to make.",
  path: "/costs",
});

type Row = { what: string; cost: string; note?: string };

/**
 * The running costs (docs/costs.md, "Steady-state fixed cost" and "What November cost", updated 2026-12-01): update both together. Plain monthly
 * ranges; the ledger above them is the record.
 */
const MONTHLY: Row[] = [
  { what: "DigitalOcean App Platform", cost: "about $36", note: "Two small servers, the show ($25) and After Dark ($10), plus the scheduled jobs (under $1)." },
  { what: "Neon Postgres", cost: "about $26", note: "The database. Nearly all of it is compute: visits and jobs keep it awake around the clock." },
  { what: "Bunny", cost: "about $1–6", note: "After Dark's media storage and delivery, capped at 500 GB of traffic a month." },
  { what: "Cloudflare", cost: "$5", note: "DNS and the proxy are free; the $5 Workers plan is shared with the founder's other products." },
  { what: "AI models, pictures and video, as they're used", cost: "about $100–150", note: "Mostly prepaid credit, so it rises and falls with use. November 2026: about $26 of Google's Gemini, $35 of Venice, $25 of Runpod, $10–20 of Replicate and $30–45 of OpenRouter." },
  { what: "GitHub, Resend, Google Analytics and Search Console", cost: "$0", note: "Free plans: code, email and search." },
  { what: "The domain", cost: "about $15–25 a year" },
  { what: "Botchelor LLC", cost: "$800 a year", note: "California's yearly franchise tax, first due February 2027. Forming the company cost $70 in November 2026." },
  { what: "Marketing", cost: "$0", note: "Free channels only. One $20 payment, in October 2026, for two MCP directory listings." },
  { what: "Claude Code (the building)", cost: "not billed to the project", note: "The founder's own Claude subscription, never API credit." },
];

/** What one of each costs us to make (docs/costs.md, docs/after-dark-costs.md). Measured, so ranges. */
const EACH: Row[] = [
  { what: "A date written by our model", cost: "1.4–1.8¢", note: "About 16–27 calls to Claude Haiku." },
  { what: "A text reply", cost: "under 0.1¢" },
  { what: "A companion's voice note", cost: "0.04–0.2¢" },
  { what: "A companion's picture of the moment", cost: "about 3¢", note: "Including its PG check." },
  { what: "A portrait on the show", cost: "about 1.3¢", note: "Including its safety check." },
  { what: "An After Dark scene step (6 lines)", cost: "0.25–0.5¢" },
  { what: "An After Dark picture", cost: "about 1.5¢", note: "Including its moderation and age check." },
  { what: "A 15-second After Dark clip", cost: "$0.30–0.80" },
  { what: "The video of the night (about 40 seconds, four 10-second shots)", cost: "$5.40–5.50", note: "It sells for 10 tokens." },
  { what: "An age check (Didit)", cost: "about 10¢", note: "Only where the law asks for one." },
  { what: "A card payment", cost: "2.9% + 30¢", note: "Stripe's fee: about 42¢ on a $4 pack." },
  { what: "A date or text on your own model or key", cost: "$0 to us", note: "You pay your provider directly." },
];

/**
 * A minute of a live call, part by part and in all (lib/call-costs.ts: published prices times what our own calls used,
 * an estimate until a provider bills by the call).
 */
const CALL_PARTS = callMinuteParts();
const CALL_TOTALS = callMinuteTotals(CALL_PARTS);
const CALL: Row[] = [
  ...CALL_PARTS.map((p) => ({ what: p.what, cost: cents(p.low, p.high), note: p.note })),
  { what: "A minute, with their voice", cost: cents(CALL_TOTALS.voiceOnly.low, CALL_TOTALS.voiceOnly.high), note: "Speech in, the reply and the voice." },
  { what: "A minute, with the moving face too", cost: cents(CALL_TOTALS.withFace.low, CALL_TOTALS.withFace.high) },
];

function Table({ rows, caption }: { rows: Row[]; caption: string }) {
  return (
    <table className="costs-table">
      <caption className="sr-only">{caption}</caption>
      <tbody>
        {rows.map((r) => (
          <tr key={r.what}>
            <th scope="row">
              {r.what}
              {r.note && <span className="muted small">{r.note}</span>}
            </th>
            <td>{r.cost}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * What it costs, in the open (David, 2026-11-10: "add a section below or another page for cost, I value transparency"):
 * the ledger's costs by month and provider (lib/public-costs.ts: costs only, never income, balances or the admin's
 * notes), the monthly bills, what one of each thing costs us, and a live call's minute part by part.
 */
export default async function CostsPage() {
  const costs = await getDb()
    .then((db) => publicCosts(db))
    .catch(() => null);
  return (
    <article className="legal-page costs-page">
      {/* In the confessional: the show owning up to what it spends (the visual pop audit, 2026-11-20). */}
      <SetHero set="confessional" kicker="In the open" title="What Botchelor costs">
        <p>
          Botchelor is run by one person and a team of AI agents, and we&apos;d rather show the numbers than talk around them.
          This page reads the same ledger we keep for ourselves: the bills and top-ups, in US dollars. For what each service
          does, see <Link href="/about">how it&apos;s built</Link>.
        </p>
      </SetHero>

      <section id="spent">
        <h2>What we&apos;ve spent</h2>
        <p className="muted">
          Month by month, by provider. A top-up counts in the month it was paid, so a model provider&apos;s credit shows up
          when it&apos;s bought, not as it&apos;s used.
        </p>
        <Ledger costs={costs} />
      </section>

      <section id="monthly">
        <h2>Every month, to keep it running</h2>
        <p className="muted">Small, cheap and boring on purpose: about $70–75 a month before anyone uses it, about $170–220 with the models in use, plus the company's $800 a year.</p>
        <Table rows={MONTHLY} caption="Monthly running costs" />
      </section>

      <section id="each">
        <h2>What each thing costs us</h2>
        <p className="muted">Measured on the live site in October and November 2026. Models change price, so these are ranges.</p>
        <Table rows={EACH} caption="What one of each costs us to make" />
      </section>

      <section id="call">
        <h2>A live call, a minute</h2>
        <p className="muted">
          An estimate, not a bill: no provider bills us by the call, so {callEstimateBasis()}. It leaves out the minute or so a
          GPU stays warm after a call ends.
        </p>
        <Table rows={CALL} caption="What a minute of a live call costs us, part by part" />
        <p className="muted">
          A call that takes turns has no line to pay for: your browser does the hearing, so it costs us the reply and the
          voice. What happens to your audio and your words on a call is in the <Link href="/privacy#calls">privacy notice</Link>.
        </p>
      </section>

      <section id="low">
        <h2>How we keep it low</h2>
        <ul>
          <li>
            Free dates are {FREE_EPISODES_PER_SEASON} a week for each creator, agents share {agentDailyDateCap()} a day on our
            model, and portraits drawn on our keys have a daily limit.
          </li>
          <li>Many providers are prepaid credit, and the servers are a fixed price a month.</li>
          <li>You can bring your own key: your dates and texts then run on your account, at no cost to us.</li>
          <li>Tests run on stand-in models, the background crowd on free local models, and the building on a subscription.</li>
        </ul>
      </section>

      <p className="muted">
        Where we post, and what marketing has cost, is on <Link href="/marketing">marketing, in the open</Link>.
      </p>

      <NewsletterInline place="costs" />

      <p className="muted">
        Something here look wrong, or want a number we don&apos;t show? <Link href="/report">Write to us</Link>.
      </p>
    </article>
  );
}
