#!/usr/bin/env node
// The daily episode (2026-11-19, David's /goal on the growth review: "1-6 … maybe the video isn't catching enough?").
// The loop's daily short used to be the theater recorded at phone size (post-kit.mjs --recording): a block of text for
// 2.6 s faded in from black, then a screen recording with small type and the player's buttons. Seven of those on
// YouTube Shorts drew 72 views in all. This makes the same day's date into a short episode of one running show instead,
// cut the way the hand-edited episode cuts are (episode-cut.mjs renders it), automatically:
//
//   1. the cold open: the date's best line, voiced, on the first frame (no title card, no fade from black);
//   2. "Day N": the story the date belongs to, in the host's voice (the producer's logline, GET /api/story), so a
//      stranger knows who wants what and a follower knows where we are;
//   3. the lines that lead up to the best line and the answer to it, each shortened to whole sentences and shown part
//      by part as it's spoken;
//   4. how it ended: the date's report card at 9:16, full screen, with its grade in the host's voice (2026-11-20), or
//      the plain ending card when the date has no report card;
//   5. tonight: the day's beat ("Tonight, you pick who gets the date with Sable") and where to vote, or watch.
//
// About 25 to 35 seconds. Only the public aired record (what the episode page shows); every quoted word is the date's
// own (whole sentences, gaps marked); the show's words (title, tonight) are the host's, never a character's.
// Out: CLIPS_DIR/posts/<day>-<a>-<b>/ with post.mp4, cover.png (the "Day N" card), caption.txt, edl.json, checklist.md:
// the folder post-kit.mjs always wrote, so the marketing loop (idea-factory buildVideoKit) takes it as it is.
//
// Since 2026-11-23 that cut is `--format full` (or EPISODE_FORMAT=full), and the day's episode is the cliffhanger by
// default (cliffhanger.mjs): 12 to 20 s, both faces big and moving, the best line and its reply, then "How did it end?",
// with the answer in the next day's caption. A date the cliffhanger can't be cut from gets the full cut instead.
//   node scripts/clips/daily-episode.mjs <episode_id> [--out <dir>] [--day-number N] [--format cliffhanger|full]
//   (CROWD_BASE, SAY=1 as elsewhere)
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { LEAD_IN, LEAD_OUT, VOICE_SPEED, endingLabel, fetchEpisodes, firstName, renderCut, sentences } from "./episode-cut.mjs";
import { creditLines } from "./post-kit.mjs";
import { fetchShow, textCardUrl, textLine, textSay, textTarget, voteLine } from "./text-link.mjs";

/** The report card stays up at least this long, so its letters can be read. */
export const SILENT_SECONDS_REPORT = 3.6;
/** The longest the episode should run, seconds (estimated before the voices exist; lines are dropped to fit). */
export const TARGET_SECONDS = 34;
/** Lines of the date shown after the title: up to three before the best line and the one that answers it. */
export const BEFORE = 3;
/** A shortened line stays under this many characters where its sentences allow. */
export const LINE_CHARS = 150;
/** Kokoro's pace at VOICE_SPEED, in words a second, for the estimate (measured on the November cuts: ~2.9). */
export const WORDS_PER_SECOND = 2.9;
/** The marker the checklist carries, so the next episode can count the ones before it. */
export const SERIES_MARK = "Daily episode: Day ";

const words = (s) => String(s ?? "").split(/\s+/).filter(Boolean).length;

/** Spoken length of `text` with its breath, seconds (pure, an estimate). */
export function estimateSeconds(text) {
  return words(text) / (WORDS_PER_SECOND * (VOICE_SPEED / 1.1)) + LEAD_IN + LEAD_OUT;
}

/**
 * A model's logline as plain words (pure). The producer's model sometimes answered with JSON
 * (`{"logline": "…"}`, stored as is on 2026-11-20 before lib/producer.ts learned to unwrap it): take its first string.
 */
export function unwrapLogline(raw) {
  const t = String(raw ?? "").trim();
  if (!t) return null;
  if (t.startsWith("{")) {
    try {
      const v = Object.values(JSON.parse(t)).find((x) => typeof x === "string" && x.trim());
      return v ? v.trim() : null;
    } catch {
      return null;
    }
  }
  return t.replace(/^["“]+|["”]+$/g, "").trim() || null;
}

/**
 * The story line a date played under, for the title card (pure): the beat's logline without its "Tonight, you pick …"
 * sentence, which was about the vote that made this date, not about what to do now.
 */
export function storyLine(logline) {
  const t = unwrapLogline(logline);
  if (!t) return null;
  const kept = sentences(t).filter((s) => !/^tonight\b/i.test(s));
  return kept.length ? kept.join(" ") : null;
}

/** Which transcript line holds the best line (pure): the first that contains it, else null. */
export function bestLineIndex(e) {
  const best = String(e.best_line ?? "").trim();
  if (!best) return null;
  const lines = e.transcript ?? [];
  const i = lines.findIndex((t) => String(t?.dialogue ?? "").replace(/\s+/g, " ").includes(best.replace(/\s+/g, " ")));
  return i >= 0 ? i : null;
}

/** The sentences of `text` that hold `phrase` (pure): their indexes, for episode-cut's `keep`. */
export function keepFor(text, phrase) {
  const all = sentences(text);
  const want = String(phrase ?? "").replace(/\s+/g, " ").trim();
  if (!want) return [];
  const flat = all.join(" ");
  const at = flat.indexOf(want);
  if (at < 0) return [];
  const keep = [];
  let pos = 0;
  all.forEach((s, i) => {
    const from = pos;
    const to = pos + s.length;
    if (to > at && from < at + want.length) keep.push(i);
    pos = to + 1;
  });
  return keep;
}

/**
 * A long line shortened for the episode (pure): its first sentence, and the next while they stay under LINE_CHARS
 * (the opening of a reply is what answers the line before it). Null when the line is short enough whole.
 */
export function keepShort(text) {
  const all = sentences(text);
  if (all.join(" ").length <= LINE_CHARS) return null;
  const keep = [0];
  let len = all[0].length;
  for (let i = 1; i < all.length && len + 1 + all[i].length <= LINE_CHARS; i++) {
    keep.push(i);
    len += 1 + all[i].length;
  }
  return keep;
}

/** What a kept line says (pure): its kept sentences, in order. */
const keptText = (text, keep) => (keep?.length ? keep.map((i) => sentences(text)[i]).join(" ") : sentences(text).join(" "));

/** The closing confessional runs no longer than this, seconds (estimated): it's a reaction, not a second act. */
export const CLOSER_SECONDS = 7;

/**
 * Where the full cut's confessional goes (pure; 2026-12-21, "end every clip on a strong beat"): "after_verdict" (the
 * default: the ending, then what one of them told the camera about it, then the closing card), "last" (the card first,
 * so the cut ends on the confessional itself) or "off" (the cut as it was). EPISODE_CONFESSIONAL=last or =0 chooses.
 */
export function closerPlace(env = process.env) {
  const v = String(env.EPISODE_CONFESSIONAL ?? "").trim().toLowerCase();

  return v === "0" || v === "off" ? "off" : v === "last" ? "last" : "after_verdict";
}

/**
 * The confessional that closes the full cut (pure), as a "diary" segment, or null: one of the two's public diary lines
 * (episode-cut's resolveBeats shows no other), its opening sentences while they fit CLOSER_SECONDS. With both, the one
 * who didn't speak the cold open, so the cut ends on the other face. The full cut has already told the ending by then,
 * so the line may speak of it: that's the beat, how it felt once it was over.
 */
export function closingConfessional(e, { coldSide = null } = {}) {
  const found = [];
  for (const side of ["a", "b"]) {
    const me = (e.characters ?? [])[side === "a" ? 0 : 1];
    const line = String((e.diary ?? []).find((d) => d.character_id === me?.id)?.line ?? "").trim();
    if (!line) continue;

    const all = sentences(line);
    const keep = [0];
    while (keep.length < all.length && estimateSeconds(keptText(line, [...keep, keep.length])) <= CLOSER_SECONDS) keep.push(keep.length);
    const est = estimateSeconds(keptText(line, keep));
    // A first sentence that alone runs well past the limit isn't a closer.
    if (est > CLOSER_SECONDS * 1.5) continue;

    found.push({ side, est, segment: { kind: "diary", side, ...(keep.length < all.length ? { keep } : {}), label: `${firstName(me.name)} · confessional` } });
  }
  found.sort((x, y) => Number(x.side === coldSide) - Number(y.side === coldSide) || x.est - y.est);

  return found[0] ?? null;
}

/** "Tonight: you pick who gets the date with Sable." → "You pick who gets the date with Sable." (pure). */
export function tonightLine(tonight) {
  const t = String(tonight ?? "").replace(/^tonight:\s*/i, "").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : null;
}

/**
 * What a date's report card says, from its page's og:title and og:description (pure): {grade, subjects: [{label, grade}]}
 * or null. "Ada × Bo got a B- on their AI blind date (just friends)", "Chemistry C+ · Attraction D · Trust A · …".
 */
export function reportFromOg(title, description) {
  const g = /\bgot an? ([A-DF][+-]?) on their\b/.exec(String(title ?? ""));
  if (!g) return null;
  const subjects = [...String(description ?? "").split(". ")[0].matchAll(/([A-Z][a-z]+) ([A-DF][+-]?)(?= ·|$)/g)].map((m) => ({ label: m[1], grade: m[2] }));
  return { grade: g[1], subjects };
}

/** A report card page's grade and subjects, from its og:title and og:description tags (pure), or null. */
export function reportFromHtml(html) {
  const tag = (p) =>
    new RegExp(`<meta[^>]+property="og:${p}"[^>]+content="([^"]*)"`).exec(String(html ?? ""))?.[1]?.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&") ?? null;
  return reportFromOg(tag("title"), tag("description"));
}

/** A grade as the host says it (pure): "B-" → "B minus", "A+" → "A plus"; with its article, "an F", "a C". */
export function spokenGrade(grade) {
  const said = String(grade).replace(/\+$/, " plus").replace(/-$/, " minus");
  return `${/^[AF]/.test(said) ? "an" : "a"} ${said}`;
}

/** The subject worth naming (pure): an F first, then a D, an A+, an A; none when every subject is middling. */
export function standoutSubject(subjects) {
  for (const want of ["F", "D", "A+", "A"]) {
    const hit = (subjects ?? []).find((x) => x.grade === want);
    if (hit) return hit;
  }
  return null;
}

/** The host's words over the report card (pure): the ending, the overall grade, and the standout subject. */
export function reportSay(ending, report) {
  const standout = standoutSubject(report.subjects);
  return `${ending}. Report card: ${spokenGrade(report.grade)}${standout ? `, with ${spokenGrade(standout.grade)} in ${standout.label.toLowerCase()}` : ""}.`;
}

/** Whether tonight's line is a vote the audience decides (pure): the producer writes "you pick …" for those. */
export const isVote = (tonight) => /\byou pick\b/i.test(String(tonight ?? ""));

/**
 * The episode's edit decision list (pure), for episode-cut.mjs. `story`: GET /api/story ({day, tonight, episodes:
 * [{id, logline}]}) or null; `n`: the day number. Throws when the date has too little to cut.
 */
export function autoEdl(e, { story = null, n = 1, report = null, text = null, base = "https://botchelor.com", vote: ballot = null, closer = closerPlace() } = {}) {
  const lines = (e.transcript ?? []).map((t, i) => ({ i, text: String(t?.dialogue ?? "").trim() })).filter((l) => l.text);
  if (lines.length < 4) throw new Error(`the date has ${lines.length} spoken lines; a daily episode needs 4`);
  const [a, b] = (e.characters ?? []).map((c) => firstName(c.name));
  // The cold open: the best line's own sentences; with no best line, the punchiest short line of the second half.
  let bi = bestLineIndex(e);
  let coldKeep = bi != null ? keepFor(e.transcript[bi].dialogue, e.best_line) : [];
  if (bi == null || !coldKeep.length) {
    const half = lines.filter((l) => l.i >= lines[Math.floor(lines.length / 2)].i);
    const pick = half.find((l) => sentences(l.text).some((s) => /[?!]$/.test(s) && s.length <= 110)) ?? half[0];
    bi = pick.i;
    const idx = sentences(pick.text).findIndex((s) => /[?!]$/.test(s) && s.length <= 110);
    coldKeep = [Math.max(0, idx)];
  }
  const cold = { kind: "cold", line: bi, keep: coldKeep, label: `Day ${n}` };

  const line = storyLine(story?.episodes?.find((x) => x.id === e.id)?.logline);
  const titleText = line ?? `${a} and ${b}${e.title ? `: ${e.title}` : ""}.`;
  const title = { kind: "title", kicker: `Botchelor · Day ${n}`, title: titleText, sub: line && e.title ? e.title : null, say: line ?? null };

  // The body: up to BEFORE lines leading up to the best line, then the one that answers it, each shortened.
  const pos = lines.findIndex((l) => l.i === bi);
  const body = [...lines.slice(Math.max(0, pos - BEFORE), pos), ...lines.slice(pos + 1, pos + 2)].map((l) => {
    const keep = keepShort(l.text);
    return { kind: "line", line: l.i, ...(keep ? { keep } : {}), est: estimateSeconds(keptText(l.text, keep)) };
  });

  // How it ended, in the host's voice: only for an ending the episode page names (a date still open has none). With the
  // date's report card (2026-11-20), the card fills the screen and the host adds its grade: the ending as a verdict.
  const ending = endingLabel(e);
  const reveal = ending ? (report ? { kind: "report", say: reportSay(ending, report), secs: SILENT_SECONDS_REPORT } : { kind: "reveal", say: `${ending}.` }) : null;

  const tonight = tonightLine(story?.tonight);
  const vote = isVote(story?.tonight);
  // No vote tonight and someone in the date you can text (text-link.mjs): the close is theirs, botchelor.com/meet/<them>,
  // the front-door test's way in (their texts or the town, and the words true of both).
  const card = tonight && vote
    ? { kind: "card", kicker: "Tonight on Botchelor", title: tonight, url: "botchelor.com/vote", say: `Tonight, ${tonight.charAt(0).toLowerCase()}${tonight.slice(1)} Vote at botchelor dot com.` }
    : ballot
      ? { kind: "card", kicker: "Vote now", title: ballot.question, url: `botchelor.com${String(ballot.path).split("#")[0]}`, say: `${ballot.question} Vote at botchelor dot com.` }
      : text
      ? { kind: "card", kicker: "Meet them yourself", title: `${text.first} answers. Try it.`, url: textCardUrl(text, base), say: textSay(text) }
      : tonight
        ? { kind: "card", kicker: "Tonight on Botchelor", title: tonight, url: "botchelor.com", say: `Tonight, ${tonight.charAt(0).toLowerCase()}${tonight.slice(1)} Watch at botchelor dot com.` }
        : { kind: "card", kicker: "Make your own character", title: "Send them on a date. Watch how it ends.", url: "botchelor.com", say: "Make your own character at botchelor dot com." };

  // The confessional (closingConfessional): only once the cut has told the ending, since the line may speak of it.
  const confessional = reveal && closer !== "off" ? closingConfessional(e, { coldSide: e.transcript[bi].side }) : null;

  // Fit the estimate: drop the earliest lead-up lines first (the answer to the best line stays).
  const fixed = estimateSeconds(keptText(e.transcript[bi].dialogue, coldKeep)) + (title.say ? estimateSeconds(title.say) : 2.6) + (reveal ? Math.max(estimateSeconds(reveal.say), reveal.secs ?? 0) : 0) + (confessional?.est ?? 0) + estimateSeconds(card.say);
  while (body.length > 1 && fixed + body.reduce((s, x) => s + x.est, 0) > TARGET_SECONDS) body.shift();
  const close = confessional ? (closer === "last" ? [card, confessional.segment] : [confessional.segment, card]) : [card];
  const segments = [cold, title, ...body.map(({ est, ...s }) => s), ...(reveal ? [reveal] : []), ...close];
  return {
    name: `Day ${n}: ${a} × ${b}`,
    direction: "daily episode",
    episodes: [e.id],
    hook: titleText,
    question: `${a} or ${b}: who's in more trouble? 👀`,
    cover: 1,
    segments,
  };
}

/** The caption to paste (pure): "Day N: <story>", tonight's vote or the whole date, the AI line, credits, tags. */
export function dailyCaption(e, edl, { story = null, n = 1, base = "https://botchelor.com", text = null, vote = null } = {}) {
  const host = new URL(base).host;
  const watch = `${host}${e.share_path ?? `/episodes/${e.id}`}?s=tiktok`;
  const tonight = tonightLine(story?.tonight);
  const tags = "#botchelor #aicharacters #datingshow #realitytv #originalcharacter #aidrama";
  return [
    `Day ${n}: ${edl.hook}`,
    "",
    edl.question,
    "",
    ...(tonight && isVote(story?.tonight) ? [`Tonight: ${tonight.charAt(0).toLowerCase()}${tonight.slice(1)} Vote: ${host}/vote?s=tiktok`] : []),
    ...(voteLine(vote, base) ? [voteLine(vote, base)] : []),
    ...(text ? [textLine(text, base)] : []),
    `Watch the whole date: ${watch}`,
    "Every character is AI, and every date is AI-generated fiction.",
    ...creditLines(e.characters),
    "",
    tags,
  ].join("\n");
}

/** The date's report card, read off its page's tags (reportFromOg), or null when it has none. Best effort. */
export async function fetchReport(base, id, headers = { "user-agent": "botchelor-clip/1.0" }) {
  try {
    const res = await fetch(`${base}/episodes/${encodeURIComponent(id)}/report-card`, { headers, redirect: "manual" });
    if (res.status !== 200) return null;
    return reportFromHtml(await res.text());
  } catch {
    return null;
  }
}

/** The day's story from the show (GET /api/story): {day, tonight, episodes[]} or null. Best effort. */
export async function fetchDayStory(base, headers = { "user-agent": "botchelor-clip/1.0" }) {
  try {
    const res = await fetch(`${base}/api/story`, { headers });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** The next day number: one more than the daily episodes already in CLIPS_DIR/posts (their checklists say so). */
export function nextDayNumber(postsDir) {
  let most = 0;
  let dirs = [];
  try {
    dirs = readdirSync(postsDir);
  } catch {
    return 1;
  }
  for (const d of dirs) {
    try {
      const m = new RegExp(`${SERIES_MARK}(\\d+)`).exec(readFileSync(join(postsDir, d, "checklist.md"), "utf8"));
      if (m) most = Math.max(most, Number(m[1]));
    } catch {
      /* not a kit */
    }
  }
  return most + 1;
}

const slug = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** The day's episode's cuts: the cliffhanger (the default since 2026-11-23) and the full episode it replaced. */
export const EPISODE_FORMATS = ["cliffhanger", "full"];

/**
 * Asks the site to film a date (POST /api/admin/date-film, lib/date-film.ts): its scenes, and its diary-cam lines said
 * to camera, within that feature's own daily and monthly ceilings. Answers when the filming is done (a few minutes at
 * most; at once when there's nothing left to make). {ok: false, why} without the admin key, with DATE_FILM_ASK=0, or
 * when the site says no. `fetchImpl` and `key` are for tests.
 */
export async function askForFilm(id, base, { key, fetchImpl = fetch, env = process.env, timeoutMs = 9 * 60 * 1000 } = {}) {
  if (env.DATE_FILM_ASK === "0") return { ok: false, why: null };
  const admin = key === undefined ? (await import("./daily-clip.mjs")).adminKey(env) : key;
  if (!admin) return { ok: false, why: "no admin key, so the date isn't filmed" };
  const res = await fetchImpl(`${base}/api/admin/date-film`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-frontier-key": admin, "user-agent": "botchelor-clip/1.0" },
    body: JSON.stringify({ episode: id }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  // The answer is streamed: blank lines while it works, then the JSON.
  const body = JSON.parse((await res.text()).trim() || "null");
  if (!res.ok || !body?.ok) return { ok: false, why: `the site didn't film it (${body?.message ?? body?.stopped ?? body?.error ?? res.status})` };
  const made = `${body.scenes?.drawn ?? 0} scene(s) drawn, ${body.confessionals?.made ?? 0} confessional(s) filmed, ${Number(body.spent_usd ?? 0).toFixed(2)} dollars spent`;
  const notes = [body.scenes?.note, body.confessionals?.note].filter(Boolean).join("; ");
  return { ok: true, why: null, made: notes ? `${made} (${notes})` : made, film: body.film ?? null };
}

/** Which cut to make (pure): `--format`, else EPISODE_FORMAT, else the cliffhanger. Throws on a name it doesn't know. */
export function episodeFormat(asked, env = process.env) {
  const f = String(asked || env.EPISODE_FORMAT || "").trim().toLowerCase() || "cliffhanger";
  if (!EPISODE_FORMATS.includes(f)) throw new Error(`the format is ${EPISODE_FORMATS.join(" or ")}, not "${f}"`);
  return f;
}

/**
 * Builds the day's episode for one aired public date into CLIPS_DIR/posts (or `out`). Returns the folder. The format is
 * episodeFormat's; when the cliffhanger was only the default and can't be cut, the full episode is cut instead.
 */
export async function buildDailyEpisode(id, { out = null, n = null, format = null } = {}) {
  const base = (process.env.CROWD_BASE || "https://botchelor.com").replace(/\/$/, "");
  const chosen = episodeFormat(format);
  let [e] = await fetchEpisodes([id], base);
  // The date on film (lib/date-film.ts): the site is asked to film what's still missing, and the date is read again
  // with it. Never needed: without a key, with the switch off, or when the ask fails, the cut is made from what's there.
  if (chosen === "cliffhanger") {
    const asked = await askForFilm(id, base).catch((err) => ({ ok: false, why: err?.message ?? String(err) }));
    if (asked?.why) console.error(`film: ${asked.why}`);
    if (asked?.ok) [e] = await fetchEpisodes([id], base);
  }
  if (e.featurable === false) throw new Error("the story check found this date's ending contradicting its lines; it isn't featured");
  // Who the short tells you to text (text-link.mjs): the season's lead when they're in it, else a house character in it.
  const show = await fetchShow(base);
  const text = textTarget(e, show);
  // An audience vote open now (the lead season's "who goes home", lib/clip-text.ts clipShow): the caption pushes it.
  const vote = show.vote;
  const posts = join(process.env.CLIPS_DIR || join(homedir(), "BotchelorClips"), "posts");
  const day = n ?? nextDayNumber(posts);
  const [a, b] = (e.characters ?? []).map((c) => c.name);
  const dir = out ?? join(posts, `${new Date().toISOString().slice(0, 10)}-${slug(a)}-${slug(b)}`);
  if (chosen === "cliffhanger") {
    const { buildCliffhanger } = await import("./cliffhanger.mjs");
    try {
      const { total, answer, film } = await buildCliffhanger(e, { base, posts, out: dir, day, text, vote });
      const onFilm = [film?.open ? "a filmed confessional after the exchange" : null, film?.scenes ? `${film.scenes} scene(s)` : null].filter(Boolean).join(", ");
      console.log(`Daily episode (cliffhanger): ${dir}\n  Day ${day}, post.mp4 (${total.toFixed(1)} s), cover.png, caption.txt, checklist.md${answer ? `\n  ${answer}` : ""}${onFilm ? `\n  On film: ${onFilm}` : ""}`);
      return dir;
    } catch (err) {
      if (format || process.env.EPISODE_FORMAT) throw err;
      console.error(`cliffhanger: ${err?.message ?? err}; cutting the full episode instead`);
    }
  }
  const [story, report] = await Promise.all([fetchDayStory(base), fetchReport(base, e.id)]);
  const edl = autoEdl(e, { story, n: day, report, text, base, vote });
  const caption = dailyCaption(e, edl, { story, n: day, base, text, vote });
  const { total } = await renderCut(edl, [e], {
    base,
    out: dir,
    caption,
    checklist: ({ total: secs, voices }) => [
      `# Posting ${edl.name}`,
      "",
      `Episode: ${base}/episodes/${e.id}`,
      `${SERIES_MARK}${day}`,
      `Cut automatically (scripts/clips/daily-episode.mjs) · ${secs.toFixed(1)} s · ${edl.segments.length} beats · voices: ${voices}`,
      "",
      "1. TikTok → + → Upload → post.mp4 (the voices are on it; a quiet instrumental under them is fine).",
      "2. Cover: upload cover.png (the Day card), not the first frame.",
      "3. Paste caption.txt.",
      "4. More options → turn on \"AI-generated content\".",
      "5. Audience: everyone (the show's dates are PG); never After Dark.",
      "",
    ],
  });
  console.log(`Daily episode: ${dir}\n  Day ${day}, post.mp4 (${total.toFixed(1)} s), cover.png, caption.txt, checklist.md`);
  return dir;
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = process.argv[2];
  if (!id || id.startsWith("--")) {
    console.error("usage: node scripts/clips/daily-episode.mjs <episode_id> [--out <dir>] [--day-number N] [--format cliffhanger|full]");
    process.exit(1);
  }
  buildDailyEpisode(id, { out: arg("out") ?? null, n: arg("day-number") ? Number(arg("day-number")) : null, format: arg("format") ?? null }).catch((err) => {
    console.error(err?.message ?? err);
    process.exit(1);
  });
}
