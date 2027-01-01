#!/usr/bin/env node
/**
 * node scripts/town-sound-check.mjs: the walkable town's sound (app/town/TownSound.ts, lib/town-sound.ts) in a real
 * browser, against the production build. It listens to what the page sends to the speakers, which are muted:
 *
 *   a street makes no sound, and makes nothing that could, until the button is pressed → pressed, the air is heard,
 *   quietly, and nothing throws → walking, a foot comes down about once a tile, and not when you stand → by the sea,
 *   at the fountain, in a storm and late at night, each is heard where it should be and not on a quiet street → nothing
 *   is loud enough to clip → pressed again it is silent → left on, it is on again on the next visit once the page is
 *   touched, by a key or by one tap of a finger → coming in by a door with the sound on, its bell is heard whole → a
 *   small phone's bar keeps the signs it had, and the switch is in Your figure there.
 *
 * Nobody can hear through this script. With SAMPLES=<folder> it saves what it heard in each place (WebM, about 12
 * seconds: standing, walking, standing) and a picture of each (its spectrogram), for ears and eyes.
 *
 *   CHROMIUM_PATH=… node scripts/town-sound-check.mjs            # SKIP_BUILD=1 to reuse .next
 *   BASE=https://botchelor.com CHROMIUM_PATH=… node scripts/town-sound-check.mjs   # the live town: it only reads
 *
 * Against BASE nothing is built or started and nothing is written: the script opens streets, presses the Sound button
 * and keeps its choices in its own browser, as any visitor's are.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { appEnv, build, FFMPEG, freePort, ROOT, startApp, startShowrunner, stopApp } from "./harness.mjs";

const DATA_DIR = join(ROOT, ".data", "town-sound");
const SAMPLES = process.env.SAMPLES ? resolve(process.env.SAMPLES) : null;
const BASE = process.env.BASE ? process.env.BASE.replace(/\/$/, "") : null;
const TILE = 48;
const MAP = "89x78";
const WIDE = { viewport: { width: 1280, height: 900 } };
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };

/** Where to listen from (tiles on the town's map, lib/town-world.ts), at what hour of the visitor's clock, under what sky. */
const SCENES = [
  // Old Town's newsstand: the cobbled street runs south from it, with nobody standing on it.
  { name: "quiet-street", slug: "old-town", tile: [60, 9], hour: 14, weather: "clear", keys: ["ArrowDown", "ArrowUp"] },
  { name: "boardwalk-by-the-sea", slug: "the-docks", tile: [61, 60], hour: 8, weather: "clear" },
  { name: "fountain", slug: "the-front", tile: [47, 47], hour: 14, weather: "clear" },
  { name: "grass-late-at-night", slug: "old-town", tile: [72, 2], hour: 1, weather: "clear" },
  { name: "rain", slug: "old-town", tile: [60, 9], hour: 14, weather: "rain", keys: ["ArrowDown", "ArrowUp"] },
  { name: "storm", slug: "old-town", tile: [60, 9], hour: 14, weather: "storm", keys: ["ArrowDown", "ArrowUp"] },
  // A room: you start on its mat, by the door, and the room is above you.
  { name: "inside-the-arcade", slug: "neon-mile", room: "arcade", hour: 14, weather: "rain", keys: ["ArrowUp", "ArrowDown"] },
];

let failures = 0;

const assert = (ok, what) => {
  console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);

  if (!ok) failures += 1;
};

/**
 * Put in every page before its own script: whatever is connected to the speakers is also connected to a meter and to a
 * recorder's input, every AudioContext made is counted, and so is every sound that plays once (a step, thunder).
 */
function tap() {
  const heard = { made: 0, taps: [], once: 0, opening: null };
  const Real = window.AudioContext;
  const connect = AudioNode.prototype.connect;
  const start = AudioBufferSourceNode.prototype.start;

  window.__heard = heard;
  window.AudioContext = class extends Real {
    constructor(...a) {
      super(...a);
      heard.made += 1;
    }
  };
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode) {
      const meter = this.context.createAnalyser();
      const stream = this.context.createMediaStreamDestination();

      meter.fftSize = 2048;
      connect.call(this, meter);
      connect.call(this, stream);
      heard.taps.push({ meter, stream, ctx: this.context });

      // The first seconds, recorded: a bell rung as the page opens is over before anything outside the page could
      // start to listen, and the page is too busy opening to be asked in time. The recorder isn't.
      const early = new MediaRecorder(stream.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 128_000 });
      const parts = [];

      early.ondataavailable = (e) => parts.push(e.data);
      early.onstop = () => {
        heard.opening = new Blob(parts, { type: "audio/webm" });
      };

      early.start();
      setTimeout(() => early.stop(), 2500);
    }

    return connect.call(this, to, ...rest);
  };

  AudioBufferSourceNode.prototype.start = function (...a) {
    if (!this.loop) heard.once += 1;

    return start.apply(this, a);
  };
}

/** What reaches the speakers over some seconds, in decibels below full scale: all of it, its loudest moment, and three bands. */
const listen = (p, seconds) =>
  p.evaluate(async (seconds) => {
    const t = window.__heard.taps[0];

    if (!t) return null;
    const time = new Float32Array(t.meter.fftSize);
    const freq = new Float32Array(t.meter.frequencyBinCount);
    const perBin = t.ctx.sampleRate / t.meter.fftSize;
    const bands = { low: 0, mid: 0, high: 0 };
    let sum = 0;
    let n = 0;
    let peak = 0;
    let looks = 0;
    const end = performance.now() + seconds * 1000;

    while (performance.now() < end) {
      t.meter.getFloatTimeDomainData(time);

      for (const v of time) {
        sum += v * v;
        n += 1;
        peak = Math.max(peak, Math.abs(v));
      }

      t.meter.getFloatFrequencyData(freq);
      freq.forEach((db, i) => {
        const power = 10 ** (db / 10);
        const hz = i * perBin;

        if (hz < 400) bands.low += power;
        else if (hz < 2000) bands.mid += power;
        else if (hz < 9000) bands.high += power;
      });
      looks += 1;
      await new Promise((ok) => setTimeout(ok, 40));
    }

    const db = (x) => (x > 0 ? Math.round(100 * Math.log10(x)) / 10 : -200);

    return { rms: db(sum / n), peak: db(peak * peak), low: db(bands.low / looks), mid: db(bands.mid / looks), high: db(bands.high / looks), state: t.ctx.state };
  }, seconds);

/** Records what reaches the speakers until `during` is done: the recording, as base64 WebM. */
async function record(p, during) {
  await p.evaluate(() => {
    const h = window.__heard;

    h.chunks = [];
    h.recorder = new MediaRecorder(h.taps[0].stream.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 96_000 });
    h.recorder.ondataavailable = (e) => h.chunks.push(e.data);
    h.recorder.start();
  });
  const out = await during();

  const b64 = await p.evaluate(async () => {
    const h = window.__heard;

    await new Promise((ok) => {
      h.recorder.onstop = ok;
      h.recorder.stop();
    });
    const bytes = new Uint8Array(await new Blob(h.chunks, { type: "audio/webm" }).arrayBuffer());
    let s = "";

    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));

    return btoa(s);
  });

  return { out, b64 };
}

/**
 * How loud the door bell's two notes (E5 and B5) were at their loudest in what was recorded as the page opened, in
 * decibels below full scale: each stretch of a twentieth of a second is asked how much of each note is in it.
 */
const bellIn = (p) =>
  p.evaluate(async () => {
    const h = window.__heard;

    if (!h.opening) return null;
    const audio = await h.taps[0].ctx.decodeAudioData(await h.opening.arrayBuffer());
    const x = audio.getChannelData(0);
    const size = Math.floor(audio.sampleRate / 20);

    return [659.25, 987.77].map((hz) => {
      const w = (2 * Math.PI * hz) / audio.sampleRate;
      let most = 0;

      for (let from = 0; from + size <= x.length; from += size >> 1) {
        let re = 0;
        let im = 0;

        for (let i = 0; i < size; i++) {
          re += x[from + i] * Math.cos(w * i);
          im += x[from + i] * Math.sin(w * i);
        }

        most = Math.max(most, (2 * Math.hypot(re, im)) / size);
      }

      return most > 0 ? Math.round(200 * Math.log10(most)) / 10 : -200;
    });
  });

const fmt = (m) => (m ? `${m.rms} dB, loudest ${m.peak} dB; low ${m.low}, mid ${m.mid}, high ${m.high}` : "nothing to listen to");

async function main() {
  if (!process.env.CHROMIUM_PATH) throw new Error("Set CHROMIUM_PATH to a local Chromium; this script never downloads one.");
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });

  if (SAMPLES) mkdirSync(SAMPLES, { recursive: true });

  if (!BASE && !process.env.SKIP_BUILD) build();
  const showrunner = BASE ? null : await startShowrunner();
  const app = BASE ? { base: BASE } : await startApp(await freePort(), { ...appEnv(showrunner.address().port, join(DATA_DIR, "db")), CSP_ENFORCE: "1" });
  // Muted: the sound is made and measured, and none of it comes out of this machine.
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--mute-audio"] });
  const thrown = [];

  /**
   * A visitor put on a tile of a street, at an hour of their own clock, under a sky: the page asked for, and nothing
   * asked of it yet. (Whatever this script asks of a page, the browser counts as the page being touched.)
   */
  const open = async (scene, screen = WIDE, { on = false, from = browser } = {}) => {
    const ctx = await from.newContext(screen);

    await ctx.addCookies([{ name: "bz_adult", value: "1", url: app.base }]);
    await ctx.addInitScript(tap);
    await ctx.addInitScript(
      ({ hour, at, on }) => {
        Date.prototype.getHours = () => hour;

        if (at && !localStorage.getItem("bz_town_at")) localStorage.setItem("bz_town_at", JSON.stringify(at));

        if (on && !sessionStorage.getItem("asked")) localStorage.setItem("bz_town_sound", "1");
        sessionStorage.setItem("asked", "1");
      },
      { hour: scene.hour, at: scene.tile ? { x: scene.tile[0] * TILE + TILE / 2, y: scene.tile[1] * TILE + TILE / 2, slug: scene.slug, map: MAP } : null, on },
    );
    // The sky is the calendar's, the same for everyone on a day: here it is the scene's, changed on its way to the page.
    await ctx.route("**/api/town/*", async (route) => {
      const real = await route.fetch();

      await route.fulfill({ response: real, json: { ...(await real.json()), weather: scene.weather } });
    });
    const p = await ctx.newPage();

    p.on("pageerror", (e) => thrown.push(`${scene.name}: ${e.message}`));
    const address = `/town/${scene.slug}${scene.room ? `/in/${scene.room}` : ""}`;
    const res = await p.goto(`${app.base}${address}`);

    if (res.status() !== 200) throw new Error(`${address} answered ${res.status()}`);

    return { ctx, p };
  };

  /** The same, once the street is up at the scene's hour and under its sky. */
  const visit = async (scene, screen = WIDE, opts = {}) => {
    const { ctx, p } = await open(scene, screen, opts);

    await p.locator('[data-testid="town-you"][data-x]').waitFor({ state: "attached", timeout: 20_000 });
    const phase = scene.hour >= 6 && scene.hour < 12 ? "morning" : scene.hour >= 12 && scene.hour < 18 ? "afternoon" : scene.hour >= 18 && scene.hour < 23 ? "evening" : "late";

    await p.locator(`[data-town][data-phase="${phase}"].town-weather-${scene.weather}`).waitFor({ timeout: 20_000 });

    return { ctx, p };
  };

  const button = (p) => p.locator('.town-hud-right button[data-track="town-sound"]');
  const made = (p) => p.evaluate(() => window.__heard.made);
  /** Where you stand, in the map's own pixels. */
  const where = (p) => p.getByTestId("town-you").evaluate((el) => ({ x: Number(el.dataset.x), y: Number(el.dataset.y) }));
  const once = (p) => p.evaluate(() => window.__heard.once);

  const walk = async (p, key, ms) => {
    await p.keyboard.down(key);
    await p.waitForTimeout(ms);
    await p.keyboard.up(key);
  };

  try {
    const heard = {};

    for (const scene of SCENES) {
      console.log(`\n${scene.name} (${scene.slug}, ${scene.hour}:00, ${scene.weather})`);
      const { ctx, p } = await visit(scene);

      if (scene === SCENES[0]) {
        await walk(p, "ArrowDown", 600);
        await walk(p, "ArrowUp", 600);
        await p.waitForTimeout(400);
        assert((await made(p)) === 0, "walking a street with the sound off makes nothing that could make a sound");
        assert((await button(p).getAttribute("aria-pressed")) === "false", "the button says the sound is off");
      }

      await button(p).click();
      await button(p).and(p.locator('[data-sound="on"]')).waitFor({ timeout: 10_000 });
      await p.waitForFunction(() => window.__heard.taps[0]?.ctx.state === "running", null, { timeout: 10_000 });
      // The levels ease in.
      await p.waitForTimeout(3500);
      const [there, back] = scene.keys ?? ["ArrowRight", "ArrowLeft"];

      const { out, b64 } = await record(p, async () => {
        const still = await listen(p, 4);
        const before = await once(p);
        const from = await where(p);

        await p.keyboard.down(there);
        const walking = await listen(p, 2.5);

        await p.keyboard.up(there);
        await p.waitForTimeout(200);
        const to = await where(p);
        const steps = (await once(p)) - before;

        await walk(p, back, 2400);
        const after = await listen(p, 3);

        return { still, walking, steps, after, tiles: Math.hypot(to.x - from.x, to.y - from.y) / TILE };
      });

      heard[scene.name] = out;
      console.log(`      standing: ${fmt(out.still)}`);
      console.log(`      walking:  ${fmt(out.walking)} (${out.tiles.toFixed(1)} tiles, ${out.steps} sounds that play once)`);
      assert(out.still.state === "running", "the sound is running once the button is pressed");
      assert(out.still.rms > -75, `standing, something is heard (${out.still.rms} dB)`);
      assert(out.still.rms < -20, `standing, it is quiet: under -20 dB (${out.still.rms} dB)`);
      assert(out.still.peak < -6 && out.walking.peak < -6, `nothing comes near full scale (loudest ${Math.max(out.still.peak, out.walking.peak)} dB)`);

      if (scene === SCENES[0]) assert(out.tiles >= 5, `there was room to walk (${out.tiles.toFixed(1)} tiles)`);

      // Thunder plays once too, so a storm's count says nothing about feet.
      if (scene.weather !== "storm") assert(Math.abs(out.steps - out.tiles) <= 1.5, `a foot comes down once a tile: ${out.steps} over ${out.tiles.toFixed(1)} tiles`);

      if (SAMPLES) {
        const file = join(SAMPLES, `town-sound-${scene.name}.webm`);

        writeFileSync(file, Buffer.from(b64, "base64"));
        const pic = spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-i", file, "-lavfi", "showspectrumpic=s=1000x360:legend=0:scale=log:fscale=log", join(SAMPLES, `town-sound-${scene.name}.png`)], { encoding: "utf8" });

        if (pic.status !== 0) console.log(`      (no picture of it: ${pic.stderr.trim().slice(0, 200)})`);
      }

      if (scene === SCENES[0]) {
        const before = await once(p);

        await p.waitForTimeout(1500);
        assert((await once(p)) === before, "standing still, no foot comes down");
        await button(p).click();
        await button(p).and(p.locator('[data-sound="off"]')).waitFor({ timeout: 10_000 });
        await p.waitForTimeout(2500);
        const off = await listen(p, 1);

        assert(off.rms < -90 || off.state === "suspended", `pressed again, it is silent (${off.rms} dB, ${off.state})`);
        assert((await p.evaluate(() => localStorage.getItem("bz_town_sound"))) === null, "and off is what is kept for next time");
      }

      await ctx.close();
    }

    console.log("\nwhat is heard where");
    const q = heard["quiet-street"].still;

    assert(heard["boardwalk-by-the-sea"].still.low > q.low + 6, `the sea is heard by the sea: its low rush is ${heard["boardwalk-by-the-sea"].still.low} dB, a quiet street's ${q.low} dB`);
    assert(heard.fountain.still.high > q.high + 6, `the fountain is heard at the fountain: high ${heard.fountain.still.high} dB, a quiet street's ${q.high} dB`);
    assert(heard.rain.still.high > q.high + 6, `rain is heard in the rain: high ${heard.rain.still.high} dB, a clear day's ${q.high} dB`);
    assert(heard.storm.still.rms > heard.rain.still.rms, `a storm is louder than rain (${heard.storm.still.rms} dB, ${heard.rain.still.rms} dB)`);
    assert(heard["inside-the-arcade"].still.rms < heard.rain.still.rms - 4, `in a room the rain is outside: ${heard["inside-the-arcade"].still.rms} dB, in the street ${heard.rain.still.rms} dB`);

    console.log("\nleft on, it is on again next time");
    {
      // A browser that keeps a page silent until it is touched, as the ones people use do (this one, left to itself, doesn't).
      const strict = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--mute-audio", "--autoplay-policy=document-user-activation-required"] });
      const state = (p) => p.evaluate(() => window.__heard.taps[0]?.ctx.state ?? "none");

      const opens = (p) =>
        p.waitForFunction(() => window.__heard.taps[0]?.ctx.state === "running", null, { timeout: 5_000 }).then(
          () => true,
          () => false,
        );

      try {
        // Nothing is asked of the page until what carries the sound has been made: asking counts as a touch, and a
        // page that looks touched is let make sound at once.
        {
          const { ctx, p } = await open(SCENES[0], WIDE, { on: true, from: strict });

          await p.waitForTimeout(6000);
          assert((await state(p)) === "suspended", `nothing is heard before the page is touched (${await state(p)})`);
          assert((await button(p).getAttribute("aria-pressed")) === "true", "the button says on");
          await walk(p, "ArrowDown", 500);
          assert(await opens(p), "the first key opens it");
          await p.waitForTimeout(2500);
          const again = await listen(p, 2);

          assert(again.rms > -75, `and it is heard (${again.rms} dB)`);
          await ctx.close();
        }

        {
          const { ctx, p } = await open(SCENES[0], PHONE, { on: true, from: strict });

          // Still nothing asked of the page: the tap is the first it knows of anybody. A finger counts as a touch only
          // when it comes up, so a page that listened for it going down would still be silent after this.
          await p.waitForTimeout(6000);
          await p.touchscreen.tap(180, 330);
          assert(await opens(p), "on a phone, one tap of a finger on the ground opens it");
          assert((await p.evaluate(() => window.__heard.made)) === 1, "on the one carrier the page made");
          await ctx.close();
        }
      } finally {
        await strict.close();
      }
    }

    console.log("\na door, with the sound left on");
    {
      // A browser that lets a page make sound before it is touched, as one does after a press on the page before
      // (going in by a door is a new page): the bell is the first thing heard.
      const willing = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"] });

      try {
        const opening = async (scene) => {
          const { ctx, p } = await visit(scene, WIDE, { on: true, from: willing });

          await p.waitForFunction(() => window.__heard.opening !== null, null, { timeout: 15_000 });
          const notes = await bellIn(p);

          await ctx.close();

          return notes;
        };

        const room = await opening({ name: "a-door", slug: "neon-mile", room: "arcade", hour: 14, weather: "clear" });
        const street = await opening({ ...SCENES[0], name: "no-door" });

        // Ten decibels: three times what the air and a passing bird put at those two pitches on a street.
        assert(room[0] > street[0] + 10 && room[1] > street[1] + 10, `coming in by a door the bell's two notes are heard (${room.join(" and ")} dB; opening a street, with no door, ${street.join(" and ")} dB)`);
        assert(room[0] > -36 && room[1] > -36, `and heard whole, not under the sound still coming up (${room.join(" and ")} dB; a quarter of that would be 12 dB less)`);
      } finally {
        await willing.close();
      }
    }

    console.log("\na phone");
    {
      const { ctx, p } = await visit(SCENES[0], PHONE);
      const bar = await p.locator(".town-hud-right button").evaluateAll((els) => els.filter((el) => el.checkVisibility()).map((el) => ({ ...el.getBoundingClientRect().toJSON(), track: el.dataset.track })));
      const sideways = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

      // One more sign in a small phone's bar and the place's name is a single letter: there the switch is in Your figure.
      assert(!bar.some((b) => b.track === "town-sound"), `a small phone's bar keeps the signs it had (${bar.map((b) => b.track).join(", ")})`);
      assert(sideways <= 0, `the page is no wider than the phone (${sideways})`);
      await p.locator('.town-hud-right button[data-track="town-you"]').tap();
      const inSheet = p.locator('dialog[open] button[data-track="town-sound-sheet"]');

      await inSheet.waitFor({ timeout: 10_000 });
      const box = await inSheet.boundingBox();

      assert((await inSheet.innerText()).trim() === "Turn the sound on", "Your figure offers to turn the sound on");
      assert(Boolean(box) && box.x >= 0 && box.x + box.width <= 360.5 && box.height >= 44, `with a button whole on the screen and big enough for a thumb (${box ? `${Math.round(box.width)} by ${Math.round(box.height)}` : "not there"})`);
      await inSheet.scrollIntoViewIfNeeded();
      await inSheet.tap();
      await p.waitForFunction(() => window.__heard.taps[0]?.ctx.state === "running", null, { timeout: 10_000 });
      assert((await inSheet.innerText()).trim() === "Turn the sound off", "a tap turns it on, and the button now offers to turn it off");
      assert((await p.evaluate(() => localStorage.getItem("bz_town_sound"))) === "1", "and on is what is kept for next time");

      if (SAMPLES) await p.screenshot({ path: join(SAMPLES, "town-sound-phone.png") });
      await p.keyboard.press("Escape");
      await p.locator("dialog[open]").waitFor({ state: "detached", timeout: 5_000 });
      await p.waitForTimeout(2500);
      const walking = await listen(p, 1.5);

      assert(walking.rms > -75, `with the sheet shut the town is heard (${walking.rms} dB)`);
      await ctx.close();
    }

    if (SAMPLES) {
      const { ctx, p } = await visit(SCENES[0]);

      await button(p).click();
      await button(p).and(p.locator('[data-sound="on"]')).waitFor({ timeout: 10_000 });
      await p.waitForTimeout(600);
      await p.screenshot({ path: join(SAMPLES, "town-sound-desktop.png") });
      await ctx.close();
    }

    assert(thrown.length === 0, `no page threw (${thrown.slice(0, 3).join(" | ") || "none"})`);
  } finally {
    await browser.close();

    if (!BASE) await stopApp(app);
    showrunner?.close();
  }

  console.log(failures ? `\n${failures} failed` : "\nAll passed.");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
