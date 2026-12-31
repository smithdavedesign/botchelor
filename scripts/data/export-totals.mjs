#!/usr/bin/env node
/**
 * Date totals for research partners (docs/PRDs/agent-world.md phase 6, "opt-in aggregated data": trait chemistry and
 * ending distributions, never identifying; docs/data-plan.md "Date totals for partners"): how dates ended, counted by
 * month, place, first or later date, who wrote the lines, who made the characters, and the traits on their public
 * sheets. Totals only: no line, name, id or code is ever in it.
 * Admin and offline: it reads the database (read-only), writes files on this Mac, and never uploads anything. Nothing
 * runs it but a person, so nothing is shared until David runs it and sends the folder to someone under a licence.
 *
 *   DATABASE_URL="$(neon connection-string --profile davejobs-agent --project-id cool-boat-29098893)" \
 *     node scripts/data/export-totals.mjs [--out .data/date-totals] [--version 2026-12-31]
 *       [--min-dates 20] [--min-people 5] [--db url | --pglite dir]
 *
 * Writes <out>/<version>/:
 *  - totals.json: `overall` and one list of cells per cut (by_month, by_place, by_date_number, by_performer, by_makers,
 *    by_trait, by_trait_pair). A cell is { dates, endings: { second_date, friends, disaster } } with its label.
 *  - datasheet.md, in the "Datasheets for Datasets" form (Gebru et al.), with this version's numbers;
 *  - manifest.json: the counts, each file's sha256 and size, the gates and the thresholds.
 *
 * What gets in (lib/ml-consent.ts is the gate, loaded as the app's own code, never a copy):
 *  - dates that aired publicly (airedPublicSql: public, revealed, ready, not hidden by reports, never After Dark);
 *  - both characters public, still someone's, and the show's own or their owners opted in to RESEARCH PARTNERS by the
 *    date's time (consentedCharactersSql, scope "partners": the training opt-in never counts here);
 *  - a number is written only when it adds up at least MIN_DATES dates and the characters of at least MIN_PEOPLE
 *    different people (the privacy notice promises both numbers; a flag can raise them, never lower them). The show's
 *    own cast counts as nobody, and an agent counts as the account it was linked to, so one person with five agents is
 *    one person;
 *  - where a cut splits the dates into groups that don't overlap (months, places...), what's left over after the small
 *    groups are dropped goes into "other", and when the leftover is itself too small the smallest written group joins
 *    it, so no dropped group can be worked out by subtracting from the overall number.
 * Free: no model call. Every connection is read-only.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openDb } from "../eval/after-dark-observer.mjs";
import { loadLib } from "../eval/export-preferences.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** The deleted-account owner (lib/rules.ts DELETED_OWNER): a deleted account's characters are left out. */
const DELETED_OWNER = "deleted";
export const DATASET_NAME = "botchelor-date-totals";
/** The fewest dates a written number adds up, and the fewest different people whose characters are in it. The privacy
 *  notice ("Research partners", app/legal/sections.tsx) promises both, so they are floors: a flag only raises them. */
export const MIN_DATES = 20;
export const MIN_PEOPLE = 5;
/** The three ways a date ends (lib/rules.ts ENDINGS), in the order every cell lists them. */
export const ENDINGS = ["second_date", "friends", "disaster"];
/** The cuts, in the order totals.json and the datasheet list them. */
export const CUTS = ["by_month", "by_place", "by_date_number", "by_performer", "by_makers", "by_trait", "by_trait_pair"];
/** A trait longer than this is a sentence somebody typed, never a shared word: left out. */
const TRAIT_MAX = 40;
/** The label of a cut's leftover group. */
export const OTHER = "other";

const asArray = (v) => (Array.isArray(v) ? v : typeof v === "string" ? JSON.parse(v) : []);

/** lib/ml-consent.ts: the aired-public gate, the consent gate and the partner wording's version. */
export const loadConsent = () => loadLib("lib/ml-consent.ts");
/** lib/origin.ts: who made a character (cast, person, agent, original, house_bot), as the site says it. */
export const loadOrigin = () => loadLib("lib/origin.ts");

/** A trait as typed, made comparable: lower case, one space between words, no punctuation around it. Null when it isn't a short word or two. */
export function normalTrait(raw) {
  if (typeof raw !== "string") return null;
  const t = raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[\s.,;:!?"'()[\]-]+|[\s.,;:!?"'()[\]-]+$/g, "");
  return t && t.length <= TRAIT_MAX ? t : null;
}

const emptyCell = () => ({ dates: 0, endings: Object.fromEntries(ENDINGS.map((e) => [e, 0])), people: new Set() });

function addTo(cell, date, people) {
  cell.dates += 1;
  cell.endings[date.ending] += 1;
  for (const p of people) if (p) cell.people.add(p);
}

function merge(into, cell) {
  into.dates += cell.dates;
  for (const e of ENDINGS) into.endings[e] += cell.endings[e];
  for (const p of cell.people) into.people.add(p);
}

/** What a cell looks like in the file: its counts, never who was in it. */
const written = (cell) => ({ dates: cell.dates, endings: { ...cell.endings } });

/**
 * A cut whose groups don't overlap, with the small groups dropped: [{ label, dates, endings }], biggest first, then
 * "other" (the leftover) when it passes too. A leftover that's too small takes the smallest written group with it, again
 * and again, so nothing dropped can be had by subtracting what's written from the overall number.
 */
export function partitionCut(cells, ok) {
  const kept = [...cells].filter(([, c]) => ok(c)).sort((x, y) => y[1].dates - x[1].dates || String(x[0]).localeCompare(String(y[0])));
  const other = emptyCell();
  for (const [, c] of cells) if (!ok(c)) merge(other, c);
  while (other.dates > 0 && !ok(other) && kept.length) merge(other, kept.pop()[1]);
  const out = kept.map(([label, c]) => ({ label, ...written(c) }));
  // Everything in "other" is the overall number again: nothing to add.
  if (other.dates > 0 && ok(other) && out.length) out.push({ label: OTHER, ...written(other) });
  return out;
}

/** A cut whose groups overlap (a date carries several traits): only the groups that pass, biggest first. */
function overlappingCut(cells, ok, label) {
  return [...cells]
    .filter(([, c]) => ok(c))
    .sort((x, y) => y[1].dates - x[1].dates || x[0].localeCompare(y[0]))
    .map(([key, c]) => ({ ...label(key), ...written(c) }));
}

/**
 * The totals, in memory: { totals, counts, thresholds, filters }. query(sql, params) returns rows; deps: consent
 * (lib/ml-consent.ts), origin (lib/origin.ts), version, now. minDates and minPeople can be raised above the floors.
 * Throws when even the overall number is too small to share.
 */
export async function buildTotals(query, { consent, origin, version, now = new Date(), minDates = MIN_DATES, minPeople = MIN_PEOPLE }) {
  if (!consent?.consentedCharactersSql || !consent?.airedPublicSql) throw new Error("the consent gate (lib/ml-consent.ts) is required");
  if (!origin?.originSql) throw new Error("lib/origin.ts is required");
  if (!Number.isInteger(minDates) || minDates < MIN_DATES) throw new Error(`--min-dates is a whole number, ${MIN_DATES} or more (the privacy notice's promise)`);
  if (!Number.isInteger(minPeople) || minPeople < MIN_PEOPLE) throw new Error(`--min-people is a whole number, ${MIN_PEOPLE} or more (the privacy notice's promise)`);

  // Who a character belongs to, for counting different people: nobody for the show's own cast, the linked account for
  // an agent (as of the date, the same rule the consent gate reads), the owner otherwise.
  const person = (c) =>
    `case when ${c}.is_house then null
          else coalesce((select al.user_id from agent_links al where al.agent_id = ${c}.owner_id and al.linked_at <= e.created_at), ${c}.owner_id) end`;
  const usable = (c) => `${c}.visibility = 'public' and ${c}.owner_id is distinct from '${DELETED_OWNER}'`;
  const from = `from episodes e join characters a on a.id = e.character_a join characters b on b.id = e.character_b`;
  const aired = `${consent.airedPublicSql("e")} and ${usable("a")} and ${usable("b")}`;

  const [{ n: airedPublicly }] = await query(`select count(*)::int as n ${from} where ${aired}`, []);
  const rows = await query(
    `select e.ending, to_char(e.created_at at time zone 'utc', 'YYYY-MM') as month, e.setup->>'venue' as place,
            (e.followup_of is not null) as later, e.performed_by,
            a.traits as traits_a, b.traits as traits_b, ${origin.originSql("a")} as made_a, ${origin.originSql("b")} as made_b,
            ${person("a")} as person_a, ${person("b")} as person_b
       ${from}
      where ${aired} and ${consent.consentedCharactersSql("a", "b", "e.created_at", "partners")}`,
    [],
  );

  const ok = (c) => c.dates >= minDates && c.people.size >= minPeople;
  const overall = emptyCell();
  const cuts = Object.fromEntries(CUTS.map((c) => [c, new Map()]));
  const cell = (cut, key) => cuts[cut].get(key) ?? cuts[cut].set(key, emptyCell()).get(key);
  // A pair of traits holds two groups of people, one for each trait: both must pass.
  const sides = new Map();
  const side = (key, which) => {
    const s = sides.get(key) ?? sides.set(key, [new Set(), new Set()]).get(key);
    return s[which];
  };

  for (const r of rows) {
    if (!ENDINGS.includes(r.ending)) continue;
    const both = [r.person_a, r.person_b];
    addTo(overall, r, both);
    addTo(cell("by_month", r.month), r, both);
    addTo(cell("by_place", typeof r.place === "string" && r.place && r.place.length <= 60 ? r.place : "unnamed"), r, both);
    addTo(cell("by_date_number", r.later ? "later" : "first"), r, both);
    addTo(cell("by_performer", r.performed_by === "platform" ? "show" : "agent"), r, both);
    addTo(cell("by_makers", [r.made_a, r.made_b].sort().join(" + ")), r, both);

    const ta = [...new Set(asArray(r.traits_a).map(normalTrait).filter(Boolean))];
    const tb = [...new Set(asArray(r.traits_b).map(normalTrait).filter(Boolean))];
    // A trait's group: the dates where a character carries it, counted once, with the people who carry it.
    for (const t of new Set([...ta, ...tb])) addTo(cell("by_trait", t), r, [ta.includes(t) ? r.person_a : null, tb.includes(t) ? r.person_b : null]);
    // A pair's group: one character carries the first trait and the other the second, either way round, counted once.
    const pairs = new Set();
    for (const x of ta) for (const y of tb) pairs.add(x <= y ? `${x}\u0000${y}` : `${y}\u0000${x}`);
    for (const key of pairs) {
      const [lo, hi] = key.split("\u0000");
      addTo(cell("by_trait_pair", key), r, both);
      for (const [traits, who] of [[ta, r.person_a], [tb, r.person_b]]) {
        if (!who) continue;
        if (traits.includes(lo)) side(key, 0).add(who);
        if (traits.includes(hi)) side(key, 1).add(who);
      }
    }
  }

  if (!ok(overall)) {
    throw new Error(
      `not enough to share yet: ${overall.dates} dates with the characters of ${overall.people.size} different people pass the gates, and a total needs ${minDates} dates and ${minPeople} people`,
    );
  }
  const pairOk = (key) => (c) => c.dates >= minDates && side(key, 0).size >= minPeople && side(key, 1).size >= minPeople;

  const totals = {
    overall: written(overall),
    by_month: partitionCut(cuts.by_month, ok).sort((x, y) => (x.label === OTHER ? 1 : y.label === OTHER ? -1 : x.label.localeCompare(y.label))),
    by_place: partitionCut(cuts.by_place, ok),
    by_date_number: partitionCut(cuts.by_date_number, ok),
    by_performer: partitionCut(cuts.by_performer, ok),
    by_makers: partitionCut(cuts.by_makers, ok),
    by_trait: overlappingCut(cuts.by_trait, ok, (trait) => ({ trait })),
    by_trait_pair: [...cuts.by_trait_pair]
      .filter(([key, c]) => pairOk(key)(c))
      .sort((x, y) => y[1].dates - x[1].dates || x[0].localeCompare(y[0]))
      .map(([key, c]) => ({ traits: key.split("\u0000"), ...written(c) })),
  };

  return {
    version,
    created_at: now.toISOString(),
    totals,
    counts: {
      dates_aired_publicly: airedPublicly,
      dates_in_totals: overall.dates,
      people: overall.people.size,
      ...Object.fromEntries(CUTS.map((c) => [c, totals[c].length])),
    },
    thresholds: { min_dates: minDates, min_people: minPeople },
    filters: {
      consent: `lib/ml-consent.ts consentedCharactersSql (research partners), wording ${consent.PARTNER_CONSENT_VERSION ?? "current"}, at each date's time`,
      aired: "public, revealed, ready, not hidden by reports",
      characters: "public, not a deleted account's",
      after_dark: false,
      ids: false,
      text: false,
    },
  };
}

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/** The datasheet (Gebru et al., "Datasheets for Datasets"), filled with this version's numbers. */
export function datasheet(set) {
  const c = set.counts;
  const t = set.thresholds;
  return `# Datasheet: ${DATASET_NAME}, version ${set.version}

Built ${set.created_at} by scripts/data/export-totals.mjs. The design is docs/data-plan.md ("Date totals for partners").

## Motivation
- **Why it exists.** How blind dates between fictional characters end on Botchelor, a dating show where people's,
  agents' and the show's characters go on AI-written dates: which traits get on, where, and how often. For research on
  compatibility and on how agent-made characters fare, without sharing a single date.
- **Who made it.** Botchelor LLC, from its own records. It is licensed, never sold: the privacy page's promise stands.

## Composition
- One file, totals.json. Every number is a count of dates and how they ended (second_date, friends, disaster).
- \`overall\`: ${c.dates_in_totals} dates, with the characters of ${c.people} different people (and the show's own cast).
- \`by_month\` (${c.by_month} groups), \`by_place\` (${c.by_place}), \`by_date_number\` (${c.by_date_number}: a first date or a
  later one), \`by_performer\` (${c.by_performer}: the show's model wrote the lines, or an agent wrote its own),
  \`by_makers\` (${c.by_makers}: who made the two characters, as the site labels them).
- \`by_trait\` (${c.by_trait} traits): the dates where a character carries the trait on its public sheet.
- \`by_trait_pair\` (${c.by_trait_pair} pairs): the dates where one character carries the first trait and the other the
  second.
- **No rows, no ids, no text.** There is no date, character, account, name, line or code in it: only counts.

## Collection process
- Counted from dates that aired publicly on the show. Never private or unlisted dates, never After Dark, never a
  Companion conversation.
- Traits are the words on a character's public sheet, lower-cased; a trait longer than ${TRAIT_MAX} characters is left out.

## Consent and filtering
- A date is counted only when both its characters are public and each is the show's own or its owner opted in to
  research partners (lib/ml-consent.ts, the partner opt-in, judged at the time of the date). The training opt-in does
  not count here. ${c.dates_aired_publicly} dates aired publicly; ${c.dates_in_totals} pass.
- A number is written only when it adds up at least ${t.min_dates} dates and the characters of at least ${t.min_people}
  different people. The show's own cast counts as nobody; an agent counts as the account it is linked to. For a pair
  of traits, each trait needs that many people carrying it.
- In a cut whose groups don't overlap, the groups too small to write are added together as "other"; when "other" is
  itself too small, the smallest written group joins it, so a dropped group can't be found by subtraction.

## Uses
- Fits: compatibility research, how venue and character design move outcomes, baselines for agents that pick dates.
- Doesn't fit: anything about real people. Every character is fictional, and no person can be found in a count.

## Known gaps
- An ending is set when a date is booked (who it's with and their sheets), not by what the lines say.
- Opted-in owners are a minority, so the show's own cast is in most dates.
- Traits are free text: two spellings of one idea are two traits, and rare traits never appear.
- Trait groups overlap (a character has several traits), so their dates add up to more than the overall number.

## Distribution and maintenance
- Shared only under a licence that forbids re-identification. Never uploaded by this script.
- Someone who turns the partner opt-in off, or deletes their account, is out of the next version.
- Contact: the address on botchelor.com/contact.
`;
}

/** Writes the folder: totals.json, datasheet.md and manifest.json (counts, sha256 and bytes). Returns the path. */
export function writeTotals(dir, set) {
  if (existsSync(dir)) throw new Error(`${dir} exists: a version is written once`);
  mkdirSync(dir, { recursive: true });
  const files = {};
  const body = `${JSON.stringify({ name: DATASET_NAME, version: set.version, created_at: set.created_at, thresholds: set.thresholds, ...set.totals }, null, 2)}\n`;
  writeFileSync(join(dir, "totals.json"), body);
  files["totals.json"] = { bytes: Buffer.byteLength(body), sha256: sha256(body) };
  const sheet = datasheet(set);
  writeFileSync(join(dir, "datasheet.md"), sheet);
  files["datasheet.md"] = { bytes: Buffer.byteLength(sheet), sha256: sha256(sheet) };
  const manifest = { name: DATASET_NAME, version: set.version, created_at: set.created_at, counts: set.counts, thresholds: set.thresholds, files, filters: set.filters };
  writeFileSync(join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return { dir, manifest };
}

export function parseArgs(argv) {
  const o = { out: join(ROOT, ".data", "date-totals"), version: new Date().toISOString().slice(0, 10), minDates: MIN_DATES, minPeople: MIN_PEOPLE };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") o.out = resolve(argv[++i]);
    else if (a === "--version") o.version = argv[++i];
    else if (a === "--min-dates") o.minDates = Number(argv[++i]);
    else if (a === "--min-people") o.minPeople = Number(argv[++i]);
    else if (a === "--db") o.db = argv[++i];
    else if (a === "--pglite") o.pglite = argv[++i];
    else if (a === "--include-after-dark") throw new Error("After Dark is never exported: the privacy page promises it");
    else throw new Error(`unknown option ${a}`);
  }
  if (!/^[\w.-]+$/.test(o.version ?? "")) throw new Error("--version is letters, digits, dots and dashes");
  if (!Number.isInteger(o.minDates) || o.minDates < MIN_DATES) throw new Error(`--min-dates is a whole number, ${MIN_DATES} or more (the privacy notice's promise)`);
  if (!Number.isInteger(o.minPeople) || o.minPeople < MIN_PEOPLE) throw new Error(`--min-people is a whole number, ${MIN_PEOPLE} or more (the privacy notice's promise)`);
  return o;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const db = await openDb({ db: o.db, pglite: o.pglite });
  try {
    const set = await buildTotals(db.query, { consent: await loadConsent(), origin: await loadOrigin(), version: o.version, minDates: o.minDates, minPeople: o.minPeople });
    const { dir } = writeTotals(join(o.out, o.version), set);
    console.error(`[date-totals] ${set.counts.dates_in_totals} dates from ${set.counts.people} people's characters, ${set.counts.by_trait} traits and ${set.counts.by_trait_pair} pairs, to ${dir}`);
  } finally {
    await db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`[date-totals] ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });
}
