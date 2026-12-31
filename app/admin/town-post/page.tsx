import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";
import { townPost, townWeek, TOWN_POST_DAYS } from "@/lib/weekly-town-post";
import { signedInAdmin } from "../signed-in-admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "This week in Heartsease · Admin · Botchelor", robots: { index: false, follow: false } };

/**
 * Admin: the week's Pier Pressure as one post to paste somewhere (lib/weekly-town-post.ts). It only shows text: nothing
 * is posted, sent or scheduled from here.
 */
export default async function AdminTownPostPage() {
  if (!(await signedInAdmin())) {
    return (
      <article className="admin-wide">
        <h1>This week in Heartsease</h1>
        <p className="muted">Sign in to an admin account to see this.</p>
      </article>
    );
  }
  const issues = await getDb()
    .then((db) => townWeek(db))
    .catch(soft("admin: town post", []));
  const post = townPost(issues, siteUrl());
  return (
    <article className="admin-wide">
      <p>
        <Link href="/admin">← Admin</Link> · <Link href="/pier-pressure">Pier Pressure</Link>
      </p>
      <h1>This week in Heartsease</h1>
      <p className="muted">
        The last {TOWN_POST_DAYS} days of Pier Pressure as one post, in Markdown, for Reddit or anywhere else. Nothing is posted from here: copy it, read it, and post it yourself.
      </p>
      {post ? (
        <>
          <h2>Title</h2>
          <textarea readOnly rows={2} cols={80} aria-label="The post's title" data-town-post="title" value={post.title} />
          <h2>Post</h2>
          <textarea readOnly rows={post.days + 6} cols={80} aria-label="The post's text" data-town-post="body" value={post.body} />
          <p className="muted small">
            {post.days} {post.days === 1 ? "day" : "days"} with an issue, {post.from} to {post.to}. Each line is that day&apos;s lead headline as the paper printed it, so it never says how a date ended.
          </p>
        </>
      ) : (
        <p className="muted">No issue was printed in the last {TOWN_POST_DAYS} days, so there is nothing to post.</p>
      )}
    </article>
  );
}
