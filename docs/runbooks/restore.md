# Runbook: restoring the database

_2026-11-22. For data that was deleted or damaged, or a database that's gone. Code problems are
[rollback.md](rollback.md); the first steps of any outage are [incident.md](incident.md)._

The database is Neon project `cool-boat-29098893` (Postgres 18, `aws-us-west-2`), branch `main`
(`br-rapid-rice-ard1rwy8`), which both apps use. Three ways back, newest first:

| Way back | Covers | Set |
|---|---|---|
| **Point in time** on `main` | any moment of the last **7 days** | `history_retention_seconds` 604800 (it was 6 hours until 2026-11-22) |
| **Snapshots** of `main` | daily at 11:00 UTC, kept **14 days**; weekly at 11:00 UTC, kept **35 days** | Neon's snapshot schedule on `main`; the first is 2026-11-22 11:00 UTC |
| **The nightly dump** on David's Mac | each night's copy for 7 nights, then one a week for a month | ai-stack `bin/db-backup botchelor` at 03:40 Mac time (launchd), `~/backups/botchelor/botchelor-YYYY-MM-DD.dump`, about 1.7 GB (2026-11-30), growing about 50 MB a day |

The dump runs late when the Mac sleeps, and it is the only copy that doesn't live at Neon. Bunny's media (After Dark)
has no versions: a deleted file there is gone.

**Restoring `main` replaces it.** Everything written after the moment you pick leaves `main` (it's kept in the preserved
branch, below), so that is David's call. Looking at the past on a side branch changes nothing and is the first step.

The commands use the Neon CLI (`neon`) with `--project-id cool-boat-29098893 --profile davejobs-agent` on each: the
CLI's default profile is a different account and answers "project not found". Check the CLI sees the project first:
`neon projects get cool-boat-29098893 --profile davejobs-agent`. A side branch's compute bills by the hour it runs ($0.106 a CU-hour on
Launch): delete it when you're done.

## 1. Pick the moment

The last good moment, in UTC: when the bad deploy went live (DigitalOcean → Activity, or /admin → Servers), when the
bad job part ran (`ops_log`, `job_runs`), or the time in the report. Take a minute or two before it.

## 2. Look at it on a side branch first

```sh
P="--project-id cool-boat-29098893 --profile davejobs-agent"
neon projects get cool-boat-29098893 --profile davejobs-agent             # the CLI sees the project
neon branches create $P --name restore-check --parent 2026-11-22T10:00:00Z   # a timestamp: main as it was then
# Older than 7 days: a snapshot instead
neon snapshots list $P
neon snapshots restore <snapshot id> $P --name restore-check                  # a new branch, main untouched
```

Connect with `psql "$(neon connection-string restore-check $P)"` and check the rows you care about against `main`.
For a few rows, the side branch is often the whole fix: copy them back with an `insert ... select` through a script, or
`pg_dump --data-only --table=<table>` from the branch, and leave `main` alone.

## 3. Restore `main` (David's call)

```sh
# From main's own history (last 7 days); the old main is kept as main-before-restore
neon branches restore main ^self@2026-11-22T10:00:00Z $P --preserve-under-name main-before-restore
# From a snapshot: restore onto main without finalizing, check it, then swap it in
neon snapshots restore <snapshot id> $P --target-branch main
neon snapshots finalize <the branch it printed> $P
```

`main` keeps its id, computes and connection string, so neither app's `DATABASE_URL` changes; their connections drop
and reconnect. Then check `https://botchelor.com/api/health?db=1` and `https://ad.botchelor.com/api/health?db=1`
(`{"ok":true,"db":"ok"}`) and the rows themselves. Keep `main-before-restore` until you're sure, then delete it and
`restore-check` (`neon branches delete <name> $P`).

## 4. If Neon itself is gone: the nightly dump

Restore into an empty Postgres 18 database (a new Neon project, or a branch with nothing in it), with the Postgres 18
tools (`/opt/homebrew/opt/libpq/bin`; the dump is from `pg_dump` 18). Not in one `pg_restore`: Neon sets a column
option of its own (`pg_attver`) on 79 tables, the dump keeps it, and a Postgres that doesn't know it refuses the whole
table (`characters` and `episodes` among them). So the schema goes in as SQL without those lines, then the data, then
the indexes and constraints. The option is a setting, not data; drop it for a Neon target too.

```sh
B=/opt/homebrew/opt/libpq/bin; DUMP=~/backups/botchelor/botchelor-2026-11-22.dump
$B/pg_restore --no-owner --no-privileges --section=pre-data -f - "$DUMP" | sed '/SET (pg_attver=[0-9]*);$/d' | $B/psql -q "$TARGET_URL"
$B/pg_restore --no-owner --no-privileges --section=data -d "$TARGET_URL" "$DUMP"
$B/pg_restore --no-owner --no-privileges --section=post-data -d "$TARGET_URL" "$DUMP"
```

Put the target's address in a variable from the keychain or the Neon console, never on a command line you keep. Then:
store it with `~/ai-stack/bin/secrets add botchelor DATABASE_URL`, set `DATABASE_URL` on both apps (and the show's
`DATABASE_URL_UNPOOLED`) in DigitalOcean (Encrypt), and let them redeploy. The first start applies the schema
(`ensureSchemaCurrent`, `lib/db.ts`) and logs `[db] schema apply ok`. Anything written after 03:40 Mac time that night is
lost.

### Off-Mac copy (when the Mac is gone too)

Since 2026-11-29 the backup job also sends a copy off this Mac (ai-stack `bin/db-backup-offsite`), into the private R2
bucket `botchelor-db-backups` in Cloudflare. Under launchd it failed every night until 2026-11-30 (it ran in `/`, where
wrangler can't make its cache folder); the script now works in its own temp folder, so the first good heartbeat and
weekly copy are from 2026-11-30 on:

- `heartbeat/botchelor.json`, every good night: the date and size of that night's dump.
- `weekly/botchelor/<date>/`, on Sundays: the dump in 256 MB parts (`part-aa`, `part-ab`, …) and a `manifest.json` that
  lists every part with its sha256, plus the whole file's. R2 deletes weekly copies after 15 days (lifecycle rule
  `weekly-15d`, since 2026-11-30), so about three are there. A folder without `manifest.json` is an upload that didn't
  finish: use an older one.
- **Encrypted from 2026-12-06:** weekly copies from that Sunday on are encrypted with [age](https://age-encryption.org)
  before they're split, and their manifest says `"encryption": "age"`. Then the manifest's `sha256` is of the encrypted
  file the parts join into, and `plain_sha256` is of the dump itself. Older copies have no `encryption` field (or
  `"none"`) and are the plain dump. The private key is in the keychain as `vault/botchelor/BACKUP_AGE_KEY`, and in
  David's Google Drive as `botchelor-backup-age-key.txt` (for when the Mac is gone too). A leaked bucket alone gives
  nothing.

The Worker `backup-watch` (ai-stack `workers/backup-watch`) checks this daily at 14:00 UTC. It posts in #team-agents when
the heartbeat is over 30 hours old, the newest finished weekly copy is over 8½ days old, or R2 holds more than 8 GB (the
free tier is 10). It runs at Cloudflare, so it still alerts when the Mac is off.

To get a copy back, on any machine signed in to Cloudflare (`npx wrangler@4 login`):

```sh
D=2026-11-29; mkdir -p restore-$D && cd restore-$D
npx wrangler@4 r2 object get botchelor-db-backups/weekly/botchelor/$D/manifest.json --remote --file manifest.json
for p in $(python3 -c "import json;print(' '.join(x['name'] for x in json.load(open('manifest.json'))['parts']))"); do
  npx wrangler@4 r2 object get botchelor-db-backups/weekly/botchelor/$D/$p --remote --file $p
done
cat part-* > joined
shasum -a 256 joined   # must equal manifest.json's "sha256"
```

If the manifest says `"encryption": "age"`, decrypt it (`brew install age`, or the age release for that machine). The
key goes in a file only you can read, for the length of the restore, and is shredded after:

```sh
umask 077; K=$(mktemp)
security find-generic-password -s vault/botchelor/BACKUP_AGE_KEY -w > "$K"   # or paste botchelor-backup-age-key.txt from Drive into "$K"
age -d -i "$K" < joined > botchelor.dump
shred -u "$K" 2>/dev/null || rm -P "$K"   # rm -P on macOS, which has no shred
shasum -a 256 botchelor.dump   # must equal manifest.json's "plain_sha256"
```

Without encryption, the joined file is the dump: `mv joined botchelor.dump`. Then restore `botchelor.dump` as above.

## Rehearsed

- **2026-11-22, the dump, locally:** that morning's dump (1.2 GB) into a throwaway Postgres on the Mac with the three
  commands above: all 283 tables and 523 indexes, 1.8 GB, in 51 seconds. The only error was a setting that Postgres 16
  (the Mac's) doesn't know and 18 does (`transaction_timeout`). A single `pg_restore` of the same dump left out the 79
  tables with `pg_attver`, which is why section 4 takes three steps.
- **2026-11-22, a point-in-time side branch:** `main` as it stood 2 hours earlier came back on a side branch with all
  282 tables, and the branch expired by itself.
- **2026-11-30, the off-Mac copy:** the 11-29 copy came down from R2 with the commands in this runbook as written, in
  78 seconds. The joined file (1.6 GB) matched the manifest's sha256, and `pg_restore --list` read all 1,598 entries
  (670 tables). It wasn't loaded into a database that day (the Mac was short on memory), so the load step is still
  the 11-22 rehearsal above.
- **Not yet:** a snapshot restored to a side branch (a few cents of compute, nothing touched on `main`): do one the next
  time someone is at Neon's console, and note it here.
