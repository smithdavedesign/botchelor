#!/usr/bin/env node
// The films of dates people bought (lib/bought-films.ts, docs/runbooks/payments.md "A film somebody bought"): asks the
// show for the next one, cuts it the way the daily clip is cut (short-film.mjs: 1080×1920, about a minute, Kokoro's voices
// at about a cent a film) and sends it back, until none waits or MAX_A_RUN are made. launchd runs it every ten minutes
// (scripts/crowd/install.sh); with nothing bought it is one request. By hand:
//   node scripts/clips/bought-films.mjs
//   CROWD_BASE (default https://botchelor.com), CHROMIUM_PATH, FFMPEG as daily-clip.mjs. The admin password is read when
//   it's needed (FRONTIER_PASSWORD, else the keychain), never written or printed.
// A film goes out with its real voices or not at all: with no Venice key, or one that stops halfway, the try is given
// back, and the show tells the house when a paid film has waited too long.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { adminKey } from "./daily-clip.mjs";

/** The most one run makes: about three minutes each, and the next run is ten minutes away. */
export const MAX_A_RUN = 4;
/** How far into the film its poster is: past the title card, on the first scene. */
export const POSTER_AT = 3.5;

/** Whether every line was said in the voices the page promises: not one on the Mac's own, when Venice stopped halfway. */
export const fitToSell = (voices) => voices === "Kokoro (Venice)";

/** ffmpeg's arguments for the poster. Pure. */
export const filmPosterArgs = ({ src, out, at = POSTER_AT }) => ["-y", "-loglevel", "error", "-ss", String(at), "-i", src, "-frames:v", "1", "-vf", "scale=720:-2", "-q:v", "4", out];

const headers = (key) => ({ "x-frontier-key": key, "user-agent": "botchelor-films/1.0" });

async function ask(base, key, body, send) {
  const res = await send(`${base}/api/admin/films`, { method: "POST", headers: { ...headers(key), "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  const answer = await res.json().catch(() => ({}));

  if (!res.ok || answer.ok === false) throw new Error(`${body.action}: ${answer.error ?? `http_${res.status}`}`);

  return answer;
}

async function deliver(base, key, { id, film, poster, seconds }, send) {
  const form = new FormData();

  form.set("id", id);
  form.set("seconds", seconds.toFixed(2));
  form.set("film", new Blob([readFileSync(film)], { type: "video/mp4" }), "film.mp4");
  form.set("poster", new Blob([readFileSync(poster)], { type: "image/jpeg" }), "poster.jpg");

  const res = await send(`${base}/api/admin/films`, { method: "POST", headers: headers(key), body: form, signal: AbortSignal.timeout(300_000) });
  const answer = await res.json().catch(() => ({}));

  if (!res.ok || answer.ok !== true) throw new Error(`upload: ${answer.error ?? `http_${res.status}`}`);
}

/** Cuts one date into `dir`: its film, its poster and its length. */
export async function cut(episode, { base, dir, log }) {
  const { makeShortFilm } = await import("./short-film.mjs");
  const made = await makeShortFilm(episode, { base, out: dir, log });

  if (!fitToSell(made.voices)) throw new Error(`no voices fit to sell (${made.voices ?? "none"}): is the Venice key there, and under its spending limit?`);

  const poster = join(dir, "poster.jpg");

  execFileSync(process.env.FFMPEG || "ffmpeg", filmPosterArgs({ src: made.film, out: poster }));

  return { film: made.film, poster, seconds: made.seconds };
}

/**
 * Makes every film that waits, up to MAX_A_RUN. A try that fails is given back with its reason, and the run goes on to the
 * next film. Returns { made, failed }: the dates' ids. `make` and `send`: tests pass their own.
 */
export async function makeBoughtFilms({ base, key, make = cut, send = fetch, max = MAX_A_RUN, log = (m) => console.error(m) }) {
  const made = [];
  const failed = [];

  for (let i = 0; i < max; i++) {
    const { film: next } = await ask(base, key, { action: "claim" }, send);

    if (!next) break;

    const dir = mkdtempSync(join(tmpdir(), "botchelor-bought-"));

    try {
      await deliver(base, key, { id: next.id, ...(await make(next.episode_id, { base, dir, log })) }, send);
      made.push(next.episode_id);
    } catch (err) {
      const why = String(err?.message ?? err).split("\n")[0].slice(0, 300);

      log(`film of ${next.episode_id} (try ${next.attempt}): ${why}`);
      failed.push({ episode: next.episode_id, why });
      await ask(base, key, { action: "failed", id: next.id, error: why }, send).catch((e) => log(`couldn't say so: ${e?.message ?? e}`));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  return { made, failed };
}

function emit(status, message) {
  try {
    execFileSync(join(homedir(), "ai-stack", "bin", "emit-event"), ["botchelor", "bought-films", "film", status, message], { stdio: "ignore", timeout: 5000 });
  } catch {
    /* no ai-stack */
  }
}

async function main() {
  const base = (process.env.CROWD_BASE || "https://botchelor.com").replace(/\/$/, "");
  const key = adminKey();

  if (!key) throw new Error("no admin password (FRONTIER_PASSWORD, or the keychain's vault/botchelor/FRONTIER_PASSWORD)");

  const { made, failed } = await makeBoughtFilms({ base, key });

  for (const id of made) {
    console.log(`${new Date().toISOString()} film made: ${base}/episodes/${id}`);
    emit("ok", `film made for a buyer: ${base}/episodes/${id}`);
  }
  for (const f of failed) emit("fail", `film of ${f.episode}: ${f.why}`);
  if (failed.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // No answer from the site (the Mac just woke, a deploy) is only logged: the next run is ten minutes away, and the show
  // itself says when a paid film has waited too long.
  main().catch((e) => {
    console.error(`${new Date().toISOString()} bought films: ${e?.message ?? e}`);
    process.exit(1);
  });
}
