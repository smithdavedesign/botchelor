// The short version of a date (2026-12-28): the day's clip as a film of about a minute, edited from what the show makes of
// the date instead of recorded off the theater. The recording it replaces ran 75 seconds of a phone's theater: a caption
// box over the speaker's own face, the chat and the player's buttons under it, five of twelve lines, and no ending. The
// home page's loop was eleven seconds of one frame of that.
//
// What it's cut from, all of it public on the date's own page (GET /api/episodes/<id>):
//   - the scenes drawn of the two of them (lib/date-film.ts), full frame, the camera moving to whoever is talking;
//   - each one's face for the line they say (lib/show-shots-shared.ts), small beside the caption;
//   - what each said to the camera, after the exchange it's about, as reality TV cuts to one: filmed, or their
//     confessional picture and their voice;
//   - how it ended, over the faces it left them with.
// A date with no scenes (nothing drawn, or the day's free pictures used up) shows whoever is talking, full frame, with
// their face for the line.
//
// The story (shortEdl): how the date opens, the moments drawn or the best line's, how it closes, then the ending. Every
// quoted word is the date's own, in whole sentences (episode-cut.mjs resolveBeats checks each against the date), and a
// jump in time dips to black under the act's name, so two lines never read as said back to back when they weren't. The
// caption is the words being said right now, part by part with the voice.
//
// The home page's loop (loopPlan) is its own little cut of the same film: a few moments, one whole sentence each, no
// sound, and never how it ended.
//
//   node scripts/clips/short-film.mjs <episode_id> --out <dir> [--silent]      (CROWD_BASE, SAY=1 as elsewhere)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expressionFor } from "../../lib/show-shots-shared.ts";
import { cliffArgs, CLIFF_FRAME, filmMedia, HEAD, setupLine, spice, tellsAfter, tellsEnding } from "./cliffhanger.mjs";
import { launchChromium } from "./daily-clip.mjs";
import { askForFilm, bestLineIndex, estimateSeconds, keepFor } from "./daily-episode.mjs";
import { beatSeconds, chunksOf, chunkTimes, endingLabel, fetchEpisodes, firstName, LEAD_IN, LEAD_OUT, pickText, resolveBeats, sentences, speak, VOICE_SPEED } from "./episode-cut.mjs";
import { listen, sayable, soundSeconds, veniceKey } from "./voice.mjs";

/**
 * The film's measures: about `target` seconds, lines cut to whole sentences of about `lines` characters (the first length
 * that fits; the last when none does), never a scrap under `floor`; at most `moments` exchanges.
 */
export const SHORT = { target: 74, lines: [125, 110, 95], floor: 24, moments: 4 };

/** A filmed confessional longer than this isn't cut in, seconds. */
const CONFESSIONAL_MAX_S = 8;

/**
 * How long things stay up, seconds: the title and the ending (at least: their voice may run longer), what's left of a
 * confessional after its last word, and the breath a line gets before a jump in time (`beat`) and before the ending
 * (`last`), on top of episode-cut's own.
 */
export const HOLD = { title: 2, ending: 4.4, confessional: 0.45, beat: 0.35, last: 0.6 };

/**
 * The home page's loop: `shots` moments, one sentence of `chars` (from, to) each, up for as long as it takes to read
 * (`perSecond` characters), between `min` and `max` seconds, about `total` in all.
 */
export const LOOP = { shots: 5, chars: [24, 72], perSecond: 17, min: 2.2, max: 3.8, total: 15 };

/** The whole frame, for the assembler (cliffhanger.mjs cliffArgs). */
const FULL = { x: 0, y: 0, w: CLIFF_FRAME.out.width, h: CLIFF_FRAME.out.height };

/* ------------------------------------------------------------------------------------------------------------------
 * The edit
 * ------------------------------------------------------------------------------------------------------------------ */

/** The date's spoken lines with their places in the transcript (pure). */
const spokenLines = (e) => (e.transcript ?? []).map((t, i) => ({ i, text: String(t?.dialogue ?? "").trim() })).filter((l) => l.text);

/**
 * The exchanges the film plays (pure), each two lines that follow one another, in the date's order: how it opens, how it
 * closes, and between them the best line's and the drawn scenes', as many as SHORT.moments allows and none sharing a
 * line with another. A date with neither gets the exchange at its middle. Throws under four spoken lines.
 */
export function pickMoments(e) {
  const lines = spokenLines(e);

  if (lines.length < 4) throw new Error(`the date has ${lines.length} spoken lines; its short version needs 4`);
  const last = lines.length - 2;
  const taken = [0, last];
  const free = (p) => p > 0 && p < last && taken.every((t) => Math.abs(t - p) >= 2);
  const placeOf = (i) => lines.findIndex((l) => l.i >= i);
  const best = bestLineIndex(e);

  const want = [
    // The best line is an answer: it plays after the line it answers.
    ...(best === null ? [] : [placeOf(best) - 1]),
    ...(e.film?.scenes ?? []).map((s) => placeOf(s?.line_at ?? 0)),
  ];

  for (const p of [...want, Math.round(last / 2)]) if (taken.length < SHORT.moments && free(p)) taken.push(p);

  return taken.sort((x, y) => x - y).map((p) => [lines[p].i, lines[p + 1].i]);
}

/** A sentence that leans on the one before it: "Because I can help with either". */
const LEANS = /^["“‘']?(?:because|or|plus|then|though|which)\b/i;

/**
 * Which whole sentences of a line the film keeps (pure), or null for all of it: a run with no gap, so nothing reads as
 * said back to back that wasn't. It grows from the opening ("head"), from the close ("tail"), or back from the sentence
 * that holds `focus` (the best line), while it stays within `max` characters or is still a scrap. A closing sentence that
 * leans on the one before it, with no room for both, gives way to that one.
 */
export function excerpt(text, { from = "head", focus = null, max = SHORT.lines[0] } = {}) {
  const all = sentences(text);

  if (all.join(" ").length <= max) return null;
  const held = focus ? keepFor(text, focus) : [];
  const keep = held.length ? [...held] : [from === "head" ? 0 : all.length - 1];
  const size = (ids) => ids.map((i) => all[i]).join(" ").length;
  const backward = held.length > 0 || from === "tail";

  for (;;) {
    const before = keep[0] - 1;
    const after = keep.at(-1) + 1;
    const next = backward ? (before >= 0 ? [before, ...keep] : null) : after < all.length ? [...keep, after] : null;

    if (!next) break;

    if (size(next) > max && size(keep) >= SHORT.floor) {
      if (!held.length && keep.length === 1 && backward && LEANS.test(all[keep[0]])) {
        keep.splice(0, 1, before);
        continue;
      }

      break;
    }

    keep.splice(0, keep.length, ...next);
  }

  return keep;
}

/** The sentence of a line that says the most of `words` (pure), or null when none says any. */
export function sentenceAbout(text, words) {
  const hits = sentences(text).map((s) => ({ s, n: words.filter((w) => tellingWords(s).has(w)).length }));
  const most = hits.reduce((m, h) => (h.n > (m?.n ?? 0) ? h : m), null);

  return most?.s ?? null;
}

/** The act a line is in, by the name the page gives it ("act 2: The challenge. Teo offers…"), or null. */
export function actNameOf(e, line) {
  const act = e.transcript?.[line]?.act ?? 0;
  const said = (e.scenes ?? []).map((s) => /^act (\d+): ([^.]+)\./.exec(String(s ?? ""))).find((m) => m && Number(m[1]) === act + 1);

  return said ? said[2].trim() : null;
}

const NOT_TELLING = new Set("about after again always another aren't because before being can't could couldn't didn't doesn't don't every first going hasn't haven't having isn't makes making maybe might never other person really second should something still their there these thing things think those though through until wanted wasn't where which while without won't would wouldn't you're".split(" "));

/** The words of a text that say what it's about (pure): five letters or more, none of the everyday ones, without their endings ("swayed" and "swaying" are one). */
const tellingWords = (text) =>
  new Set(
    (String(text ?? "").toLowerCase().replace(/’/g, "'").match(/[\p{L}']{5,}/gu) ?? [])
      .map((w) => w.replace(/'s$/, ""))
      .filter((w) => w.length >= 5 && !NOT_TELLING.has(w))
      .map((w) => w.replace(/(?:ing|ed|es|s)$/, "")),
  );

/** A diary line without the speaker's own name in front ("Marisol Pine: Teo gave me an order"), which a few were saved with (pure). */
const unsigned = (line, name) => (line.startsWith(`${name}: `) ? line.slice(name.length + 2) : line).trim();

/**
 * What each of the two said to the camera about the date (pure), from their public diary line: their filmed clip when it's
 * short enough, else the line's first whole sentences over their confessional picture. None for somebody with neither.
 */
export function confessionalsOf(e) {
  return (e.characters ?? []).slice(0, 2).flatMap((c, at) => {
    const side = at === 0 ? "a" : "b";
    const diary = unsigned(String((e.diary ?? []).find((d) => d.character_id === c.id)?.line ?? "").trim(), c.name);

    if (!diary) return [];
    const filmed = (e.film?.confessionals ?? []).find((f) => f?.character_id === c.id && f.src && String(f.line ?? "").trim() && f.seconds > 0 && f.seconds <= CONFESSIONAL_MAX_S);

    if (filmed) return [{ side, line: unsigned(filmed.line.trim(), c.name), clip: { src: filmed.src, seconds: filmed.seconds } }];

    if (!c.shots?.confessional) return [];

    return [{ side, line: pickText(diary, excerpt(diary)), clip: null }];
  });
}

/**
 * Where the confessionals go (pure): each after the exchange it shares the most telling words with (`after`: that
 * exchange's place in `moments`; the later of two that share as many), one an exchange. `about`: those words, so that
 * exchange keeps the sentences they're in. One that says how things went, or matches nothing, waits for the last exchange.
 */
export function placeConfessionals(e, moments) {
  const said = moments.map((pair) => tellingWords(pair.map((i) => e.transcript[i].dialogue).join(" ")));
  const names = tellingWords((e.characters ?? []).map((c) => c.name).join(" "));
  const used = new Set();
  const out = [];

  for (const c of confessionalsOf(e)) {
    const words = [...tellingWords(c.line)].filter((w) => !names.has(w));
    const telling = tellsEnding(c.line) || tellsAfter(c.line);
    const shared = said.map((s) => words.filter((w) => s.has(w)));
    const match = telling ? -1 : shared.reduce((m, hits, i) => (hits.length > 0 && !used.has(i) && (m < 0 || hits.length >= shared[m].length) ? i : m), -1);
    const after = match >= 0 ? match : moments.length - 1;
    used.add(after);
    out.push({ after, side: c.side, telling, about: match >= 0 ? shared[match] : [], line: c.line, clip: c.clip });
  }

  return out;
}

/** The picture behind a line (pure): the scene drawn at it or last before it, else the first; null with no scenes. */
export function sceneFor(e, line) {
  const scenes = (e.film?.scenes ?? []).filter((s) => s?.src);

  if (!scenes.length) return null;

  return (scenes.filter((s) => (s.line_at ?? 0) <= line).at(-1) ?? scenes[0]).src;
}

/** How a date that ended this way left them: the first of these faces that's been drawn (lib/show-shots-shared.ts), else their portrait. */
const ENDING_FACES = {
  second_date: ["rose", "smitten", "laughing"],
  close_friends: ["laughing", "smug"],
  friends: ["laughing", "smug"],
  disaster: ["heartbroken", "unimpressed"],
};

/** The faces the ending plays over (pure), in the two's order. */
export const endingFaces = (e) => (e.characters ?? []).slice(0, 2).map((c) => (ENDING_FACES[e.ending] ?? []).map((k) => c.shots?.[k]).find(Boolean) ?? c.portrait ?? null);

/**
 * The film's edit decision list (pure), for episode-cut's resolveBeats: the title over the first scene, the exchanges with
 * their confessionals, and how it ended. Fitted to about SHORT.target seconds: tighter lines first, then an exchange
 * goes, the latest that isn't the opening, the close or the best line's.
 */
export function shortEdl(e) {
  const [a, b] = (e.characters ?? []).map((c) => firstName(c.name));
  const ended = endingLabel(e);

  if (!ended) throw new Error("the date has no ending yet");
  const best = bestLineIndex(e);
  const all = pickMoments(e);

  const build = (moments, max) => {
    const booth = placeConfessionals(e, moments);
    let act = null;

    /** The act's name when this exchange is the first of it. */
    const newAct = (i) => {
      const name = actNameOf(e, i);
      const said = name === act ? null : name;
      act = name;

      return said;
    };

    return [
      { kind: "title", title: `${a} × ${b}`, kicker: setupLine(e), sub: e.title ?? null, say: `${a} and ${b}. ${setupLine(e)}.`, secs: HOLD.title },
      ...moments.flatMap(([ask, answer], m) => {
        const about = booth.filter((c) => c.after === m).flatMap((c) => c.about);
        const keepOf = (i, from) => excerpt(e.transcript[i].dialogue, { from, focus: i === best ? e.best_line : sentenceAbout(e.transcript[i].dialogue, about), max });
        const line = (i, from) => ({ kind: "line", line: i, keep: keepOf(i, from), moment: m, label: firstName(e.characters[e.transcript[i].side === "a" ? 0 : 1]?.name) });
        const closes = m === moments.length - 1;

        return [
          { ...line(ask, m === 0 ? "head" : "tail"), opens: true, act: newAct(ask) },
          line(answer, closes ? "tail" : "head"),
          ...booth.filter((c) => c.after === m).map((c) => ({ kind: "diary", side: c.side, said: c.line, clip: c.clip, telling: c.telling, moment: m, label: `${c.side === "a" ? a : b} · confessional` })),
        ];
      }),
      { kind: "reveal", say: `How did it end? ${ended}.`, secs: HOLD.ending },
    ];
  };

  const seconds = (segments) =>
    filmBeats(e, segments).reduce((sum, beat, i) => sum + (segments[i].clip?.seconds ?? segments[i].secs ?? estimateSeconds(beat.text)), 0);

  /** The longest lines these exchanges fit the target with, or the tightest there are. */
  const fitted = (moments) => {
    const cuts = SHORT.lines.map((max) => build(moments, max));

    return cuts.find((segments) => seconds(segments) <= SHORT.target) ?? cuts.at(-1);
  };

  let moments = all;
  let segments = fitted(moments);

  while (seconds(segments) > SHORT.target && moments.length > 2) {
    const drop = moments.map((pair, m) => ({ m, pair })).filter(({ m, pair }) => m > 0 && m < moments.length - 1 && !pair.includes(best)).at(-1);

    if (!drop) break;
    moments = moments.filter((_, m) => m !== drop.m);
    segments = fitted(moments);
  }

  return { name: `${a} × ${b}`, episodes: [e.id], segments };
}

/** The film's beats (pure): episode-cut's, with a confessional's words as they're said in it (confessionalsOf). */
export const filmBeats = (e, segments) => resolveBeats({ segments }, [e]).map((beat, i) => (segments[i].said ? { ...beat, text: segments[i].said } : beat));

/** Somebody's face for a line (pure): the one drawn for what the line feels (lib/show-shots-shared.ts), else their portrait. */
const faceFor = (c, line) => c?.shots?.[expressionFor(line)] ?? c?.portrait ?? null;

/**
 * The picture and the camera of each beat (pure), in order: {kind, src, camera, dip}. A "scene" is a picture of its own; a
 * "pair" is the two of them side by side (`faces`), under the ending and under the title of a date nothing was drawn for.
 * The first line over a scene has it wide; the next ones move in on whoever's talking (the first of the two is drawn on
 * the left), closer each time, so a scene that stays up isn't one frame. With no scene it's whoever's talking (`solo`).
 * A beat that opens a moment comes up from black.
 */
export function filmShots(e, segments) {
  const two = (e.characters ?? []).slice(0, 2);
  const uses = new Map();

  return segments.map((s, i) => {
    if (s.kind === "diary") {
      if (s.clip) return { kind: "clip", src: s.clip.src };

      return { kind: "scene", src: two[s.side === "a" ? 0 : 1].shots.confessional, camera: { zoom: [1, 1.06] }, solo: true };
    }

    if (s.kind === "reveal") return { kind: "pair", faces: endingFaces(e), camera: { zoom: [1, 1.05] }, dip: true };
    const line = s.kind === "title" ? segments.find((x) => x.kind === "line").line : s.line;
    const { side } = e.transcript[line];
    const scene = sceneFor(e, line);
    const dip = s.opens === true && i > 1;

    if (!scene) {
      if (s.kind === "title") return { kind: "pair", faces: two.map((c) => c.shots?.glam ?? c.portrait ?? null), camera: { zoom: [1, 1.05] } };

      return { kind: "scene", src: faceFor(two[side === "a" ? 0 : 1], e.transcript[line]), camera: { zoom: [1.02, 1.1] }, dip, solo: true };
    }

    const used = uses.get(scene) ?? 0;
    uses.set(scene, used + 1);

    // The title and the first line after it are one move over the same wide picture.
    if (s.kind === "title") return { kind: "scene", src: scene, camera: { zoom: [1, 1.04] } };

    if (i === 1) return { kind: "scene", src: scene, camera: { zoom: [1.04, 1.1] } };

    if (used === 0) return { kind: "scene", src: scene, camera: { zoom: [1, 1.08] }, dip };
    const near = Math.min(3, used) * 0.05;
    const to = side === "b" ? 1 : -1;

    return { kind: "scene", src: scene, camera: { across: [0.5 + to * 0.08, 0.5 + to * 0.3], zoom: [1.04 + near, 1.12 + near] }, dip };
  });
}

/**
 * The home page's loop (pure): up to LOOP.shots of the film's beats, in its order, one whole sentence each and the seconds
 * it takes to read ({at: the beat's index, text, secs}). A sentence with some life in it wins (a question, an exclamation,
 * shade or heat), and none that says how it ended: not from the last exchange while there's enough without it, never a
 * confessional that tells.
 */
export function loopPlan(segments, beats) {
  const close = Math.max(...segments.map((s) => s.moment ?? 0));

  const readable = ([min, max]) =>
    segments.flatMap((s, at) => {
      if ((s.kind !== "line" && s.kind !== "diary") || s.telling) return [];
      const fits = sentences(sayable(beats[at].text)).filter((t) => t.length >= min && t.length <= max && !tellsEnding(t));
      const life = (t) => spice(t) * 3 + (/[?!]["”’')]*$/.test(t) ? 2 : 0) + Math.min(t.length, 50) / 50 + (s.kind === "diary" ? 2 : 0);
      const text = fits.sort((x, y) => life(y) - life(x))[0];

      return text ? [{ at, text, life: life(text), last: s.moment === close }] : [];
    });

  let found = readable(LOOP.chars);

  if (found.length < 3) found = readable([LOOP.chars[0] / 2, LOOP.chars[1] * 1.6]);
  const early = found.filter((f) => !f.last);
  let picked = early.length >= 3 ? early : found;
  const secs = (t) => Math.round(Math.min(LOOP.max, Math.max(LOOP.min, t.length / LOOP.perSecond)) * 100) / 100;
  const total = () => picked.reduce((sum, f) => sum + secs(f.text), 0);

  // The least alive go first, but never the opening: it's the poster, and where the story starts.
  while (picked.length > LOOP.shots || (picked.length > 3 && total() > LOOP.total)) {
    const dullest = picked.slice(1).reduce((m, f) => (f.life < m.life ? f : m));
    picked = picked.filter((f) => f !== dullest);
  }

  return picked.map((f) => ({ at: f.at, text: f.text, secs: secs(f.text) }));
}

/* ------------------------------------------------------------------------------------------------------------------
 * The frame
 * ------------------------------------------------------------------------------------------------------------------ */

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const url = (src, base) => (src ? esc(new URL(src, base).href) : "");

const STYLE = `<style>
*{box-sizing:border-box;margin:0}
html,body{width:${CLIFF_FRAME.css.width}px;height:${CLIFF_FRAME.css.height}px;overflow:hidden;background:transparent}
body{font-family:Inter,system-ui,sans-serif;color:#fff;position:relative}
.shade{position:absolute;left:0;right:0;bottom:0;height:56%;background:linear-gradient(180deg,rgba(12,5,16,0) 0%,rgba(12,5,16,.5) 42%,rgba(12,5,16,.9) 100%)}
.shade.top{top:0;bottom:auto;height:20%;background:linear-gradient(0deg,rgba(12,5,16,0) 0%,rgba(12,5,16,.6) 100%)}
.act{position:absolute;top:24px;left:0;right:0;text-align:center;font-family:Fraunces,Georgia,serif;font-style:italic;font-weight:600;font-size:20px;text-shadow:0 1px 8px rgba(0,0,0,.7)}
.rec{position:absolute;top:24px;left:22px;display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;letter-spacing:.14em}
.rec i{width:10px;height:10px;border-radius:50%;background:#ff3b3b}
.line{position:absolute;left:20px;right:20px;top:528px;display:flex;gap:13px;align-items:flex-start}
.face{flex:none;width:58px;height:58px;border-radius:50%;object-fit:cover;object-position:50% 12%;border:2px solid #fff;background:#2a1433}
.who{font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#ffb3cb;margin-bottom:4px;text-shadow:0 1px 6px rgba(0,0,0,.8)}
.said{font-size:23px;font-weight:600;line-height:1.28;text-wrap:balance;text-shadow:0 1px 10px rgba(0,0,0,.75)}
.line.big{top:auto;bottom:146px}
.line.big .said{font-size:26px;line-height:1.24}
.title{position:absolute;left:24px;right:24px;top:500px;text-align:center}
.title .who{margin-bottom:8px}
.title h1{font-family:Fraunces,Georgia,serif;font-weight:700;font-size:44px;line-height:1.05;text-shadow:0 2px 16px rgba(0,0,0,.75)}
.title .sub{margin-top:9px;font-size:16px;font-weight:600;color:#ffe3ee;text-shadow:0 1px 8px rgba(0,0,0,.8)}
</style>`;

const frame = (body) => `${HEAD}${STYLE}</head><body>${body}</body></html>`;

/**
 * The words over a picture (pure), transparent everywhere else: whose they are, their face for them, and the act or the
 * REC light at the top. `big` is the loop's: read at a phone's width inside a phone, and clear of the last fifth, where
 * the home page has its "Watch" button (app/ux/front.css .home-clip-tap).
 */
export function captionHtml({ who, face = null, text, act = null, rec = false, big = false }, { base }) {
  return frame(
    `<div class="shade"></div>${act || rec ? '<div class="shade top"></div>' : ""}${act ? `<p class="act">${esc(act)}</p>` : ""}${rec ? '<p class="rec"><i></i>REC</p>' : ""}` +
      `<div class="line${big ? " big" : ""}">${face ? `<img class="face" src="${url(face, base)}" alt="">` : ""}<div><p class="who">${esc(who)}</p><p class="said">${esc(text)}</p></div></div>`,
  );
}

/** The title over the first scene (pure): who, which date of theirs, and what the date is called. */
export function titleHtml(beat) {
  return frame(`<div class="shade"></div><div class="title"><p class="who">${esc(beat.kicker)}</p><h1>${esc(beat.title)}</h1>${beat.sub ? `<p class="sub">${esc(beat.sub)}</p>` : ""}</div>`);
}

/** The two of them side by side (pure), for under the ending and the title. */
export function pairHtml(faces, { base }) {
  const tile = (src) => `<div class="tile">${src ? `<img src="${url(src, base)}" alt="">` : ""}</div>`;

  return `${HEAD}<style>*{box-sizing:border-box;margin:0}html,body{width:405px;height:720px;overflow:hidden;background:#140a18}
.two{position:absolute;inset:0;display:flex;gap:3px;background:#140a18}.tile{flex:1;position:relative;overflow:hidden;background:#2a1433}.tile img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 20%}</style></head><body><div class="two">${faces.map(tile).join("")}</div></body></html>`;
}

/** The words over the ending (pure): the question, then (`told`) how it ended, and that it's all made up. */
export function revealHtml(beat, { told }) {
  return frame(
    `<div class="shade"></div><div class="title"><p class="who">How did it end?</p>${told ? `<h1>${esc(beat.title)}</h1><p class="sub">botchelor.com</p><p class="fine" style="margin-top:12px;font-size:11px;color:#d9c4e6">AI characters · AI-generated fiction</p>` : ""}</div>`,
  );
}

/* ------------------------------------------------------------------------------------------------------------------
 * Rendering
 * ------------------------------------------------------------------------------------------------------------------ */

/** How long each part of a caption is up (pure), as the voice says it (`spoken` seconds, or no voice), `seconds` in all to the last frame. */
export function captionTimes(parts, spoken, seconds) {
  const times = chunkTimes(parts, spoken || seconds - LEAD_IN - LEAD_OUT, seconds);
  const over = times.reduce((sum, t) => sum + t, 0) / seconds;

  return times.map((t) => t / over);
}

/** How loud every voice is brought to before they're mixed, in LUFS: two of Kokoro's voices were 5 apart. */
const VOICE_LUFS = -16;

/** The sound of `file` between `from` and `to` seconds as a new file beside it, brought to VOICE_LUFS. */
function voiceOf(file, { from, to, loud }) {
  const cut = `${file}.wav`;
  const gain = loud === null ? 0 : Math.max(-9, Math.min(9, VOICE_LUFS - loud));
  execFileSync(process.env.FFMPEG || "ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-vn", "-af", `atrim=${Math.max(0, from).toFixed(3)}:${to.toFixed(3)},asetpts=PTS-STARTPTS,volume=${gain.toFixed(1)}dB,alimiter=limit=0.9`, cut]);

  return cut;
}

/**
 * Who spoke, from the lines' sound files (null: a line with none), as speak() left them: Kokoro's are MP3s, macOS's are
 * M4As. Venice can stop halfway (its key's spending limit), and the rest are then macOS's: that's said, so nobody sells it.
 */
export function voicesBy(files) {
  const all = files.filter(Boolean);
  const spare = all.filter((f) => f.endsWith(".m4a")).length;

  return !spare ? "Kokoro (Venice)" : spare === all.length ? "macOS say" : `Kokoro (Venice), ${spare} of ${all.length} lines on macOS say`;
}

/**
 * How long each beat is up (pure), seconds. `voices`: how long each beat's own voice runs (0 with none). `clips`: a filmed
 * confessional's {seconds, to}, its length and where its last word ends; null for the rest.
 */
export function beatLengths(segments, beats, { voices, clips, silent = false }) {
  return beats.map((b, i) => {
    const s = segments[i];

    if (clips[i]) return Math.min(clips[i].seconds, clips[i].to + HOLD.confessional);
    const own = silent && s.kind !== "title" && s.kind !== "reveal" ? estimateSeconds(b.text) : beatSeconds(b, voices[i]);
    const next = segments[i + 1];

    return own + (next?.kind === "reveal" ? HOLD.last : next?.opens && s.kind !== "title" ? HOLD.beat : 0);
  });
}

/**
 * Makes a date's short version into `out`: film.mp4 (1080×1920, its voices), loop.mp4 (the home page's moments, no sound)
 * and edl.json. `silent`: no voices, each line up for as long as it would take to say. Returns {film, loop, seconds,
 * loopSeconds, voices, scenes, filmed}: `voices` names who spoke (null when silent), `scenes` counts the drawn scenes in
 * it, `filmed` the filmed confessionals.
 */
export async function renderShortFilm(e, { base, out, silent = false, log = (m) => console.error(m) }) {
  const edl = shortEdl(e);
  const { segments } = edl;
  const beats = filmBeats(e, segments);
  mkdirSync(out, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), "botchelor-film-"));

  try {
    // The pictures, each fetched once. One that can't be had leaves the dark behind the words, never fails the film.
    const files = new Map();
    const shots = filmShots(e, segments);

    for (const s of shots) {
      if (!s.src || files.has(s.src)) continue;
      const file = await filmMedia(s.src, { base, dir: tmp, name: `shot${files.size}`, want: s.kind === "clip" ? "clip" : "scene" });

      if (!file) log(`short film: ${s.src} couldn't be fetched`);
      files.set(s.src, file);
    }

    const key = silent || process.env.SAY === "1" ? null : veniceKey();
    const voices = [];
    const spoken = [];

    for (const [i, beat] of beats.entries()) {
      const said = silent || segments[i].clip ? null : await speak(beat, join(tmp, `v${i}`), key, log, VOICE_SPEED);
      const heard = said && listen(said);

      spoken.push(said);
      voices.push(heard ? voiceOf(said, { ...heard, from: heard.from - 0.03, to: heard.to + 0.08 }) : null);
    }

    const voiceSeconds = voices.map((v) => (v ? soundSeconds(v) : 0));

    // A confessional's own voice is in its clip.
    const clips = segments.map((s, i) => {
      const file = s.clip && files.get(s.clip.src);

      if (!s.clip) return null;

      if (!file) return { seconds: s.clip.seconds, to: s.clip.seconds };
      const heard = listen(file);

      if (!silent) voices[i] = voiceOf(file, { from: 0, to: heard.seconds, loud: heard.loud });

      return heard;
    });

    const seconds = beatLengths(segments, beats, { voices: voiceSeconds, clips, silent });
    const total = seconds.reduce((sum, s) => sum + s, 0);
    const starts = seconds.map((_, i) => seconds.slice(0, i).reduce((sum, s) => sum + s, 0));

    const { chromium } = await import("playwright-core");
    const browser = await launchChromium(chromium);
    const dark = join(tmp, "dark.png");
    const tops = [];
    const loopTops = [];
    const loop = loopPlan(segments, beats);

    try {
      const page = await browser.newPage({ viewport: CLIFF_FRAME.css, deviceScaleFactor: CLIFF_FRAME.scale });

      const draw = async (html, path, omitBackground = true) => {
        await page.setContent(html, { waitUntil: "load", timeout: 90_000 });
        await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r))))]));
        await page.screenshot({ path, omitBackground });
      };

      await draw(`<!doctype html><body style="margin:0;background:#0c0510"></body>`, dark, false);

      for (const [i, s] of shots.entries()) {
        if (s.kind !== "pair") continue;
        s.file = join(tmp, `pair${i}.png`);
        await draw(pairHtml(s.faces, { base }), s.file, false);
      }

      // What goes with the words: whose they are, and their face for the line when the picture behind isn't it already.
      const faceOf = (i) => {
        const s = segments[i];

        if (s.kind === "diary") return { who: s.label, rec: true };
        const line = e.transcript[s.line];

        return { who: s.label, face: shots[i].solo ? null : faceFor(e.characters[line.side === "a" ? 0 : 1], line) };
      };

      for (const [i, beat] of beats.entries()) {
        const s = segments[i];

        if (s.kind === "title") {
          await draw(titleHtml(beat), join(tmp, `t${i}.png`));
          tops.push({ file: join(tmp, `t${i}.png`), secs: seconds[i] });
          continue;
        }

        const parts = s.kind === "reveal" ? ["How did it end?", beat.title] : chunksOf(sayable(beat.text) || beat.text);
        const times = s.kind === "reveal" && !voices[i] ? [1.3, seconds[i] - 1.3] : captionTimes(parts, clips[i]?.to ?? voiceSeconds[i], seconds[i]);

        for (const [k, text] of parts.entries()) {
          const path = join(tmp, `t${i}-${k}.png`);
          await draw(s.kind === "reveal" ? revealHtml(beat, { told: k > 0 }) : captionHtml({ ...faceOf(i), text, act: s.opens ? s.act : null }, { base }), path);
          tops.push({ file: path, secs: times[k] });
        }
      }

      for (const [k, moment] of loop.entries()) {
        const path = join(tmp, `l${k}.png`);
        await draw(captionHtml({ ...faceOf(moment.at), text: moment.text, big: true }, { base }), path);
        loopTops.push({ file: path, secs: moment.secs });
      }
    } finally {
      await browser.close();
    }

    const fileOf = (s) => s.file ?? files.get(s.src);
    const film = join(out, "film.mp4");
    execFileSync(
      process.env.FFMPEG || "ffmpeg",
      cliffArgs({
        background: dark,
        faces: [],
        area: FULL,
        shots: shots.map((s, i) => ({ kind: s.kind === "clip" ? "clip" : "scene", file: fileOf(s), at: starts[i], secs: seconds[i], camera: s.camera, dip: s.dip })).filter((s) => s.file),
        tops,
        voices: voices.map((file, i) => (file ? { file, at: starts[i] + (segments[i].clip ? 0 : LEAD_IN) } : null)),
        total,
        out: film,
      }),
    );

    // The loop: the same pictures with a quicker move, each up for as long as its sentence takes to read.
    const loopFile = join(out, "loop.mp4");
    const loopSeconds = loop.reduce((sum, m) => sum + m.secs, 0);
    let at = 0;

    const loopShots = loop.map((m) => {
      const s = shots[m.at];
      const shot = { kind: s.kind, file: fileOf(s), at, secs: m.secs, camera: s.camera && { ...s.camera, zoom: [1.02, 1.12] } };
      at += m.secs;

      return shot;
    });

    execFileSync(process.env.FFMPEG || "ffmpeg", cliffArgs({ background: dark, faces: [], area: FULL, shots: loopShots.filter((s) => s.file), tops: loopTops, voices: [], total: loopSeconds, out: loopFile }));

    writeFileSync(join(out, "edl.json"), JSON.stringify({ ...edl, shots: shots.map(({ file: _file, ...s }) => s), loop, seconds }, null, 2) + "\n");

    return {
      film,
      loop: loopFile,
      seconds: total,
      loopSeconds,
      voices: silent ? null : voicesBy(spoken),
      scenes: new Set(shots.filter((s) => s.kind === "scene" && !s.solo).map((s) => s.src)).size,
      filmed: segments.filter((s) => s.clip).length,
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * The short version of one aired public date, into `out`: the site is asked to film it first (askForFilm: the scenes are
 * free, the confessionals within that feature's own ceilings, and nothing is made twice), then it's cut from what there
 * is. Returns renderShortFilm's answer.
 */
export async function makeShortFilm(id, { base, out, silent = false, log = (m) => console.error(m) }) {
  const asked = await askForFilm(id, base).catch((err) => ({ ok: false, why: err?.message ?? String(err) }));

  if (asked.why) log(`short film: ${asked.why}`);
  else if (asked.made) log(`short film: ${asked.made}`);
  const [e] = await fetchEpisodes([id], base);

  return renderShortFilm(e, { base, out, silent, log });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = process.argv[2];
  const at = process.argv.indexOf("--out");

  if (!id || id.startsWith("--") || at < 0 || !process.argv[at + 1]) {
    console.error("usage: node scripts/clips/short-film.mjs <episode_id> --out <dir> [--silent]");
    process.exit(1);
  }

  const base = (process.env.CROWD_BASE || "https://botchelor.com").replace(/\/$/, "");
  makeShortFilm(id, { base, out: process.argv[at + 1], silent: process.argv.includes("--silent") })
    .then((made) => console.log(`Short film: ${made.film} (${made.seconds.toFixed(1)} s), ${made.loop} (${made.loopSeconds.toFixed(1)} s); ${made.scenes} scenes drawn, ${made.filmed} confessionals filmed; voices: ${made.voices ?? "none"}`))
    .catch((err) => {
      console.error(err?.message ?? err);
      process.exit(1);
    });
}
