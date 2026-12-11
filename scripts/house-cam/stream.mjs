// The house cam's local run (lib/house-cam.ts, docs/house-cam.md): an always-on stream of the house, made on this Mac.
// It reads what the show already publishes (GET /api/house-cam: the latest aired house-cast dates, lines only, and
// the open vote), draws the picture in a headless browser (stage.html), reads each line aloud with the Mac's own
// voices (say) and sends picture and sound through ffmpeg to YouTube or Twitch.
//
// $0: nothing here calls a paid service. It needs ffmpeg, a Chrome or Chromium, and Node 22 or later.
//
//   --test [seconds]   write a short film to CLIPS_DIR/house-cam/test.mp4 and stop (default 30). No key needed.
//   --sample           play the built-in sample date in place of the show's feed (for a test before the feed is live).
//   --to <where>       youtube (default), twitch, or a whole rtmp(s):// address from the studio page.
//   --mute             no voices (and on anything but macOS, where there is no say).
//   --fps <n>          pictures a second taken from the browser: 5, 6 or 10 (default 6). The stream goes out at 30.
//   (CROWD_BASE, CLIPS_DIR as elsewhere; HOUSE_CAM_CHROME for a browser of your choice.)
// The stream key is read from the keychain (vault/botchelor/HOUSE_CAM_KEY) or HOUSE_CAM_KEY, and never printed.
import { execFile, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

export const CAM_W = 1280;
export const CAM_H = 720;
export const CAM_RATE = 44100;
export const CAM_FPS = [5, 6, 10];
/** How often the show is asked for new dates. */
export const CAM_FEED_SECONDS = 300;
const INTRO_SECONDS = 4;
const OUTRO_SECONDS = 12;
const QUIET_SECONDS = 60;
const AFTER_LINE_SECONDS = 0.7;

const VOICES = {
  "she/her": ["Samantha", "Karen", "Moira", "Tessa", "Flo (English (US))", "Shelley (English (US))"],
  "he/him": ["Daniel", "Reed (English (US))", "Rishi", "Eddy (English (US))"],
  "they/them": ["Sandy (English (US))", "Samantha", "Daniel"],
};

const hash = (s) => [...String(s)].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** A voice for each of a date's two (pure): by pronouns, from the voices this Mac has, and never the same one twice. */
export function camVoices(a, b, installed) {
  const have = new Set(installed);
  const pool = (c) => (VOICES[c.pronouns] ?? VOICES["they/them"]).filter((v) => have.has(v));
  const pick = (c, not) => {
    const all = pool(c);
    const free = all.filter((v) => v !== not);
    const from = free.length ? free : all;
    return from.length ? from[hash(c.id) % from.length] : null;
  };
  const va = pick(a, null);
  return { a: va, b: pick(b, va) };
}

/** How long a line stays up when nobody reads it aloud (pure): about 15 characters a second, 2.5 to 14 seconds. */
export const lineSeconds = (text) => Math.min(14, Math.max(2.5, String(text ?? "").length / 15));

/** The sound inside a WAV file (pure): its 16-bit samples, or null when it isn't the kind say was asked for. */
export function wavPcm(buf) {
  if (buf.length < 44 || buf.toString("latin1", 0, 4) !== "RIFF" || buf.toString("latin1", 8, 12) !== "WAVE") return null;
  for (let at = 12; at + 8 <= buf.length; ) {
    const id = buf.toString("latin1", at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    if (id === "data") return buf.subarray(at + 8, Math.min(buf.length, at + 8 + size));
    at += 8 + size + (size % 2);
  }
  return null;
}

/** Where the stream goes (pure): a studio page's whole address, or YouTube's or Twitch's with the key on the end. */
export function ingestUrl(to, key) {
  const where = String(to ?? "youtube").trim();
  if (/^rtmps?:\/\//i.test(where)) return key && !where.endsWith(key) ? `${where.replace(/\/+$/, "")}/${key}` : where;
  if (!key) return null;
  if (where === "twitch") return `rtmp://live.twitch.tv/app/${key}`;
  return where === "youtube" ? `rtmp://a.rtmp.youtube.com/live2/${key}` : null;
}

/** ffmpeg's arguments (pure): pictures on stdin, sound on descriptor 3, out to a file (a test) or a stream. */
export function ffmpegArgs({ fps, out, live, mac = true }) {
  return [
    "-hide_banner", "-loglevel", "error",
    "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "pipe:0",
    "-f", "s16le", "-ar", String(CAM_RATE), "-ac", "1", "-i", "pipe:3",
    "-map", "0:v", "-map", "1:a",
    // The Mac's own chip encodes the picture; anywhere else (a test on Linux), the software encoder.
    "-c:v", ...(mac ? ["h264_videotoolbox"] : ["libx264", "-preset", "veryfast"]), "-b:v", "2500k", "-maxrate", "2500k", "-bufsize", "5000k", "-pix_fmt", "yuv420p", "-r", "30", "-g", "60",
    "-c:a", "aac", "-b:a", "128k", "-ar", String(CAM_RATE), "-ac", "2",
    ...(live ? ["-f", "flv", out] : ["-movflags", "+faststart", "-y", out]),
  ];
}

/** A line of ffmpeg's with the key taken out (pure), so a failure can be shown. */
export const redact = (text, key) => (key ? String(text).split(key).join("<key>") : String(text));

const voteLine = (feed, now = Date.now()) => {
  const v = feed.vote;
  if (!v || Date.parse(v.closes_at) <= now) return `New dates every day. Watch free at ${feed.site}`;
  return `Vote now: ${v.question} ${v.url.replace(/^https?:\/\//, "")}`;
};

/** What the picture shows at one moment (pure). `step` says where the stream is; `t` is seconds into that step. */
export function stageState(feed, step, t = 0, now = Date.now()) {
  const base = { title: `The Botchelor house cam · ${feed.season}`, site: feed.site, notice: feed.notice, vote: voteLine(feed, now) };
  if (step.kind === "quiet") return { ...base, mode: "card", backdrop: null, head: "The house is quiet", text: `New dates air every day. Watch them free at ${feed.site}` };
  const d = step.date;
  if (step.kind === "outro") return { ...base, mode: "card", backdrop: d.backdrop, head: "How did it end?", text: `${d.a.name} and ${d.b.name}'s whole date is free to watch at ${feed.site}, and both of them answer a text there.` };
  const where = d.place ? `${d.a.name} and ${d.b.name} · ${d.place}` : `${d.a.name} and ${d.b.name}`;
  const date = { ...base, mode: "date", backdrop: d.backdrop, where, a: d.a, b: d.b, side: null, shown: "", small: false, action: "" };
  if (step.kind !== "line") return date;
  const line = d.lines[step.i];
  const part = step.seconds > 0 ? Math.min(1, t / step.seconds) : 1;
  return { ...date, side: line.side, shown: line.text.slice(0, Math.ceil(line.text.length * part)), small: line.text.length > 190, action: part >= 1 ? line.action : "" };
}

/** A date to show when the feed can't be had yet (--sample): two of the house cast, written by hand. */
export const SAMPLE_FEED = {
  at: "",
  site: "botchelor.com",
  season: "Sample",
  vote: null,
  notice: "Every character is a fictional adult (18+). Every line is written by an AI model.",
  dates: [
    {
      id: "sample",
      url: "https://botchelor.com/watch",
      place: "A bar with one working lamp",
      backdrop: null,
      a: { id: "house-rafe", name: "Rafe", pronouns: "he/him", picture: null },
      b: { id: "house-juniper", name: "Juniper", pronouns: "she/her", picture: null },
      lines: [
        { side: "a", text: "I brought you a croissant. It is the best one I have ever made, and I say that about most of them.", action: "sets a paper bag on the table like evidence" },
        { side: "b", text: "You brought pastry to a bar.", action: "doesn't touch it" },
        { side: "a", text: "I brought pastry to a blind date. The bar is incidental.", action: "" },
        { side: "b", text: "It's good. Don't make a speech.", action: "takes one bite, then a second" },
      ],
    },
  ],
};

const run = promisify(execFile);
const flag = (argv, name) => {
  const i = argv.indexOf(name);
  const v = i < 0 ? undefined : argv[i + 1];
  return v && !v.startsWith("--") ? v : undefined;
};

function streamKey(env = process.env) {
  const given = env.HOUSE_CAM_KEY?.trim();
  if (given) return given;
  try {
    return execFileSync("/usr/bin/security", ["find-generic-password", "-s", "vault/botchelor/HOUSE_CAM_KEY", "-w"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 }).trim() || null;
  } catch {
    return null;
  }
}

function findChrome(env = process.env) {
  const cache = join(homedir(), "Library/Caches/ms-playwright");
  const shells = existsSync(cache)
    ? readdirSync(cache)
        .filter((d) => d.startsWith("chromium-"))
        .sort()
        .reverse()
        .flatMap((d) => ["chrome-mac-arm64", "chrome-mac"].map((sub) => join(cache, d, sub, "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")))
    : [];
  const all = [env.HOUSE_CAM_CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ...shells, "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/chromium", "/usr/bin/google-chrome"];
  return all.find((p) => p && existsSync(p)) ?? null;
}

/** A headless browser on the stage, spoken to over its own debugging socket: no package to install. */
async function openStage(chrome, page) {
  const profile = mkdtempSync(join(tmpdir(), "house-cam-"));
  const proc = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--window-size=${CAM_W},${CAM_H}`, "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--mute-audio", "--disable-extensions", "--disable-background-networking", "--disable-component-update", ...(process.platform === "linux" && process.getuid?.() === 0 ? ["--no-sandbox"] : []), pathToFileURL(page).toString()], { stdio: ["ignore", "ignore", "pipe"] });
  const port = await new Promise((resolve, reject) => {
    let seen = "";
    const timer = setTimeout(() => reject(new Error("the browser did not start in 20 seconds")), 20_000);
    proc.stderr.on("data", (chunk) => {
      seen += chunk;
      const m = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(seen);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });
    proc.once("exit", (code) => reject(new Error(`the browser stopped (${code})`)));
  });
  let target = null;
  for (let i = 0; i < 40 && !target; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    target = list.find((x) => x.type === "page" && x.url.startsWith("file:")) ?? null;
    if (!target) await new Promise((r) => setTimeout(r, 250));
  }
  if (!target) throw new Error("the stage page did not open");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", () => reject(new Error("no debugging socket")), { once: true });
  });
  let n = 0;
  const waiting = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    const w = msg.id && waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    if (msg.error) w.reject(new Error(msg.error.message));
    else w.resolve(msg.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++n;
      waiting.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send("Emulation.setDeviceMetricsOverride", { width: CAM_W, height: CAM_H, deviceScaleFactor: 1, mobile: false });
  return {
    async frame(state) {
      await send("Runtime.evaluate", { expression: `render(${JSON.stringify(state)})` });
      const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
      return Buffer.from(shot.data, "base64");
    },
    async close() {
      ws.close();
      // The browser writes to its profile until it has gone: wait for that before the folder is removed.
      const gone = new Promise((r) => proc.once("exit", r));
      proc.kill();
      await Promise.race([gone, new Promise((r) => setTimeout(r, 5000))]);
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      } catch {
        // A temporary folder the system clears by itself; not worth failing a finished run over.
      }
    },
  };
}

async function installedVoices() {
  if (process.platform !== "darwin") return [];
  const { stdout } = await run("/usr/bin/say", ["-v", "?"]).catch(() => ({ stdout: "" }));
  return stdout.split("\n").map((l) => l.replace(/\s+[a-z]{2}_[A-Z]{2}\s+#.*$/, "").trim()).filter(Boolean);
}

/** One line read aloud, as raw sound, or null when it can't be (no voice, a failure): the line is then only shown. */
async function voiced(text, voice, dir, n) {
  if (!voice) return null;
  const file = join(dir, `line-${n}.wav`);
  try {
    await run("/usr/bin/say", ["-v", voice, "-o", file, `--data-format=LEI16@${CAM_RATE}`, text.replace(/^-+/, "")], { timeout: 30_000 });
    return wavPcm(readFileSync(file));
  } catch {
    return null;
  } finally {
    rmSync(file, { force: true });
  }
}

async function loadFeed(base, sample) {
  if (sample) return SAMPLE_FEED;
  const res = await fetch(`${base}/api/house-cam`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`the show's feed answered ${res.status}`);
  return res.json();
}

async function main(argv = process.argv.slice(2), env = process.env) {
  const test = argv.includes("--test");
  const testSeconds = Math.max(5, Math.min(600, Number(flag(argv, "--test")) || 30));
  const sample = argv.includes("--sample");
  const mute = argv.includes("--mute") || process.platform !== "darwin";
  const fps = CAM_FPS.includes(Number(flag(argv, "--fps"))) ? Number(flag(argv, "--fps")) : 6;
  const base = (env.CROWD_BASE ?? "https://botchelor.com").replace(/\/+$/, "");
  const key = test ? null : streamKey(env);
  const out = test ? join(env.CLIPS_DIR ?? join(homedir(), "BotchelorClips"), "house-cam", "test.mp4") : ingestUrl(flag(argv, "--to"), key);
  if (!out) {
    console.error("house cam: no stream key (HOUSE_CAM_KEY or the keychain's vault/botchelor/HOUSE_CAM_KEY); nothing sent. Try --test.");
    return 2;
  }
  const chrome = findChrome(env);
  if (!chrome) {
    console.error("house cam: no Chrome or Chromium found (set HOUSE_CAM_CHROME)");
    return 2;
  }
  if (test) mkdirSync(dirname(out), { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "house-cam-say-"));
  const stage = await openStage(chrome, join(dirname(fileURLToPath(import.meta.url)), "stage.html"));
  const ffmpeg = spawn(env.FFMPEG ?? "ffmpeg", ffmpegArgs({ fps, out, live: !test, mac: process.platform === "darwin" }), { stdio: ["pipe", "inherit", "pipe", "pipe"] });
  let ended = null;
  ffmpeg.stderr.on("data", (chunk) => process.stderr.write(redact(chunk, key)));
  ffmpeg.once("exit", (code) => (ended = code ?? 1));
  ffmpeg.stdin.on("error", () => {});
  ffmpeg.stdio[3].on("error", () => {});

  const voices = mute ? [] : await installedVoices();
  let feed = await loadFeed(base, sample).catch((e) => {
    console.error(`house cam: ${e.message}; starting quiet`);
    return { ...SAMPLE_FEED, season: "", dates: [] };
  });
  let feedAt = Date.now();

  // One clock for picture and sound: every tick is 1/fps of a second of both, so they can't drift apart.
  const perTick = CAM_RATE / fps;
  let ticks = 0;
  let step = { kind: "quiet" };
  let stepFrom = 0;
  let sound = Buffer.alloc(0);
  let latest = null;
  const waits = [];
  const mediaNow = () => ticks / fps;
  let stop = false;
  const media = (seconds) => (stop ? Promise.resolve() : new Promise((resolve) => waits.push({ at: mediaNow() + seconds, resolve })));
  const to = (next) => {
    step = next;
    stepFrom = mediaNow();
  };

  const draw = (async () => {
    while (!stop && ended === null) {
      const began = Date.now();
      latest = await stage.frame(stageState(feed, step, mediaNow() - stepFrom)).catch(() => latest);
      await new Promise((r) => setTimeout(r, Math.max(5, 1000 / fps - (Date.now() - began))));
    }
  })();

  const direct = (async () => {
    for (let n = 0; !stop; ) {
      if (!sample && Date.now() - feedAt > CAM_FEED_SECONDS * 1000) {
        feed = await loadFeed(base, false).catch(() => feed);
        feedAt = Date.now();
      }
      if (!feed.dates.length) {
        to({ kind: "quiet" });
        await media(QUIET_SECONDS);
        feedAt = 0;
        continue;
      }
      // Oldest first, so a loop of the stream runs the way the days did.
      for (const date of [...feed.dates].reverse()) {
        if (stop) break;
        const voice = camVoices(date.a, date.b, voices);
        const say = (i) => (date.lines[i] ? voiced(date.lines[i].text, voice[date.lines[i].side], work, ++n) : Promise.resolve(null));
        let next = say(0);
        to({ kind: "intro", date });
        await media(INTRO_SECONDS);
        for (let i = 0; i < date.lines.length && !stop; i++) {
          const pcm = await next;
          next = say(i + 1);
          const seconds = pcm ? pcm.length / 2 / CAM_RATE : lineSeconds(date.lines[i].text);
          if (pcm) sound = Buffer.concat([sound, pcm]);
          to({ kind: "line", date, i, seconds });
          await media(seconds + AFTER_LINE_SECONDS);
        }
        to({ kind: "outro", date });
        await media(OUTRO_SECONDS);
      }
    }
  })();

  const started = Date.now();
  await new Promise((resolve) => {
    const tick = () => {
      if (ended !== null) return resolve();
      // Catch up when a timer ran late, a few ticks at most, so the stream keeps to real time.
      const due = Math.min(ticks + 5, Math.floor(((Date.now() - started) / 1000) * fps));
      while (ticks < due && latest) {
        ffmpeg.stdin.write(latest);
        const slice = Buffer.alloc(perTick * 2);
        sound.copy(slice, 0, 0, Math.min(sound.length, slice.length));
        sound = sound.subarray(Math.min(sound.length, slice.length));
        ffmpeg.stdio[3].write(slice);
        ticks++;
        while (waits.length && waits[0].at <= mediaNow()) waits.shift().resolve();
        waits.sort((x, y) => x.at - y.at);
      }
      if (!latest) ticks = Math.max(ticks, 0);
      if (test && mediaNow() >= testSeconds) return resolve();
      // ffmpeg can't keep up (the network, most likely): stop, and let whatever runs this start it again.
      if (ffmpeg.stdin.writableLength > 64 * 1024 * 1024) {
        console.error("house cam: the stream is not getting out; stopping");
        return resolve();
      }
      setTimeout(tick, 1000 / fps / 2);
    };
    tick();
  });
  stop = true;
  for (const w of waits.splice(0)) w.resolve();
  ffmpeg.stdin.end();
  ffmpeg.stdio[3].end();
  if (ended === null) await new Promise((r) => ffmpeg.once("exit", r));
  await Promise.allSettled([draw, direct]);
  await stage.close();
  rmSync(work, { recursive: true, force: true });
  if (test && ended === 0) console.log(`House cam test: ${out}`);
  return ended ?? 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`house cam: ${String(e?.message ?? e).slice(0, 300)}`);
      process.exit(1);
    },
  );
}
