import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import CountUp from "@/app/motion/CountUp";
import { getDb } from "@/lib/db";
import { balancedColumns } from "@/lib/grid-balance";
import { loadFeed, type ChannelStatus, type MarketingChannel, type MarketingFeed, type MarketingPost } from "@/lib/public-marketing";
import { pageMetadata } from "@/lib/seo";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";
import type { T } from "@/lib/i18n/translate";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("Marketing, in the open · Botchelor"),
  description: t("Where Botchelor is posted and where it isn't, the latest posts with their links, and what marketing has cost."),
  path: "/marketing",
});
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** A post's date, short: the year only when it isn't this year. */
const short = (iso: string) => {
  const d = new Date(iso);
  const year = d.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : "numeric";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year, timeZone: "UTC" });
};
const usd = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;

/** How many of the newest posts the page lists. */
const LATEST = 10;

const GROUPS: { status: ChannelStatus; title: string }[] = [
  { status: "active", title: "Posting now" },
  { status: "waiting", title: "Waiting" },
  { status: "off", title: "Done or paused" },
  { status: "skipped", title: "Not posting, and why" },
];

/** Replies in other people's threads, not posts of ours: never listed or counted as posts. */
const isReply = (p: MarketingPost) => p.type === "answer" || p.type === "comment";
const isReddit = (c: Pick<MarketingChannel, "kind" | "name">) => c.kind.startsWith("reddit") || /^r\//i.test(c.name);
/** Reddit's communities as one line per group, with what holds for all of them. */
const REDDIT_LINE: Record<ChannelStatus, string> = {
  active: "each at the pace its own rules allow",
  waiting: "waiting to post",
  off: "done for now",
  skipped: "not a fit for the show, or their rules say no",
};

function Summary({ feed }: { feed: MarketingFeed | null }) {
  const posts = (feed?.posts ?? []).filter((p) => p.status !== "scheduled" && !isReply(p)).length;
  const channels = (feed?.channels ?? []).filter((c) => c.status === "active").length;
  const spent = (feed?.spend ?? []).filter((s) => s.status === "paid").reduce((s, x) => s + x.usd, 0);
  // Each figure counts up once on view (app/motion/CountUp.tsx).
  const count = (n: number, money = false): ReactNode => <CountUp value={n} decimals={money && n % 1 ? 2 : 0} prefix={money ? "$" : ""} />;
  const items: [string, ReactNode][] = [
    ["Posts so far", count(posts)],
    ["Channels we post to", count(channels)],
    ["Spent on marketing", count(spent, true)],
  ];
  // As many columns as numbers, up to four (lib/grid-balance.ts; visual audit 2026-11-20).
  return (
    <dl className="marketing-summary grid-balanced" style={{ "--cols": balancedColumns(items.length, 4) } as CSSProperties}>
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="muted small">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function LatestPosts({ feed, t }: { feed: MarketingFeed | null; t: T }) {
  const channels = new Map((feed?.channels ?? []).map((c) => [c.id, c]));
  const posts = (feed?.posts ?? [])
    .filter((p) => p.status !== "removed" && !isReply(p) && !isReddit(channels.get(p.channel) ?? { kind: "", name: p.channel_name }))
    .slice(0, LATEST);
  if (!posts.length) return <p className="muted">{t("No posts in the log yet.")}</p>;
  return (
    <ol className="marketing-latest">
      {posts.map((p) => (
        <li key={p.id}>
          <span className="muted small">
            <time dateTime={p.at} title={day(p.at)}>
              {short(p.at)}
            </time>{" "}
            · {p.channel_name}
            {p.status === "scheduled" && t(" · Scheduled")}
          </span>
          {p.url ? (
            <a href={p.url} rel="nofollow noopener" target="_blank">
              {p.title || t("(untitled)")}
            </a>
          ) : (
            <span>{p.title || t("(untitled)")}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

function Channels({ feed, t }: { feed: MarketingFeed | null; t: T }) {
  const channels = feed?.channels ?? [];
  if (!channels.length) return null;
  return (
    <>
      {GROUPS.map(({ status, title }) => {
        const here = channels.filter((c) => c.status === status).sort((a, b) => a.name.localeCompare(b.name));
        const reddit = here.filter(isReddit).length;
        const named = here.filter((c) => !isReddit(c));
        if (!here.length) return null;
        return (
          <div key={status} className="marketing-group">
            <h3>{title}</h3>
            <ul className="marketing-channels">
              {named.map((c) => (
                <li key={c.id}>
                  {c.url ? (
                    <a href={c.url} rel="nofollow noopener" target="_blank">
                      {c.name}
                    </a>
                  ) : (
                    <strong>{c.name}</strong>
                  )}
                  {c.cadence && <span className="muted"> · {c.cadence}</span>}
                  {c.note && <span className="muted small">{c.note}</span>}
                </li>
              ))}
              {reddit > 0 && (
                <li>
                  <strong>{t("Reddit")}</strong>
                  <span className="muted">
                    {" "}
                    · {reddit} {reddit === 1 ? t("community") : t("communities")}, {REDDIT_LINE[status]}
                  </span>
                </li>
              )}
            </ul>
          </div>
        );
      })}
    </>
  );
}

/**
 * Marketing in the open (David, 2026-11-15: "full transparency to a visitor or investor"), cut to what helps a reader
 * (2026-11-22 audit): three numbers, the ten newest posts, where we post and where we don't, and the money. The log
 * comes from the marketing loop (lib/public-marketing.ts; docs/marketing.md).
 *
 * What it no longer shows, and why: the visitors, characters and dates our posts led to, which told a newcomer nobody
 * was here (they stay in admin analytics); replies in other people's threads, removed posts and the names of the Reddit
 * communities we post in, which side by side could read as astroturfing to those communities. Reading only the log (one
 * row) also makes the page quick: the visit counts were most of its time.
 */
export default async function MarketingPage() {
  const t = await getT();
  const feed = await getDb()
    .then((db) => loadFeed(db))
    .catch(() => undefined);
  const spend = feed?.spend ?? [];
  const spent = spend.filter((s) => s.status === "paid").reduce((s, x) => s + x.usd, 0);
  const planned = spend.filter((s) => s.status === "planned").reduce((s, x) => s + x.usd, 0);
  return (
    <article className="legal-page costs-page marketing-page">
      <h1>{t("Marketing, in the open")}</h1>
      <p>
        {fillNodes(t("Botchelor is built and run by one person with a team of AI agents, and that includes the marketing. Here is where we post and where we don't, the latest posts, and what marketing has cost. The money for the whole show is on {link}."), { link: <Link href="/costs">{t("what it costs")}</Link> })}
      </p>

      {feed === undefined ? (
        <p className="muted">{t("The log couldn't be loaded just now. Try again in a minute.")}</p>
      ) : (
        <>
          <Summary feed={feed} />
          {feed ? (
            <p className="muted small">{fillNodes(t("Log last updated {day}."), { day: day(feed.updated_at) })}</p>
          ) : (
            // Zeros with no word on why read as abandoned (design review 2026-11-16, D-13).
            <p className="muted small">{t("The marketing log hasn't reached the site yet, so posts and channels read zero until it does.")}</p>
          )}

          <section id="posts">
            <h2>{t("Latest posts")}</h2>
            <p className="muted">{t("The newest on our own accounts and listings, with their links.")}</p>
            <LatestPosts t={t} feed={feed} />
          </section>

          <section id="channels">
            <h2>{t("Where we post")}</h2>
            <p className="muted">
              {t("Each community's own rules on self-promotion come first: we say we built it and that it's AI, never ask for votes, and keep anything adult out of general spaces.")}
            </p>
            <Channels t={t} feed={feed} />
          </section>

          <section id="money">
            <h2>{t("Money on marketing")}</h2>
            {spend.length ? (
              <table className="costs-table">
                <caption className="sr-only">{t("Marketing spend, paid and planned")}</caption>
                <tbody>
                  {spend.map((s) => (
                    <tr key={s.what}>
                      <th scope="row">
                        {s.what}
                        {s.note && <span className="muted small">{s.note}</span>}
                      </th>
                      <td>
                        {usd(s.usd)} {s.status === "planned" ? <span className="muted small">{t("coming soon, not paid yet")}</span> : <span className="muted small">{t("paid")}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted">{t("Nothing spent: every post so far is free.")}</p>
            )}
            <p className="muted">
              {fillNodes((planned ? t("{usd} spent so far, {usd} planned. No ads, no paid placements, no bought followers.") : t("{usd} spent so far. No ads, no paid placements, no bought followers.")), { usd: usd(spent) })}
            </p>
          </section>
        </>
      )}

      <p className="muted">
        {fillNodes(t("Something here look wrong, or want a number we don't show? {link}."), { link: <Link href="/report">{t("Write to us")}</Link> })}
      </p>
    </article>
  );
}
