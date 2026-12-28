#!/usr/bin/env node
// The daily clip (docs/house-crowd.md, David 2026-10-23: "market … keep it cheap"): the best of the newest dates aired
// on botchelor.com that hasn't been clipped yet, as a ready-to-post vertical film of about a minute (1080×1920 MP4) with a
// caption file beside it. short-film.mjs cuts it from the date's own scenes, faces and confessionals, with the voices of
// voice.mjs (Kokoro on Venice at about a cent a clip, David's call 2026-11-11; macOS say when Venice is down; --silent or
// CLIP_SILENT=1 for none). It asks the show to film the date first, which has its own ceilings (docs/date-film.md); the
// rest is free: a local Chromium and ffmpeg. David posts it; this never does. launchd runs it once a day
// (scripts/crowd/install.sh); by hand:  node scripts/clips/daily-clip.mjs [episode_id] [--silent]
// After it, the same date's branded cuts (branded-clip.mjs: full and teaser, in CLIPS_DIR/branded/; BRANDED_CLIP=0 skips).
//   CLIPS_DIR (default ~/BotchelorClips), CROWD_BASE (default https://botchelor.com), CHROMIUM_PATH (default: the
//   newest Chromium Playwright has cached), FFMPEG (default: ffmpeg on PATH).
// The home page plays it too (lib/home-clip.ts, 2026-11-15): once the MP4 is written, the film's own silent loop (a few of
// its moments, never how it ended) is made small (480 px wide, H.264 faststart, well under 1.5 MB) with a poster, and sent
// to POST /api/admin/home-clip, which itself refuses anything but a publicly aired date. The admin
// password is read when it's needed (FRONTIER_PASSWORD, else the keychain's vault/botchelor/FRONTIER_PASSWORD), never
// written or printed; a failed upload is logged and the clip run still succeeds. HOME_CLIP_UPLOAD=0 skips it.
// With the loop goes the cut (2026-11-19): the whole clip with its voices, 540 px wide, under 12 MB, which the date's
// page offers as its short version (webCutArgs, makeWebCut). No cut (too long, too heavy) never stops the loop.
// A clip already rendered:  node scripts/clips/daily-clip.mjs --upload <clip.mp4> --episode <id> [--from <seconds>] [--dry]
//   (--from: where the loop starts in the clip, default 2; --dry: cut the files into CLIPS_DIR/web and send nothing).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { fetchShow } from "./text-link.mjs";

/** How far down the feed (newest first) today's clip may come from, and the shortest transcript worth a clip. */
const NEWEST = 15;
const MIN_LINES = 8;
/** What a date with the season's lead adds to its score: more than everything else together (5 + 2 + 1 + 1), so the lead's dates always come first (pickClip). */
export const LEAD_SCORE = 10;

/**
 * Today's clip from the public feed (newest first): among the newest NEWEST dates, one that has aired, has at least
 * MIN_LINES lines and wasn't clipped before. A decided ending scores (a second date or a disaster beats friends), a best
 * line scores, a longer date scores a little; a tie goes to the newer. `prefer`: the episodes the day's story is about
 * (the producer's beat, GET /api/story): one of those outscores any other, so the clip has a story. Never one the feed
 * marks `featurable: false` (the story check found its ending contradicting its lines as written: lib/story-check.ts), and
 * never one in `skip` (a date with one of our own test characters in it: fetchSkip). Returns the episode or null. Pure.
 * `lead` / `featured` (2026-12-08): who the month's show is about, whatever its format (text-link.mjs fetchShow: a lead
 * season's lead, any other format's house cast). Their dates come first, story or not, and may come from the whole
 * feed rather than its newest NEWEST, so the short is the season's drama and ends on someone you can text.
 */
export function pickClip(episodes, { clipped = new Set(), prefer = new Set(), skip = new Set(), lead = null, featured = new Set() } = {}) {
  const stars = new Set([...featured, ...(lead ? [lead] : [])]);
  const withLead = (e) => stars.size > 0 && (e.characters ?? []).some((c) => stars.has(c?.id));
  const score = (e) => (withLead(e) ? LEAD_SCORE : 0) + (prefer.has(e.id) ? 5 : 0) + (e.ending === "second_date" || e.ending === "disaster" ? 2 : 0) + (e.best_line ? 1 : 0) + Math.min(1, (e.transcript?.length ?? 0) / 24);
  const fresh = episodes
    .map((e, i) => ({ e, i }))
    .filter(({ e, i }) => i < NEWEST || withLead(e))
    .filter(({ e }) => e.revealed && e.featurable !== false && !clipped.has(e.id) && !skip.has(e.id) && (e.transcript?.length ?? 0) >= MIN_LINES);
  fresh.sort((x, y) => score(y.e) - score(x.e) || x.i - y.i);
  return fresh[0]?.e ?? null;
}

/**
 * Which of these dates have one of our own test characters in them (GET /api/admin/home-clip?episodes=…, lib/home-clip.ts
 * datesWithOurTestCharacters), as a Set of ids for pickClip's `skip`. The public feed doesn't say who made a character,
 * so the show is asked, with the admin key. Best effort: no key or no answer is an empty Set, said in the log (the home
 * page still leaves such a date out when it reads its clip).
 */
export async function fetchSkip(base, key, ids, send = fetch) {
  if (!ids.length) return new Set();
  if (!key) {
    console.error("daily clip: no admin password, so our own test characters can't be left out of the pick");
    return new Set();
  }
  try {
    const res = await send(`${base}/api/admin/home-clip?episodes=${ids.map(encodeURIComponent).join(",")}`, { headers: { "x-frontier-key": key, "user-agent": "botchelor-clip/1.0" } });
    const body = res.ok ? await res.json() : null;
    if (!Array.isArray(body?.skip)) throw new Error(`http_${res.status}`);
    return new Set(body.skip.map(String));
  } catch (e) {
    console.error(`daily clip: couldn't ask which dates to leave out (${String(e?.message ?? e).slice(0, 120)})`);
    return new Set();
  }
}

/**
 * The day's story from the show (GET /api/story, lib/producer.ts clipStory): the logline each aired date played under,
 * by episode id. Best effort: no story (an older deploy, a quiet day, a network error) is an empty map.
 */
export async function fetchStory(base, headers = {}) {
  try {
    const res = await fetch(`${base}/api/story`, { headers });
    if (!res.ok) return new Map();
    const body = await res.json();
    return new Map((body.episodes ?? []).filter((x) => x?.id && x?.logline).map((x) => [x.id, x.logline]));
  } catch {
    return new Map();
  }
}

/** The caption to paste with the video: the story's logline when this date is the one it's about, the pair, the best line, the link, a few tags. */
export function captionFor(e, base, logline = null) {
  const [a, b] = (e.characters ?? []).map((c) => c.name);
  const pair = a && b ? `${a} × ${b}` : "Tonight's date";
  return [...(logline ? [logline, ""] : []), `${pair}${e.best_line ? `: "${e.best_line}"` : ""}`, "", `Watch the whole date: ${base}/episodes/${e.id}`, "", "#botchelor #originalcharacter #oc #aidating #datingshow"].join("\n");
}

/** The newest Chromium Playwright has cached on this Mac (no download, ever). */
export function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cache = join(homedir(), "Library", "Caches", "ms-playwright");
  const dirs = existsSync(cache) ? readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => Number(y.split("-")[1]) - Number(x.split("-")[1])) : [];
  for (const d of dirs) {
    for (const arch of ["chrome-mac-arm64", "chrome-mac"]) {
      const app = join(cache, d, arch, "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
      if (existsSync(app)) return app;
    }
  }
  throw new Error("No Chromium: set CHROMIUM_PATH (this script never downloads one).");
}

/**
 * Chromium, launched with retries. On 2026-11-20 at 17:01 the Mac was starved (OpenClaw's gateway, Headroom and
 * LiteLLM all down, the watchdog restarting them) and one 180 s launch timed out, so there was no clip and no kit that
 * day, though the same launch took 3 s later that night. Now each try gets `timeout` ms; after a failed one it waits
 * `wait` ms for the machine to recover and tries again, up to `attempts` times. Playwright kills a launch that timed out.
 */
export async function launchChromium(chromium, { attempts = 3, timeout = 90_000, wait = 60_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.error, ...options } = {}) {
  const executablePath = options.executablePath ?? chromiumPath();
  let last;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await chromium.launch({ ...options, executablePath, timeout });
    } catch (err) {
      last = err;
      const why = String(err?.message ?? err).split("\n")[0];
      log(`Chromium didn't start (try ${i} of ${attempts}): ${why}`);
      if (i < attempts) await sleep(wait);
    }
  }
  throw last;
}

/**
 * Waits for the site to answer. launchd starts a run it missed as the Mac wakes, before the network is up, and one
 * connection that timed out cost a day its clip (December 2026). Throws the last failure when the site never answers.
 */
export async function waitForSite(base, { attempts = 10, wait = 30_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), send = fetch, log = console.error } = {}) {
  let last;

  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await send(`${base}/api/health`, { signal: AbortSignal.timeout(20_000) });
      if (res.ok) return;
      last = new Error(`${base} answered ${res.status}`);
    } catch (err) {
      last = err;
    }

    log(`The site didn't answer (try ${i} of ${attempts}): ${last?.cause?.code ?? last?.message ?? last}`);
    if (i < attempts) await sleep(wait);
  }

  throw last;
}

/* ------------------------------------------------------------------------------------------------------------
 * The home page's web loop (lib/home-clip.ts)
 * ------------------------------------------------------------------------------------------------------------ */

/** The loop's size: a phone frame on the home page is at most this wide; 9:16 like the clip. */
export const WEB_LOOP = { width: 480, height: 854, fps: 24, maxBytes: 1_400_000 };
/** Which seconds of a clip already rendered the loop shows (--upload): past its title, for as long as a glance. */
export const WEB_LOOP_FROM = 2;
export const WEB_LOOP_SECONDS = 12;

/**
 * The part of a clip already rendered the loop shows (--upload): WEB_LOOP_SECONDS from `from`, never past its end, and
 * from the top when that would leave almost nothing. Pure.
 */
export function webLoopWindow(totalSeconds, from = WEB_LOOP_FROM) {
  const start = from > totalSeconds - 3 ? 0 : from;
  return { start, seconds: Number(Math.min(WEB_LOOP_SECONDS, totalSeconds - start).toFixed(2)) };
}

const WEB_FIT = `scale=${WEB_LOOP.width}:${WEB_LOOP.height}:force_original_aspect_ratio=decrease,pad=${WEB_LOOP.width}:${WEB_LOOP.height}:(ow-iw)/2:(oh-ih)/2`;

/** ffmpeg's arguments for the loop: muted, 480 px wide, H.264 a phone plays inline, faststart, a capped bitrate. Pure. */
export function webLoopArgs({ src, out, start, seconds, crf = 26 }) {
  return [
    "-y", "-loglevel", "error", "-ss", String(start), "-t", String(seconds), "-i", src, "-an",
    "-vf", `${WEB_FIT},fps=${WEB_LOOP.fps}`,
    "-c:v", "libx264", "-profile:v", "main", "-pix_fmt", "yuv420p", "-preset", "slow", "-crf", String(crf),
    // 700 kbit/s at most: 15 seconds is then about 1.3 MB whatever the picture does.
    "-maxrate", "700k", "-bufsize", "1400k", "-movflags", "+faststart",
    out,
  ];
}

/**
 * The cut (lib/home-clip.ts, the episode page's short version, 2026-11-19): the whole clip with its voices, small enough
 * for a phone to start at once. 540 wide (its captions stay readable), 9:16 like the clip.
 */
export const WEB_CUT = { width: 540, height: 960, maxBytes: 12_000_000, maxSeconds: 150 };
const CUT_FIT = `scale=${WEB_CUT.width}:${WEB_CUT.height}:force_original_aspect_ratio=decrease,pad=${WEB_CUT.width}:${WEB_CUT.height}:(ow-iw)/2:(oh-ih)/2`;

/** ffmpeg's arguments for the cut: the whole clip, voices kept (mono AAC), H.264 a phone plays inline, faststart, a capped bitrate. Pure. */
export function webCutArgs({ src, out, crf = 27 }) {
  return [
    "-y", "-loglevel", "error", "-i", src,
    "-vf", CUT_FIT,
    "-c:v", "libx264", "-profile:v", "main", "-pix_fmt", "yuv420p", "-preset", "slow", "-crf", String(crf),
    // 1 Mbit/s at most: 90 seconds is then about 11 MB whatever the picture does.
    "-maxrate", "900k", "-bufsize", "1800k",
    "-c:a", "aac", "-b:a", "96k", "-ac", "1",
    "-movflags", "+faststart",
    out,
  ];
}

/** ffmpeg's arguments for the poster: the loop's own first frame, so the video starts where the picture was. Pure. */
export function posterArgs({ src, out, start }) {
  return ["-y", "-loglevel", "error", "-ss", String(start), "-i", src, "-frames:v", "1", "-vf", WEB_FIT, "-q:v", "5", out];
}

/** `--upload <clip.mp4> --episode <id> [--from <seconds>] [--dry]`, or null when this isn't that mode. Throws on a half-given one. Pure. */
export function parseUpload(argv) {
  const at = argv.indexOf("--upload");
  if (at < 0) return null;
  const val = (flag) => {
    const i = argv.indexOf(flag);
    const v = i < 0 ? undefined : argv[i + 1];
    return v && !v.startsWith("--") ? v : undefined;
  };
  const file = val("--upload");
  const episode = val("--episode");
  if (!file || !episode) throw new Error("usage: daily-clip.mjs --upload <clip.mp4> --episode <id> [--from <seconds>] [--dry]");
  const from = val("--from") === undefined ? WEB_LOOP_FROM : Number(val("--from"));
  if (!Number.isFinite(from) || from < 0) throw new Error("--from: seconds into the clip, 0 or more");
  return { file, episode, from, dry: argv.includes("--dry") };
}

/** The day in a clip's file name (2026-11-15-a-b.mp4), else null. Pure. */
export const dayOfClip = (file) => /(?:^|\/)(\d{4}-\d{2}-\d{2})-[^/]*$/.exec(String(file))?.[1] ?? null;

/**
 * The admin password for the upload: FRONTIER_PASSWORD when the run has it, else the keychain's. Read when needed,
 * handed straight to the request, never logged. `read`: the keychain lookup (tests pass their own). Null: none.
 */
export function adminKey(env = process.env, read = keychainKey) {
  const given = env.FRONTIER_PASSWORD?.trim();
  if (given) return given;
  try {
    return read()?.trim() || null;
  } catch {
    return null;
  }
}

function keychainKey() {
  return execFileSync("/usr/bin/security", ["find-generic-password", "-s", "vault/botchelor/FRONTIER_PASSWORD", "-w"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 });
}

/** Cuts the loop and its poster from a rendered clip into `dir`. A loop that came out too heavy is cut again, coarser. */
export function makeWebClip({ mp4, dir, name, window, ffmpeg = process.env.FFMPEG || "ffmpeg" }) {
  mkdirSync(dir, { recursive: true });
  const loop = join(dir, `${name}.mp4`);
  const poster = join(dir, `${name}.jpg`);
  for (const crf of [26, 30, 36]) {
    execFileSync(ffmpeg, webLoopArgs({ src: mp4, out: loop, ...window, crf }));
    if (statSync(loop).size <= WEB_LOOP.maxBytes) break;
  }
  execFileSync(ffmpeg, posterArgs({ src: mp4, out: poster, start: window.start }));
  return { loop, poster, bytes: statSync(loop).size };
}

/**
 * Cuts the whole clip for the web (webCutArgs) into `dir`, or null when it runs longer than the route takes. A cut that
 * came out too heavy is cut again, coarser; still too heavy is null.
 */
export function makeWebCut({ mp4, dir, name, seconds, ffmpeg = process.env.FFMPEG || "ffmpeg" }) {
  if (!(seconds > 0 && seconds <= WEB_CUT.maxSeconds)) return null;
  mkdirSync(dir, { recursive: true });
  const cut = join(dir, `${name}-cut.mp4`);
  for (const crf of [27, 31, 35]) {
    execFileSync(ffmpeg, webCutArgs({ src: mp4, out: cut, crf }));
    if (statSync(cut).size <= WEB_CUT.maxBytes) return { cut, bytes: statSync(cut).size, seconds: Number(seconds.toFixed(2)) };
  }
  return null;
}

/**
 * Sends the loop and poster to the show (POST /api/admin/home-clip), and the cut with its length when there is one.
 * Returns { ok, status, error }: the route's own refusal (not aired, not public) comes back as its `error`. `send`: fetch
 * (tests pass their own). Never throws.
 */
export async function uploadWebClip({ base, key, episode, day, loop, poster, seconds, cut = null, cutSeconds = null, send = fetch }) {
  try {
    const form = new FormData();
    form.set("episode", episode);
    if (day) form.set("day", day);
    form.set("width", String(WEB_LOOP.width));
    form.set("height", String(WEB_LOOP.height));
    form.set("seconds", String(seconds));
    form.set("loop", new Blob([readFileSync(loop)], { type: "video/mp4" }), "loop.mp4");
    form.set("poster", new Blob([readFileSync(poster)], { type: "image/jpeg" }), "poster.jpg");
    if (cut && cutSeconds) {
      form.set("cut", new Blob([readFileSync(cut)], { type: "video/mp4" }), "cut.mp4");
      form.set("cut_seconds", String(cutSeconds));
    }
    const res = await send(`${base}/api/admin/home-clip`, { method: "POST", headers: { "x-frontier-key": key, "user-agent": "botchelor-clip/1.0" }, body: form });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok && body.ok === true, status: res.status, error: res.ok ? null : String(body.error ?? `http_${res.status}`), id: body.id ?? null };
  } catch (e) {
    return { ok: false, status: 0, error: `network: ${String(e?.message ?? e).slice(0, 120)}`, id: null };
  }
}

/**
 * The whole step, for the daily run and for --upload: cut, then send. The home page's loop is the `window` of `loop`: the
 * film's own, else the clip. Logs what happened and returns it; never throws, so a clip that rendered is never failed by
 * the home page's copy.
 */
export async function sendWebClip({ mp4, loop = mp4, out, name, episode, day, window, base, dry = false }) {
  try {
    const made = makeWebClip({ mp4: loop, dir: join(out, "web"), name, window });
    console.log(`Web loop: ${made.loop} (${Math.round(made.bytes / 1024)} KB, ${window.seconds}s from ${window.start}s)`);
    if (made.bytes > WEB_LOOP.maxBytes) {
      console.error("home clip: the loop is still too heavy; not sent");
      return { ok: false, error: "too_large" };
    }
    // The whole clip with its voices, for the date's page (best effort: no cut never stops the loop going up).
    let cut = null;
    try {
      cut = makeWebCut({ mp4, dir: join(out, "web"), name, seconds: clipSeconds(mp4) });
      if (cut) console.log(`Web cut: ${cut.cut} (${Math.round(cut.bytes / 1024)} KB, ${cut.seconds}s)`);
      else console.error("home clip: no cut (too long or too heavy); the loop goes alone");
    } catch (e) {
      console.error(`home clip: no cut (${String(e?.message ?? e).slice(0, 160)})`);
    }
    if (dry) return { ok: true, error: null, dry: true };
    const key = adminKey();
    if (!key) {
      console.error("home clip: no admin password (FRONTIER_PASSWORD or the keychain); not sent");
      return { ok: false, error: "no_key" };
    }
    const sent = await uploadWebClip({ base, key, episode, day, loop: made.loop, poster: made.poster, seconds: window.seconds, cut: cut?.cut ?? null, cutSeconds: cut?.seconds ?? null });
    if (sent.ok) console.log(`Home clip: sent (${sent.id})`);
    else console.error(`home clip: not sent (${sent.status} ${sent.error})`);
    return sent;
  } catch (e) {
    console.error(`home clip: skipped (${String(e?.message ?? e).slice(0, 200)})`);
    return { ok: false, error: "failed" };
  }
}

/** The clip's length in seconds, read from ffmpeg's own report of the file (no ffprobe needed). */
function clipSeconds(mp4, ffmpeg = process.env.FFMPEG || "ffmpeg") {
  let text = "";
  try {
    execFileSync(ffmpeg, ["-hide_banner", "-i", mp4], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    // ffmpeg with no output file exits non-zero after printing what the input is: that print is what we want.
    text = String(e?.stderr ?? "");
  }
  const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  if (!m) throw new Error(`can't read ${mp4}`);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

const slug = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

function emit(status, message) {
  try {
    execFileSync(join(homedir(), "ai-stack", "bin", "emit-event"), ["botchelor", "daily-clip", "clip", status, message], { stdio: "ignore", timeout: 5000 });
  } catch {
    /* no ai-stack */
  }
}

async function main() {
  const base = (process.env.CROWD_BASE || "https://botchelor.com").replace(/\/$/, "");
  const out = process.env.CLIPS_DIR || join(homedir(), "BotchelorClips");
  const home = process.env.CROWD_HOME || join(homedir(), ".botchelor-crowd");
  mkdirSync(out, { recursive: true });
  mkdirSync(home, { recursive: true });
  await waitForSite(base);
  // A clip already rendered: only the home page's copy of it (cut, then sent), nothing filmed again.
  const upload = parseUpload(process.argv.slice(2));
  if (upload) {
    if (!existsSync(upload.file)) throw new Error(`no such clip: ${upload.file}`);
    const window = webLoopWindow(clipSeconds(upload.file), upload.from);
    const sent = await sendWebClip({ mp4: upload.file, out, name: basename(upload.file).replace(/\.mp4$/i, ""), episode: upload.episode, day: dayOfClip(upload.file), window, base, dry: upload.dry });
    emit(sent.ok ? "ok" : "fail", `home clip ${upload.episode}: ${sent.ok ? (upload.dry ? "cut, not sent (--dry)" : "sent") : sent.error}`);
    if (!sent.ok) process.exitCode = 1;
    return;
  }
  const doneFile = join(home, "clips.json");
  const done = existsSync(doneFile) ? JSON.parse(readFileSync(doneFile, "utf8")) : {};
  const headers = { "user-agent": "botchelor-clip/1.0", cookie: "bz_adult=1" };

  // The day's story (lib/producer.ts): the dates the producer's beats are about, and the logline each played under.
  const story = await fetchStory(base, headers);
  const wanted = process.argv.slice(2).find((x) => !x.startsWith("--"));
  let episode;
  if (wanted) {
    const one = await (await fetch(`${base}/api/episodes/${wanted}`, { headers })).json();
    episode = one?.id ? one : null;
  }
  else {
    const feed = (await (await fetch(`${base}/api/episodes`, { headers })).json()).episodes ?? [];
    // Never a date with one of our own test characters in it (the owner's daily test character opened the home page,
    // 2026-11-30): the show says which of the newest are.
    // Who the month's show is about (December 2026: Teo, the lead): their dates first, so the short is the season's
    // drama (text-link.mjs fetchShow, any format).
    const show = await fetchShow(base, headers);
    const skip = await fetchSkip(base, adminKey(), feed.map((e) => e.id).filter(Boolean).slice(0, 50));
    episode = pickClip(feed, { clipped: new Set(Object.keys(done)), prefer: new Set(story.keys()), skip, featured: new Set(show.featured.map((c) => c.id)) });
  }
  if (!episode) {
    console.log("No new aired date with enough lines among the newest: no clip today.");
    emit("skipped", "no new aired date to clip");
    return;
  }

  const silent = process.argv.includes("--silent") || process.env.CLIP_SILENT === "1";
  const day = new Date().toISOString().slice(0, 10);
  const [a, b] = (episode.characters ?? []).map((c) => c.name);
  const name = `${day}-${slug(a)}-${slug(b)}`;
  const mp4 = join(out, `${name}.mp4`);
  const tmp = join(out, `.film-${process.pid}`);
  try {
    // Loaded here, not above: short-film.mjs starts its Chromium with this file's launchChromium.
    const { makeShortFilm } = await import("./short-film.mjs");
    const made = await makeShortFilm(episode.id, { base, out: tmp, silent });
    console.log(`Filmed ${episode.id}: ${made.seconds.toFixed(1)} s from ${made.scenes} scenes and ${made.filmed} filmed confessionals; voices: ${made.voices ?? "none"}`);
    renameSync(made.film, mp4);
    writeFileSync(join(out, `${name}.txt`), captionFor(episode, base, story.get(episode.id) ?? null) + (made.voices ? "\nVoices: AI." : "") + "\n");
    done[episode.id] = { at: new Date().toISOString(), file: mp4 };
    writeFileSync(doneFile + ".tmp", JSON.stringify(done, null, 1));
    renameSync(doneFile + ".tmp", doneFile);
    console.log(`Clip: ${mp4}\nCaption: ${join(out, `${name}.txt`)}`);
    emit("ok", `${mp4} (${a} × ${b})`);
    // The home page's copy (lib/home-clip.ts): after everything above is safe on disk, and never able to fail the run.
    if (process.env.HOME_CLIP_UPLOAD !== "0") {
      const sent = await sendWebClip({ mp4, loop: made.loop, out, name, episode: episode.id, day, window: { start: 0, seconds: Number(made.loopSeconds.toFixed(2)) }, base });
      if (!sent.ok) emit("fail", `home clip ${episode.id}: ${sent.error}`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  // The branded cuts (branded-clip.mjs, 2026-11-18): the same date in the ad's look, with its real ending, and the
  // "How does it end?" teaser. Last, like the home copy, and never able to fail the run. BRANDED_CLIP=0 skips it.
  if (process.env.BRANDED_CLIP !== "0") {
    try {
      const { brandedClip } = await import("./branded-clip.mjs");
      const made = await brandedClip({ id: episode.id, base, out: join(out, "branded"), silent });
      console.log(`Branded: ${made.dir}`);
    } catch (e) {
      console.error(`branded clip: ${e?.message ?? e}`);
      emit("fail", `branded clip ${episode.id}: ${String(e?.message ?? e).slice(0, 200)}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    emit("fail", String(e?.message ?? e).slice(0, 300));
    console.error(e);
    process.exit(1);
  });
}
