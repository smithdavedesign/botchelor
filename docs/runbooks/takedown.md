# Runbook: a takedown request

_2026-11-28. A copyright (DMCA) notice, a request to remove an intimate image (the TAKE IT DOWN Act), or a complaint
that something shows or is about a real person. An account that keeps breaking the rules is [abuse.md](abuse.md).
Nothing here is legal advice: where a step depends on the law, it says "check with counsel"._

## Where requests arrive

- **The /report form** (`app/report/page.tsx`, `POST /api/content-reports`, `lib/content-reports.ts`): anyone, signed
  in or not. Categories (`lib/content-reports-shared.ts`): `minor`, `real_person`, `non_consent`, `intimate_image`,
  `copyright`, `other`. Each report emails the admins and `CONTACT_EMAIL`, and posts to `REPORT_ALERT_WEBHOOK` when
  it's set (only the reason, the id and the link); if nothing reached anyone, it writes a `server_errors` row that
  `GET /api/health` counts.
- **Email** to the contact address (`CONTACT_EMAIL`, `lib/legal-entity.ts`); the terms name it for DMCA notices
  (`app/legal/sections.tsx`, "Copyright (DMCA)"). Put an emailed request into /report yourself, so it has a row, a
  deadline and a decision on record.
- **The report button** on a date (`POST /api/reports`), which also hides the date after three reports that count
  (`REPORT_HIDE_THRESHOLD`, `lib/rules.ts`).

All of them land on **/admin/reports** (`app/admin/reports/page.tsx`): open ones first, the urgent kinds on top, each
with its deadline.

## The clock

What the site promises (`REPORT_RESPONSE`, `lib/legal-entity.ts`; shown on /report and in the terms):

| Kind | Promise | Deadline the admin list shows (`dueAt`) |
|---|---|---|
| `minor`, `real_person`, `intimate_image` | 48 hours | 48 hours from the report |
| everything else, copyright included | 7 business days | Saturdays and Sundays skipped, UTC |

The TAKE IT DOWN Act's removal duty for non-consensual intimate images is 48 hours from a valid request, and covers
known identical copies too: what counts as valid, and what "identical copies" asks of us, check with counsel. Start
the 48 hours from when the request arrived (the report's `created_at`, or the email's time), not from when someone read
it. An urgent email subject starts `[48 hours]`.

## 1. Read it and decide (David)

- **Copyright:** does the notice have what the terms ask for (`app/legal/sections.tsx`: contact details, the work, a
  link, a good-faith statement, a statement under penalty of perjury, a signature)? An incomplete one: ask for what's
  missing. Whether to act on one anyway: check with counsel.
- **Intimate image:** act first, then ask questions. Take it down within the 48 hours, even while you check.
- **A real person** (by name or likeness): the rules already forbid it (`app/legal/sections.tsx`, "No real people"),
  so a credible complaint is a takedown.
- **A minor:** take it down at once and ban the account ([abuse.md](abuse.md)). US providers have a duty to report
  child sexual abuse material to NCMEC's CyberTipline; what to report, what to keep and for how long: check with
  counsel before deleting anything.
- **Someone said they're under 18** in a companion chat, on a date they stepped into, in After Dark or on /import's
  short form (/admin/reports → "Said they're under 18", which says where; `lib/minor-flags.ts`): all four are already
  closed to them, and so are Your Season and making a character, an admin's own account included if that's who typed it.
  **Clear the flag** opens everything again as it was. Before **Confirm and
  delete**, look at the flag's "Still renews" line: a Companion Plan
  (Stripe, its `sub_…` id) or an After Dark subscription (CCBill, Segpay or Verotel) keeps charging an account that no
  longer exists. Cancel it with the processor and refund what the minor paid (David), then confirm; the panel asks
  whether that's done, and `POST /api/admin/minor-flags` answers 409 `plan_renews` until it's told
  (`plans_cancelled: true`). The queue lists the newest flags first, with how many wait in all, and the house's
  email alert goes once an hour at most (the rest reach the webhook). Past three a day from one address nobody is told:
  those ids are closed the same and wait folded under the queue, with the same two buttons. Most are a script, but a
  person misread on a school's or an office's network is in there too, and only Clear opens it again for them.

## 2. Take it down

Find what the request points at, then use the tool for that kind. None of these deletes the database row unless it
says so; a hidden thing can be put back.

| What | How | Effect |
|---|---|---|
| A date | /admin/reports → the report → **Hide** (`decideContentReport`, decision `hidden`); or /admin/reports → Reports → `removed` for a date with report-button reports (`lib/moderation.ts`) | `episodes.visibility = 'private'`: only its creator sees it. Its films (`lib/date-film.ts` `filmFile`), the home clip and the week's recap (`lib/week-recap.ts`) are served only while every date in them is public, so they go with it. |
| A character | `POST /api/admin/characters` `{"remove": ["<id>"]}` (`lib/account.ts` `adminRemoveCharacters`) | Deleted, or a private name on the dates it aired in; off dates, the showcase and the Constellation. Deleted outright, its pictures' rows go with it and their files are queued for deletion (below). |
| One picture of a character | `POST /api/admin/assets` `{"id": "<asset id>", "status": "rejected"}` (`lib/assets.ts` `reviewAsset`) | Off every page at once. |
| A showcase post (PG or After Dark) | /admin/showcase → Remove (`lib/showcase-moderation.ts` `decidePost`) | `status = 'removed'`, its reports resolved, signed-out pages' copies cleared. |
| An After Dark Short | its page or the pair's Shorts panel → **Take it down** (`lib/adult/shorts.ts` `setShortPublished`) | Unpublished: viewers no longer see it or its teaser. Only the admin who made it can (`owner_id`). |
| A clip posted on YouTube, TikTok, Instagram, X, Bluesky or Reddit | that platform, by hand (the marketing loop posted it from the Mac) | The site's tools don't reach them. |

Gap: no admin tool deletes another person's After Dark picture or video (`adult_images`). They're private to their
owner (served only by short-lived links, `lib/object-store.ts`), so the public face of one is a showcase post or a
share: remove those. To delete the file itself, delete its `adult_images` row by hand (the trigger queues the file), and
check with counsel first if the request is about a minor or an intimate image, since that may be evidence.

Gap: no admin tool takes down a date that has no report (`reviewReports` acts only on reported dates). File a report
on it from /report first, then **Hide** it.

## 3. The files and the caches

Taking a row away is instant on the pages; the bytes and cached copies take longer:

- **The stores (Bunny, the bucket).** A deleted row's file goes into `media_deletions` (a trigger in `lib/db.ts`), and
  the daily job deletes it 7 days later (`MEDIA_DELETE_DELAY_MS`, `lib/media-deletions.ts`; the delay is there to undo
  a mistake). For a takedown that can't wait, make it due now:
  `update media_deletions set due_at = now() where key = '<object key>' and done_at is null`, and the next daily run
  (16:20 UTC) deletes it. Or delete the file in Bunny's storage zone (`botchelor-ad`) by hand.
  Rows that are only hidden (a private date, a removed post) keep their files.
- **Links already handed out.** Bunny links last at most 2 hours (`BUNNY_LINK_LIFE_S`), the bucket's 12
  (`LINK_LIFE_S`), so a copied link dies by itself. To end them sooner: Bunny → pull zone `botchelor-ad-media` →
  Purge cache for the file's URL.
- **Cloudflare.** A character's approved picture is served from `/api/assets/<id>` with a one-year public cache
  (`PUBLIC_CACHE`, `lib/asset-gate.ts`), and its small copies from six more addresses (`sized`, `lib/portraits.ts`):
  `/api/assets/<id>.webp?w=64&cut=head`, the same with `w=128`, `256`, `384` and `640`, and
  `/api/assets/<id>.webp?w=768&cut=none`. After rejecting one, purge all seven: Cloudflare → botchelor.com → Caching →
  Configuration → Custom Purge. A picture approved before 2026-12-29 also has copies at `/api/assets/<id>.webp?w=<n>`
  with other numbers, kept a year: use Purge Everything for one of those.
- **Signed-out pages' shared copies** last at most 30 seconds (`lib/shared-cache.ts`).

Gap: nothing purges Cloudflare's or Bunny's cache on a takedown; it's by hand.

## 4. Answer and keep the record

1. Decide the report on /admin/reports with a note: what was removed, how, and when (UTC). `content_reports` keeps
   the row as the record (`status`, `decided_at`, `decided_by`, `note`); the privacy policy says reports are kept,
   with the reporter's email and link removed if they delete their account.
2. Keep the request itself (the email, or the report's words) and your reply. Don't keep a copy of an intimate image
   or anything involving a minor beyond what the law requires: check with counsel.
3. Reply to the sender, if they gave an address, within the promise: what you did.
4. Tell the owner of what was removed, when it was theirs and it was copyright: they may send a counter-notice.

## Copyright: counter-notices and repeat infringers

- **A counter-notice** goes to the same address with the same details and consent to the courts (the terms say so).
  Pass it to the sender of the notice; the usual DMCA procedure is to put the content back after 10 to 14 business days
  unless they say they've gone to court. The exact steps and timing: check with counsel.
- **Repeat infringers:** the terms say "We close the accounts of repeat infringers." Ban the account
  ([abuse.md](abuse.md)) and say why in the ban's reason.

Gap: nothing counts copyright strikes per account. `content_reports` records the target, not the owner, so finding an
account's earlier ones means matching its characters' and dates' ids by hand. Keep a line per strike in the ban reason
or the report notes until there's a field.

Gap: the copyright agent named on the terms (`DMCA_AGENT`, `lib/legal-entity.ts`) isn't registered with the US
Copyright Office yet; whether the safe harbour needs that before a notice arrives: check with counsel.

## Who does what

An agent finds what a request points at, drafts the takedown and the reply, and does the database steps once David
says so. David reads every request, decides it, and sends the replies. Anything involving a minor or the law: David,
with counsel.
