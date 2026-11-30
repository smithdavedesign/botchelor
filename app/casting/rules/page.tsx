import type { Metadata } from "next";
import Link from "next/link";
import { CASTING_PRIZES, CASTING_TAGS, POST_PLACES, PRIZE_CLAIM_DAYS } from "@/lib/casting-prize";
import { GOVERNING_STATE, OPERATOR_FULL } from "@/lib/legal-entity";
import { previousSeasonStart, seasonLabel } from "@/lib/season-window";
import { pageMetadata } from "@/lib/seo";
import { Contact, Mail, PolicyLinks } from "../../legal/sections";

export const metadata: Metadata = pageMetadata({
  title: "Casting prize rules · Botchelor",
  description: "The rules of Botchelor's casting prize: who can enter, how an audition tape gets in the running, how the winner is chosen and how the prize is paid.",
  path: "/casting/rules",
});
// Rendered per request, so a CONTACT_EMAIL added after the build shows without a redeploy.
export const dynamic = "force-dynamic";

const when = (d: Date) => `${d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}, 00:00 UTC`;

/**
 * The casting prize's rules (lib/casting-prize.ts): a small cash prize for the most-voted audition tape of a season,
 * written out in full because a contest that asks people to post has to say who runs it, that it's free, how the winner
 * is chosen and how the prize reaches them. Each season with a prize is listed with its own dates; the rest is the same
 * for all of them.
 */
export default function CastingRulesPage() {
  // The newest first: the one being voted on now leads.
  const seasons = Object.entries(CASTING_PRIZES)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([id, prize]) => {
      const closes = new Date(`${id}T00:00:00Z`);
      return { id, usd: prize.usd, label: seasonLabel(id), opens: previousSeasonStart(closes), closes };
    });
  return (
    <article className="legal-page">
      <h1>Casting prize: the rules</h1>
      <p className="muted">Last updated 30 November 2026.</p>
      <p>
        Each month, people audition characters they made for the next cast of Botchelor on the <Link href="/casting">casting page</Link>, and
        viewers vote. Some months carry a small cash prize for the audition tape with the most votes. These are its rules. It is run by{" "}
        {OPERATOR_FULL} (&ldquo;we&rdquo;).
      </p>

      <h2 id="prizes">The prizes</h2>
      <ul>
        {seasons.map((s) => (
          <li key={s.id}>
            <strong>{s.label}:</strong> one prize of ${s.usd} (US dollars). Entries and votes count from {when(s.opens)} until {when(s.closes)}.
          </li>
        ))}
      </ul>

      <h2 id="free">It&apos;s free</h2>
      <p>
        Entering costs nothing, and so does voting. No purchase is needed, and a purchase doesn&apos;t help: your first audition tape is free,
        tokens buy extra takes and never votes, and nothing on Botchelor changes a vote count for money.
      </p>

      <h2 id="who">Who can enter</h2>
      <ul>
        <li>Adults, 18 or over, with a Botchelor account. Botchelor is for adults only.</li>
        <li>One audition a person each month, of a character you made yourself on the site.</li>
        <li>Not the people who work on Botchelor, or the people they live with.</li>
        <li>
          Only where the law allows it. If a contest like this isn&apos;t allowed where you live, you can still audition and be cast, but you
          can&apos;t win the prize.
        </li>
      </ul>

      <h2 id="enter">How to enter</h2>
      <ol>
        <li>Make a character: an original, fictional adult, within the <Link href="/content-policy">content policy</Link>.</li>
        <li>On the character&apos;s page, film its audition tape, and audition it for the month.</li>
        <li>
          Post the tape yourself, publicly, on {POST_PLACES}. Put <strong>{CASTING_TAGS}</strong> in the caption: the second tag is how a post
          says it was made to enter a contest. The tape is AI-generated, so turn on the platform&apos;s AI label where it has one.
        </li>
        <li>Paste the link to your post on the character&apos;s page, under its audition. Leave the post up until the month starts.</li>
      </ol>

      <h2 id="running">In the running</h2>
      <p>An audition can win when all of these are true at the moment voting closes:</p>
      <ul>
        <li>the producers have shortlisted it (they shortlist auditions that fit the show and its content policy, and can turn any down);</li>
        <li>it has an audition tape and the link to a public post of that tape;</li>
        <li>the character is still public and still yours.</li>
      </ul>

      <h2 id="votes">Votes</h2>
      <p>
        Anyone can vote on the casting page: one vote a viewer a month, which they can move. You can&apos;t vote for your own character. For
        the prize, only votes from people signed in to a Botchelor account count, and only one vote an internet connection a month: when
        several accounts vote from the same connection, the first of them counts. Guests&apos; votes still help decide who&apos;s cast, but
        not who wins the prize, so the vote counts on the casting page can differ from the prize&apos;s. Votes we believe were bought, scripted,
        or cast by one person through many browsers or accounts don&apos;t count, and an entry that gets votes that way is out.
      </p>

      <h2 id="winner">The winner</h2>
      <p>
        The audition in the running with the most votes that count for the prize when voting closes wins. If two are level, the one that
        auditioned first wins. This is decided by the votes, not by a draw. Before anyone is told, we check the votes for the ones that
        don&apos;t count; if the leader&apos;s lead rests on them, the next audition in the running wins. If no audition is in the running, no
        prize is given that month.
      </p>

      <h2 id="paid">How the prize is paid</h2>
      <ul>
        <li>The winner gets a notification on Botchelor once we&apos;ve checked the votes, usually within a few days of voting closing.</li>
        <li>
          To claim the prize, write to <Mail /> from your account&apos;s email address within {PRIZE_CLAIM_DAYS} days. A prize not claimed by
          then isn&apos;t given.
        </li>
        <li>We pay electronically, for example by PayPal or an electronic gift card of the same value, within 14 days of your claim.</li>
        <li>Any tax on the prize is the winner&apos;s to pay.</li>
      </ul>

      <h2 id="yours">Your character and its tape</h2>
      <p>
        By entering you confirm the character is your own and isn&apos;t a real person or someone else&apos;s character. You can post the tape
        wherever you like. We can show the audition and its tape on Botchelor and in the show&apos;s own posts, as the{" "}
        <Link href="/terms">terms</Link>&apos; licence already allows.
      </p>

      <h2 id="platforms">The places you post</h2>
      <p>
        This contest is not sponsored, endorsed or administered by, or associated with, TikTok, Instagram, YouTube, X, Reddit, Threads, Bluesky,
        Facebook, Tumblr, Twitch, Pinterest, Discord or any other place a tape is posted. Their own rules apply to what you post there.
      </p>

      <h2 id="rest">The rest</h2>
      <ul>
        <li>We use your account&apos;s email only to reach the winner. The <Link href="/privacy">privacy notice</Link> covers everything else.</li>
        <li>If the contest can&apos;t run as planned (a fault, or cheating we can&apos;t undo), we can pause, change or end it, and we&apos;ll say so here.</li>
        <li>
          The <Link href="/terms">terms</Link> apply, and the law of {GOVERNING_STATE} governs these rules. Void where prohibited.
        </li>
      </ul>

      <Contact />
      <PolicyLinks />
    </article>
  );
}
