/*
 * A stand-in for the page's audio playback, loaded before it runs (Playwright's addInitScript) by the browser tests that
 * check read-aloud with server voices: scripts/e2e-after-dark-theater.mjs's 🔈 Listen step. Headless Chromium on a CI
 * runner has no sound card, and a real play() waits on the media's length, so a test couldn't tell a line that was played
 * from one that was skipped.
 *
 * Every <audio> or new Audio() "plays" in 30 ms: play() resolves, then loadedmetadata and ended fire. window.__audio.played
 * keeps each source in the order it was played. (The element still loads the source for real, and a load that fails
 * fires its error, which can end a part early: so a part counts as played once play() is called on it.)
 *
 * Plain script, no imports: it runs as the page's first script.
 */
(() => {
  const played = [];
  // Every play, pause and end, in order, for a failed check to show what happened.
  const log = [];
  window.__audio = { played, log };
  const proto = HTMLMediaElement.prototype;
  const timers = new WeakMap();
  const fire = (el, type) => {
    const ev = new Event(type);
    el[`on${type}`]?.call(el, ev);
    el.dispatchEvent(ev);
  };
  proto.play = function play() {
    clearTimeout(timers.get(this));
    // src first: currentSrc still names the last source until the real load gets to the new one, so a part played right
    // after another was logged as the one before it (and the night's last part looked skipped).
    const src = this.src || this.currentSrc || "";
    played.push(src);
    log.push(`play ${src.split("/").pop().slice(0, 8)}`);
    timers.set(
      this,
      setTimeout(() => {
        fire(this, "loadedmetadata");
        timers.set(
          this,
          setTimeout(() => (log.push("ended"), fire(this, "ended")), 30),
        );
      }, 0),
    );
    return Promise.resolve();
  };
  proto.pause = function pause() {
    log.push("pause");
    clearTimeout(timers.get(this));
  };
  proto.load = function load() {};
})();
