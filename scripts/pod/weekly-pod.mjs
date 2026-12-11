// The Botchelor Pod's weekly run (lib/pod.ts, docs/pod.md): takes a week's script from the show, says it in the two
// hosts' voices, joins the turns into one MP3 and sends it back, which is what makes the episode public.
//
// The script is the show's to write (one call on its free model, from what the week already put on the site), so this
// asks for it (POST /api/admin/pod) when the week has none yet, and never writes a word itself. The voices are Kokoro
// on Venice as every cut uses (the key from the keychain, about 2 to 3 cents an episode), each host in the stock voice
// the rest of the site gives them; macOS `say` when Venice is down or SAY=1. No music, no sound effects: nothing here
// needs a licence.
//
// Out: CLIPS_DIR/pod/<week>/ with episode.mp3, script.json and transcript.txt.
//   --week <YYYY-MM-DD>  the week by its Monday (UTC). Default: the week that just ended (weekly-recap.mjs defaultWeek).
//   --rewrite            have the show write the script again first (the week's audio, if any, comes down with it).
//   --dry                print the script and about how long it runs; voice nothing.
//   --upload             send the MP3 to the show (POST /api/admin/pod/audio).
//   (CROWD_BASE, CLIPS_DIR, FFMPEG, FFPROBE, SAY=1, FRONTIER_PASSWORD as elsewhere)
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { adminKey } from "../clips/daily-clip.mjs";
import { sayLine, soundSeconds, veniceKey, veniceLine, voiceFor } from "../clips/voice.mjs";
import { defaultWeek } from "../clips/weekly-recap.mjs";

/** The breath between two turns, seconds. */
export const POD_GAP_SECONDS = 0.35;
/** Podcast loudness (Apple's and Spotify's target), true peak and range. */
export const POD_LOUDNESS = "loudnorm=I=-16:TP=-1.5:LRA=11";
/** Mono speech at 96 kbps: about 0.7 MB a minute. */
export const POD_BITRATE = "96k";
/** The show refuses an episode longer than this (lib/pod.ts POD_MAX_SECONDS). */
export const POD_MAX_SECONDS = 20 * 60;
/** Kokoro's own pace, a touch quicker, as the cuts run it. */
export const POD_VOICE_SPEED = 1.05;

/** Each host's Kokoro voice (pure): the one the site gives that character everywhere (voice.mjs voiceFor). */
export function podVoices(hosts) {
  return { gossip: voiceFor(hosts.gossip), sceptic: voiceFor(hosts.sceptic) };
}

/** What a turn says out loud (pure): tidied, and nothing a voice would read as a symbol. */
export function podSayable(text) {
  return String(text ?? "")
    .replace(/[*_#[\]<>{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

/**
 * ffmpeg's arguments to join the turns (pure): every file to mono 44.1 kHz with a short breath after it, one after the
 * other, levelled to podcast loudness, as an MP3 with its tags.
 */
export function podJoinArgs(files, out, { title, week, gap = POD_GAP_SECONDS } = {}) {
  const inputs = files.flatMap((f) => ["-i", f]);
  const parts = files.map((_, i) => `[${i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono,apad=pad_dur=${gap.toFixed(2)}[t${i}]`);
  const chain = `${parts.join(";")};${files.map((_, i) => `[t${i}]`).join("")}concat=n=${files.length}:v=0:a=1,${POD_LOUDNESS}[a]`;
  return [
    "-y", "-loglevel", "error", ...inputs, "-filter_complex", chain, "-map", "[a]", "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", POD_BITRATE,
    "-metadata", `title=${title ?? "The Botchelor Pod"}`, "-metadata", "artist=Botchelor", "-metadata", "album=The Botchelor Pod", "-metadata", "genre=Podcast",
    ...(week ? ["-metadata", `date=${week.slice(0, 4)}`] : []),
    "-metadata", "comment=AI-generated: the hosts and their voices are AI characters.",
    out,
  ];
}

/** The transcript as plain text (pure), for the folder: "Perpetua: …". */
export function podTranscript(episode) {
  return episode.turns.map((t) => `${episode.hosts[t.host].first}: ${t.text}`).join("\n\n");
}

const flag = (argv, name) => {
  const i = argv.indexOf(name);
  const v = i < 0 ? undefined : argv[i + 1];
  return v && !v.startsWith("--") ? v : undefined;
};

async function ask(base, key, path, body) {
  const res = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "x-frontier-key": key, "user-agent": "botchelor-pod/1.0", ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(180_000),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

async function upload({ base, key, week, file, seconds }) {
  const form = new FormData();
  form.set("week", week);
  form.set("seconds", String(Math.round(seconds)));
  form.set("audio", new Blob([readFileSync(file)], { type: "audio/mpeg" }), "episode.mp3");
  const res = await fetch(`${base}/api/admin/pod/audio`, { method: "POST", headers: { "x-frontier-key": key, "user-agent": "botchelor-pod/1.0" }, body: form, signal: AbortSignal.timeout(300_000) });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, ...(data ?? {}) };
}

async function main() {
  const argv = process.argv.slice(2);
  const base = (process.env.CROWD_BASE || "https://botchelor.com").replace(/\/$/, "");
  const clips = process.env.CLIPS_DIR || join(homedir(), "BotchelorClips");
  const week = flag(argv, "--week") ?? defaultWeek();
  const key = adminKey();
  if (!key) throw new Error("no admin key (FRONTIER_PASSWORD or the keychain): the script is the show's to hand over");

  let got = await ask(base, key, `/api/admin/pod?week=${encodeURIComponent(week)}`);
  if (!got.ok) throw new Error(`the show wouldn't say where week ${week} stands (${got.status} ${got.data?.error ?? ""})`);
  let episode = got.data.episode;
  if (!episode || argv.includes("--rewrite")) {
    const wrote = await ask(base, key, "/api/admin/pod", { action: "script", week, ...(episode ? { again: true } : {}) });
    if (!wrote.ok) {
      // A quiet week is not a failure: there's nothing to talk about, so there's no episode.
      console.log(`No episode for ${week}: ${wrote.data?.message ?? wrote.status}`);
      if (wrote.data?.error !== "quiet_week") process.exitCode = 1;
      return;
    }
    episode = wrote.data.episode;
    got = { ...got, data: { ...got.data, estimate_seconds: wrote.data.estimate_seconds } };
  }
  if (episode.audio && !argv.includes("--rewrite") && !argv.includes("--again")) {
    console.log(`Week ${week} already has its audio (${base}${episode.path}). Pass --again to voice it again, or --rewrite for a new script.`);
    return;
  }

  const out = join(clips, "pod", week);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "script.json"), JSON.stringify(episode, null, 2));
  writeFileSync(join(out, "transcript.txt"), `${episode.title}\n\n${podTranscript(episode)}\n`);
  if (argv.includes("--dry")) {
    console.log(`${episode.title}\n\n${podTranscript(episode)}\n`);
    console.log(`The Botchelor Pod, ${episode.label} (${week}): ${episode.turns.length} turns, about ${Math.round((got.data.estimate_seconds ?? 0) / 60)} min. Nothing voiced (--dry).`);
    return;
  }

  const voices = podVoices(episode.hosts);
  const venice = process.env.SAY === "1" ? null : veniceKey();
  const tmp = join(out, `.turns-${process.pid}`);
  mkdirSync(tmp, { recursive: true });
  const files = [];
  let said = 0;
  try {
    for (const [i, turn] of episode.turns.entries()) {
      const words = podSayable(turn.text);
      if (!words) continue;
      const host = episode.hosts[turn.host];
      const mp3 = join(tmp, `${String(i).padStart(3, "0")}.mp3`);
      let done = false;
      for (let attempt = 0; venice && attempt < 2 && !done; attempt++) {
        try {
          await veniceLine(words, voices[turn.host], mp3, venice, POD_VOICE_SPEED);
          done = true;
        } catch (err) {
          if (attempt === 1) console.error(`turn ${i + 1}: Venice wouldn't (${String(err?.message ?? err).slice(0, 120)}); using say`);
        }
      }
      if (done) files.push(mp3);
      else {
        const m4a = join(tmp, `${String(i).padStart(3, "0")}.m4a`);
        sayLine(words, host.pronouns, m4a);
        files.push(m4a);
        said++;
      }
    }
    if (files.length < 10) throw new Error(`only ${files.length} turns came out voiced: not an episode`);
    const mp3 = join(out, "episode.mp3");
    execFileSync(process.env.FFMPEG || "ffmpeg", podJoinArgs(files, mp3, { title: episode.title, week }));
    const seconds = soundSeconds(mp3);
    if (!(seconds >= 30 && seconds <= POD_MAX_SECONDS)) throw new Error(`the episode came out ${seconds.toFixed(0)} s long: outside 30 s to ${POD_MAX_SECONDS} s`);
    console.log(`The Botchelor Pod: ${out}\n  "${episode.title}", ${episode.label}: ${files.length} turns, ${(seconds / 60).toFixed(1)} min, ${(statSync(mp3).size / 1e6).toFixed(1)} MB${said ? ` (${said} turns on say)` : ""}`);

    if (argv.includes("--upload")) {
      const sent = await upload({ base, key, week, file: mp3, seconds });
      console.log(sent.ok ? `  on the show: ${base}${sent.page}\n  feed: ${base}${sent.feed}` : `upload refused: ${sent.status} ${sent.error ?? ""} ${sent.message ?? ""}`);
      if (!sent.ok) process.exitCode = 1;
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err?.message ?? err);
    process.exit(1);
  });
}
