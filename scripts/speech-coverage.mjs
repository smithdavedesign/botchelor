/**
 * What a read-aloud run left out or got wrong, from what was said (scripts/fake-speech.mjs's window.__speech) against a
 * date's lines: the check behind scripts/e2e.mjs's show-date Listen step, unit-tested in tests/speech-coverage.test.ts.
 *
 *  - missing: a line with words that no character's voice said;
 *  - outOfOrder: lines first heard after a line that comes later;
 *  - wrongVoice: words a woman says read in a man's voice, or the other way round (pronouns first, then `sounds`, the
 *    kind their looks say: lib/voice-side.ts);
 *  - noNarration: a line's action or prose the narrator (pitch 0.8, app/stage/useSpeech.ts) never read.
 *
 * Words are compared without punctuation or case, the way a sentence-by-sentence read splits them.
 */
export const NARRATOR_PITCH = 0.8;

const norm = (s) =>
  String(s ?? "")
    .replace(/\*[^*]*\*/g, " ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}']+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** "she", "he" or null: what a character's pronouns, then their looks, say of their voice. */
export function expectedKind(c) {
  const p = String(c?.pronouns ?? "").trim().toLowerCase();
  if (/^she\b/.test(p)) return "she";
  if (/^he\b/.test(p)) return "he";
  return c?.sounds === "she" || c?.sounds === "he" ? c.sounds : null;
}

/** The first words of a line's narration: its beat's prose before any quote, else its action. */
function narrationCue(t) {
  const prose = [t.beat?.before, t.beat?.after].filter((x) => x && String(x).trim()).join(" ");
  const text = prose ? prose.split(/["“”]/)[0] : t.action;
  return norm(text).split(" ").filter(Boolean).slice(0, 3).join(" ");
}

export function speechCoverage(turns, characters, said, kinds) {
  const isNarrator = (u) => Math.abs(Number(u.pitch) - NARRATOR_PITCH) < 0.001;
  const voiced = said.filter((u) => !isNarrator(u));
  const stream = ` ${voiced.map((u) => norm(u.text)).join(" ")} `;
  const narrated = ` ${said.filter(isNarrator).map((u) => norm(u.text)).join(" ")} `;
  const words = turns.map((t) => (/^[.…\s]*$/.test(t.dialogue ?? "") ? "" : norm(t.dialogue)));

  // A date can say the same words twice (a stub's canned lines do): each time needs its own reading.
  const count = (hay, w) => hay.split(` ${w} `).length - 1;
  const missing = [];
  let outOfOrder = 0;
  let at = 0;
  words.forEach((w, i) => {
    if (!w) return;
    const next = stream.indexOf(` ${w} `, at);
    if (next >= 0) {
      at = next + w.length;
      return;
    }
    const times = words.filter((x) => x === w).length;
    if (count(stream, w) >= times) outOfOrder++;
    else missing.push(`#${i + 1} ${turns[i].dialogue.slice(0, 60)}`);
  });

  const wrongVoice = [];
  for (const u of voiced) {
    const text = norm(u.text);
    if (!text) continue;
    const i = words.findIndex((w) => w && ` ${w} `.includes(` ${text} `));
    if (i < 0) continue;
    const who = characters[turns[i].side === "a" ? 0 : 1];
    const want = expectedKind(who);
    const got = kinds[u.voice] ?? null;
    if (want && got && got !== want) wrongVoice.push(`${who?.name ?? turns[i].side} (${want}) read in ${u.voice} (${got}): "${u.text.slice(0, 40)}"`);
  }

  const noNarration = [];
  turns.forEach((t, i) => {
    const cue = narrationCue(t);
    if (cue && !narrated.includes(` ${cue}`)) noNarration.push(`#${i + 1} ${cue}`);
  });
  return { missing, outOfOrder, wrongVoice, noNarration };
}
