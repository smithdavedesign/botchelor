/**
 * The walkable town's sound, made in the browser as it plays (Web Audio): filtered noise for the air, the sea, rain and
 * the fountain, a few short notes for birds and crickets, a knock for each of your steps, two notes for a door.
 * Nothing is recorded and nothing is downloaded: there are no sound files. What should be heard, and how loud, is
 * lib/town-sound.ts's to say; this file only makes it.
 *
 * Loaded when somebody turns the sound on (app/town/TownStreet.tsx), never before. One set of it for the whole visit:
 * a door is a new page, and the air shouldn't stop and start on a doorstep, so `stop()` fades out and only goes quiet
 * for good if nobody starts it again within a moment.
 */
import { soft } from "@/lib/soft";
import { QUIET, birdGap, thunderGap, type Footfall, type SoundMix } from "@/lib/town-sound";

export type TownSoundHandle = {
  /** How loud each thing is now (lib/town-sound.ts mixFor). Eased to, never jumped to. */
  setMix(mix: SoundMix): void;
  /** One of your feet coming down. */
  footfall(kind: Footfall): void;
  /** A door you go through. */
  door(): void;
  /** Fades out. The sound sleeps a moment later unless it is started again. */
  stop(): void;
};

/** How loud the whole of it is: under a voice in the room, by design. */
const MASTER = 0.8;

/** How loud each layer is at a mix of 1: set by measuring what comes out (scripts/town-sound-check.mjs), not by ear alone. */
const LEVEL = { wind: 0.9, rain: 0.1, sea: 0.45, fountain: 0.11, birds: 0.075, crickets: 0.05, steps: 0.4, door: 0.06, thunder: 0.5 } as const;

/**
 * Nothing under this many hertz is let through from the wind (the sea keeps a little more): brown noise is mostly
 * rumble, which small speakers can't play and headphones play too well.
 */
const RUMBLE = 160;

/** Seconds for a level to get most of the way to a new one. */
const EASE = 0.5;

/** A step, by what it lands on: noise through a filter, a quick fall, and on hard ground a low knock under it. */
const STEPS: Readonly<Record<Footfall, { pass: BiquadFilterType; hz: number; q: number; fall: number; gain: number; knock: number; knockGain: number }>> = {
  stone: { pass: "bandpass", hz: 1150, q: 1.8, fall: 0.045, gain: 0.38, knock: 150, knockGain: 0.09 },
  wood: { pass: "bandpass", hz: 420, q: 2.6, fall: 0.07, gain: 0.48, knock: 185, knockGain: 0.15 },
  grass: { pass: "highpass", hz: 2600, q: 0.5, fall: 0.085, gain: 0.055, knock: 0, knockGain: 0 },
  sand: { pass: "bandpass", hz: 1700, q: 0.6, fall: 0.11, gain: 0.14, knock: 0, knockGain: 0 },
  floor: { pass: "bandpass", hz: 820, q: 1.6, fall: 0.045, gain: 0.33, knock: 130, knockGain: 0.07 },
};

type Cricket = { gate: GainNode; next: number; every: number };

type Engine = {
  ctx: AudioContext;
  master: GainNode;
  /** Past the master, which is still coming up as a page opens: what rings as you arrive (a door) is heard whole. */
  bell: AudioNode;
  white: AudioBuffer;
  brown: AudioBuffer;
  levels: Record<"wind" | "rain" | "sea" | "fountain" | "crickets", GainNode>;
  crickets: Cricket[];
  mix: SoundMix;
  nextBird: number;
  nextThunder: number;
  left: boolean;
};

let engine: Engine | null = null;
let users = 0;
let sleep: ReturnType<typeof setTimeout> | undefined;

const rand = (from: number, to: number): number => from + Math.random() * (to - from);

/** Noise to loop. Brown noise (each sample near the last) is the low rush of wind and sea; its end is faded into its start, so the loop has no seam. */
function noise(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;

  for (let i = 0; i < n; i++) {
    const white = Math.random() * 2 - 1;

    last = brown ? (last + 0.02 * white) / 1.02 : white;
    data[i] = brown ? last * 3.5 : white;
  }

  const fade = Math.floor(ctx.sampleRate * SEAM);

  // The two stretches have nothing to do with each other, so they are mixed by the square roots: a straight mix of
  // unrelated noise is 3 dB down in the middle, a dip every few seconds.
  for (let i = 0; i < fade; i++) {
    const k = i / fade;

    data[i] = data[i] * Math.sqrt(k) + data[n - fade + i] * Math.sqrt(1 - k);
  }

  return buffer;
}

/** The stretch of a noise buffer's end that is folded into its start: the loop stops short of it. */
const SEAM = 0.25;

function looped(ctx: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
  const source = ctx.createBufferSource();

  source.buffer = buffer;
  source.loop = true;
  source.loopEnd = buffer.duration - SEAM;
  source.start(0, rand(0, buffer.duration - SEAM));

  return source;
}

function filter(ctx: AudioContext, type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
  const f = ctx.createBiquadFilter();

  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;

  return f;
}

function gain(ctx: AudioContext, value: number): GainNode {
  const g = ctx.createGain();

  g.gain.value = value;

  return g;
}

/** Something that rises and falls by itself: a slow sine added to a level or a pitch. `after` seconds late, so two of them are out of step. */
function sway(ctx: AudioContext, hz: number, depth: number, target: AudioParam, after = 0): void {
  const osc = ctx.createOscillator();

  osc.frequency.value = hz;
  osc.connect(gain(ctx, depth)).connect(target);
  osc.start(ctx.currentTime + after);
}

function build(ctx: AudioContext): Engine {
  const master = gain(ctx, 0);
  // The last thing before the speakers: whatever piles up (a step in a storm) is held under full scale.
  const limit = ctx.createDynamicsCompressor();

  limit.threshold.value = -20;
  limit.knee.value = 12;
  limit.ratio.value = 3;
  limit.attack.value = 0.01;
  limit.release.value = 0.25;
  master.connect(limit).connect(ctx.destination);

  const white = noise(ctx, 3, false);
  const brown = noise(ctx, 6, true);
  const levels = { wind: gain(ctx, 0), rain: gain(ctx, 0), sea: gain(ctx, 0), fountain: gain(ctx, 0), crickets: gain(ctx, 0) };

  for (const level of Object.values(levels)) level.connect(master);

  // The air: a low rush that swells and thins, and whose pitch drifts.
  const air = filter(ctx, "bandpass", 480, 0.7);
  const gust = gain(ctx, 0.7);

  sway(ctx, 0.05, 150, air.frequency);
  sway(ctx, 0.07, 0.3, gust.gain);
  looped(ctx, brown).connect(filter(ctx, "highpass", RUMBLE, 0.7)).connect(air).connect(gust).connect(levels.wind);

  // The sea: a wave every ten seconds or so, the low body of it first and the hiss of it breaking a moment after.
  // The body of it never quite goes away between waves; the hiss does.
  const body = gain(ctx, 0.55);
  const wash = gain(ctx, 0.5);

  sway(ctx, 0.1, 0.4, body.gain);
  sway(ctx, 0.1, 0.5, wash.gain, 1.6);
  looped(ctx, brown).connect(filter(ctx, "highpass", RUMBLE * 0.6, 0.7)).connect(filter(ctx, "lowpass", 520, 0.7)).connect(body).connect(levels.sea);
  looped(ctx, white).connect(filter(ctx, "bandpass", 1500, 0.4)).connect(wash).connect(gain(ctx, 0.16)).connect(levels.sea);

  // Rain: the hiss of it, with the top and the bottom taken off.
  looped(ctx, white).connect(filter(ctx, "highpass", 900, 0.7)).connect(filter(ctx, "lowpass", 6500, 0.7)).connect(levels.rain);

  // The fountain: water falling (bright, fluttering) into water (lower, steady).
  const fall = gain(ctx, 0.85);

  sway(ctx, 6, 0.15, fall.gain);
  looped(ctx, white).connect(filter(ctx, "bandpass", 2400, 0.9)).connect(fall).connect(levels.fountain);
  looped(ctx, brown).connect(filter(ctx, "bandpass", 500, 1)).connect(gain(ctx, 2)).connect(levels.fountain);

  // Two crickets, a little apart in pitch and to either side: each a note that a gate lets through in threes (tick).
  const crickets = [
    { hz: 4150, pan: -0.5, every: 0.42 },
    { hz: 4620, pan: 0.55, every: 0.57 },
  ].map((c) => {
    const osc = ctx.createOscillator();
    const gate = gain(ctx, 0);

    osc.frequency.value = c.hz;
    osc.connect(gate).connect(panned(ctx, c.pan)).connect(levels.crickets);
    osc.start();

    return { gate, next: 0, every: c.every };
  });

  const made: Engine = { ctx, master, bell: limit, white, brown, levels, crickets, mix: QUIET, nextBird: 0, nextThunder: 0, left: true };

  setInterval(() => tick(made), 250);

  // A browser keeps sound shut until the page is touched, and what counts as a touch differs: a key or a mouse button
  // going down, but for a finger only its coming up. And a phone call or another app leaves the sound "interrupted",
  // which only a touch ends. So every one of them opens it again, from whatever state isn't running.
  const wake = () => {
    if (users > 0 && ctx.state !== "running" && !document.hidden) void ctx.resume().catch(soft("town sound: resume"));
  };

  for (const touch of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) window.addEventListener(touch, wake, { capture: true, passive: true });
  // A tab nobody looks at is silent.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void ctx.suspend().catch(soft("town sound: suspend"));
    else wake();
  });

  return made;
}

/** To one side or the other, where the browser can (all that are in use can). */
function panned(ctx: AudioContext, pan: number): AudioNode {
  const p = ctx.createStereoPanner();

  p.pan.value = pan;

  return p;
}

/** Four times a second: whatever comes and goes by itself (a bird, the crickets' next second, thunder). */
function tick(e: Engine): void {
  if (users <= 0 || e.ctx.state !== "running") return;
  const now = e.ctx.currentTime;

  if (e.mix.birds > 0.02) {
    if (!e.nextBird) e.nextBird = now + birdGap(e.mix.birds, Math.random()) * 0.4;

    if (now >= e.nextBird) {
      bird(e);
      e.nextBird = now + birdGap(e.mix.birds, Math.random());
    }
  } else e.nextBird = 0;

  if (e.mix.crickets > 0.02) for (const c of e.crickets) chirps(e, c, now + 0.6);

  if (e.mix.thunder) {
    if (!e.nextThunder) e.nextThunder = now + thunderGap(Math.random()) * 0.5;

    if (now >= e.nextThunder) {
      thunder(e);
      e.nextThunder = now + thunderGap(Math.random());
    }
  } else e.nextThunder = 0;
}

/** A bird: two to five quick notes, each sliding up or down, from somewhere to one side. */
function bird(e: Engine): void {
  const { ctx } = e;
  const out = gain(ctx, LEVEL.birds * (0.5 + 0.5 * e.mix.birds) * rand(0.6, 1));
  const side = panned(ctx, rand(-0.7, 0.7));
  const pitch = rand(2200, 3800);
  const notes = 2 + Math.floor(Math.random() * 4);
  let t = ctx.currentTime + 0.02;
  let last: OscillatorNode | null = null;

  side.connect(out).connect(e.master);

  for (let i = 0; i < notes; i++) {
    const len = rand(0.06, 0.14);
    const from = pitch * rand(0.9, 1.15);
    const osc = ctx.createOscillator();
    const env = gain(ctx, 0);

    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(from * (Math.random() < 0.5 ? 1.25 : 0.8), t + len);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.001, t + len);
    osc.connect(env).connect(side);
    osc.start(t);
    osc.stop(t + len + 0.02);
    last = osc;
    t += len + rand(0.03, 0.1);
  }

  if (last) last.onended = () => out.disconnect();
}

/** A cricket's chirps up to a moment from now: three short pulses each, and now and then it stops to listen. */
function chirps(e: Engine, c: Cricket, until: number): void {
  const now = e.ctx.currentTime;

  if (c.next < now) c.next = now + rand(0.05, 0.4);

  while (c.next < until) {
    for (let i = 0; i < 3; i++) {
      const t = c.next + i * 0.04;

      c.gate.gain.setValueAtTime(0, t);
      c.gate.gain.linearRampToValueAtTime(1, t + 0.004);
      c.gate.gain.setValueAtTime(1, t + 0.018);
      c.gate.gain.linearRampToValueAtTime(0, t + 0.022);
    }

    c.next += Math.random() < 0.12 ? rand(1.5, 4) : c.every * rand(0.94, 1.06);
  }
}

/** Thunder, far off: a low roll that comes up fast, rumbles once more and is three seconds going. */
function thunder(e: Engine): void {
  const { ctx } = e;
  const t = ctx.currentTime + 0.05;
  const source = ctx.createBufferSource();
  const low = filter(ctx, "lowpass", 320, 0.7);
  const env = gain(ctx, 0);
  const peak = LEVEL.thunder * rand(0.5, 1);

  source.buffer = e.brown;
  low.frequency.setValueAtTime(320, t);
  low.frequency.exponentialRampToValueAtTime(110, t + 3);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(peak, t + 0.08);
  env.gain.exponentialRampToValueAtTime(peak * 0.3, t + 0.5);
  env.gain.linearRampToValueAtTime(peak * 0.55, t + 0.7);
  env.gain.exponentialRampToValueAtTime(0.001, t + 3.4);
  source.connect(low).connect(env).connect(e.master);
  source.start(t, rand(0, e.brown.duration - 4), 3.6);
  source.onended = () => env.disconnect();
}

function footfall(e: Engine, kind: Footfall): void {
  if (e.ctx.state !== "running") return;
  const { ctx } = e;
  const s = STEPS[kind];
  const t = ctx.currentTime + 0.005;
  // Left foot, right foot: the one a shade lower than the other, and no two the same.
  const foot = (e.left ? 1 : 0.93) * rand(0.94, 1.06);
  const loud = LEVEL.steps * rand(0.85, 1.15);
  const source = ctx.createBufferSource();
  const env = gain(ctx, 0);

  e.left = !e.left;
  source.buffer = e.white;
  env.gain.setValueAtTime(s.gain * loud, t);
  env.gain.exponentialRampToValueAtTime(0.001, t + s.fall * 3);
  source.connect(filter(ctx, s.pass, s.hz * foot, s.q)).connect(env).connect(e.master);
  source.start(t, rand(0, e.white.duration - 1), s.fall * 3 + 0.02);
  source.onended = () => env.disconnect();

  if (!s.knock) return;
  const osc = ctx.createOscillator();
  const under = gain(ctx, 0);

  osc.frequency.setValueAtTime(s.knock * foot, t);
  osc.frequency.exponentialRampToValueAtTime(s.knock * foot * 0.6, t + s.fall);
  under.gain.setValueAtTime(s.knockGain * loud, t);
  under.gain.exponentialRampToValueAtTime(0.001, t + s.fall * 1.5);
  osc.connect(under).connect(e.master);
  osc.start(t);
  osc.stop(t + s.fall * 1.5 + 0.02);
  osc.onended = () => under.disconnect();
}

/** A door: two soft notes, the second a fifth up, like a shop's bell heard from the street. */
function door(e: Engine): void {
  if (e.ctx.state !== "running") return;
  const { ctx } = e;

  [659.25, 987.77].forEach((hz, i) => {
    const t = ctx.currentTime + 0.01 + i * 0.11;
    const osc = ctx.createOscillator();
    const env = gain(ctx, 0);

    osc.frequency.value = hz;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(LEVEL.door * MASTER, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    osc.connect(env).connect(e.bell);
    osc.start(t);
    osc.stop(t + 0.65);
    osc.onended = () => env.disconnect();
  });
}

function setMix(e: Engine, mix: SoundMix): void {
  const now = e.ctx.currentTime;

  e.mix = mix;
  e.levels.wind.gain.setTargetAtTime(mix.wind * LEVEL.wind, now, EASE);
  e.levels.rain.gain.setTargetAtTime(mix.rain * LEVEL.rain, now, EASE);
  e.levels.sea.gain.setTargetAtTime(mix.sea * LEVEL.sea, now, EASE);
  e.levels.fountain.gain.setTargetAtTime(mix.fountain * LEVEL.fountain, now, EASE);
  e.levels.crickets.gain.setTargetAtTime(mix.crickets * LEVEL.crickets, now, EASE);
}

/**
 * Turns the town's sound on, on what carries sound for this page (the page makes it, inside the press that asked for
 * the sound: app/town/TownStreet.tsx soundCarrier). Null if the browser wouldn't build it. Where the sound was on from
 * last time nothing was pressed, and it opens by itself on the first touch.
 */
export function startTownSound(ctx: AudioContext): TownSoundHandle | null {
  try {
    engine ??= build(ctx);
  } catch {
    return null;
  }

  const e = engine;
  let on = true;

  clearTimeout(sleep);
  users++;

  if (!document.hidden) void e.ctx.resume().catch(soft("town sound: resume"));
  e.master.gain.cancelScheduledValues(e.ctx.currentTime);
  e.master.gain.setTargetAtTime(MASTER, e.ctx.currentTime, 0.4);

  return {
    setMix: (mix) => setMix(e, mix),
    footfall: (kind) => footfall(e, kind),
    // As the page opens the browser may not have let the sound start yet: the bell rings if it does within a moment, and not a minute late.
    door() {
      const asked = performance.now();

      if (e.ctx.state === "running") return door(e);
      void e.ctx
        .resume()
        .then(() => {
          if (performance.now() - asked < 1200) door(e);
        })
        .catch(soft("town sound: door"));
    },
    stop() {
      if (!on) return;
      on = false;
      users--;

      if (users > 0) return;
      e.master.gain.cancelScheduledValues(e.ctx.currentTime);
      e.master.gain.setTargetAtTime(0, e.ctx.currentTime, 0.15);
      sleep = setTimeout(() => {
        if (users <= 0) void e.ctx.suspend().catch(soft("town sound: suspend"));
      }, 1500);
    },
  };
}
