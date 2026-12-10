/*
 * A stand-in for the browser's speech voices (speechSynthesis), loaded into a page before it runs (Playwright's
 * addInitScript) by the browser tests that check read-aloud: scripts/e2e.mjs's show-date Listen step. Headless Chromium
 * has no voices and says nothing, so without it a test can't tell whether a line was read, in which voice, or skipped.
 *
 * It offers a desktop Chrome's English voices (three women's, three men's), says each utterance in turn in 20 ms, and
 * keeps in window.__speech.said every utterance said to its end: its text, its voice's name and its pitch (the narrator
 * reads at 0.8, app/stage/useSpeech.ts). window.__speech.kinds says which voices are a woman's ("she") or a man's ("he").
 * A cancel() stops what's being said and drops what's waiting, with an "interrupted" error, as Chrome does.
 *
 * Plain script, no imports: it runs as the page's first script.
 */
(() => {
  const VOICES = [
    { name: "Samantha", lang: "en-US", kind: "she" },
    { name: "Daniel", lang: "en-GB", kind: "he" },
    { name: "Google US English", lang: "en-US", kind: "she" },
    { name: "Google UK English Female", lang: "en-GB", kind: "she" },
    { name: "Google UK English Male", lang: "en-GB", kind: "he" },
    { name: "Alex", lang: "en-US", kind: "he" },
  ].map((v) => ({ ...v, voiceURI: v.name, localService: true, default: v.name === "Samantha" }));
  const said = [];
  const kinds = Object.fromEntries(VOICES.map((v) => [v.name, v.kind]));
  window.__speech = { said, kinds };

  class FakeUtterance extends EventTarget {
    constructor(text = "") {
      super();
      this.text = text;
      this.voice = null;
      this.lang = "";
      this.pitch = 1;
      this.rate = 1;
      this.volume = 1;
      this.onstart = this.onend = this.onerror = this.onboundary = this.onpause = this.onresume = this.onmark = null;
    }
  }
  const fire = (u, type, extra = {}) => {
    const ev = Object.assign(new Event(type), { utterance: u, charIndex: 0, elapsedTime: 0 }, extra);
    u[`on${type}`]?.(ev);
    u.dispatchEvent(ev);
  };

  let queue = [];
  let current = null;
  let timer = null;
  const next = () => {
    current = queue.shift() ?? null;
    if (!current) return;
    const u = current;
    fire(u, "start");
    timer = setTimeout(() => {
      if (current !== u) return;
      if (u.volume > 0 && u.text.trim()) said.push({ text: u.text, voice: u.voice?.name ?? null, pitch: u.pitch });
      current = null;
      fire(u, "end");
      next();
    }, 20);
  };
  const synth = new EventTarget();
  Object.assign(synth, {
    getVoices: () => VOICES.slice(),
    speak(u) {
      queue.push(u);
      if (!current) next();
    },
    cancel() {
      clearTimeout(timer);
      const dropped = [current, ...queue].filter(Boolean);
      current = null;
      queue = [];
      for (const u of dropped) fire(u, "error", { error: "interrupted" });
    },
    pause() {},
    resume() {},
    onvoiceschanged: null,
  });
  Object.defineProperties(synth, {
    speaking: { get: () => Boolean(current) },
    pending: { get: () => queue.length > 0 },
    paused: { get: () => false },
  });
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true, writable: true });
})();
