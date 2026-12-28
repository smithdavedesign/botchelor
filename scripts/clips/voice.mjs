// Voices for the daily clip (the 2026-11-11 growth plan, David's call: Kokoro on Venice, about a cent a clip). The PG
// theater is silent, so the clip's lines are spoken here: one MP3 per line from Venice's tts-kokoro with the key from
// the keychain (vault/botchelor/VENICE_API_KEY), macOS `say` when Venice is down, then one track that places each line
// where its bubble appeared in the recording (daily-clip.mjs marks the moment). Pure helpers first, I/O after.
//   fitPlan(marks, durations)  → where each line starts and how it's trimmed to its slot (tested)
//   mixArgs(plan, files, total) → the ffmpeg filter that lays the lines on one silent bed (tested)
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Kokoro's stock voices, as lib/voice.ts picks them: by pronoun, then a hash of the id, so a character keeps one voice. */
export const VOICES = {
  she: ["af_bella", "af_nicole", "af_sarah", "af_heart", "af_nova", "af_jessica", "af_kore", "af_aoede"],
  he: ["am_onyx", "am_michael", "am_adam", "am_eric", "am_liam", "am_fenrir", "am_echo", "am_puck"],
  they: ["af_river", "am_echo", "af_sky", "am_liam"],
};

/**
 * A character's voice from its pronouns and id (lib/voice-side.ts's rule): the public episode JSON carries the pronouns,
 * and `sounds` ("she"/"he") when they don't say it but the character's looks do; "they" when neither does.
 */
export function voiceFor(c) {
  const p = String(c.pronouns ?? "").trim().toLowerCase();
  const side = /^she\b/.test(p) ? "she" : /^he\b/.test(p) ? "he" : c.sounds === "she" || c.sounds === "he" ? c.sounds : "they";
  const list = VOICES[side];
  let h = 0;
  for (const ch of String(c.id ?? "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

/** What a line says out loud: every *action* out, the rest tidied, at most 600 characters (lib/voice.ts sayable). */
export function sayable(text) {
  return String(text ?? "")
    .replace(/\*[^*]*\*/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

/** A line may run this much faster than it was spoken before it's cut instead. */
export const TEMPO_MAX = 1.25;
/** The fade at the end of a line that had to be cut. */
export const CUT_FADE_S = 0.15;

/**
 * Where each spoken line goes (pure). `marks[i]` is when line i's bubble appeared, in seconds of the video; the slot a
 * line has runs to the next mark (the last to `end`). A line longer than its slot plays up to TEMPO_MAX faster, and
 * what still doesn't fit is cut with a short fade, so two lines never overlap. Lines with no audio (an action-only line)
 * are skipped.
 */
export function fitPlan(marks, durations, end) {
  const plan = [];
  for (let i = 0; i < marks.length; i++) {
    const dur = durations[i];
    if (!(dur > 0)) continue;
    const next = marks[i + 1] ?? end ?? marks[i] + dur;
    const slot = Math.max(0.3, next - marks[i] - 0.1);
    const tempo = dur <= slot ? 1 : Math.min(TEMPO_MAX, dur / slot);
    const played = dur / tempo;
    plan.push({ index: i, start: marks[i], tempo, trimTo: played > slot ? slot : null });
  }
  return plan;
}

/**
 * ffmpeg's -filter_complex for the voice track (pure): each line sped up as planned, cut and faded when it must be,
 * delayed to its start, all mixed on one bed and padded to the video's length. Inputs are the line files in plan order.
 */
export function mixArgs(plan, total) {
  const parts = plan.map((p, i) => {
    const ops = [];
    if (p.tempo !== 1) ops.push(`atempo=${p.tempo.toFixed(3)}`);
    if (p.trimTo !== null) ops.push(`atrim=0:${p.trimTo.toFixed(3)}`, `afade=t=out:st=${Math.max(0, p.trimTo - CUT_FADE_S).toFixed(3)}:d=${CUT_FADE_S}`);
    ops.push("aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo", `adelay=${Math.round(p.start * 1000)}|${Math.round(p.start * 1000)}`);
    return `[${i}:a]${ops.join(",")}[l${i}]`;
  });
  const mix = plan.length ? `${plan.map((_, i) => `[l${i}]`).join("")}amix=inputs=${plan.length}:normalize=0:dropout_transition=0,` : "anullsrc=r=48000:cl=stereo,";
  return `${parts.join(";")}${parts.length ? ";" : ""}${mix}apad=whole_dur=${total.toFixed(3)},atrim=0:${total.toFixed(3)}[a]`;
}

/** The Venice key from the keychain, or null (then `say`). Never printed. */
export function veniceKey() {
  try {
    return execFileSync("security", ["find-generic-password", "-s", "vault/botchelor/VENICE_API_KEY", "-w"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim() || null;
  } catch {
    return null;
  }
}

/** One line as MP3 from Venice's Kokoro; throws when Venice won't. `speed` 1 is Kokoro's own pace (the episode cut runs a touch faster). */
export async function veniceLine(words, voice, file, key, speed = 1) {
  const res = await fetch("https://api.venice.ai/api/v1/audio/speech", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: "tts-kokoro", input: words, voice, response_format: "mp3", speed }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Venice ${res.status}: ${(await res.text()).slice(0, 160)}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

/** One line from macOS `say` (free, plainer), as M4A ffmpeg takes. */
export function sayLine(words, pronouns, file) {
  const voice = String(pronouns ?? "").toLowerCase().startsWith("he") ? "Daniel" : "Samantha";
  const aiff = `${file}.aiff`;
  execFileSync("say", ["-v", voice, "-o", aiff, words]);
  execFileSync(process.env.FFMPEG || "ffmpeg", ["-y", "-loglevel", "error", "-i", aiff, "-c:a", "aac", "-b:a", "96k", file]);
}

/** A sound file's length in seconds, by ffprobe. */
export function soundSeconds(file) {
  const out = execFileSync(process.env.FFPROBE || "ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim();
  return Number(out) || 0;
}

/**
 * The stretch of a sound file with sound in it, seconds (pure), from the log of ffmpeg's silencedetect. Kokoro's lines
 * come with about half a second of nothing on either side: dead air once two of them are cut together.
 */
export function soundingPart(log, seconds) {
  const gaps = [...String(log).matchAll(/silence_(start|end): (-?[\d.]+)/g)].map(([, edge, at]) => ({ edge, at: Number(at) }));
  const opens = gaps[0]?.edge === "start" && gaps[0].at < 0.06;
  const from = opens ? (gaps[1]?.at ?? seconds) : 0;
  const closes = gaps.length > 0 && (gaps.at(-1).edge === "start" || gaps.at(-1).at >= seconds - 0.06);
  const to = closes ? gaps.findLast((g) => g.edge === "start").at : seconds;
  return to > from ? { from, to } : { from: 0, to: seconds };
}

/** What ffmpeg hears in a file: its length, the stretch with sound in it (soundingPart), and how loud it is, in LUFS (null when it can't tell). */
export function listen(file) {
  const { stderr } = spawnSync(process.env.FFMPEG || "ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", "silencedetect=noise=-45dB:d=0.15,ebur128=framelog=quiet", "-f", "null", "-"], { encoding: "utf8" });
  const seconds = soundSeconds(file);
  const loud = Number(/I:\s+(-[\d.]+) LUFS/.exec(stderr)?.[1] ?? NaN);
  return { seconds, ...soundingPart(stderr, seconds), loud: Number.isFinite(loud) && loud > -60 ? loud : null };
}

/**
 * Speak the clip's lines: `lines` are {side, text} in order, `characters` the two (with id, pronouns). Returns one file
 * per line (null where the line says nothing) and which engine spoke. Venice first; `say` for the rest when Venice
 * fails or there's no key; SAY=1 forces `say`.
 */
export async function speakLines(lines, characters, dir, { log = console.error } = {}) {
  const key = process.env.SAY === "1" ? null : veniceKey();
  let engine = key ? "kokoro" : "say";
  const files = [];
  for (let i = 0; i < lines.length; i++) {
    const words = sayable(lines[i].text);
    if (!words) {
      files.push(null);
      continue;
    }
    const who = lines[i].side === "a" ? characters[0] : characters[1];
    const file = join(dir, `line${String(i).padStart(3, "0")}.${engine === "kokoro" ? "mp3" : "m4a"}`);
    try {
      if (engine === "kokoro") await veniceLine(words, voiceFor(who), file, key);
      else sayLine(words, who?.pronouns, file);
      files.push(file);
    } catch (e) {
      if (engine === "kokoro") {
        log(`voice: Venice failed (${e.message}); the rest on macOS say`);
        engine = "say";
        i--; // this line again, spoken by say
        continue;
      }
      log(`voice: line ${i} skipped (${e.message})`);
      files.push(null);
    }
  }
  return { files, engine };
}

/** The voice track for a recording: lines spoken, placed at their marks, one AAC file. Returns its path and engine. */
export async function voiceTrack({ lines, characters, marks, totalSeconds, dir, log }) {
  const { files, engine } = await speakLines(lines, characters, dir, { log });
  const durations = files.map((f) => (f ? soundSeconds(f) : 0));
  const plan = fitPlan(marks, durations, totalSeconds).filter((p) => files[p.index]);
  const track = join(dir, "voices.m4a");
  const inputs = plan.flatMap((p) => ["-i", files[p.index]]);
  execFileSync(process.env.FFMPEG || "ffmpeg", ["-y", "-loglevel", "error", ...inputs, ...(plan.length ? [] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]), "-filter_complex", mixArgs(plan, totalSeconds), "-map", "[a]", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2", track]);
  return { track, engine, spoken: plan.length };
}

/** For a quick look: the marks and durations a recording produced. */
export function readMarks(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}
