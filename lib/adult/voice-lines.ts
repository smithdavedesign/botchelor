/**
 * Voiced nights (David, 2026-10-22, from the competitor analysis): every line of a night can be heard, as it plays, in
 * each character's stock voice: the same Kokoro voice their videos use (lib/voice.ts voiceFor, the shared voice kit), never a cloned
 * one. Kokoro runs where After Dark's media does (`media_provider`): Venice's `tts-kokoro`, or Replicate's Kokoro by its
 * version (af_heart, which it lacks, becomes af_alloy).
 *
 *  - Only what a line says is voiced: its *actions* come out, and a line that's only an action stays silent.
 *  - Nothing goes to TTS before checkAdultText (the two lines): a line that crosses one is never voiced.
 *  - Each line's audio is made once and kept (an adult_images 'audio', found again through adult_voice_lines by a key of
 *    the owner, the voice and the words), so a replay costs nothing.
 *  - The page asks for a few lines at a time, as they're about to play (VOICE_BATCH_MAX), never a whole night up front,
 *    and only lines of the pair's own night, word for word as stored.
 *  - It's part of the subscription (about $0.0004 a line on Venice: $3.50 per million characters), with a monthly cap per
 *    subscriber (`cap_voice_lines`, lib/adult/usage.ts); admins aren't capped. A replay doesn't count.
 *  - The narrator (lib/narrator.ts, 2026-12-01), asked for with `narrator: true`: each line comes back as its parts in
 *    order (its prose or its actions in NARRATOR_VOICE, its words in the speaker's), each part under the same rules:
 *    the two lines first, made once and kept, a few lines at a time. A narrator part counts half a voiced line
 *    (countNarration).
 */
import { loadCharacter } from "../character";
import type { Db } from "../db";
import { shortName } from "../names";
import { NARRATOR_VOICE, NARRATOR_WEIGHT, sceneLineParts, type ReadWho } from "../narrator";
import { keepBytes } from "../object-store";
import { checkAdultText } from "../safety";
import { modelVoice, orpheusWords, pickedVoice, replicateVoice, sayable, sayLine, voiceFor, voiceKey } from "../voice";
import { reelNight } from "./reels";
import { eligiblePair } from "./scenes";
import { adultKeys, getAdultSettings, type VoiceModel } from "./settings";
import { capOf, capSentence, countNarration, countUse, usageLeft } from "./usage";

// The shared voice kit (lib/voice.ts) is where these live now; After Dark's callers and tests import them from here too.
export { modelVoice, orpheusWords, sayable, setVoiceFetchForTests, VOICE_TEXT_MAX, voiceKey } from "../voice";

/** Lines a request may ask for: the next few to play. */
export const VOICE_BATCH_MAX = 3;
/** The most parts of one line voiced with the narrator on (its prose before, its words, its prose after; a script line's actions between its words). */
export const LINE_PARTS_MAX = 6;

/**
 * What's asked: the pair, a saved night (else the running scene), the lines by place and words, and whether the
 * narrator reads with them (each line then comes back as its parts).
 */
export type VoiceAsk = { a: string; b: string; night_id?: string | null; narrator?: boolean; lines: { i: number; text: string }[] };
type Why = "silent" | "stale" | "lines" | "cap" | "failed";
/** One part of a line read with the narrator, in order: who reads it, and its audio's id, or null and why. */
export type PartVoice = { who: ReadWho; id: string | null; reason?: Why; message?: string };
/**
 * A line's voice: its audio's id (served by /api/admin/after-dark/media/<id>), or null and why: silent (only an action),
 * stale (not that night's line any more), lines (crosses one of the two lines), cap (the month's voiced lines are used
 * up), failed (Kokoro didn't answer). With the narrator, `parts` too: the line's parts in order (`id` is its words').
 */
export type LineVoice = { i: number; id: string | null; reason?: Why; message?: string; provider?: string; fell_back?: boolean; parts?: PartVoice[] };

export type VoiceResult = { ok: true; voices: LineVoice[] } | { ok: false; status: number; error: string; message: string };

/**
 * The voices for the lines asked for, made where missing (and allowed) and kept. Lines come back in the order asked;
 * the month's cap stops new ones being made, never a replay.
 */
export async function voiceLines(db: Db, ownerId: string, ask: VoiceAsk): Promise<VoiceResult> {
  const pair = await eligiblePair(db, ownerId, ask.a, ask.b);
  const night = pair ? await reelNight(db, ownerId, ask.a, ask.b, ask.night_id ?? null) : null;
  if (!pair || !night) return { ok: false, status: 404, error: "not_found", message: "Pick two characters who are in after dark." };
  const settings = await getAdultSettings(db);
  const keys = await adultKeys(db);
  const onReplicate = settings.media_provider === "replicate";
  const key = onReplicate ? keys.replicate : keys.venice;
  if (!key) return { ok: false, status: 409, error: "not_set_up", message: `Voices need the ${onReplicate ? "Replicate" : "Venice"} key in After Dark's settings.` };
  const [ca, cb] = await Promise.all([loadCharacter(db, pair[0]), loadCharacter(db, pair[1])]);
  if (!ca || !cb) return { ok: false, status: 404, error: "not_found", message: "Pick two characters who are in after dark." };
  // The same stock voice per character as their videos; Replicate's Kokoro by its own names. On Venice, the voice model
  // the settings pick (a better voice than Kokoro's is "model:name", so a line kept in one isn't taken for another's).
  // The narrator is Kokoro's NARRATOR_VOICE on either, whatever the characters' model.
  const stock = { a: voiceFor(ca), b: voiceFor(cb) };
  const model: VoiceModel = onReplicate ? "kokoro" : settings.voice_model;
  // An owner's pick counts here only when it's one of Venice's (Inworld): Gemini's terms bar sexual content, and Caramel is
  // said on the Mac, so a character with either voice keeps their After Dark one (lib/voice-picks.ts).
  const chosen = { a: pickedVoice(ca, undefined, ["inworld"]) ?? modelVoice(model, ca), b: pickedVoice(cb, undefined, ["inworld"]) ?? modelVoice(model, cb) };
  const voiceOf = (who: "a" | "b") => (onReplicate ? replicateVoice(stock[who]) : chosen[who]);
  const names = { a: shortName(ca.name), b: shortName(cb.name) };

  // The month's cap: what's left is asked once a request, and each new voice takes its weight of it before it's made
  // (a line one, a narrator part half), so voices made at once can't go past it (one that fails gives its place back).
  // Null: an admin, never capped.
  let leftCheck: Promise<number | null> | null = null;
  let taken = 0;
  const room = async (weight: number): Promise<string | null> => {
    const left = await (leftCheck ??= usageLeft(db, ownerId, "voice_lines"));
    if (left === null || taken + weight <= left) {
      taken += weight;
      return null;
    }
    return capSentence(await capOf(db, "voice_lines"), "voice_lines");
  };

  /** One part's voice: kept, or made now (and kept) when the cap has room. `line` is the stored line it's of. */
  const make = async (who: ReadWho, words: string, line: { who: "a" | "b"; text: string }): Promise<Omit<PartVoice, "who"> & { provider?: string; fell_back?: boolean }> => {
    if (!checkAdultText({ words }).ok) return { id: null, reason: "lines" };
    const narrator = who === "narrator";
    const voice = narrator ? (onReplicate ? replicateVoice(NARRATOR_VOICE) : NARRATOR_VOICE) : voiceOf(who);
    const k = voiceKey(ownerId, voice, words);
    const kept = (
      await db.query<{ image_id: string }>(
        `select v.image_id from adult_voice_lines v join adult_images i on i.id = v.image_id and i.status = 'ready' where v.owner_id = $1 and v.key = $2`,
        [ownerId, k],
      )
    ).rows[0];
    if (kept) return { id: kept.image_id };
    const weight = narrator ? NARRATOR_WEIGHT : 1;
    const capped = await room(weight);
    if (capped) return { id: null, reason: "cap", message: capped };
    try {
      // A voice line is one job: said on the other provider's Kokoro when the configured one is limited (lib/adult/fallback.ts).
      const said = narrator
        ? await sayLine(db, { words, stock: NARRATOR_VOICE, chosen: NARRATOR_VOICE })
        : await sayLine(db, { words, stock: stock[who], chosen: chosen[who], spoken: chosen[who].startsWith("orpheus:") ? orpheusWords(line.text, words) : undefined });
      const audio = said.value;
      const id = crypto.randomUUID();
      const bytes = await keepBytes("after-dark", id, audio.bytes, audio.mime);
      // Kept as the speaker's, with the other; a narrator part as the line's speaker's.
      const [speaker, other] = line.who === "a" ? pair : [pair[1], pair[0]];
      await db.query(
        `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, object_key, status, provider, fell_back) values ($1, $2, $3, $4, 'audio', $5, $6, $7, $8, 'ready', $9, $10)`,
        [id, ownerId, speaker, other, `${narrator ? "Narrator" : "Voice line"}: ${words}`.slice(0, 500), audio.mime, bytes.data, bytes.object_key, said.provider, said.fell_back],
      );
      // Two plays of the same line at once: the first one kept wins, and the other's copy goes.
      const won = await db.query(`insert into adult_voice_lines (owner_id, key, image_id, voice, chars) values ($1, $2, $3, $4, $5) on conflict do nothing returning image_id`, [
        ownerId,
        k,
        id,
        voice,
        words.length,
      ]);
      if (!won.rows.length) {
        taken -= weight;
        await db.query(`delete from adult_images where id = $1`, [id]).catch(() => {});
        const first = (await db.query<{ image_id: string }>(`select image_id from adult_voice_lines where owner_id = $1 and key = $2`, [ownerId, k])).rows[0];
        return { id: first?.image_id ?? null, ...(first ? {} : { reason: "failed" as const }) };
      }
      await (narrator ? countNarration(db, ownerId) : countUse(db, ownerId, "voice_lines"));
      return { id, ...(said.fell_back ? { provider: said.provider, fell_back: true } : {}) };
    } catch (err) {
      taken -= weight;
      return { id: null, reason: "failed", message: err instanceof Error ? err.message.slice(0, 160) : "error" };
    }
  };

  // One line's voice. The few asked for are made at once, not one after another: the theater waits only so long for the
  // line about to play (Listen.tsx), and the better models take seconds a line (2026-10-29).
  const one = async (asked: VoiceAsk["lines"][number]): Promise<LineVoice> => {
    const line = night.lines[asked.i];
    if (!line || line.text !== asked.text) {
      return { i: asked.i, id: null, reason: "stale" };
    }
    if (ask.narrator) {
      const parts = sceneLineParts(line, names[line.who], true).slice(0, LINE_PARTS_MAX);
      if (!parts.length) return { i: asked.i, id: null, reason: "silent", parts: [] };
      const made = await Promise.all(parts.map((p) => make(p.who, p.who === "narrator" ? p.text : sayable(p.text), line)));
      const out: PartVoice[] = made.map((m, k) => ({ who: parts[k].who, id: m.id, ...(m.reason ? { reason: m.reason } : {}), ...(m.message ? { message: m.message } : {}) }));
      const words = out.find((p) => p.who !== "narrator");
      const capped = out.find((p) => p.reason === "cap");
      return { i: asked.i, id: words?.id ?? null, ...(capped ? { reason: "cap" as const, message: capped.message } : words?.reason ? { reason: words.reason } : {}), parts: out };
    }
    const words = sayable(line.text);
    if (!words) {
      return { i: asked.i, id: null, reason: "silent" };
    }
    return { i: asked.i, ...(await make(line.who, words, line)) };
  };
  const voices = await Promise.all(ask.lines.slice(0, VOICE_BATCH_MAX).map(one));
  return { ok: true, voices };
}
