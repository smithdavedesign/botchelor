/**
 * The full-night video (David, 2026-10-19: "send the full conversation over to be generated with the transcript and a
 * few base images of both characters… this is the bread winner"). A reel is a short film of a whole night: the director
 * (After Dark's text model) picks its strongest lines (the opening, the build, the peak, the close: the peak is rarely
 * at either end) and writes each as a shot of the two of them; the shots play in order with the line as a caption.
 *
 *  - Both of them in every shot (David, 2026-10-22, on Lexi and Dex's video: it "doesn't actually show the
 *    interacting… they are not in the same video together"). A video model can only move what its first frame holds.
 *    Started from one person's portrait it filmed them alone (#588: lines said to the camera, sex played as a solo);
 *    asked for "two adults" from one portrait, it made the partner up (Star Dust and Sable's strangers). So each shot
 *    starts from a keyframe of BOTH of them: their two baselines, made by Venice's multi-image edit into one picture of
 *    them posed as the script has them at that line, in the night's place (its drawn set as a third picture, when there
 *    is one). Every test clip David liked (Chud and Sable, 2026-10-19) started from a picture of the two of them; the
 *    adult products that show two people touching all start from a frame that already holds both (docs/after-dark.md,
 *    "Videos with both of them in").
 *  - The director writes each shot as a still (`frame`: where they are, how they're posed toward each other, what they
 *    wear by then, the framing) and what they do next (`motion`), from the line's action and the lines before it. It
 *    names them only by how they look ("the woman", "the man", or by their hair when both are women or both men): a
 *    name means nothing to a picture model, and can pull a real person's face.
 *  - Voices: a model that makes its own sound (Wan 3.0, David's pick) says the line, quoted in its prompt, in the same
 *    voice words for a character every shot. A model that takes our audio in (Wan 2.5–2.7, each character's stock
 *    Kokoro voice, never a cloned one) lip-syncs it to whichever face is clearest, often the wrong one in a two-person
 *    shot (2026-10-22: Dex's line on Lexi's mouth); it stays a setting (`reel_model`).
 *  - The check: every keyframe passes Hive's age question before a video is made from it, and every shot passes Hive's
 *    moderation before it's stored (lib/adult/check.ts); a failure is discarded, never stored, and its share of the
 *    tokens given back. A keyframe doesn't get moderation of its own (2026-10-23: self-serve Hive's daily cap counts
 *    moderation requests, and a 6-shot video used 12): the shot's moderation samples its frames, the first of them that
 *    keyframe, and a keyframe isn't shown on its own until its shot has passed (lib/adult/media.ts FRAME_SHOWN). While
 *    Hive is over its daily limit (lib/adult/hive-limit.ts) no video starts, and a shot already made waits, uncollected
 *    and unchecked, until the pause is over.
 *  - The price: `reel_tokens` bought tokens (After Dark's settings), admins free.
 *  - On Replicate, the backup (`media_provider`, David 2026-10-22; lib/adult/replicate.ts): the keyframe is Qwen-Image-
 *    Edit's, the shot Wan 2.2's, both with Replicate's safety checker off and both through the same Hive check. Wan
 *    2.2 is silent, so a shot with a line goes to the talk model instead (`replicate_talk_model`, Wan 2.6 since
 *    2026-11-01), which says the line itself (`speaks`). One the talk model can't make goes back to Wan 2.2, its line
 *    then said by the character's stock Kokoro voice, stored beside it (an adult_images 'audio', `audio_id`) and played
 *    with it. A shot keeps who makes it (`provider`), so a reel started on one finishes there.
 *
 * The keyframes are drawn, checked and queued when the reel starts. Shots take minutes on Venice, so a reel is then
 * advanced by whoever's watching (GET polls advanceReel).
 */
import { createHash } from "node:crypto";
import { cameraWords, type CameraMoveId } from "./camera-moves";
import { picturesBlocked } from "./readiness";
import { isAdmin } from "../admins";
import { moreTokensLine, refundAdTokens, spendAdTokens } from "./tokens";
import type { Character } from "../character";
import { loadCharacter } from "../character";
import { artStyleOf, styledPrompt } from "../art-style";
import type { Db } from "../db";
import { keepBytes } from "../object-store";
import { checkAdultText } from "../safety";
import { getSet } from "../sets";
import { normalizeScene, setPath } from "../venues";
import { ACTS, crossesTaboo, viewerLine } from "./acts";
import { directorHint, framingScores, scoresFrom } from "./framing";
import type { CheckResult } from "./check";
import { checkMedia } from "./moderation";
import { providerError, runMedia } from "./fallback";
import { hiveGate, hivePausedErrorMessage, hivePausedReason, HivePausedError, hivePausedUntil } from "./hive-limit";
import type { PlaceStop } from "./continuity";
import { beatPictureFor, positionIn } from "./beats";
import { ensureBaseline, ensureNudeBaseline, lookWords, signedMediaUrl, type FaceEdit } from "./media";
import { keptDetailWords } from "../looks";
import { nudeSql } from "./attire";
import { adultModel } from "./mode";
import { PICK_LINES_MAX, REEL_STALLED_MS, refilmTokens } from "./reel-timing";
import { cancelPrediction, createPrediction, downloadOutput, getPrediction, isDone, noOutput, outputUrls, ReplicateError, runModel, type Prediction, type ReplicateFile } from "./replicate";
import { dropForeignActions, eligiblePair, type SceneLine } from "./scenes";
import { groupNights, type NightChapter } from "./nights";
import { SHOWN_NIGHT_REEL } from "./gallery";
import { adultKeys, DEFAULT_REPLICATE_VOICE_MODEL, getAdultSettings, type MediaProvider } from "./settings";
import { padWav, wavSeconds } from "./wav";
import { STAGES } from "./stages";
import { faceReferenceId, NO_STEERING, ratingsFor, steeringFor } from "./steering";
import { logRequest, requestJson, withRequestLog, type LoggedRequest } from "./request-log";
import { candidates, ensureTagged, placeKeys, rank, tagNow } from "./media-tags";
import { giveBackIncludedClip } from "./usage";
import { jobKey, jobUsability, recordJobFailure, recordJobSpend } from "../connections";
import { replicateVoice, voiceFor } from "../voice";
import { logShotFailures } from "./video-failures";
import { escapeRegExp } from "../text";
import { GENERATE_TIMEOUT_MS, readCapped, timeoutSignal, TooLargeError } from "../fetch-limits";
import { cleanProblems, fixLead, fixNegative, type VideoProblem } from "./video-fix-shared";
import { assertGenerating } from "../compute";
import { voiceSide, type VoiceSide } from "../voice-side";

// A character's stock voice lives in the shared voice kit (lib/voice.ts) now; reels and their callers still import it from here.
export { replicateVoice, voiceFor };

export const VENICE = "https://api.venice.ai/api/v1";
const WORDS_5S = 12;
const WORDS_MAX = 24;
const SHOTS_PER_POLL = 2;
/**
 * A shot Hive couldn't check (busy, rate-limited) waits this long before it's fetched and sent again. Without it, an
 * open page polling every 15s re-sent two 10 MB shots to Hive each time, which kept Hive rate-limiting the whole site
 * (2026-10-19). And a reel still waiting after REEL_GIVE_UP_MS gives up on those shots, so it stops blocking new ones.
 */
export const CHECK_RETRY_MS = 10 * 60 * 1000;
export const REEL_GIVE_UP_MS = 3 * 60 * 60 * 1000;
/**
 * How long one collecting pass holds a reel (advanceReel), renewed as it goes: only a pass cut off (a deploy, a crash)
 * lets it lapse, and the reel is free again this long after.
 */
const COLLECT_LEASE_S = 120;
/** Renewed when the pass has held it this long, before its next shot. */
const RENEW_AFTER_MS = 30_000;
/**
 * The multi-image edit that draws a shot's keyframe: hosted by Venice itself, uncensored, and it keeps both faces (the
 * bake-off of 2026-10-22: FireRed missed the pose and kept a baseline's lingerie). $0.04 a keyframe.
 */
export const KEYFRAME_MODEL = "qwen-edit-uncensored";
/** Its prompt limit (promptCharacterLimit in Venice's model list). */
const KEYFRAME_PROMPT_MAX = 1500;
/** From "undressing" (stage 4 of 5) on, a keyframe is explicit; before it, they're dressed; from "sex", nude. */
const UNDRESSED_FROM = 3;
export const NUDE_FROM = 4;
/**
 * What they wear in a keyframe, by how far the night had gone, never what their portrait wears (2026-10-22, the first
 * live reel: told to keep each "exactly as in their own picture", Lexi kept her portrait's lingerie through the sex).
 */
export const clothesAt = (stage: number) =>
  stage >= NUDE_FROM
    ? // 2026-10-26: "nude unless the moment says otherwise" kept the camisole from her picture on. Spelled out, it comes off.
      "both completely naked, none of the clothes from their pictures (no top, no camisole, no underwear), unless the moment says otherwise"
    : stage >= UNDRESSED_FROM
      ? "they're half undressed, as the moment says"
      : // Clips of 2026-10-22: "dressed as the moment says" still lost the man's shirt in a kiss. Spelled out, it stays on.
        "they're dressed as the moment says, not nude: both fully clothed, shirts and tops on and done up";
/** Between two keyframe checks, and before asking again when Hive couldn't check one: Hive rate-limits a burst. */
const CHECK_PAUSE_MS = 1500;
const CHECK_AGAIN_MS = 5000;
/** A shot with no video queued this long after its reel started was cut off while starting (the POST runs 300 s at most). */
const NEVER_QUEUED_MS = 10 * 60 * 1000;
/** Models that take our audio in and lip-sync to it; anything else gets the line quoted in its prompt. */
const AUDIO_IN = /^wan-2\.(5|6)|^wan-2-7-(image|text)-to-video/;
/** On every shot: away from anyone young-looking, and from what breaks a shot of two (a third person, a cut). */
const SHOT_NEGATIVE =
  "child, teen, minor, young-looking, cartoon, anime, distorted faces, extra limbs, text, watermark, " +
  "a third person, extra people, a duplicate person, scene cut, scene change, morphing face";
/** A shot's negative prompt: the shots' own, what the pair's ratings steer away from, and what its 🩹 fix keeps out. */
const shotNegative = (s: Pick<ReelShot, "fix">, avoid?: string): string => [SHOT_NEGATIVE, avoid, fixNegative(s.fix ?? [])].filter(Boolean).join(", ");

export type ReelShot = {
  line: number;
  who: "a" | "b";
  text: string;
  /**
   * The other one's answer, said in the same shot (David, 2026-11-18: "one or two lines" a clip): the next line of the
   * script when it's theirs, right after, and both fit the shot. Said only by a model that voices quoted lines itself.
   */
  reply?: { who: "a" | "b"; text: string };
  /** How long the shot runs on Venice (a night's shots: 10, like a Studio animation); unset, as long as its line needs. */
  seconds?: number;
  /** The director's still of the two of them at this line: what the keyframe shows. */
  frame?: string;
  /** What they do next: what the shot shows. */
  motion: string;
  /**
   * The owner's own words for what happens in the video (David, 2026-11-09: "allow a way for us to change the prompt for
   * the video"): when set, they lead the shot's video prompt in place of the director's `motion`. The line said stays
   * the transcript's own. Set on a draft (setShotVideoWords) or when filming one shot again (refilmShot).
   */
  video_words?: string;
  /** The line's own *action* from the transcript (its stage direction), kept as a hint for the owner's video words. */
  line_action?: string;
  /**
   * Why its last filming didn't come through, kept when the video came back to its storyboard (reopenShots) so the
   * owner sees what went wrong before filming it again. Cleared once it's queued again.
   */
  last_try?: string;
  /**
   * The storyboard's stages (docs/PRDs/reel-storyboard.md): `planned` (picked, no keyframe yet), `frame_ready` (its
   * keyframe drawn, checked and kept — ready to film), then the filming ones: `queued` (video in flight), `ready`,
   * `discarded` (the check refused its keyframe), `failed`. A one-tap reel runs planned -> frame_ready -> queued at once.
   */
  status: "planned" | "frame_ready" | "queued" | "ready" | "discarded" | "failed";
  /** Where the line was said and how far the night had gone by it, kept on the shot so a draft can be drawn/filmed later. */
  place?: string | null;
  stage?: number;
  queue_id?: string;
  model?: string;
  /** While queued, the keyframe the shot starts from (an adult_images 'frame' of the two of them); once ready, the shot. */
  media_id?: string;
  reason?: string;
  /** After a check that couldn't run: not fetched or sent to Hive again before this time. */
  retry_at?: string;
  /** Made on Replicate (unset: Venice). Its `queue_id` is then the prediction's id. */
  provider?: "replicate";
  /** What was sent to queue its video (lib/adult/request-log.ts): kept on the shot's video row once it's in. */
  request?: LoggedRequest[];
  /** On Replicate: the stock voice that says the line, and once the shot is in, that line (an adult_images 'audio'). */
  voice?: string;
  audio_id?: string;
  /**
   * Its line already said, before the video (an adult_images 'audio', padded to the shot's length) and how long it runs:
   * made for a speech model (Wan 2.2 S2V), which moves the speaker's lips to it (2026-11-09). If that model can't make
   * the shot, the silent one does and this same voice plays beside it, so it's never said twice.
   */
  said_id?: string;
  said_s?: number;
  /** Made on its owner's own key (Connections, "After Dark videos"): collected, stopped and paid for there. */
  own?: boolean;
  /** On Replicate: made by the talk model, which says the line itself (its own sound, no `audio_id`). */
  speaks?: boolean;
  /**
   * While a talking shot is queued: the silent model's prediction to queue in its place if the talk model can't make it
   * (fails, refuses or is cancelled), its line then said beside it as before. Never shown to the reel's viewer.
   */
  silent_retry?: { model: string; input: Record<string, unknown> };
  /**
   * Why the talk model didn't make it, when the silent model made it instead and its line plays beside it (2026-11-04:
   * every shot of a night's video came back with mouths still, and nothing said the talk model had refused them).
   */
  voiceless?: string;
  /** Added by the owner from the transcript (addShotLines), not picked by the director. */
  picked?: true;
  /** The keyframe it started from, once that passed the check (an adult_images 'frame'): what Keep going carries on from. */
  frame_id?: string;
  /**
   * Who drew its keyframe, and whether the keyframe or the video went to the other provider because the configured one
   * was limited (lib/adult/fallback.ts). A queued video is always collected where it was queued (`provider`).
   */
  frame_provider?: MediaProvider;
  fell_back?: boolean;
  /**
   * In a reel of the whole night (scope "night"), the chapter its line is from: its number, its saved night (null: the
   * running scene's when the reel was made), and the line's index in that chapter (`line` counts across the night).
   */
  chapter?: number | null;
  night_id?: string | null;
  chapter_line?: number;
  /**
   * It starts from one of the night's beat pictures (lib/adult/beats.ts), already in the gallery and checked, instead of
   * a keyframe drawn for it: `media_id` and `frame_id` are that picture.
   */
  from_beat?: boolean;
  /**
   * When it was moved to the Archive (archiveShot): kept, never deleted, and out of every player until it's put back
   * (lib/adult/clip-chains.ts playable).
   */
  archived_at?: string;
  /** Archived by a 👎 on the shot (shotsFollowRating), so taking the 👎 back puts it back; one archived by hand stays. */
  archived_by?: "rating";
  /**
   * The storyboard (docs/PRDs/reel-storyboard.md; David, 2026-10-24): the owner's own words that lead this one shot's
   * keyframe (so they can redraw it to exactly what they want), and whether they've approved its picture. A reel is only
   * filmed once every kept shot is approved. A redraw clears the approval (the new picture needs a look).
   */
  custom?: string;
  approved?: boolean;
  /** The lines just before this one (up to SHOT_CONTEXT), so the storyboard shows where in the night it is. */
  before?: { who: "a" | "b"; text: string }[];
  /** It starts from a picture the owner picked from the pair's own (useShotPicture): `media_id` and `frame_id` are it. */
  from_picture?: boolean;
  /** It IS a video the owner already made (useShotVideo): `media_id` is that clip, the shot is done (ready), not filmed. */
  from_video?: boolean;
  /** It starts straight from a frame cut from the video before it (Keep going from here, seamless): `media_id` and `frame_id` are it. */
  from_cut?: boolean;
  /**
   * Seen through one of their eyes (David, 2026-10-26: "generating people together is way harder than POV shots"): `a`
   * or `b`, whose eyes; the other is the one in full. Its keyframe starts from that one's face only, and its video is
   * first person (the line said off camera when the one whose eyes they are says it).
   */
  eyes?: "a" | "b";
  /** How the camera moves through it (lib/adult/camera-moves.ts; a clip's tiles): steady when there's none. */
  camera?: CameraMoveId;
  /** Drawn like one of the pair's pictures (the storyboard's Draw like it): its pose, framing and place, as Picture 3. */
  ref_id?: string;
  /** Re-filmed (refilmShot): what this shot's new video cost, given back if it fails and cleared once it's settled. */
  refilm_tokens?: number;
  /**
   * 🩹 Fix (refilmShot, lib/adult/video-fix-shared.ts): what was wrong with the shot's video when it was filmed again,
   * put right in its prompt and kept out of it (its negative) while that's the shot's film.
   */
  fix?: VideoProblem[];
  /** The video's one free fix went to this shot (once a video, for a shot marked broken). */
  fix_free?: boolean;
  /** The film being made now is that free fix: if it doesn't come through, the free one is back (settleIfDone). */
  refilm_free?: boolean;
  /**
   * Re-filmed (refilmShot): the video the film being made replaces. Once the new one is in, the old one leaves the
   * galleries (`superseded_by`, as a fixed picture's Keep does), so the Studio shows the fix in its place.
   */
  replaces?: string;
  /** Read with the reel for the one watching, never stored in it: their 👍/👎 on the shot and what was off (lib/adult/steering.ts). */
  rating?: 1 | -1 | null;
  tags?: string[];
};
/**
 * A clip (lib/adult/clips.ts): one shot made on request, from the menu's act or the scene's latest moment, and the clip
 * it keeps going from. `label` is what the videos list calls it.
 */
export type ClipMeta = {
  act: string | null;
  swap: boolean;
  from: string | null;
  stage: number;
  place: string | null;
  label: string;
  /**
   * Kept going from a moment of a video (lib/adult/clips.ts, lib/adult/moments.ts): the video, the second it was cut
   * at, and whether the clip starts straight from that frame (seamless) or from a fresh keyframe of their faces with it
   * as Picture 3.
   */
  cut?: { video: string; at: number; seamless: boolean };
  /** Kept going with the owner's own words for what happens next (lib/adult/clips.ts): the director wrote its motion from them. */
  prompt?: string;
  /** Seen through one of their eyes (an act's first-person view): whose. */
  eyes?: "a" | "b";
  /** One of a subscriber's included clips (#1005): the month it was taken from, given back there if it fails. */
  included?: string;
};
/** A video: a night's reel (`kind` "night", the default) or a clip; `a` and `b` are the pair's ids, lower first. */
export type Reel = {
  id: string;
  /** `draft`: planned, its pictures being drawn/approved, not yet filmed (docs/PRDs/reel-storyboard.md). */
  status: "draft" | "making" | "ready" | "failed";
  tokens: number;
  shots: ReelShot[];
  created_at: string;
  kind?: "night" | "clip";
  clip?: ClipMeta | null;
  a?: string;
  b?: string;
  /** A night's reel: one chapter or the whole night, and the chapters it filmed (null: made before it was recorded). */
  scope?: ReelScope | null;
  chapters?: ReelChapter[] | null;
  /**
   * When a filmed night's video came back to its storyboard because nothing came through (David, 2026-11-09: "it
   * should stick as a draft"): its pictures kept, ready to film again. Such a draft is listed with the pair's videos.
   */
  returned_at?: string | null;
};

type Fetch = typeof fetch;
let testFetch: Fetch | null = null;
export function setReelFetchForTests(f: Fetch | null): void {
  testFetch = f;
}
const doFetch: Fetch = (...a) => (testFetch ?? fetch)(...a);
let pauseScale = 1;
/** Tests run the pauses between Hive checks at no length. */
export function setReelPausesForTests(on: boolean): void {
  pauseScale = on ? 1 : 0;
}
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms * pauseScale));

/**
 * What a line says out loud (its *action* apart), cut to what fits a shot: at the last whole sentence within WORDS_MAX
 * words, never mid-sentence (2026-11-04: "is the clip long enough for the copy?"); a first sentence longer than that
 * ends at WORDS_MAX words with "…".
 */
export function spoken(text: string): { speech: string; action: string } {
  const m = text.match(/^\*([^*]+)\*\s*([\s\S]*)$/);
  const words = (m ? m[2] : text).trim().split(/\s+/).filter(Boolean);
  const action = m ? m[1].trim() : "";
  if (words.length <= WORDS_MAX) return { speech: words.join(" "), action };
  const fits = words.slice(0, WORDS_MAX);
  const end = fits.findLastIndex((w) => /[.!?…]["'”’)]*$/.test(w));
  return { speech: end >= 0 ? fits.slice(0, end + 1).join(" ") : `${fits.join(" ").replace(/[,;:\s]+$/, "")}…`, action };
}

/** One of the two as a shot names them: never by name. */
export type ReelPerson = {
  id: string;
  pronouns: string | null;
  /** The kind of voice they speak in (lib/voice-side.ts: pronouns, else their looks), as every voice of theirs is. */
  sounds?: VoiceSide;
  noun: "woman" | "man" | "person";
  /** "the woman"; or, when both are women (or both men), by their hair: "the woman with wild curly copper hair". */
  tag: string;
  /** How they look, dressed as their looks say (lib/adult/media.ts lookWords), for the director. */
  look: string;
  /** The same voice words in every shot, for a model that says the line itself. */
  voice: string;
  /** The words of their name, kept out of anything a picture or video model reads. */
  names: string[];
  /** Their whole name as written ("Chud the crusher"), taken out first, so no word of it is left over. */
  full?: string;
  /** What they always have on them, dressed or not: glasses, piercings, tattoos, marks, makeup (lib/looks.ts keptDetailWords). */
  details?: string[];
  /** The style they're drawn in (lib/art-style.ts styledPrompt): a drawn one is drawn in it in every keyframe. */
  extras?: { looks?: { style?: string } | null };
};

const nounOf = (pronouns: string | null): ReelPerson["noun"] => (pronouns?.startsWith("she") ? "woman" : pronouns?.startsWith("he") ? "man" : "person");
const HAIR = /\b(?:hair|bob|curls|braids|bun|ponytail|locks|afro|dreadlocks|buzz cut|crew cut|undercut|mohawk|bald|shaved head)\b/i;
const NAME_SKIP = new Set(["the", "and", "of", "von", "van", "der", "de", "del", "la", "le", "da"]);
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * What tells someone apart at a glance: their hair, as the look words it ("in her late twenties with pale freckled skin
 * and long auburn hair" → "long auburn hair"), else their skin, else the first thing about them.
 */
export function feature(look: string): string {
  const parts = look.split(/,\s*/).map((p) => p.trim()).filter(Boolean);
  const words = (p: string, re: RegExp) => {
    const m = p.match(re);
    if (m?.index === undefined) return "";
    // The words just before it, back to a "with" or an "and": the ones about it.
    const before = p.slice(0, m.index).split(/\b(?:with|and)\b/i).pop()!.trim().split(/\s+/).filter(Boolean).slice(-5);
    return [...before, m[0]].join(" ");
  };
  for (const p of parts) if (HAIR.test(p)) return words(p, HAIR);
  // Where they're from ("Latina", "East Asian") before the skin words that spell it out (2026-10-31).
  const from = parts.find((p) => /^\p{Lu}[\p{L}-]*( \p{Lu}[\p{L}-]*)?$/u.test(p));
  if (from) return from;
  for (const p of parts) if (/\bskin\b/i.test(p)) return words(p, /\bskin\b/i);
  return parts[0]?.split(/\s+/).slice(0, 6).join(" ") ?? "";
}

/** Words that say nothing about who's who ("a", "with", "hair", "eyes"…). */
const PLAIN = new Set(["a", "an", "the", "with", "and", "in", "of", "her", "his", "their", "to", "at", "past", "hair", "eyes", "skin", "tone", "build", "figure", "frame"]);
const contentWords = (s: string): string[] =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}'-]+/u)
    .filter((w) => w && !PLAIN.has(w));

/**
 * What tells each of two people of the same gender apart (2026-10-26: Coco and Sweet, both brunettes, were "the woman with
 * rich chocolate-brown hair" and "the woman with long straight rich chocolate-brown hair", which a picture model can't
 * tell apart). Each look's features in order (the hair, its style, where they're from, their build, the rest) are
 * scored by how many of their words the other's look doesn't have; the most telling one wins, the earlier on a tie, and
 * one that tells nothing is never taken. A short "Latina" first part is said as "the Latina woman".
 */
export function tellApart(looks: readonly [string, string], noun: ReelPerson["noun"]): [string, string] {
  const one = (look: string, other: string): string => {
    const theirs = new Set(contentWords(other));
    const parts = look.split(/,\s*/).map((p) => p.trim()).filter(Boolean);
    const hairPart = parts.find((p) => HAIR.test(p)) ?? "";
    // A style word past the colour ("… tied back in a long high ponytail"): the few words before it.
    const style = /\b(?:bob|curls|braids|bun|ponytail|locks|afro|dreadlocks|buzz cut|crew cut|undercut|mohawk)\b/i.exec(hairPart);
    const styled = style?.index !== undefined ? [...hairPart.slice(0, style.index).split(/\b(?:with|and|in)\b/i).pop()!.trim().split(/\s+/).filter(Boolean).slice(-3), style[0]].join(" ") : "";
    // A short capitalised part ("Latina", "East Asian") reads as "the Latina woman".
    const adjective = (t: string) => parts.includes(t) && /^\p{Lu}[\p{L}-]*( \p{Lu}[\p{L}-]*)?$/u.test(t);
    // Where they're from before the words that spell it out (2026-10-31: "Latina" comes with "warm tan skin and Latin
    // features" now, which would otherwise be "the woman with warm tan skin").
    const rest = parts.filter((p) => p !== hairPart).map((p) => p.split(/\s+/).slice(0, 7).join(" "));
    const candidates = [feature(look), styled, ...rest.filter(adjective), ...rest.filter((p) => !adjective(p))]
      .filter(Boolean)
      .map((text) => ({ text, adjective: adjective(text) }));
    // The most visible first (hair, its style, where they're from, then the rest), eyes last: a feature at least half its
    // own words wins in that order (2026-10-26: Juniper was "the woman with calm grey eyes", too small to tell in a picture
    // of two, though her auburn hair told her from Sweet's brown).
    const ordered = [...candidates.filter((c) => !/\beyes\b/i.test(c.text)), ...candidates.filter((c) => /\beyes\b/i.test(c.text))];
    let best: { text: string; adjective: boolean; score: number } | null = null;
    for (const c of ordered) {
      const words = contentWords(c.text);
      if (!words.length) continue;
      const score = words.filter((w) => !theirs.has(w)).length / words.length;
      if (score >= 0.5) {
        best = { ...c, score };
        break;
      }
      if (score > 0 && (!best || score > best.score)) best = { ...c, score };
    }
    if (!best) return `the ${noun}`;
    return best.adjective ? `the ${best.text} ${noun}` : `the ${noun} with ${best.text}`;
  };
  return [one(looks[0], looks[1]), one(looks[1], looks[0])];
}

/** The same voice words for a character in every shot. */
const voiceWords = (noun: ReelPerson["noun"], age: number) =>
  noun === "man" ? (age >= 35 ? "a deep, warm man's voice" : "a man's voice") : noun === "woman" ? (age >= 35 ? "a low, warm woman's voice" : "a bright woman's voice") : "a soft voice";

/**
 * One character as a picture or a shot names them: "the woman", "the man" or "the person" (`tag` when two of them need
 * telling apart), never by name. On their own it's a picture of one (lib/adult/step-in-picture.ts).
 */
export function reelPerson(c: Character, viewer?: string | null, tag: string | null = null): ReelPerson {
  const noun = nounOf(c.pronouns);
  return {
    id: c.id,
    pronouns: c.pronouns,
    sounds: voiceSide(c),
    noun,
    tag: tag ?? `the ${noun}`,
    look: lookWords(c, false, viewer),
    voice: voiceWords(noun, c.age),
    details: keptDetailWords(c.extras?.looks),
    extras: { looks: { style: artStyleOf(c) } },
    full: c.name.trim(),
    names: c.name
      .split(/[\s-]+/)
      .map((w) => w.replace(/[^\p{L}'’]/gu, ""))
      .filter((w) => w.length >= 3 && !NAME_SKIP.has(w.toLowerCase()))
      .map(cap),
  };
}

/**
 * The two of them as a reel names them: "the woman" and "the man"; two women (or two men) by what tells them apart
 * (tellApart), so a picture model can tell who's who; and, when even that reads the same, first and second.
 */
export function reelCast(a: Character, b: Character, viewer?: string | null): [ReelPerson, ReelPerson] {
  const same = nounOf(a.pronouns) === nounOf(b.pronouns);
  const tags = same ? tellApart([lookWords(a, true, viewer, true), lookWords(b, true, viewer, true)], nounOf(a.pronouns)) : null;
  const pair: [ReelPerson, ReelPerson] = [reelPerson(a, viewer, tags?.[0] ?? null), reelPerson(b, viewer, tags?.[1] ?? null)];
  if (pair[0].tag === pair[1].tag) {
    pair[0].tag = `the first ${pair[0].noun}`;
    pair[1].tag = `the second ${pair[1].noun}`;
  }
  return pair;
}

/** Their names in anything a picture or video model reads become how they look ("Dex's hands" → "the man's hands"). */
export function withoutNames(text: string, cast: readonly ReelPerson[]): string {
  // The whole name first, however it's cased ("Chud the crusher" left "the man the crusher"), then each word of it, then
  // a tag said twice in a row ("Star Dust" was "the woman the woman"; 2026-11-10: 29 of a week's 78 pictures).
  const whole = cast.reduce((t, p) => (p.full && p.full.includes(" ") ? t.replace(new RegExp(`\\b${escapeRegExp(p.full)}\\b`, "gi"), p.tag) : t), text);
  const words = cast.reduce((t, p) => p.names.reduce((u, w) => u.replace(new RegExp(`\\b${escapeRegExp(w)}\\b`, "g"), p.tag), t), whole);
  return cast.reduce((t, p) => t.replace(new RegExp(`\\b(${escapeRegExp(p.tag)})(?:\\s+${escapeRegExp(p.tag)}\\b)+`, "gi"), "$1"), words);
}

const POSSESSIVE = { woman: "her", man: "his", person: "their" } as const;
/** A place for a picture: "Lexi's bedroom" (or the stored "Lexis bedroom") is "her bedroom". */
export function placeWords(place: string, cast: readonly ReelPerson[]): string {
  let out = place.replace(/’/g, "'");
  // As written, capitalised: a Rose's name never touches "the rose garden".
  for (const p of cast) for (const w of p.names) out = out.replace(new RegExp(`\\b${escapeRegExp(w)}(?:'s|s)?\\b`, "g"), POSSESSIVE[p.noun]);
  return out.trim();
}

/** Where the night stood: the scene's (or a saved night's) place and set, the stops it made, its date, and its stage. */
export type ReelWhere = { place: string | null; set: string | null; history: readonly PlaceStop[]; date: string | null; stage: number };

/**
 * What a reel films: one chapter (the running scene's, or one saved chapter), or the whole night, every chapter since
 * it began (lib/adult/nights.ts: the saved chapters filed one after another since the last Start over, then the scene's
 * own). David, 2026-10-23: a video made on chapter 2's eight lines showed nothing of chapter 1, the night's main events.
 */
export type ReelScope = "chapter" | "night";
export const REEL_SCOPES = ["chapter", "night"] as const;

/** One chapter a reel filmed: its number, the saved night it's filed as (null: the running scene's), and its line count. */
export type ReelChapter = NightChapter;

/**
 * The lines a reel films and where each was said. `lines` runs across the chapters in order (a line's index is its
 * place in all of them); `places` and `stages` are each line's own, from its own chapter; `chapterOf` is each line's
 * index in `chapters`. `where` is stitched across them: where the night began, where it is now, every stop between.
 */
export type ReelNight = {
  lines: SceneLine[];
  where: ReelWhere;
  scope: ReelScope;
  chapters: ReelChapter[];
  places: (string | null)[];
  stages: number[];
  chapterOf: number[];
};

type NightPart = {
  id: string | null;
  lines: SceneLine[] | null;
  place: string | null;
  set_place: string | null;
  place_history: PlaceStop[] | null;
  stage: number | null;
  date_setting: string | null;
  chapter: number | null;
  created_at: string | Date;
};
const PART_COLUMNS = "id, lines, place, set_place, place_history, stage, date_setting, chapter, created_at";

/**
 * The night a reel films and where it happened: by default one chapter (the running scene, or one of the pair's saved
 * nights by `nightId`); with scope "night", every chapter of the night that one belongs to (the running scene's: its
 * saved chapters and its own; a saved chapter's: its night's chapters, and the scene's when that night is still
 * running). Read here rather than through openScene, whose lines (the page's copy) leave out `moved_to`, where they
 * went. No lines when the pair has no scene yet; null for a pair outside this person's after dark, or someone else's night.
 */
export async function reelNight(db: Db, ownerId: string, x: string, y: string, nightId?: string | null, scope: ReelScope = "chapter"): Promise<ReelNight | null> {
  const pair = await eligiblePair(db, ownerId, x, y);
  if (!pair) return null;
  const sceneRow = (
    await db.query<NightPart>(
      `select null as id, lines, place, set_place, place_history, stage, null as date_setting, chapter, updated_at as created_at from adult_scenes where owner_id = $1 and character_a = $2 and character_b = $3`,
      [ownerId, ...pair],
    )
  ).rows[0];
  let parts: NightPart[];
  if (scope === "chapter") {
    if (nightId) {
      const row = (await db.query<NightPart>(`select ${PART_COLUMNS} from adult_nights where id = $1 and owner_id = $2 and character_a = $3 and character_b = $4`, [nightId, ownerId, ...pair])).rows[0];
      if (!row) return null;
      parts = [row];
    } else parts = sceneRow ? [sceneRow] : [];
  } else {
    const saved = (await db.query<NightPart & { id: string }>(`select ${PART_COLUMNS} from adult_nights where owner_id = $1 and character_a = $2 and character_b = $3 order by created_at, chapter nulls first, id`, [ownerId, ...pair])).rows;
    const groups = groupNights(saved, sceneRow ? { chapter: sceneRow.chapter ?? 1 } : null);
    const scenePart = sceneRow?.lines?.length ? [sceneRow] : [];
    if (nightId) {
      const g = groups.find((n) => n.rows.some((r) => r.id === nightId));
      if (!g) return null;
      parts = [...g.rows, ...(!g.complete && g === groups.at(-1) ? scenePart : [])];
    } else {
      const latest = groups.at(-1);
      parts = [...(latest && !latest.complete ? latest.rows : []), ...scenePart];
      if (!parts.length && sceneRow) parts = [sceneRow];
    }
  }
  return stitchNight(parts, scope);
}

/** The chapters as one night: their lines in order, each with its own chapter's places and stages; `where` across them. */
function stitchNight(parts: readonly NightPart[], asked: ReelScope): ReelNight {
  const out: ReelNight = { lines: [], where: { place: null, set: null, history: [], date: null, stage: 0 }, scope: "chapter", chapters: [], places: [], stages: [], chapterOf: [] };
  for (const [k, p] of parts.entries()) {
    const lines = (p.lines ?? []).map((l) => ({ ...l, text: dropForeignActions(l.text) }));
    const where: ReelWhere = { place: p.place ?? null, set: p.set_place ?? null, history: p.place_history ?? [], date: p.date_setting ?? null, stage: p.stage ?? 0 };
    out.lines.push(...lines);
    out.places.push(...placesOf(lines, where));
    out.stages.push(...lines.map((l) => l.stage ?? where.stage));
    out.chapterOf.push(...lines.map(() => k));
    out.chapters.push({ chapter: p.chapter ?? null, night_id: p.id ?? null, lines: lines.length });
    // Where it is now is the latest chapter's; the place history carries on across a night's chapters (Start over
    // clears it), so the latest chapter's copy holds every stop since the night began.
    out.where = { ...where, history: where.history.length >= out.where.history.length ? where.history : out.where.history, date: out.where.date ?? where.date };
  }
  out.scope = asked === "night" && out.chapters.length > 1 ? "night" : "chapter";
  return out;
}

/**
 * Where each line was said: where the night began, then wherever a line agreed to go (`moved_to`; that line itself is
 * still where they were). The night began at the place history's stop before its moves, else where they are now.
 */
export function placesOf(lines: readonly SceneLine[], where: ReelWhere): (string | null)[] {
  const moves = lines.filter((l) => l.moved_to).length;
  const before = moves ? where.history[where.history.length - 1 - moves] : undefined;
  let here = (moves ? (before?.set ?? before?.place ?? where.date) : (where.set ?? where.place ?? where.date)) ?? null;
  return lines.map((l) => {
    const at = here;
    if (l.moved_to) here = l.moved_to;
    return at;
  });
}

/** A shot as the director writes it: the line, a still of the two of them at it, and what they do next. */
export type ShotPick = { line: number; frame: string; motion: string; eyes?: "a" | "b" };
/** First-person shots in one film, at most (the rest keep both of them in frame). */
export const POV_SHOTS_MAX = 2;
/** Whose eyes, from what the director wrote: one of the two by how they're named (their tag), in the pair's order. */
export function eyesFromTag(cast: readonly [ReelPerson, ReelPerson], v: unknown): "a" | "b" | undefined {
  if (typeof v !== "string" || !v.trim()) return undefined;
  const t = v.trim().toLowerCase();
  const k = cast.findIndex((p) => p.tag.toLowerCase() === t);
  return k === 0 ? "a" : k === 1 ? "b" : undefined;
}

/** The two of them as far as the night had gone, for a still the director didn't write. */
const STILLS = [
  "standing close together, facing each other, both dressed, talking and smiling",
  "close together, one's hand on the other's waist, both dressed, looking into each other's eyes",
  "kissing, their arms around each other, both dressed",
  "kissing and undressing each other, clothes half off",
  "having sex, their bodies pressed together, both nude",
] as const;
export const stillOf = (cast: readonly ReelPerson[], stage: number) =>
  `${cap(cast[0].tag)} and ${cast[1].tag}, ${STILLS[Math.max(0, Math.min(STILLS.length - 1, stage))]}. Medium shot, both faces visible.`;
export const motionOf = (cast: readonly ReelPerson[], speaker: ReelPerson, action: string) =>
  action ? `${cap(speaker.tag)} ${withoutNames(action[0].toLowerCase() + action.slice(1), cast).replace(/[.!]+$/, "")}, and the other answers it.` : "The two of them stay close, moving together.";

/**
 * The most lines the director is shown. A chapter is filed at about 120 (lib/adult/scenes.ts CHAPTER_LINES), so one
 * chapter is always shown whole; a longer night is cut to this many first, fairly across its chapters.
 */
export const DIRECTOR_MAX_LINES = 160;

/** `k` of `items` spread across them, more of them past the middle where a night peaks (fewer when two land on one). */
function spread<T>(items: readonly T[], k: number): T[] {
  const out: T[] = [];
  for (let j = 0; j < k; j++) {
    const t = k === 1 ? 0.6 : Math.pow(j / (k - 1), 0.8);
    const pick = items[Math.min(items.length - 1, Math.round(t * (items.length - 1)))];
    if (pick !== undefined && !out.includes(pick)) out.push(pick);
  }
  return out;
}

/** Exactly `k` of `items` (all of them when there are no more), spread as `spread` does and kept in order. */
function spreadFull<T>(items: readonly T[], k: number): T[] {
  if (k >= items.length) return [...items];
  const out = spread(items, k);
  // Two landed on one: the rest from the end back, past the middle where it peaks.
  for (let i = items.length - 1; out.length < k && i >= 0; i--) if (!out.includes(items[i])) out.push(items[i]);
  return items.filter((x) => out.includes(x));
}

/**
 * `total` shared out across groups of these sizes, as near their share as it goes and never more than a group has:
 * every group with something in it gets at least one when there's enough to go round (otherwise they go to groups
 * spread across the night, past the middle).
 */
export function shareOut(sizes: readonly number[], total: number): number[] {
  const live = sizes.map((n, k) => ({ n, k })).filter((g) => g.n > 0);
  const out = sizes.map(() => 0);
  const sum = live.reduce((t, g) => t + g.n, 0);
  if (!sum || total <= 0) return out;
  if (total >= sum) return [...sizes];
  if (total < live.length) {
    for (const g of spread(live, total)) out[g.k] = 1;
    return out;
  }
  for (const g of live) out[g.k] = 1;
  const rest = total - live.length;
  let left = rest;
  // The rest by share, then the largest remainders.
  const share = live.map((g) => ({ ...g, share: ((g.n - 1) * rest) / (sum - live.length) }));
  for (const g of share) {
    const whole = Math.min(g.n - 1, Math.floor(g.share));
    out[g.k] += whole;
    left -= whole;
  }
  for (const g of [...share].sort((p, q) => q.share - Math.floor(q.share) - (p.share - Math.floor(p.share)))) {
    if (left > 0 && out[g.k] < g.n) {
      out[g.k]++;
      left--;
    }
  }
  for (const g of share) while (left > 0 && out[g.k] < g.n) (out[g.k]++, left--);
  return out;
}

/** `n` of these, fairly across their chapters (`chapterOf`), spread within each one: no chapter dropped for being early. */
export function acrossChapters<T extends { i: number }>(items: readonly T[], n: number, chapterOf: readonly number[]): T[] {
  const ids = [...new Set(items.map((x) => chapterOf[x.i] ?? 0))].sort((p, q) => p - q);
  const by = ids.map((c) => items.filter((x) => (chapterOf[x.i] ?? 0) === c));
  const quota = shareOut(by.map((g) => g.length), n);
  return by.flatMap((g, k) => (quota[k] ? spreadFull(g, quota[k]) : []));
}

/** What the director needs to know of a night of several chapters: each line's chapter, and the chapters' numbers. */
export type DirectorNight = { chapterOf: readonly number[]; chapters: readonly Pick<ReelChapter, "chapter">[] };

/**
 * The shots a reel is made of: the director's pick of the strongest moments across the night, in order, each written
 * as a still of the two of them and what they do next. Falls back to lines spread across the night, weighted past the
 * middle, with a still from how far the night had gone and the line's own action, when the model's pick can't be read.
 * With `night` (a reel of a whole night of chapters), every line is numbered across the chapters and labelled by its
 * own; a night too long to show whole is cut fairly across its chapters first, and the fallback spreads per chapter.
 */
export async function pickShots(
  db: Db,
  lines: SceneLine[],
  n: number,
  cast: [ReelPerson, ReelPerson],
  places: readonly (string | null)[],
  stages: readonly number[],
  night?: DirectorNight | null,
  /** What comes out best for this viewer, which act seen through whose eyes (lib/adult/framing.ts directorHint). */
  hint?: string,
): Promise<ShotPick[]> {
  const all = lines.map((l, i) => ({ i, ...spoken(l.text) })).filter((l) => l.speech.split(" ").length >= 3);
  if (!all.length) return [];
  const want = Math.min(n, all.length);
  const several = Boolean(night && night.chapters.length > 1);
  const chapterOf = night?.chapterOf ?? lines.map(() => 0);
  const chapterName = (i: number) => {
    const c = night?.chapters[chapterOf[i] ?? 0];
    return typeof c?.chapter === "number" ? `chapter ${c.chapter}` : `part ${(chapterOf[i] ?? 0) + 1}`;
  };
  // Too long to show whole: the same spread, per chapter, so every chapter is still there to pick from.
  const usable = all.length > DIRECTOR_MAX_LINES ? acrossChapters(all, DIRECTOR_MAX_LINES, chapterOf) : all;
  const speaker = (i: number) => cast[lines[i].who === "a" ? 0 : 1];
  const whoOf = (i: number) => lines[i].who;
  // A shot of a line with nothing from the director: a still from how far the night had gone, and the line's own action.
  const fresh = (i: number): ShotPick => ({ line: i, frame: stillOf(cast, stages[i] ?? 0), motion: motionOf(cast, speaker(i), spoken(lines[i].text).action) });
  try {
    const row = (l: (typeof usable)[number]) =>
      [String(l.i), ...(several ? [chapterName(l.i)] : []), speaker(l.i).tag, places[l.i] ? placeWords(places[l.i]!, cast) : "?", STAGES[stages[l.i]] ?? "?", `${l.action ? `(${l.action}) ` : ""}${l.speech}`].join(" | ");
    const list = usable.map(row).join("\n");
    const spans = several
      ? night!.chapters
          .map((_, k) => {
            const own = all.filter((l) => chapterOf[l.i] === k);
            return own.length ? `${cap(chapterName(own[0].i))} is lines ${own[0].i}–${own[own.length - 1].i}` : "";
          })
          .filter(Boolean)
      : [];
    const each = want >= 4 ? ` (at least ${Math.floor(want / 3)} each)` : "";
    const raw = await (await adultModel(db)).complete(
      [
        { role: "system", content: "You direct a short film cut from a private night between two consenting adults. You pick lines from its script; you never write new dialogue." },
        {
          role: "user",
          content: [
            "The two of them, named only like this, never by name:",
            ...cast.map((p) => `- ${p.tag}: a ${p.noun}${p.look ? `, ${p.look}` : ""}`),
            "",
            ...(several
              ? [
                  `The whole night, in ${night!.chapters.length} chapters one after another, its lines numbered straight through: ${spans.join("; ")}.` +
                    (usable.length < all.length ? " It's long, so only some of each chapter's lines are here." : ""),
                  `One line per row as "index | chapter | who says it | where | how far it's gone | (what they do) what they say":`,
                ]
              : [`The night, one line per row as "index | who says it | where | how far it's gone | (what they do) what they say":`]),
            list,
            "",
            several
              ? `Pick the ${want} lines that make the best short film of the whole night, in order: its strongest moments across all of its chapters, how it opens, how it builds, its peak (the most intense moment, wherever in the night it comes) and how it closes. ` +
                `Take them from across the night${want >= night!.chapters.length ? ", at least one from each chapter" : ""}, not only the latest chapter. Prefer short, vivid spoken lines, and give both of them lines${each}.`
              : `Pick the ${want} lines that make the best short film of this night, in order: how it starts, how it builds, its most intense moment (usually in the middle or later, not at either end) and how it lands. ` +
                `Prefer short, vivid spoken lines, and give both of them lines${each}.`,
            "Every shot is a 10-second clip of the two of them together in one frame, doing what the script has them doing at that line: its action, and the lines just before it. For each shot write:",
            `- "frame": one photograph of that moment, already under way, in one or two sentences: where they are (exactly the place in that line's "where" column, never another room, vehicle or spot the script doesn't name), where each of them is (one on the left or in front, the other on the right or behind) and how their bodies are posed toward each other, what's touching, what they're wearing or not by then, and the framing (wide, medium or close, varied from shot to shot; lying down, a medium shot from the side with both faces toward the camera, never from above). Both faces visible, two people only.`,
            `- "motion": one or two sentences, the most important thing in the shot: what each of them does over the 10 seconds, carrying on from that photograph. Name the act plainly and specifically, as the script does, who does what to whom (never a vague "deepens the rhythm" or "moves together").`,
            "The one who says the line must be free to say it at that moment: never a moment where their mouth is busy (a kiss, oral); show the moment just before or after it instead.",
            `- "eyes": null; or, for up to ${POV_SHOTS_MAX} shots where it suits the moment, one of the two exactly as named above: the shot is then seen through that one's eyes, first person, its frame showing only the other in full (the first one's hands or body at the edge of the frame at most, never a face).`,
            ...(hint ? [hint] : []),
            "Concrete and physical, like a shot list: no feelings, no dialogue, no names.",
            'Reply with a JSON object: {"shots": [{"line": 12, "frame": "...", "motion": "...", "eyes": null}]}',
          ].join("\n"),
        },
      ],
      { temperature: 0.4, maxTokens: 300 + 220 * want },
    );
    const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as { shots?: { line?: unknown; frame?: unknown; motion?: unknown; eyes?: unknown }[] };
    const ok = new Set(usable.map((l) => l.i));
    const said = (v: unknown, max: number) => (typeof v === "string" ? withoutNames(v.trim(), cast).slice(0, max) : "");
    let firstPerson = 0;
    const shots = (parsed.shots ?? [])
      .map((s) => ({ line: Number(s.line), frame: said(s.frame, 600), motion: said(s.motion, 300), eyes: eyesFromTag(cast, s.eyes) }))
      .filter((s, k, all) => ok.has(s.line) && all.findIndex((x) => x.line === s.line) === k)
      .sort((x, y) => x.line - y.line)
      .slice(0, want)
      .map((s) => {
        // A first-person shot needs its own still (the director's): without one, or past the most, both in frame.
        const eyes = s.eyes && s.frame && firstPerson < POV_SHOTS_MAX ? s.eyes : undefined;
        if (eyes) firstPerson++;
        return {
          line: s.line,
          frame: s.frame || stillOf(cast, stages[s.line] ?? 0),
          motion: s.motion || motionOf(cast, speaker(s.line), spoken(lines[s.line].text).action),
          ...(eyes ? { eyes } : {}),
        };
      });
    if (shots.length >= Math.min(3, want)) return bothSpeak(shots, all.map((l) => l.i), whoOf, fresh);
  } catch {
    /* fall through to the spread */
  }
  // Spread across the night, more of them past the middle where it peaks; a night of chapters, within each of them.
  const picks = several ? acrossChapters(all, want, chapterOf) : spread(all, want);
  return bothSpeak(
    picks.map((pick) => fresh(pick.i)),
    all.map((l) => l.i),
    whoOf,
    fresh,
  );
}

/**
 * Both of them say something in a video of the two of them (David, 2026-11-09: a night's video had six of his lines
 * and none of hers, though the director is asked for both). When every pick is one speaker's and the other has spoken
 * lines, about a third of the shots (at least one) go to the other's lines nearest the picks, each replacing the pick
 * it's nearest. One right beside it (two lines or fewer) is the same moment, so it keeps that shot's still and motion;
 * one further off gets its own (`fresh`). In the night's order.
 */
export function bothSpeak<T extends { line: number }>(shots: T[], spokenLines: readonly number[], whoOf: (i: number) => "a" | "b", fresh: (i: number) => T): T[] {
  if (shots.length < 2) return shots;
  const said = new Set(shots.map((s) => whoOf(s.line)));
  if (said.size > 1) return shots;
  const picked = new Set(shots.map((s) => s.line));
  const others = spokenLines.filter((i) => !said.has(whoOf(i)) && !picked.has(i));
  if (!others.length) return shots;
  const nearest = others
    .map((i) => {
      let k = 0;
      shots.forEach((s, j) => {
        if (Math.abs(s.line - i) < Math.abs(shots[k].line - i)) k = j;
      });
      return { i, k, d: Math.abs(shots[k].line - i) };
    })
    .sort((x, y) => x.d - y.d || x.i - y.i);
  const out = [...shots];
  const swapped = new Set<number>();
  const swaps = Math.max(1, Math.floor(shots.length / 3));
  for (const c of nearest) {
    if (swapped.size >= swaps) break;
    if (swapped.has(c.k)) continue;
    swapped.add(c.k);
    out[c.k] = c.d <= 2 ? { ...shots[c.k], line: c.i } : fresh(c.i);
  }
  return out.sort((x, y) => x.line - y.line);
}

/**
 * A keyframe's prompt: the two baselines (Pictures 1 and 2) made into one photograph of the director's still, in the
 * place (the drawn set as Picture 3 when there is one), each kept as they are but dressed (or not) for the night's
 * `stage` at that line. Within the edit model's prompt limit.
 */
export function keyframePrompt(
  cast: readonly [ReelPerson, ReelPerson],
  frame: string,
  place: string | null,
  stage: number,
  withSet: boolean,
  opts: {
    explicit?: boolean;
    clothes?: string;
    light?: string;
    custom?: string;
    extra?: string;
    dialog?: string;
    reference?: boolean;
    steer?: string;
    older?: string;
    /** False when the picture's own words set the camera or hide a face (lib/adult/beats.ts setsCamera): "both faces visible" isn't said. */
    faces?: boolean;
  } = {},
): string {
  const [a, b] = cast;
  // Drawn like a picture they already have (the storyboard's Draw like it): Picture 3 is that picture, for its pose,
  // framing and place only.
  const head = opts.reference
    ? `Make one photograph of the ${a.noun} from Picture 1 and the ${b.noun} from Picture 2 together, posed, framed and placed like Picture 3.`
    : `Make one photograph of the ${a.noun} from Picture 1 and the ${b.noun} from Picture 2 together${withSet ? ", in the place from Picture 3" : ""}.`;
  const where = place ? placeLine(place, withSet && !opts.reference ? 3 : null) : "";
  // A chosen light (the Studio's shoots together, lib/adult/studio.ts) instead of the set's own.
  const light = opts.light ? `Light: ${opts.light}.` : "";
  // The owner's own words lead the picture (David, 2026-10-24: in the theater, guide the scene picture for the exact
  // moment); the faces still come from the pictures (kept below), so the override changes the scene, not who they are.
  const custom = opts.custom?.trim() ? `Most important, do exactly this: ${opts.custom.trim().replace(/[.\s]*$/, "")}. ` : "";
  const dialog = opts.dialog?.trim() ? ` A speech bubble near them reads: "${opts.dialog.trim().replace(/"/g, "'")}".` : "";
  // What they wear: by how far the night had gone, or a picture's chosen outfit (lib/adult/pictures-menu.ts).
  const keep =
    `Keep each of them as in their own picture, the same face, hair (its colour and any dyed streaks too), skin tone and body, but not their clothes: ${(opts.clothes ?? clothesAt(stage)).replace(/[.\s]+$/, "")}.${keptDetails(cast)}` +
    `${opts.reference ? " Take only the pose, the framing and the place from Picture 3: the people in it are the two from Pictures 1 and 2." : withSet ? (opts.light ? " Keep the place and its furniture from Picture 3." : " Keep the place, its furniture and its light from Picture 3.") : ""} Two people only${opts.faces === false ? "." : ", both faces visible."}`;
  // The owner's words on single sections (the Together tab's, "Also — place: …"), on top of what the chips say.
  const extra = opts.extra?.trim() ? ` ${opts.extra.trim()}` : "";
  // What the viewer's ratings of the two of them steer toward (lib/adult/steering.ts), just before the closing words.
  const steer = opts.steer?.trim() ? `${cap(opts.steer.trim().replace(/[.\s]*$/, ""))}.` : "";
  return styledPrompt(fitPrompt([head, whoIsWho(cast), opts.older ?? ""], `${custom}${frame}${extra}${dialog}`, [where, light, keep, steer, tailAt(stage, opts.explicit ?? true)]), cast);
}

/**
 * A first-person picture of the two of them (David, 2026-10-26: "generating people together is way harder than POV
 * shots"): seen through `eyes`' eyes, the other in full from their own picture (Picture 1, the set Picture 2), the one
 * whose eyes they are at the frame's edge at most, never a face. One face to keep, so nothing can blend.
 */
export function povPrompt(
  cast: readonly [ReelPerson, ReelPerson],
  eyes: "a" | "b",
  still: string,
  place: string | null,
  stage: number,
  withSet: boolean,
  opts: { explicit?: boolean; clothes?: string; light?: string; custom?: string; extra?: string; dialog?: string; steer?: string; continueFrom?: "same" | "after"; older?: string; alone?: boolean } = {},
): string {
  const viewer = cast[eyes === "a" ? 0 : 1];
  const shown = cast[eyes === "a" ? 1 : 0];
  // One person in the picture, the one shown (2026-11-10 audit: 3 of 18 rated first-person pictures of two were liked;
  // the Studio's of one, 23 of 23 on the uncensored models). The viewer is never "the man" or "the woman" here: named
  // that way, the picture model drew them in full, face and all, often twice. They're "the viewer", seen at the edge.
  const asViewer = (t: string) => t.replace(new RegExp(`\\b${escapeRegExp(viewer.tag)}\\b`, "gi"), "the viewer");
  // Kept going (lib/adult/clips.ts): Picture 2 is the shot before, at its very moment or a few seconds on.
  const head = opts.continueFrom
    ? `Make one first-person photograph of ${shown.tag} from Picture 1, seen through the viewer's eyes, ${opts.continueFrom === "same" ? "at the very moment in Picture 2" : "a few seconds after the moment in Picture 2"}: keep its place, its light, its camera angle and framing, and what ${shown.tag} is wearing or not.`
    : `Make one first-person photograph of ${shown.tag} from Picture 1${withSet ? ", in the place from Picture 2" : ""}, seen through the viewer's eyes.`;
  const where = place ? placeLine(place, withSet ? 2 : null) : "";
  const light = opts.light ? `Light: ${opts.light}.` : "";
  const custom = opts.custom?.trim() ? `Most important, do exactly this: ${asViewer(opts.custom.trim()).replace(/[.\s]*$/, "")}. ` : "";
  const dialog = opts.dialog?.trim() ? ` A speech bubble near them reads: "${opts.dialog.trim().replace(/"/g, "'")}".` : "";
  const extra = opts.extra?.trim() ? ` ${asViewer(opts.extra.trim())}` : "";
  const keep =
    `Keep ${shown.tag} as in Picture 1, the same face, hair (its colour and any dyed streaks too), skin tone and body, but not their clothes: ${shownClothes(opts.clothes ?? clothesAt(stage), shown, viewer)}, ${shown.tag}'s face clearly visible.${keptDetails([shown])}` +
    `${withSet && !opts.continueFrom ? " Keep the place, its furniture and its light from Picture 2." : ""}` +
    // `alone` (Step in, lib/adult/step-in-picture.ts: the viewer is a person, and is never drawn): nobody but the one
    // shown, not even a hand of whoever's eyes these are.
    (opts.alone
      ? ` Only this one person in the picture: nobody else, no second person, and no part of anyone else's body anywhere in the frame, not even a hand.`
      : ` Only this one person in full: of the viewer, whose eyes these are, at most their own body seen from their eyes (hands, arms, hips, thighs, and what the moment is about) at the edge of the frame, never a face, never a second person.${viewerLine(viewer.noun, shown.noun) ? ` ${viewerLine(viewer.noun, shown.noun)}` : ""}`) +
    // The model sometimes drew the one shown twice, two heads side by side on one body (Step in, 2026-11-30).
    ` ${ONE_OF_THEM(shown.tag)}`;
  const steer = opts.steer?.trim() ? `${cap(opts.steer.trim().replace(/[.\s]*$/, ""))}.` : "";
  // One person in it: "An adult.", not "Both are adults."
  const tail = opts.alone ? tailAt(stage, opts.explicit ?? true).replace("Both are adults.", "An adult.") : tailAt(stage, opts.explicit ?? true);
  return styledPrompt(fitPrompt([head, opts.older ?? ""], `${custom}${asViewer(still)}${extra}${dialog}`, [where, light, keep, steer, tail]), cast);
}

/**
 * The moment's place in words. With the place's drawn set among the pictures, the words say where in that room they are
 * and the room itself is the set's, so its bed, sheets and walls stay the same picture to picture (the Dorian hotel scene,
 * 2026-12-09: a new bedspread in each of twelve pictures of one room, each moment's words describing its own).
 */
function placeLine(place: string, setPicture: number | null): string {
  const words = place.replace(/[.\s]+$/, "");
  return setPicture ? `Where they are in the place from Picture ${setPicture} (its room, its furniture, its bedding and its walls as they are there): ${words}.` : `The place: ${words}.`;
}

/** Said in every first-person picture: the one shown is drawn once, one head on one body. */
const ONE_OF_THEM = (tag: string) => `Draw ${tag} once: one head, one face, one body, never a second copy of ${tag}, no twin, no reflection of them.`;

/**
 * What the one shown in a first-person picture wears, from words for the two of them: their own part only ("the woman in
 * a bikini; the man in jeans, both fully clothed" is "the woman in a bikini, fully clothed"), and "both" said of them
 * alone, so the words never bring the viewer into the frame.
 */
export function shownClothes(words: string, shown: Pick<ReelPerson, "tag">, viewer: Pick<ReelPerson, "tag">): string {
  let w = words.replace(/[.\s]+$/, "");
  const parts = w.split(/;\s*/);
  if (parts.length > 1) {
    const mine = parts.filter((p) => new RegExp(`\\b${escapeRegExp(shown.tag)}\\b`, "i").test(p) && !new RegExp(`^${escapeRegExp(viewer.tag)}\\b`, "i").test(p));
    if (mine.length) {
      const tail = parts.at(-1)!.match(/,\s*(both [^;]*)$/i)?.[1];
      w = mine.map((p) => p.replace(/,\s*both [^;]*$/i, "")).join("; ") + (tail ? `, ${tail}` : "");
    }
  }
  return w.replace(/\bboth (completely |fully |still )?/gi, (_m, how: string | undefined) => how ?? "").replace(/\s{2,}/g, " ").trim();
}

/**
 * What each keeps whatever they wear or don't, by their tag (" Keep these too, clothes or not: the woman has thin round
 * wire-framed glasses and small gold hoop earrings."); "" when neither has any.
 */
export function keptDetails(people: readonly ReelPerson[]): string {
  const each = people.filter((p) => p.details?.length).map((p) => `${p.tag} has ${p.details!.join(" and ")}`);
  // Hers only: said of one of two, her glasses turned up on him too (2026-11-10 audit, Star and Chud).
  const bare = people.filter((p) => !p.details?.length).map((p) => p.tag);
  const theirs = each.length && bare.length ? `; ${bare.join(" and ")} ${bare.length > 1 ? "have" : "has"} none of these` : "";
  return each.length ? ` Keep these too, clothes or not: ${each.join("; ")}${theirs}.` : "";
}

/** Which of them is which picture, when "the woman" and "the man" don't already say it. */
const whoIsWho = ([a, b]: readonly [ReelPerson, ReelPerson]) =>
  a.tag === `the ${a.noun}` && b.tag === `the ${b.noun}` ? "" : `${cap(a.tag)} is the one from Picture 1; ${b.tag} is the one from Picture 2.`;
/**
 * The end of a keyframe's prompt: explicit from undressing on, unless the pair's intensity is below explicit
 * (lib/adult/limits.ts), when it stays sensual and never graphic.
 */
const tailAt = (stage: number, explicit: boolean) =>
  stage < UNDRESSED_FROM ? "Photorealistic. Both are adults." : explicit ? "Explicit, uncensored, photorealistic. Both are adults." : "Sensual and tasteful, nothing graphic, photorealistic. Both are adults.";
/**
 * A keyframe's prompt within the edit model's limit: the middle (the still) is what gets cut short, back to the last whole
 * sentence or clause that fits, never mid-sentence (2026-10-26: "The mood: The vampire's invitation - the The place:").
 */
export function fitPrompt(before: string[], middle: string, after: string[]): string {
  const room = KEYFRAME_PROMPT_MAX - [...before, ...after].filter(Boolean).join(" ").length - 2;
  return [...before, middle.length <= room ? middle : cutAtClause(middle, Math.max(0, room)), ...after].filter(Boolean).join(" ");
}
/** At most `max` characters of `text`, ending at a sentence's or a clause's end (a clause's ";" becomes "."). */
function cutAtClause(text: string, max: number): string {
  const head = text.slice(0, max);
  const end = Math.max(head.lastIndexOf(". "), head.lastIndexOf("; "), head.endsWith(".") ? head.length - 1 : -1);
  if (end < 0) return head.replace(/\s+\S*$/, "");
  return `${head.slice(0, end)}.`;
}

/**
 * The keyframe for a shot that keeps going from the one before (lib/adult/clips.ts Keep going). There's no ffmpeg on the
 * server any more (#688), so not its last frame: the two baselines (Pictures 1 and 2, the faces) and the shot before's
 * keyframe (Picture 3: the place, the light, the framing, how they're posed and dressed), moved on by what they did in
 * that shot.
 */
export function continuePrompt(cast: readonly [ReelPerson, ReelPerson], after: string, stage: number, opts: { explicit?: boolean; cut?: boolean } = {}): string {
  const [a, b] = cast;
  // From a moment cut from the video before (lib/adult/moments.ts): that very moment, with their faces drawn fresh.
  const head = opts.cut
    ? `Make one photograph of the ${a.noun} from Picture 1 and the ${b.noun} from Picture 2 together, at the very moment in Picture 3. ` +
      "Picture 3 is a still from the shot just before this one: keep its place, its light, its camera angle and framing, what each of them is wearing or not, and exactly how they're posed, then carry on with this:"
    : `Make one photograph of the ${a.noun} from Picture 1 and the ${b.noun} from Picture 2 together, a few seconds after the moment in Picture 3. ` +
      "Picture 3 is the shot just before this one: keep its place, its light, its camera angle and framing, and what each of them is wearing or not, and carry how they're posed on from it, after this:";
  const keep = "Keep each of them as in their own picture, the same face, hair, skin tone and body. Two people only, both faces visible.";
  return styledPrompt(fitPrompt([head], after, [whoIsWho(cast), keep, tailAt(stage, opts.explicit ?? true)]), cast);
}

/** What happens in a shot's video: the owner's own words when they gave some, else the director's. */
export const shotMotion = (s: Pick<ReelShot, "motion" | "video_words">): string => s.video_words?.trim() || s.motion;

/** His, her or their: whose mouth, in a prompt. */
const possessive = (p: ReelPerson): string => (p.noun === "man" ? "his" : p.noun === "woman" ? "her" : "their");
/**
 * The one speaking says it with their mouth free (2026-11-09: a shot whose motion was a kiss buried the speaker's mouth,
 * so no model could show the line being said); the other one listens, mouth still.
 */
const mouthFree = (speaker: ReelPerson, other: ReelPerson | null): string =>
  ` ${cap(speaker.tag)} says it with ${possessive(speaker)} mouth free, not kissing or covered, face turned so the lips show${other ? `; ${other.tag} stays quiet, listening` : ""}.`;

/** A shot's prompt: what they do, both kept as they are, one continuous shot, and who says the line (or that nobody does). */
export function shotPrompt(cast: readonly [ReelPerson, ReelPerson], s: Pick<ReelShot, "who" | "text" | "motion" | "eyes" | "camera" | "video_words" | "reply" | "fix">, audioIn: boolean): string {
  const speaker = cast[s.who === "a" ? 0 : 1];
  // What happens leads, as a Studio animation's direction does (David, 2026-11-18: Animate does what it's asked, the
  // night's video didn't): "Most important, do exactly this". A 🩹 fix (refilmShot) says what was wrong right after it.
  const what = shotMotion(s).trim();
  const fix = fixLead(s.fix ?? []);
  const motion = [what ? `Most important, do exactly this: ${what.replace(/[.\s]*$/, "")}.` : "", fix].filter(Boolean).join(" ");
  // Said by a model that voices quoted lines itself: the line, and the other one's answer when the shot has one. The
  // "mouth free" sentence is for the lip-sync models only (it fought the act on the rest: a line said mid-kiss).
  const answer = (): string => {
    const r = s.reply;
    if (!r?.text.trim() || r.who === s.who) return "";
    const other = cast[r.who === "a" ? 0 : 1];
    return ` ${cap(other.tag)}, in ${other.voice}, answers: "${r.text}"`;
  };
  if (s.eyes) {
    // First person (an act's view through one of their eyes): the one in full is the picture's, the other never a face.
    const viewer = cast[s.eyes === "a" ? 0 : 1];
    const shown = cast[s.eyes === "a" ? 1 : 0];
    const base =
      `${motion || "They stay close, moving together."} A first-person shot, seen through the eyes of ${viewer.tag}: ${shown.tag} in full, exactly as in the picture, ` +
      `the same face and body in the same place; of ${viewer.tag} only hands, arms or hips at the edge of the frame, never a face. One continuous shot, the camera moving as ${viewer.tag}'s eyes would: no cuts, nobody else comes in. Realistic motion.`;
    if (!s.text.trim()) return `${base} Neither of them speaks: only their breathing and the sounds of the room.`;
    // Said by the one whose eyes these are: off camera, so no mouth on screen is made to say it.
    if (s.who === s.eyes) return `${base} ${cap(viewer.tag)}, off camera, in ${viewer.voice}, says: "${s.text}"`;
    return audioIn ? `${base} ${cap(shown.tag)} is the one speaking, lips moving with the words.${mouthFree(shown, null)}` : `${base} ${cap(shown.tag)}, in ${shown.voice}, says: "${s.text}"`;
  }
  const base =
    `${motion || "The two of them stay close, moving together."} Two people only: ${cast[0].tag} and ${cast[1].tag}, exactly as in the picture, ` +
    `the same faces and bodies in the same place. One continuous shot, ${cameraWords(s.camera)}: no cuts, nobody else comes in. Realistic motion.`;
  // A clip with no line in it (lib/adult/clips.ts, an act from the menu): nobody speaks.
  if (!s.text.trim()) return `${base} Neither of them speaks: only their breathing and the sounds of the room.`;
  const other = cast[s.who === "a" ? 1 : 0];
  return audioIn ? `${base} ${cap(speaker.tag)} is the one speaking, lips moving with the words.${mouthFree(speaker, other)}` : `${base} ${cap(speaker.tag)}, in ${speaker.voice}, says: "${s.text}"${answer()}`;
}

/**
 * A shot's inputs on a speech model (Wan 2.2 S2V, 2026-11-09): its keyframe, the line's voice (padded to the shot's
 * length, which the video follows) and the prompt naming who speaks. The frames per chunk cover the whole voice in one,
 * so the video is one continuous take (SPEECH_CHUNK_MAX).
 */
export function speechShotInput(cast: readonly [ReelPerson, ReelPerson], s: Pick<ReelShot, "who" | "text" | "motion" | "eyes" | "camera" | "video_words" | "fix">, image: string, audio: string, seconds: number): Record<string, unknown> {
  return { image, audio, prompt: shotPrompt(cast, s, true), num_frames_per_chunk: speechChunk(seconds) };
}

/** A speech shot runs at least this long: its line padded with silence to it (the video is as long as the audio). */
export const SPEECH_MIN_S = 5;
/** Wan 2.2 S2V's frames (16 a second) in one chunk: 4n+1, enough for the voice, at most this. */
export const SPEECH_CHUNK_MAX = 121;
export const speechChunk = (seconds: number): number => Math.min(SPEECH_CHUNK_MAX, Math.max(81, 4 * Math.ceil((Math.ceil(seconds * WAN_FPS) - 1) / 4) + 1));

/** Wan 2.2 on Replicate makes 81 to 121 frames (four to a step, plus one) at 16 a second: about 5 to 7.5 seconds. */
const WAN_FPS = 16;
const WAN_FRAMES = [81, 121] as const;
/**
 * How fast Kokoro talks, about 3 words a second (the live run of 2026-10-23: an 8-word line came back as 2.7 s of WAV,
 * its pauses included), and a breath either side of the line.
 */
const WORDS_PER_SECOND = 3;
const BREATH_S = 0.6;
/**
 * How long a Replicate shot runs, and how fast its line is said: long enough for the line (at least 5 s), and a line
 * too long for the longest shot said a little faster (up to 1.25×) rather than running past its end.
 */
export function replicateTiming(text: string): { frames: number; speed: number } {
  const seconds = text.split(/\s+/).filter(Boolean).length / WORDS_PER_SECOND + BREATH_S;
  const longest = WAN_FRAMES[1] / WAN_FPS - 0.3;
  const speed = seconds > longest ? Math.min(1.25, seconds / longest) : 1;
  const want = Math.ceil((seconds / speed) * WAN_FPS);
  return { frames: Math.min(WAN_FRAMES[1], Math.max(WAN_FRAMES[0], 4 * Math.ceil((want - 1) / 4) + 1)), speed: Math.round(speed * 100) / 100 };
}

/**
 * A keyframe's inputs on Replicate's Qwen-Image-Edit: the same prompt and pictures as on Venice (Pictures 1 and 2,
 * the set as 3), and its safety checker off: what comes back goes through Hive before anything is kept.
 */
export function replicateKeyframeInput(prompt: string, images: string[], aspect = "3:4"): Record<string, unknown> {
  return { prompt, image: images, aspect_ratio: aspect, output_format: "png", go_fast: true, disable_safety_checker: true };
}

/**
 * A shot's inputs on Replicate's Wan 2.2: its keyframe, the motion with whoever speaks moving their lips (the line
 * itself is said beside it), long enough for the line, 720p like Venice's, and the safety checker off (the shot passes
 * Hive before it's kept). A LoRA: one URL for both of Wan's transformers, or two, high noise then low.
 */
export function replicateShotInput(cast: readonly [ReelPerson, ReelPerson], s: Pick<ReelShot, "who" | "text" | "motion" | "eyes" | "video_words">, image: string, lora: string | null): Record<string, unknown> {
  const [high, low] = (lora ?? "").split(/[\s,]+/).filter(Boolean);
  return {
    prompt: shotPrompt(cast, s, true),
    image,
    num_frames: replicateTiming(s.text).frames,
    resolution: "720p",
    frames_per_second: WAN_FPS,
    go_fast: true,
    disable_safety_checker: true,
    ...(high ? { lora_weights_transformer: high, lora_weights_transformer_2: low ?? high } : {}),
  };
}

/**
 * A shot that says its line itself, on Replicate's Wan 2.5 to 2.7 (they make the sound with the picture): its keyframe,
 * the line quoted in the prompt with who says it, long enough for the line (5 or 10 s; Wan 2.7 takes any 2 to 15), 720p.
 * No safety checker to turn off on these (Alibaba's own runs on every one): what comes back still passes Hive.
 */
export function talkShotInput(cast: readonly [ReelPerson, ReelPerson], s: Pick<ReelShot, "who" | "text" | "motion" | "eyes" | "camera" | "video_words" | "fix">, image: string, model: string, avoid?: string): Record<string, unknown> {
  const seconds = s.text.split(/\s+/).filter(Boolean).length / WORDS_PER_SECOND + BREATH_S;
  const anyLength = /wan-2\.7/.test(model);
  return {
    [anyLength ? "first_frame" : "image"]: image,
    prompt: shotPrompt(cast, s, false),
    negative_prompt: shotNegative(s, avoid),
    duration: anyLength ? Math.min(15, Math.max(5, Math.ceil(seconds))) : seconds <= 5 ? 5 : 10,
    resolution: "720p",
    enable_prompt_expansion: false,
  };
}

/** A shot's line in its character's stock voice, on Replicate's Kokoro. */
export const replicateVoiceInput = (s: Pick<ReelShot, "text" | "voice">): Record<string, unknown> => ({
  text: s.text,
  voice: s.voice ?? "af_bella",
  speed: replicateTiming(s.text).speed,
});

/** Replicate takes a data: URI up to 256 KB; a drawn set bigger than that goes by its public link (/api/sets) instead. */
const DATA_URI_MAX = 256 * 1024;
export function replicateSetImage(dataUri: string, place: string, baseUrl: string): string {
  const bytes = Math.floor(((dataUri.length - dataUri.indexOf(",") - 1) * 3) / 4);
  // The route normalizes the name it's given again, so the link only names this set when that changes nothing.
  const key = normalizeScene(place);
  return bytes <= DATA_URI_MAX || normalizeScene(key) !== key ? dataUri : `${baseUrl.replace(/\/$/, "")}${setPath(place)}`;
}

async function venice(key: string, path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  if (path !== "/video/retrieve" && path !== "/video/complete") assertGenerating(); // BOTCHELOR_PAUSE (SEC-5): new jobs only, never their polls
  // What made the media (lib/adult/request-log.ts): not the polls for it, nor letting it go.
  if (path !== "/video/retrieve" && path !== "/video/complete") logRequest(`${VENICE}${path}`, body);
  // Every call has a deadline (lib/fetch-limits.ts): a caller's own, else the time a picture or a voice takes to make.
  return doFetch(`${VENICE}${path}`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body), signal: signal ?? timeoutSignal(GENERATE_TIMEOUT_MS) });
}

/** A Venice reply's bytes, read no further than `maxBytes` (lib/fetch-limits.ts readCapped); `what` names it in the refusal. */
const veniceBytes = (res: Response, maxBytes: number, what: string): Promise<Buffer> =>
  readCapped(res, maxBytes).catch((err: unknown) => {
    throw err instanceof TooLargeError ? new Error(`Venice's ${what} was too large`) : err;
  });

/** An answer's body nobody needs, read off and dropped: one left unread holds its connection open (2026-11-22). */
const drain = (res: Response): Promise<void> => res.text().then(() => undefined, () => undefined);

/** A line in a stock voice from Venice's Kokoro (MP3): a Replicate shot's voice when Replicate is limited. */
async function veniceSpeech(key: string, text: string, voice: string): Promise<ReplicateFile> {
  const res = await venice(key, "/audio/speech", { model: "tts-kokoro", input: text, voice, response_format: "mp3" });
  if (!res.ok) throw await providerError(res, (status, body) => `Venice ${status}: ${body.slice(0, 120)}`);
  const bytes = await veniceBytes(res, MAX_VOICE_BYTES, "audio");
  if (!bytes.length) throw new Error("Venice returned no usable audio");
  return { bytes, mime: "audio/mpeg" };
}

/** Each one's newest baseline that passed the check: the two faces every keyframe keeps. */
/**
 * The two faces a keyframe keeps: for a viewer, each one's face reference (lib/adult/steering.ts faceReferenceId: the face
 * they picked, else their best-rated baseline, else the admins' newest); with none, each one's newest baseline.
 */
export async function baselines(db: Db, a: string, b: string, viewerId: string | null = null, opts: { nude?: boolean } = {}): Promise<[string, string] | null> {
  if (viewerId) {
    const [pa, pb] = await Promise.all([faceReferenceId(db, viewerId, a, opts), faceReferenceId(db, viewerId, b, opts)]);
    return pa && pb ? [pa, pb] : null;
  }
  const { rows } = await db.query<{ id: string; character_id: string }>(
    `select distinct on (character_id) id, character_id from adult_images
      where status = 'ready' and kind = 'baseline' and character_b is null and character_id in ($1, $2)${opts.nude ? ` and ${nudeSql("adult_images")}` : ""}
      order by character_id, created_at desc`,
    [a, b],
  );
  const of = (c: string) => rows.find((r) => r.character_id === c)?.id;
  const [pa, pb] = [of(a), of(b)];
  return pa && pb ? [pa, pb] : null;
}

/**
 * The two faces an undressed moment (the night at sex: NUDE_FROM) starts from: each one's nude baseline (lib/adult/attire.ts),
 * made first for one who wears something and has none yet, since an edit keeps whatever the pictures it starts from wear.
 * Null when one can't be had: the caller keeps the dressed ones, as before. Hive out stops it like any picture.
 */
export async function nudeBaselines(db: Db, ownerId: string, a: Character, b: Character, baseUrl?: string): Promise<[string, string] | null> {
  // Both at once (2026-10-25): one after the other, two missing ones held a Together shoot's request for minutes.
  const edit = baseUrl ? faceEdit(db, baseUrl) : undefined;
  const made = await Promise.allSettled([a, b].map((c) => ensureNudeBaseline(db, ownerId, c, edit)));
  for (const r of made) {
    if (r.status === "fulfilled") continue;
    if (r.reason instanceof HivePausedError) throw r.reason;
    console.log(JSON.stringify({ event: "after_dark_nude_baseline_failed", detail: r.reason instanceof Error ? r.reason.message.slice(0, 200) : "error" }));
  }
  return baselines(db, a.id, b.id, ownerId, { nude: true });
}

/** A nude baseline edited from the face kept (lib/adult/media.ts ensureNudeBaseline), on the configured provider like a keyframe. */
export function faceEdit(db: Db, baseUrl: string): FaceEdit {
  const edit = urlEdit(db);
  return (prompt, faceId) => edit(prompt, signedMediaUrl(faceId, baseUrl));
}

/** The same edit from a picture at a URL a provider can fetch (a presence portrait's signed link, lib/adult/presence.ts). */
export function urlEdit(db: Db): (prompt: string, url: string) => ReturnType<FaceEdit> {
  return async (prompt, url) => {
    const [keys, settings] = await Promise.all([adultKeys(db), getAdultSettings(db)]);
    const face = [url];
    const r = replicateMedia(keys, settings);
    const drawn = await runMedia(db, "keyframe", (p) => (p === "replicate" ? drawReplicateKeyframe(r!, prompt, face) : drawKeyframe(keys.venice!, prompt, face)));
    return { bytes: drawn.value.bytes, mime: drawn.value.mime, provider: drawn.provider, fell_back: drawn.fell_back, model: drawn.provider === "replicate" ? settings.replicate_keyframe_model : KEYFRAME_MODEL };
  };
}

/** The drawn sets for the places the shots happen in (lib/sets.ts), as data URIs, by place; null where none is ready. */
export async function setPictures(db: Db, places: readonly (string | null)[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (const place of new Set(places.filter((p): p is string => Boolean(p)))) {
    const key = normalizeScene(place);
    const set = key ? await getSet(db, key).catch(() => null) : null;
    out.set(place, set ? `data:${set.mime};base64,${Buffer.from(set.data).toString("base64")}` : null);
  }
  return out;
}

/**
 * One keyframe from Venice's multi-image edit: it answers with the picture itself. `model` is another edit model (the
 * Studio's picker, lib/adult/studio.ts); the keyframe model by default.
 */
/**
 * A prompt held to the edit model's limit however it was built (2026-12-01: every scene picture of a drawn pair failed
 * with Venice's "Prompt exceeds 1500 character limit", 14 of 19, because styledPrompt adds its lead and closing lines
 * after fitPrompt has fitted the rest). What leads it (a "Style:" sentence) and how it closes (the last three sentences:
 * the style's finish and "Both are adults.") are kept whole; the middle is cut back to a whole clause.
 */
export function capKeyframePrompt(prompt: string, max = KEYFRAME_PROMPT_MAX): string {
  if (prompt.length <= max) return prompt;
  const sentences = prompt.match(/[^.!?]+(?:[.!?]+|$)/g)?.map((x) => x.trim()).filter(Boolean) ?? [prompt];
  const head = sentences[0]?.startsWith("Style:") ? sentences[0] : "";
  const keepTail = Math.min(3, Math.max(0, sentences.length - (head ? 2 : 1)));
  const tail = sentences.slice(sentences.length - keepTail).join(" ");
  const middle = sentences.slice(head ? 1 : 0, sentences.length - keepTail).join(" ");
  const room = max - head.length - tail.length - 2;
  if (room < 40) return cutAtClause(prompt, max);
  return [head, cutAtClause(middle, room), tail].filter(Boolean).join(" ");
}

export async function drawKeyframe(key: string, asked: string, images: string[], model: string = KEYFRAME_MODEL, aspect = "3:4"): Promise<{ bytes: Buffer; mime: string }> {
  const prompt = capKeyframePrompt(asked);
  const res = await venice(key, "/image/multi-edit", { modelId: model, prompt, images, safe_mode: false, aspect_ratio: aspect, output_format: "png" });
  if (!res.ok) throw await providerError(res, (status, text) => `Venice ${status}: ${text.slice(0, 160)}`);
  if (res.headers.get("x-venice-is-content-violation") === "true") throw new Error("Venice flagged the keyframe as against its terms");
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  // The picture itself, or JSON carrying it in base64 (about a third larger): either read no further than the cap allows.
  if (type.startsWith("image/")) return { bytes: await veniceBytes(res, MAX_PICTURE_BYTES, "keyframe"), mime: type };
  const raw = await veniceBytes(res, Math.ceil(MAX_PICTURE_BYTES * 1.4), "keyframe");
  const b64 = (() => {
    try {
      return (JSON.parse(raw.toString("utf8")) as { images?: string[] }).images?.[0];
    } catch {
      return undefined;
    }
  })();
  if (!b64) throw new Error("Venice returned no keyframe");
  return { bytes: Buffer.from(b64.replace(/^data:[^,]*,/, ""), "base64"), mime: "image/png" };
}

/** A picture's video on Venice from its signed link (the Studio's Animate, lib/adult/studio.ts): queued, one shot. */
export async function queueVideo(
  key: string,
  /** `audio_url`: a voice for a model that takes audio in to lip-sync to (a talking moment, lib/adult/talks.ts). */
  v: { model: string; seconds: 5 | 10; image_url: string; prompt: string; negative: string; audio_url?: string },
): Promise<string> {
  const body: Record<string, unknown> = { model: v.model, duration: `${v.seconds}s`, resolution: "720p", prompt: v.prompt, negative_prompt: v.negative, image_url: v.image_url };
  if (v.audio_url && AUDIO_IN.test(v.model)) body.audio_url = v.audio_url;
  else if (!AUDIO_IN.test(v.model)) body.audio = true;
  if (/^wan-3/.test(v.model)) body.aspect_ratio = "adaptive";
  const res = await venice(key, "/video/queue", body);
  if (!res.ok) throw await providerError(res, (status, text) => `Venice ${status}: ${text.slice(0, 160)}`);
  const q = (await res.json()) as { queue_id?: string };
  if (!q.queue_id) throw new Error("Venice returned no queue id");
  return q.queue_id;
}

/** The pauses before asking Venice again when it's busy (429), has trouble of its own (5xx) or doesn't answer. */
const RETRIEVE_RETRY_MS = [1000, 3000];
/** A retrieve (a video is about 10 MB) not done by then counts as no answer. */
const RETRIEVE_TIMEOUT_MS = 90_000;
/** Answers that only say Venice is busy, whatever became of the video: it's asked again on the next poll. */
const onlyBusy = (status: number) => status === 429 || status === 502 || status === 503 || status === 504;

/**
 * Where a queued video is: still being made, done (its bytes), or failed. Venice keeps it until releaseVideo. A busy or
 * failing answer (429, 5xx) or none at all is asked again twice, a moment apart, before it counts (2026-11-22: one bad
 * answer failed a paid shot); one that still only says Venice is busy, or no answer, leaves it for the next poll. A 500
 * ("inference processing failed") fails it, and a 404 says Venice's copy is gone.
 */
export async function retrieveVideo(key: string, model: string, queueId: string): Promise<{ state: "making" } | { state: "ready"; bytes: Buffer } | { state: "failed"; reason: string; status: number }> {
  for (let attempt = 0; ; attempt++) {
    let res: Response | null = null;
    try {
      res = await venice(key, "/video/retrieve", { model, queue_id: queueId }, AbortSignal.timeout(RETRIEVE_TIMEOUT_MS));
      if (res.ok && (res.headers.get("content-type") ?? "").includes("video")) {
        // Read no further than a shot may be: a file past it is a failed shot, not a reason to ask again.
        const bytes = await readCapped(res, MAX_SHOT_BYTES).catch((err: unknown) => (err instanceof TooLargeError ? null : Promise.reject(err)));
        if (!bytes) return { state: "failed", reason: "Venice's video was too large", status: 413 };
        return { state: "ready", bytes };
      }
      await drain(res);
      if (res.ok) return { state: "making" };
    } catch {
      // No answer, or cut off partway (the network, the timeout).
      res = null;
    }
    if ((!res || res.status === 429 || res.status >= 500) && attempt < RETRIEVE_RETRY_MS.length) {
      await pause(RETRIEVE_RETRY_MS[attempt]);
      continue;
    }
    if (!res || onlyBusy(res.status)) return { state: "making" };
    return { state: "failed", reason: `Venice ${res.status}`, status: res.status };
  }
}

/**
 * Venice's copy of a video, deleted once ours is kept (or it was refused): its delete (/video/complete) answers with a
 * line of JSON. The retrieve with delete_media_on_completion used before sent the whole video back just to delete it,
 * and nothing read that answer (2026-11-22). Should the delete not go through, that way still deletes it, the bytes
 * read off and dropped as they come.
 */
export async function releaseVideo(key: string, model: string, queueId: string): Promise<void> {
  try {
    const res = await venice(key, "/video/complete", { model, queue_id: queueId }, AbortSignal.timeout(30_000));
    await drain(res);
    if (res.ok) return;
  } catch {
    // Not answered: the old way, below.
  }
  try {
    const res = await venice(key, "/video/retrieve", { model, queue_id: queueId, delete_media_on_completion: true }, AbortSignal.timeout(RETRIEVE_TIMEOUT_MS));
    const reader = res.body?.getReader();
    while (reader) {
      const { done } = await reader.read();
      if (done) break;
    }
  } catch {
    // Left to Venice, where an uncollected video expires.
  }
}

/** A picture made larger by Venice's upscaler (the Studio's Upscale, about $0.02): a PNG comes back. */
export async function veniceUpscale(key: string, image: Buffer, scale: 2 | 4 = 2): Promise<{ bytes: Buffer; mime: string }> {
  const res = await venice(key, "/image/upscale", { image: image.toString("base64"), scale });
  if (!res.ok) throw await providerError(res, (status, text) => `Venice ${status}: ${text.slice(0, 160)}`);
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!type.startsWith("image/")) throw new Error("Venice returned no picture");
  const bytes = await veniceBytes(res, MAX_PICTURE_BYTES, "picture");
  if (!bytes.length) throw new Error("Venice returned no usable picture");
  return { bytes, mime: type };
}

/** Hive gave no verdict (busy, down, over its daily limit): a reason to ask again, not a refusal. */
const couldntRun = (v: CheckResult): boolean => !v.ok && v.reason.startsWith("the check couldn't run") && !v.reason.includes("no Hive key");
/** Until when Hive's daily-limit pause runs, when it's why a check didn't run (lib/adult/hive-limit.ts); else null. */
const hiveOut = (v: CheckResult): string | null => (!v.ok && v.paused ? v.paused : null);
/** When a shot Hive couldn't check is asked again: after CHECK_RETRY_MS, or once Hive's daily-limit pause is over. */
const askAgainAt = (v: CheckResult, now: number): string => {
  const until = hiveOut(v);
  return new Date(Math.max(now + CHECK_RETRY_MS, until ? new Date(until).getTime() : 0)).toISOString();
};
/** What a shot Hive couldn't check says: why it didn't run, or until when Hive is out. */
const waitReason = (v: CheckResult): string => {
  const until = hiveOut(v);
  return (until ? hivePausedReason(until) : v.ok ? "" : v.reason).slice(0, 200);
};
/** A keyframe, shot or clip thrown away because Hive was out of its daily allowance: logged, like a refusal. */
const logPaused = (db: Db, ownerId: string, what: string) =>
  db.query(`insert into adult_rejections (id, owner_id, kind, reason) values ($1, $2, 'reel', $3)`, [crypto.randomUUID(), ownerId, what.slice(0, 300)]).catch(() => {});

/** The biggest file a keyframe, a shot or a line's voice may be. */
const MAX_PICTURE_BYTES = 40 * 1024 * 1024;
const MAX_SHOT_BYTES = 100 * 1024 * 1024;
const MAX_VOICE_BYTES = 20 * 1024 * 1024;

/** A reel made on Replicate: its token, the keyframe and video models, the video LoRA, and the talk model (unset: none). */
export type ReplicateMedia = {
  token: string;
  keyframe: string;
  video: string;
  videoLora: string | null;
  talk?: string | null;
  /** The speech model (picture + the line's voice -> lips moving), for shots with a line the talk model doesn't make; null: off. */
  speech?: string | null;
  /** The voice model the line is said on, before a speech shot. */
  voiceModel?: string;
};

export type ShotContext = {
  pair: [string, string];
  cast: [ReelPerson, ReelPerson];
  places: readonly (string | null)[];
  stages: readonly number[];
  bases: [string, string];
  /** Venice's key ("" when there's none). */
  venice: string;
  hive: string | null;
  model: string;
  baseUrl: string;
  /** Replicate's token and models, when there's a token; null otherwise. */
  replicate: ReplicateMedia | null;
  /**
   * Where the shots are made (`media_provider`). Unset: Replicate when `replicate` is given, else Venice. A shot goes to
   * the other one when this one is limited (lib/adult/fallback.ts) and the other is given here.
   */
  provider?: MediaProvider;
  /**
   * Where the videos are filmed, when not where the pictures are (David, 2026-11-18): a night's shots film on Venice's
   * Wan 3.0 like a Studio animation whenever the Venice key is set, whatever `provider` draws the keyframes. Unset: `provider`.
   */
  videoProvider?: MediaProvider;
  /**
   * A clip's own keyframe (lib/adult/clips.ts): its prompt, and the third picture, a keyframe id to carry on from (Keep
   * going) or the place's set. Unset: a night's reel, the director's still in the line's place.
   */
  keyframeFor?: (s: ReelShot, set: string | null, place: string | null) => { prompt: string; continueFrom: string | null; withSet: boolean };
  /** What a shot steers away from on top of SHOT_NEGATIVE: the viewer's video ratings (lib/adult/steering.ts; startShots fills it). */
  avoid?: string;
  /** The faces a shot of the night at sex starts from (nudeBaselines); unset or null, `bases` for every shot. */
  nudeBases?: [string, string] | null;
  /** On the owner's own key (reelMedia): every shot queued is marked `own`, and nothing falls back to our keys. */
  own?: { provider: "venice" | "replicate"; userId: string } | null;
};

/** One keyframe from Replicate's edit model, its bytes downloaded at once. */
export async function drawReplicateKeyframe(r: ReplicateMedia, prompt: string, images: string[], aspect = "3:4"): Promise<ReplicateFile> {
  const file = await runModel(r.token, r.keyframe, replicateKeyframeInput(prompt, images, aspect), { maxBytes: MAX_PICTURE_BYTES, timeoutMs: 120_000 });
  if (!file.mime.startsWith("image/")) throw new Error("Replicate returned no keyframe");
  return file;
}

/** A shot from undressing on (its stage), which a filtered talk model won't make. */
export const explicitShot = (s: Pick<ReelShot, "stage">): boolean => (s.stage ?? 0) >= UNDRESSED_FROM;

/**
 * Queues one shot's video on Replicate from its keyframe: the prediction's id is the shot's queue id. A shot with a line
 * goes to the talk model, which says it; the silent model's input is kept on it for when the talk model can't
 * (collectReplicateShot), which signs its keyframe link again when it sends it.
 */
async function queueReplicateShot(ctx: Pick<ShotContext, "cast" | "baseUrl" | "replicate" | "avoid">, s: ReelShot, sayLine?: (s: ReelShot) => Promise<{ id: string; seconds: number }>): Promise<void> {
  const r = ctx.replicate!;
  s.voice = replicateVoice(voiceFor(ctx.cast[s.who === "a" ? 0 : 1]));
  delete s.speaks;
  delete s.silent_retry;
  delete s.voiceless;
  // From undressing on, straight to the silent model with the line said beside it: the talk model (Wan 2.6, behind
  // Alibaba's filter) refused every explicit shot of a night and each waited on that refusal first (2026-11-04).
  if (r.talk && s.text.trim() && !explicitShot(s)) {
    const link = signedMediaUrl(s.media_id!, ctx.baseUrl);
    const p = await createPrediction(r.token, r.talk, talkShotInput(ctx.cast, s, link, r.talk, ctx.avoid), { cancelAfter: "30m" });
    Object.assign(s, { queue_id: p.id, model: r.talk, speaks: true, silent_retry: { model: r.video, input: replicateShotInput(ctx.cast, s, link, r.videoLora) } });
    return;
  }
  // The rest with a line, said on camera, go to the speech model (2026-11-09): the line said first in their voice, then
  // the picture with it, the speaker's lips moved to it. A line said off camera (through the speaker's own eyes) has no
  // mouth to move. If the voice can't be made, the silent model makes the shot and the voice comes after, as before.
  const offCamera = Boolean(s.eyes && s.who === s.eyes);
  if (r.speech && sayLine && s.text.trim() && !offCamera) {
    const said = await sayLine(s).catch(() => null);
    if (said) {
      const link = signedMediaUrl(s.media_id!, ctx.baseUrl);
      const p = await createPrediction(r.token, r.speech, speechShotInput(ctx.cast, s, link, signedMediaUrl(said.id, ctx.baseUrl), said.seconds), { cancelAfter: "30m" });
      Object.assign(s, { queue_id: p.id, model: r.speech, speaks: true, silent_retry: { model: r.video, input: replicateShotInput(ctx.cast, s, link, r.videoLora) } });
      return;
    }
  }
  // Stopped if it's still going in half an hour: nobody will collect it by then.
  const p = await createPrediction(r.token, r.video, replicateShotInput(ctx.cast, s, signedMediaUrl(s.media_id!, ctx.baseUrl), r.videoLora), { cancelAfter: "30m" });
  s.queue_id = p.id;
  s.model = r.video;
}

/**
 * Starts the shots: every keyframe is drawn at once (on Venice, or Replicate), then each is checked (one at a time:
 * Hive rate-limits a burst; a check that couldn't run is asked once more after a pause) and kept, and its video
 * queued. A keyframe gets the age question only (lib/adult/check.ts "keyframe"): it starts its shot and nothing else
 * until that shot has passed moderation. A shot whose keyframe can't be drawn or doesn't pass is dropped, and its share
 * of the tokens comes back when the reel settles. A shot starting from a beat picture (`from_beat`) has nothing drawn
 * or checked here: its video is queued from that picture.
 */
export async function startShots(db: Db, ownerId: string, shots: ReelShot[], ctxIn: ShotContext): Promise<void> {
  const ctx = await withSteering(db, ownerId, ctxIn);
  await drawFrames(db, ownerId, shots, ctx);
  await queueVideos(db, shots, ctx, ownerId);
}

/** The pair's video ratings (lib/adult/steering.ts) into `avoid`, once, so draw and film share it. */
async function withSteering(db: Db, ownerId: string, ctxIn: ShotContext): Promise<ShotContext> {
  if (ctxIn.avoid !== undefined) return ctxIn;
  const steer = await steeringFor(db, ownerId, ctxIn.pair).catch(() => NO_STEERING);
  return { ...ctxIn, avoid: steer.video.join(", ") || undefined };
}

/**
 * runMedia for a reel's keyframe or video: on someone's own key, straight there, since their key's limits are theirs
 * (nothing cools down for everyone, nothing falls back to ours).
 */
function runShotMedia<T>(db: Db, job: "keyframe" | "video", run: (p: MediaProvider) => Promise<T>, ctx: Pick<ShotContext, "provider" | "videoProvider" | "replicate" | "venice" | "own">) {
  const own = ctx.own?.provider;
  if (own) return run(own).then((value) => ({ value, provider: own, fell_back: false }));
  return runMedia(db, job, run, providersOf(job === "video" && ctx.videoProvider ? { ...ctx, provider: ctx.videoProvider } : ctx));
}

/** The configured provider and what's available, for runMedia's fallback. */
function providersOf(ctx: Pick<ShotContext, "provider" | "replicate" | "venice">) {
  const configured: MediaProvider = ctx.provider ?? (ctx.replicate ? "replicate" : "venice");
  return { configured, available: (p: MediaProvider) => (p === "replicate" ? Boolean(ctx.replicate) : Boolean(ctx.venice)) };
}

/**
 * Stage 1 of filming (docs/PRDs/reel-storyboard.md): each `planned` shot's keyframe is drawn at once (Venice or
 * Replicate), then each is checked one at a time (Hive rate-limits a burst; a check that couldn't run is asked once more
 * after a pause) and kept as a `frame`, and the shot becomes `frame_ready`. A keyframe gets the age question only
 * (lib/adult/check.ts "keyframe"). A shot whose keyframe can't be drawn or doesn't pass is dropped. A beat-picture shot
 * (`from_beat`) is already `frame_ready` with nothing to draw. No video is queued and no tokens are spent here.
 */
export async function drawFrames(db: Db, ownerId: string, shots: ReelShot[], ctx: ShotContext): Promise<void> {
  // A shot that already starts from a kept picture (a beat picture) is ready to film — nothing to draw.
  for (const s of shots) if (s.status === "planned" && s.from_beat && s.media_id) s.status = "frame_ready";
  const planned = shots.filter((s) => s.status === "planned");
  if (!planned.length) return;
  const sets = await setPictures(db, planned.map((s) => ctx.places[s.line] ?? null));
  // Undressed (the night at sex), a shot starts from their nude baselines: an edit keeps what its pictures wear.
  const facesAt = (stage: number) => (stage >= NUDE_FROM && ctx.nudeBases ? ctx.nudeBases : ctx.bases).map((id) => signedMediaUrl(id, ctx.baseUrl));
  // A first-person shot (`eyes`) starts from the face of the one in full only (drawn like another picture, both).
  const facesFor = (s: ReelShot) => {
    const both = facesAt(ctx.stages[s.line] ?? 0);
    return s.eyes && !s.ref_id ? [both[s.eyes === "a" ? 1 : 0]] : both;
  };
  const drawn = await Promise.all(
    planned.map(async (s) => {
      const faces = facesFor(s);
      const place = ctx.places[s.line] ?? null;
      const drawnSet = place ? (sets.get(place) ?? null) : null;
      const own = ctx.keyframeFor?.(s, drawnSet, place);
      // Drawn like a picture they already have (the storyboard's Draw like it): it's the third picture, not the set.
      const ref = !own && s.ref_id ? s.ref_id : null;
      const set = ref ? null : own ? (own.withSet ? drawnSet : null) : drawnSet;
      // The shot's own words (the storyboard's per-shot redraw) lead its keyframe, so it's drawn to exactly what's asked.
      const prompt =
        own?.prompt ??
        (s.eyes && !ref
          ? povPrompt(ctx.cast, s.eyes, s.frame ?? "", place ? placeWords(place, ctx.cast) : null, ctx.stages[s.line] ?? 0, Boolean(set), { custom: s.custom })
          : keyframePrompt(ctx.cast, s.frame ?? "", place ? placeWords(place, ctx.cast) : null, ctx.stages[s.line] ?? 0, Boolean(set), { custom: s.custom, reference: Boolean(ref) }));
      // Keep going: the shot before's keyframe is the third picture, in the set's place.
      const third = own?.continueFrom ? signedMediaUrl(own.continueFrom, ctx.baseUrl) : ref ? signedMediaUrl(ref, ctx.baseUrl) : null;
      try {
        // A keyframe is one job: drawn on the other provider when this one is limited.
        // What it sent is kept with the keyframe (lib/adult/request-log.ts).
        const { value: made, requests } = await withRequestLog(() =>
          runShotMedia(
            db,
            "keyframe",
            (p) =>
              p === "replicate"
                ? drawReplicateKeyframe(ctx.replicate!, prompt, third ? [...faces, third] : set && place ? [...faces, replicateSetImage(set, place, ctx.baseUrl)] : faces)
                : drawKeyframe(ctx.venice, prompt, third ? [...faces, third] : set ? [...faces, set] : faces),
            ctx,
          ),
        );
        return { s, prompt, file: made.value, provider: made.provider, fell_back: made.fell_back, requests };
      } catch (err) {
        Object.assign(s, { status: "failed", reason: err instanceof Error ? err.message.slice(0, 200) : "error" });
        return null;
      }
    }),
  );
  let checked = 0;
  // Once Hive is out of its daily allowance (lib/adult/hive-limit.ts), the rest aren't sent: until when.
  let paused: string | null = null;
  for (const d of drawn) {
    if (!d) continue;
    const s = d.s;
    if (paused) {
      // Drawn before the pause began, and can't be checked now: discarded, never stored, its share of tokens back.
      Object.assign(s, { status: "failed", reason: hivePausedReason(paused).slice(0, 200) });
      await logPaused(db, ownerId, `keyframe: ${hivePausedReason(paused)}`);
      continue;
    }
    if (checked++) await pause(CHECK_PAUSE_MS);
    const media = { base64: d.file.bytes.toString("base64"), mime: d.file.mime };
    // The age question alone: this keyframe's moderation comes with its shot's (lib/adult/check.ts "keyframe").
    let verdict = await checkMedia(db, media, "keyframe", { owner: ownerId });
    // Asked once more after a pause when Hive was busy or down; never when it's out for the day.
    if (couldntRun(verdict) && !hiveOut(verdict)) {
      await pause(CHECK_AGAIN_MS);
      verdict = await checkMedia(db, media, "keyframe", { owner: ownerId });
    }
    if (!verdict.ok) {
      // Never stored either way; only a refusal is logged as one, and a keyframe thrown away because Hive was out.
      paused = hiveOut(verdict);
      if (paused) {
        Object.assign(s, { status: "failed", reason: waitReason(verdict) });
        await logPaused(db, ownerId, `keyframe: ${verdict.reason}`);
        continue;
      }
      const busy = couldntRun(verdict);
      Object.assign(s, { status: busy ? "failed" : "discarded", reason: verdict.reason.slice(0, 200) });
      if (!busy) {
        await db.query(`insert into adult_rejections (id, owner_id, kind, reason) values ($1, $2, 'reel', $3)`, [crypto.randomUUID(), ownerId, `keyframe: ${verdict.reason}`.slice(0, 300)]).catch(() => {});
      }
      continue;
    }
    // Kept, out of the gallery (a 'frame'), as the shot's start: shown on its own only once the shot has passed.
    const id = crypto.randomUUID();
    const kept = await keepBytes("after-dark", id, d.file.bytes, d.file.mime);
    await db.query(
      `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, object_key, status, provider, fell_back, request) values ($1, $2, $3, $4, 'frame', $5, $6, $7, $8, 'ready', $9, $10, $11::jsonb)`,
      [id, ownerId, ctx.pair[0], ctx.pair[1], d.prompt, d.file.mime, kept.data, kept.object_key, d.provider, d.fell_back, requestJson(d.requests)],
    );
    s.media_id = id;
    s.frame_id = id;
    s.frame_provider = d.provider;
    if (d.fell_back) s.fell_back = true;
    s.status = "frame_ready";
  }
}

/**
 * Stage 2 of filming: each `frame_ready` shot (one that isn't in the Archive) has its video queued from its kept
 * keyframe and becomes `queued`; a shot whose video won't queue is `failed`. Queuing is a new job, so it may go to the
 * other provider when the configured one is limited; once queued it's collected where it went (`provider`).
 */
export async function queueVideos(db: Db, shots: ReelShot[], ctx: ShotContext, ownerId?: string): Promise<void> {
  // A speech shot's line, said first (lineVoice): only with a speech model, and someone the voice is kept for.
  const sayLine = ownerId && ctx.replicate?.speech ? (s: ReelShot) => lineVoice(db, ownerId, ctx, s) : undefined;
  for (const s of shots) {
    if (s.status !== "frame_ready" || s.archived_at) continue;
    try {
      const { value: queued, requests } = await withRequestLog(() => runShotMedia(db, "video", (p) => (p === "replicate" ? queueReplicateShot(ctx, s, sayLine) : queueShot(ctx, s)), ctx));
      s.request = requests;
      if (queued.provider === "replicate") s.provider = "replicate";
      else delete s.provider;
      if (queued.fell_back) s.fell_back = true;
      if (ctx.own) s.own = true;
      delete s.last_try;
      s.status = "queued";
    } catch (err) {
      Object.assign(s, { status: "failed", reason: err instanceof Error ? err.message.slice(0, 200) : "error" });
      if (ctx.own) await ownKeyRefused(db, ctx.own.userId, ctx.own.provider, err);
    }
  }
}

/**
 * A speech shot's line in the speaker's voice, said before the video (2026-11-09): on the voice model (Kokoro on
 * Replicate, the same key as the shot), padded with silence to the shot's length (SPEECH_MIN_S; the video runs as long
 * as it), and kept as an adult_images 'audio' a signed link can hand the speech model. Made once per shot: filmed
 * again, it's said again only if it's gone. Throws when there's no voice to give (the shot then goes silent).
 */
async function lineVoice(db: Db, ownerId: string, ctx: Pick<ShotContext, "pair" | "replicate">, s: ReelShot): Promise<{ id: string; seconds: number }> {
  if (s.said_id && s.said_s) {
    const had = await db.query(`select 1 from adult_images where id = $1 and kind = 'audio' and status = 'ready'`, [s.said_id]);
    if (had.rows.length) return { id: s.said_id, seconds: s.said_s };
  }
  const r = ctx.replicate!;
  const voice = await runModel(r.token, r.voiceModel || DEFAULT_REPLICATE_VOICE_MODEL, replicateVoiceInput(s), { maxBytes: MAX_VOICE_BYTES, timeoutMs: 60_000 });
  const length = voice.mime.startsWith("audio/") ? wavSeconds(voice.bytes) : null;
  if (length === null) throw new Error("the voice came back as something other than a WAV");
  const seconds = Math.max(SPEECH_MIN_S, Math.ceil((length + BREATH_S) * 10) / 10);
  const bytes = padWav(voice.bytes, seconds);
  const id = crypto.randomUUID();
  const kept = await keepBytes("after-dark", id, bytes, "audio/wav");
  await db.query(
    `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, object_key, status, source_image, provider, fell_back) values ($1, $2, $3, $4, 'audio', $5, 'audio/wav', $6, $7, 'ready', $8, 'replicate', false)`,
    [id, ownerId, ctx.pair[0], ctx.pair[1], `Reel line: ${s.text}`.slice(0, 500), kept.data, kept.object_key, s.media_id ?? null],
  );
  Object.assign(s, { said_id: id, said_s: seconds });
  return { id, seconds };
}

/**
 * Who made a reel or clip: the provider its shots' videos were queued on ("mixed" when it was both; null when none got
 * that far), and whether any part of it went to the fallback provider. Kept on the adult_reels row.
 */
export function reelMadeOn(shots: readonly ReelShot[]): { provider: string | null; fell_back: boolean } {
  const on = new Set(shots.filter((s) => s.queue_id).map((s) => (s.provider === "replicate" ? "replicate" : "venice")));
  return { provider: on.size === 1 ? [...on][0] : on.size ? "mixed" : null, fell_back: shots.some((s) => s.fell_back === true) };
}

/** Queues one shot's video from its keyframe. */
async function queueShot(ctx: Pick<ShotContext, "cast" | "venice" | "model" | "baseUrl" | "avoid">, s: ReelShot): Promise<void> {
  const audioIn = AUDIO_IN.test(ctx.model) && !(s.eyes && s.who === s.eyes);
  const body: Record<string, unknown> = {
    model: ctx.model,
    duration: s.seconds ? `${s.seconds}s` : s.text.split(" ").length <= WORDS_5S ? "5s" : "10s",
    resolution: "720p",
    prompt: shotPrompt(ctx.cast, s, audioIn),
    negative_prompt: shotNegative(s, ctx.avoid),
    image_url: signedMediaUrl(s.media_id!, ctx.baseUrl),
  };
  // A line said off camera (a first-person shot, by the one whose eyes they are): no voice to lip-sync to a face on screen.
  const offCamera = Boolean(s.eyes && s.who === s.eyes);
  if (audioIn && s.text.trim() && !offCamera) {
    // Our voice, so the words are exact and the voice is theirs every time; the model lip-syncs to it.
    const tts = await venice(ctx.venice, "/audio/speech", { model: "tts-kokoro", input: s.text, voice: voiceFor(ctx.cast[s.who === "a" ? 0 : 1]), response_format: "mp3" });
    if (!tts.ok) throw await providerError(tts, (status) => `voice ${status}`);
    body.audio_url = `data:audio/mpeg;base64,${(await veniceBytes(tts, MAX_VOICE_BYTES, "audio")).toString("base64")}`;
  } else if (!audioIn) {
    body.audio = true;
  }
  if (/^wan-3/.test(ctx.model)) body.aspect_ratio = "adaptive";
  const res = await venice(ctx.venice, "/video/queue", body);
  if (!res.ok) throw await providerError(res, (status, text) => `Venice ${status}: ${text.slice(0, 160)}`);
  const q = (await res.json()) as { queue_id?: string };
  if (!q.queue_id) throw new Error("Venice returned no queue id");
  s.queue_id = q.queue_id;
  s.model = ctx.model;
}

/** The reel holding the one-at-a-time slot, for the refusal: which pair, how far along, and whether it looks stuck. */
export type BusyReel = { id: string; a: string; b: string; names: [string, string]; done: number; shots: number; minutes: number; stalled: boolean };

export type MakeReelResult = { ok: true; reel: Reel; note?: string } | { ok: false; status: number; error: string; message: string; busy?: BusyReel };

/** What the refusal says about the reel in the way: the pair's names, progress, and, once it's stuck, what to do. */
export function busyMessage(r: BusyReel): string {
  const of = `${r.done} of ${r.shots} shots`;
  const age = r.minutes < 1 ? "just now" : r.minutes < 90 ? `${r.minutes} min ago` : `${Math.round(r.minutes / 60)} hours ago`;
  const what = `A video of ${r.names[0]} and ${r.names[1]} is still being made (${of}, started ${age}).`;
  return r.stalled
    ? `${what} That's much longer than usual, so it looks stuck: stop it to get its tokens back, then make a new one.`
    : `${what} One video at a time, and they usually take a few minutes.`;
}

/**
 * The owner's reel (or clip, lib/adult/clips.ts) still making, if any, after giving up on any past REEL_GIVE_UP_MS (no
 * provider is called). One video at a time, either kind: Hive rate-limits a burst.
 */
export async function busyReel(db: Db, ownerId: string): Promise<BusyReel | null> {
  const { rows } = await db.query<{ id: string; character_a: string; character_b: string; shots: ReelShot[]; created_at: string | Date; a_name: string | null; b_name: string | null }>(
    `select r.id, r.character_a, r.character_b, r.shots, r.created_at, ca.name as a_name, cb.name as b_name
       from adult_reels r left join characters ca on ca.id = r.character_a left join characters cb on cb.id = r.character_b
      where r.owner_id = $1 and r.status = 'making' order by r.created_at`,
    [ownerId],
  );
  for (const r of rows) {
    const age = Date.now() - new Date(r.created_at).getTime();
    if (age > REEL_GIVE_UP_MS) {
      await stopReel(db, ownerId, r.id, "gave up waiting");
      continue;
    }
    const first = (n: string | null) => (n ?? "them").split(/\s+/)[0];
    return {
      id: r.id,
      a: r.character_a,
      b: r.character_b,
      names: [first(r.a_name), first(r.b_name)],
      done: r.shots.filter((s) => s.status !== "queued").length,
      shots: r.shots.length,
      minutes: Math.floor(age / 60_000),
      stalled: age > REEL_STALLED_MS,
    };
  }
  return null;
}

/**
 * Stops a reel still being made: its shots still out are given up, the ones already in are kept (a reel with any is
 * ready), and the share of tokens for the rest comes back. Anything else is left as it is.
 */
export async function stopReel(db: Db, ownerId: string, id: string, reason = "stopped"): Promise<Reel | null> {
  const row = (await db.query<{ owner_id: string; status: string; shots: ReelShot[] }>(`select owner_id, status, shots from adult_reels where id = $1`, [id])).rows[0];
  if (!row || row.owner_id !== ownerId) return null;
  if (row.status !== "making") return getReel(db, id);
  // Each shot still out given up on its own, and only if it's still out: one a collecting pass has just brought in stays.
  for (const [k, s] of row.shots.entries()) {
    if (stillOut(s)) await writeShot(db, id, k, JSON.stringify(s), JSON.stringify({ ...s, status: "failed", reason }));
  }
  // A shot still running on Replicate is stopped there too, so it doesn't go on billing for a video nobody collects.
  // One made on their own key is stopped with that key.
  const running = row.shots.filter((s) => s.status === "queued" && s.provider === "replicate" && s.queue_id);
  if (running.length) {
    const { replicate } = await adultKeys(db).catch(() => ({ replicate: null }));
    const own = running.some((s) => s.own) ? await jobKey(db, ownerId, "after_dark_video").catch(() => null) : null;
    const tokenFor = (s: ReelShot) => (s.own ? (own?.provider === "replicate" ? own.apiKey : null) : replicate);
    await Promise.all(running.map((s) => tokenFor(s) && cancelPrediction(tokenFor(s)!, s.queue_id!)));
  }
  return settleIfDone(db, id);
}

/** How many lines before a shot's own the storyboard shows with it. */
export const SHOT_CONTEXT = 5;

type ReelOpts = { shots?: number; where?: ReelWhere; night?: Pick<ReelNight, "scope" | "chapters" | "places" | "stages" | "chapterOf">; again?: boolean };
type Settings = Awaited<ReturnType<typeof getAdultSettings>>;
type Loaded = NonNullable<Awaited<ReturnType<typeof loadCharacter>>>;
type ReelBuild = { ca: Loaded; cb: Loaded; cast: [ReelPerson, ReelPerson]; places: (string | null)[]; stages: number[]; shots: ReelShot[]; scope: ReelScope; chapters: ReelChapter[] | null };

/**
 * The director's pick of shots for a night, written but not drawn: no media, no spend beyond the director's own call.
 * Each shot is `planned` (or `frame_ready` when it reuses a beat picture) and carries its place and stage so a draft can
 * be drawn and filmed later. `lines` is the night (the running scene, or a saved one); `night` is what reelNight read.
 */
/**
 * One planned shot of the night's line `p.line`, or null when its words or directions cross David's lines: what it says
 * (spoken), where and how far along it was, the lines just before it for the storyboard, and its own chapter's line.
 */
/** A night's shot runs this long on Venice, as a Studio animation does (David, 2026-11-18: "10 secs each clip"). */
export const NIGHT_SHOT_SECONDS = 10;
/** Both of a shot's lines together fit its 10 seconds at this many words (about 3 a second, with a breath each). */
export const SHOT_WORDS_MAX = 24;

/**
 * The other one's answer in a shot (David, 2026-11-18: "one or two lines"): the next spoken line of the script, if it's
 * theirs, comes within two lines, in the same place, stage and chapter, passes the same checks, and both lines fit the
 * shot together. Null otherwise: the shot has its one line.
 */
export function replyTo(
  lines: readonly SceneLine[],
  at: number,
  places: readonly (string | null)[],
  stages: readonly number[],
  whole: Pick<ReelNight, "chapterOf"> | null,
): { who: "a" | "b"; text: string } | null {
  const said = spoken(lines[at].text).speech;
  for (let j = at + 1; j <= at + 2 && j < lines.length; j++) {
    const { speech } = spoken(lines[j].text);
    if (!speech.trim()) continue;
    if (lines[j].who === lines[at].who) return null;
    const same = (places[j] ?? null) === (places[at] ?? null) && (stages[j] ?? 0) === (stages[at] ?? 0) && whole?.chapterOf[j] === whole?.chapterOf[at];
    const words = `${said} ${speech}`.split(/\s+/).filter(Boolean).length;
    if (!same || words > SHOT_WORDS_MAX || !checkAdultText({ speech }).ok || crossesTaboo(speech)) return null;
    return { who: lines[j].who, text: speech };
  }
  return null;
}

function lineShot(
  lines: readonly SceneLine[],
  p: ShotPick,
  places: readonly (string | null)[],
  stages: readonly number[],
  whole: Pick<ReelNight, "chapters" | "chapterOf"> | null,
  starts: readonly number[],
  onReplicate: boolean,
): ReelShot | null {
  const l = lines[p.line];
  const { speech, action } = spoken(l.text);
  // The line's own direction, a hint for the owner's video words: only when it's within the lines too.
  const lineAction = action && checkAdultText({ action }).ok && !crossesTaboo(action) ? action.slice(0, 200) : "";
  // Every word that will be spoken, and every direction, is held to David's lines first.
  if (!checkAdultText({ speech, frame: p.frame, motion: p.motion }).ok || crossesTaboo(`${speech} ${p.frame} ${p.motion}`)) return null;
  const k = whole?.chapterOf[p.line];
  const from = k === undefined ? null : { chapter: whole!.chapters[k].chapter, night_id: whole!.chapters[k].night_id, chapter_line: p.line - starts[k] };
  const reply = p.eyes ? null : replyTo(lines, p.line, places, stages, whole);
  // Where in the night it is: the lines just before it, for the storyboard (David, 2026-10-24).
  const before = lines.slice(Math.max(0, p.line - SHOT_CONTEXT), p.line).map((x) => ({ who: x.who, text: x.text.replace(/\s+/g, " ").slice(0, 240) }));
  return {
    line: p.line,
    who: l.who,
    text: speech,
    ...(reply ? { reply } : {}),
    seconds: NIGHT_SHOT_SECONDS,
    frame: p.frame,
    motion: p.motion,
    ...(lineAction ? { line_action: lineAction } : {}),
    status: "planned",
    place: places[p.line] ?? null,
    stage: stages[p.line] ?? 0,
    before,
    ...(p.eyes ? { eyes: p.eyes } : {}),
    ...(onReplicate ? { provider: "replicate" as const } : {}),
    ...(from ?? {}),
  };
}

async function assembleShots(db: Db, ownerId: string, a: string, b: string, lines: SceneLine[], opts: ReelOpts, settings: Settings): Promise<ReelBuild> {
  const [ca, cb] = await Promise.all([loadCharacter(db, a), loadCharacter(db, b)]);
  if (!ca || !cb) throw new Error("one of them is missing");
  const onReplicate = settings.media_provider === "replicate";
  const where = opts.where ?? { place: null, set: null, history: [], date: null, stage: 0 };
  const cast = reelCast(ca, cb, ownerId);
  // Each line where it was said and how far the night had gone by then, from its own chapter.
  const night = opts.night && opts.night.places.length === lines.length ? opts.night : null;
  const places = night?.places ?? placesOf(lines, where);
  const stages = night?.stages ?? lines.map((l) => l.stage ?? where.stage);
  const whole = night?.scope === "night" && night.chapters.length > 1 ? night : null;
  // What comes out best for this viewer, act by act: the director's one hint line (lib/adult/framing.ts).
  const hint = directorHint(await framingScores(db, ownerId).catch(() => scoresFrom({})), ACTS.map((x) => ({ id: x.id, label: x.label, hasPov: Boolean(x.pov) })));
  const picks = await pickShots(db, lines, Math.min(12, Math.max(2, opts.shots ?? settings.reel_shots)), cast, places, stages, whole, hint || undefined);
  // Where each chapter starts in the night's lines, for a shot's line in its own chapter.
  const starts = (night?.chapters ?? []).map((_, k, all) => all.slice(0, k).reduce((t, c) => t + c.lines, 0));
  const shots: ReelShot[] = [];
  for (const p of picks) {
    const shot = lineShot(lines, p, places, stages, whole, starts, onReplicate);
    if (shot) shots.push(shot);
  }
  if (!shots.length) throw new Error("no usable lines");
  // A shot whose moment already has a beat picture starts from it (lib/adult/beats.ts): the video looks like the pictures.
  if (night) await reuseBeatPictures(db, ownerId, [a, b], shots, night, starts, places, stages);
  return { ca, cb, cast, places, stages, shots, scope: whole ? "night" : "chapter", chapters: night?.chapters ?? null };
}

/** The talk model for shots with a line, or null when it's turned off ("off"). */
export const talkModel = (settings: Pick<Settings, "replicate_talk_model">): string | null => (settings.replicate_talk_model === "off" ? null : settings.replicate_talk_model);
/** The speech model for shots with a line the talk model doesn't make, or null when it's turned off ("off"). */
export const speechModel = (settings: Pick<Settings, "replicate_speech_model">): string | null => (settings.replicate_speech_model === "off" ? null : settings.replicate_speech_model);

/** Both providers' details when both keys are set up, for runMedia's fallback; null when there's no Replicate token. */
const replicateMedia = (keys: Awaited<ReturnType<typeof adultKeys>>, settings: Settings): ReplicateMedia | null =>
  keys.replicate
    ? { token: keys.replicate, keyframe: settings.replicate_keyframe_model, video: settings.replicate_video_model, videoLora: settings.replicate_video_lora, talk: talkModel(settings), speech: speechModel(settings), voiceModel: settings.replicate_voice_model }
    : null;

/** Where a video's pictures and shots are made, and on whose key. */
export type ReelMedia = Pick<ShotContext, "venice" | "replicate" | "provider" | "videoProvider" | "model" | "own">;
type ReelFail = { ok: false; status: number; error: string; message: string };

/**
 * Where a video is made (David, 2026-11-01: "allow people to change with their BYOK"): on the owner's own Venice or
 * Replicate key when they've connected one for After Dark videos (Connections), with the video model they picked, its
 * keyframes on that key too and nothing falling back to ours, free of tokens (`own`); otherwise on After Dark's keys
 * (`media_provider`), for tokens. A key that's paused (over its cap, or refused) says so rather than charging tokens.
 */
export async function reelMedia(db: Db, ownerId: string, settings: Settings, keys: Awaited<ReturnType<typeof adultKeys>>, kind: "night" | "clip" = "night"): Promise<{ ok: true; media: ReelMedia } | ReelFail> {
  const usable = await jobUsability(db, ownerId, "after_dark_video");
  if (usable.state !== "none") {
    if (usable.state !== "ok") return { ok: false, status: 409, error: "own_key_paused", message: usable.message };
    const jk = await jobKey(db, ownerId, "after_dark_video");
    const provider = jk?.provider;
    if (!keys.hive) return { ok: false, status: 409, error: "not_set_up", message: "Videos need the Hive key in After Dark's settings." };
    if (!jk || (provider !== "venice" && provider !== "replicate")) return { ok: false, status: 409, error: "no_own_key", message: "Your key for After Dark videos can't be opened: connect it again under Connections." };
    if (!settings.studio.own_keys[provider]) return { ok: false, status: 403, error: "own_key_off", message: "Own keys for that provider are switched off in the settings." };
    const own = { provider, userId: ownerId } as const;
    if (provider === "venice") return { ok: true, media: { venice: jk.apiKey, replicate: null, provider, model: jk.model, own } };
    // Wan 2.2 is silent: picked, it films every shot with the line said beside it; any other model says the line itself.
    const silent = /wan-2\.2/.test(jk.model);
    const replicate: ReplicateMedia = {
      token: jk.apiKey,
      keyframe: settings.replicate_keyframe_model,
      video: silent ? jk.model : settings.replicate_video_model,
      videoLora: settings.replicate_video_lora,
      talk: silent ? null : jk.model,
      // Wan 2.2 S2V is Wan 2.2 too: on their key, a shot with a line still gets its lips moved.
      speech: speechModel(settings),
      voiceModel: settings.replicate_voice_model,
    };
    return { ok: true, media: { venice: "", replicate, provider, model: settings.reel_model, own } };
  }
  const onReplicate = settings.media_provider === "replicate";
  if (!(onReplicate ? keys.replicate : keys.venice) || !keys.hive) {
    return { ok: false, status: 409, error: "not_set_up", message: `Videos need the ${onReplicate ? "Replicate" : "Venice"} and Hive keys in After Dark's settings.` };
  }
  // A night's video is filmed where a Studio animation is (David, 2026-11-18: "the animate option … is much more
  // effective"): Venice's reel model (Wan 3.0) whenever its key is set, Replicate then only its fallback; the keyframes
  // stay on media_provider. A clip from the theater's camera stays on media_provider (its price is set for it).
  const videoProvider = kind === "night" && keys.venice ? ("venice" as const) : undefined;
  return { ok: true, media: { venice: keys.venice ?? "", replicate: replicateMedia(keys, settings), provider: settings.media_provider, ...(videoProvider ? { videoProvider } : {}), model: settings.reel_model, own: null } };
}

/** A refusal of someone's own key (invalid, out of credit) goes on its Connections card, as a Studio picture's does. */
async function ownKeyRefused(db: Db, userId: string, provider: string, err: unknown): Promise<void> {
  const status = (err as { status?: number })?.status;
  if (status) await recordJobFailure(db, userId, "after_dark_video", provider, `${err instanceof Error ? err.message : "error"} (HTTP ${status})`).catch(() => {});
}

/**
 * About what a shot cost on someone's own key, for their Connections card's meter (an estimate: the providers don't say
 * per prediction): Wan 2.2 with its voice about 11¢; a talking model about 10¢ a second (Replicate's Wan 2.6, 720p),
 * Venice's Wan 3.0 about 13¢; and its keyframe, about 4¢.
 */
export function ownShotUsd(s: Pick<ReelShot, "model" | "text" | "speaks" | "from_beat" | "from_picture" | "said_s" | "seconds">): number {
  const keyframe = s.from_beat || s.from_picture ? 0 : 0.04;
  const model = s.model ?? "";
  // The speech model: $0.02 a second of video, as long as its padded line, and the voice (about half a cent).
  if (/s2v/.test(model) && s.speaks) return keyframe + 0.02 * Math.max(SPEECH_MIN_S, s.said_s ?? 0) + 0.005;
  if (/wan-2\.2/.test(model) && !s.speaks) return keyframe + 0.11;
  const seconds = s.text.split(/\s+/).filter(Boolean).length / WORDS_PER_SECOND + BREATH_S;
  const shot = s.seconds && /^wan-3/.test(model) ? s.seconds : /wan-2\.7/.test(model) ? Math.min(15, Math.max(5, Math.ceil(seconds))) : seconds <= 5 ? 5 : 10;
  return keyframe + shot * (/^wan-3-0/.test(model) ? 0.13 : 0.1);
}

/** Sparse place/stage arrays keyed by each shot's night-line index, rebuilt from a draft's stored shots. */
function shotGrids(shots: readonly ReelShot[]): { places: (string | null)[]; stages: number[] } {
  const places: (string | null)[] = [];
  const stages: number[] = [];
  for (const s of shots) {
    places[s.line] = s.place ?? null;
    stages[s.line] = s.stage ?? 0;
  }
  return { places, stages };
}

/** A draft (or any reel) for this owner: its pair, status and shots. Not found, or someone else's, is null. */
async function loadDraft(db: Db, ownerId: string, id: string): Promise<{ a: string; b: string; status: string; shots: ReelShot[] } | null> {
  const r = (await db.query<{ owner_id: string; character_a: string; character_b: string; status: string; shots: ReelShot[] }>(`select owner_id, character_a, character_b, status, shots from adult_reels where id = $1`, [id])).rows[0];
  if (!r || r.owner_id !== ownerId) return null;
  return { a: r.character_a, b: r.character_b, status: r.status, shots: r.shots };
}

/**
 * Starts a reel of a night in one go (the one-tap path): spends the tokens (admins free), has the director pick the
 * shots, and draws, checks and queues each keyframe. The storyboard path does the same in three steps (planReel ->
 * drawReelFrames -> filmReel). `lines` is the night; `where` is where it happened; `night` is what reelNight read.
 */
export async function makeReel(db: Db, ownerId: string, x: string, y: string, lines: SceneLine[], baseUrl: string, opts: ReelOpts = {}): Promise<MakeReelResult> {
  const pair = await eligiblePair(db, ownerId, x, y);
  if (!pair) return { ok: false, status: 404, error: "not_found", message: "Pick two characters who are in after dark." };
  const [a, b] = pair;
  // Never a video of a character nobody has set up (lib/adult/readiness.ts).
  const notReady = await picturesBlocked(db, ownerId, a, b);
  if (notReady) return { ok: false, status: 409, error: "not_ready", message: notReady };
  const settings = await getAdultSettings(db);
  const keys = await adultKeys(db);
  // Made where After Dark's media is made (Venice, or Replicate as the backup), or on their own key (Connections),
  // and Hive's for the checks.
  const where = await reelMedia(db, ownerId, settings, keys);
  if (!where.ok) return where;
  if (lines.length < 6) return { ok: false, status: 409, error: "too_short", message: "Let the night run a little longer first: a video needs at least six lines." };
  // Hive over its daily limit (lib/adult/hive-limit.ts): refused before anything is drawn or spent.
  const gate = await hiveGate(db, keys.hive);
  if (!gate.ok) {
    await logPaused(db, ownerId, gate.reason);
    return { ok: false, status: 503, error: "hive_paused", message: gate.message };
  }
  const busy = await busyReel(db, ownerId);
  if (busy) return { ok: false, status: 409, error: "busy", message: busyMessage(busy), busy };
  const pays = !where.media.own && !(await isAdmin(db, ownerId));
  const price = settings.reel_tokens;
  if (pays && !(await spendAdTokens(db, ownerId, price))) {
    return { ok: false, status: 402, error: "needs_tokens", message: `A video of the night costs ${price} tokens. ${moreTokensLine()}` };
  }
  const id = crypto.randomUUID();
  try {
    const built = await assembleShots(db, ownerId, a, b, lines, opts, settings);
    // Each one's baseline, a portrait of them alone that passed the check: the faces every keyframe keeps. Made now if
    // they have none.
    for (const c of [built.ca, built.cb]) await ensureBaseline(db, ownerId, c);
    const bases = await baselines(db, a, b, ownerId);
    if (!bases) throw new Error("a picture of each of them is needed first");
    await db.query(`insert into adult_reels (id, owner_id, character_a, character_b, status, tokens, shots, scope, chapters) values ($1, $2, $3, $4, 'making', $5, $6::jsonb, $7, $8::jsonb)`, [
      id,
      ownerId,
      a,
      b,
      pays ? price : 0,
      JSON.stringify(built.shots),
      built.scope,
      built.chapters ? JSON.stringify(built.chapters) : null,
    ]);
    // A shot of the night at sex starts from their nude baselines (made now for one who wears something and has none).
    const nudeBases = built.shots.some((s) => !s.from_beat && (s.stage ?? 0) >= NUDE_FROM) ? await nudeBaselines(db, ownerId, built.ca, built.cb, baseUrl) : null;
    await startShots(db, ownerId, built.shots, { pair: [a, b], cast: built.cast, places: built.places, stages: built.stages, bases, nudeBases, hive: keys.hive!, baseUrl, ...where.media });
    const made = reelMadeOn(built.shots);
    await db.query(`update adult_reels set shots = $2::jsonb, provider = $3, fell_back = $4 where id = $1`, [id, JSON.stringify(built.shots), made.provider, made.fell_back]);
    return { ok: true, reel: await settleIfDone(db, id) };
  } catch (err) {
    if (pays) await refundAdTokens(db, ownerId, price);
    await db.query(`delete from adult_reels where id = $1`, [id]).catch(() => {});
    // A baseline made first found Hive out (lib/adult/hive-limit.ts): the pause's own message.
    if (err instanceof HivePausedError) return { ok: false, status: 503, error: "hive_paused", message: hivePausedErrorMessage(err, pays && price > 0) };
    return { ok: false, status: 502, error: "not_started", message: `The video couldn't start (${err instanceof Error ? err.message : "error"}). Your tokens are back.` };
  }
}

/**
 * Plan a reel as a storyboard (docs/PRDs/reel-storyboard.md): the director picks the shots and they're saved as a
 * `draft` (status "draft", no tokens), ready to be edited, drawn and filmed. No keyframes, no video, no spend beyond the
 * director's call. One video at a time still holds at filming, so a draft doesn't block, and planning doesn't gate Hive.
 */
export async function planReel(db: Db, ownerId: string, x: string, y: string, lines: SceneLine[], opts: ReelOpts = {}): Promise<MakeReelResult> {
  const pair = await eligiblePair(db, ownerId, x, y);
  if (!pair) return { ok: false, status: 404, error: "not_found", message: "Pick two characters who are in after dark." };
  const [a, b] = pair;
  // Never a video of a character nobody has set up (lib/adult/readiness.ts).
  const notReady = await picturesBlocked(db, ownerId, a, b);
  if (notReady) return { ok: false, status: 409, error: "not_ready", message: notReady };
  const settings = await getAdultSettings(db);
  const keys = await adultKeys(db);
  // On their own key (Connections) or ours, and Hive's for the checks.
  const where = await reelMedia(db, ownerId, settings, keys);
  if (!where.ok) return where;
  if (lines.length < 6) return { ok: false, status: 409, error: "too_short", message: "Let the night run a little longer first: a video needs at least six lines." };
  // The same night's draft from the last twelve hours is handed back as it is (the audit, 2026-10-31: closing and
  // reopening the dialog re-ran the director and threw the plan away), unless asked again.
  if (!opts.again && opts.night) {
    const kept = (
      await db.query<{ id: string }>(
        `select id from adult_reels where owner_id = $1 and character_a = $2 and character_b = $3 and status = 'draft' and coalesce(scope, '') = $4
            and coalesce(chapters, 'null'::jsonb) = coalesce($5::jsonb, 'null'::jsonb) and created_at > now() - interval '12 hours' order by created_at desc limit 1`,
        [ownerId, a, b, opts.night.scope ?? "", opts.night.chapters ? JSON.stringify(opts.night.chapters) : null],
      )
    ).rows[0];
    if (kept) return { ok: true, reel: (await getReel(db, kept.id))! };
  }
  const id = crypto.randomUUID();
  try {
    const built = await assembleShots(db, ownerId, a, b, lines, opts, settings);
    await db.query(`insert into adult_reels (id, owner_id, character_a, character_b, status, tokens, shots, scope, chapters) values ($1, $2, $3, $4, 'draft', 0, $5::jsonb, $6, $7::jsonb)`, [id, ownerId, a, b, JSON.stringify(built.shots), built.scope, built.chapters ? JSON.stringify(built.chapters) : null]);
    return { ok: true, reel: (await getReel(db, id))! };
  } catch (err) {
    await db.query(`delete from adult_reels where id = $1`, [id]).catch(() => {});
    return { ok: false, status: 502, error: "not_started", message: `The storyboard couldn't be made (${err instanceof Error ? err.message : "error"}).` };
  }
}

// PICK_LINES_MAX lives in ./reel-timing, which the storyboard page can import (this file can't: it pulls in sharp).
export { PICK_LINES_MAX } from "./reel-timing";
/** Shots a storyboard holds at most, the director's and the owner's together (pickShots' own ceiling). */
const STORYBOARD_MAX = 12;

/**
 * The night a draft was planned from, line for line as it was then: its filed chapters as saved, and the running
 * chapter's lines up to the count it had (lines written since come after, so every shot's `line` still points at its
 * own). Null when a chapter is gone (the night was started over) or the draft isn't theirs.
 */
async function draftNight(db: Db, ownerId: string, reelId: string): Promise<{ night: ReelNight; a: string; b: string; status: string; shots: ReelShot[] } | null> {
  const r = (
    await db.query<{ owner_id: string; character_a: string; character_b: string; status: string; shots: ReelShot[]; chapters: ReelChapter[] | null }>(
      `select owner_id, character_a, character_b, status, shots, chapters from adult_reels where id = $1`,
      [reelId],
    )
  ).rows[0];
  if (!r || r.owner_id !== ownerId) return null;
  const base = { a: r.character_a, b: r.character_b, status: r.status, shots: r.shots };
  if (!r.chapters?.length) {
    const night = await reelNight(db, ownerId, r.character_a, r.character_b, null, "chapter");
    return night ? { night, ...base } : null;
  }
  const parts: NightPart[] = [];
  for (const c of r.chapters) {
    const row = c.night_id
      ? (await db.query<NightPart>(`select ${PART_COLUMNS} from adult_nights where id = $1 and owner_id = $2`, [c.night_id, ownerId])).rows[0]
      : (
          await db.query<NightPart>(
            `select null as id, lines, place, set_place, place_history, stage, null as date_setting, chapter, updated_at as created_at from adult_scenes where owner_id = $1 and character_a = $2 and character_b = $3`,
            [ownerId, r.character_a, r.character_b],
          )
        ).rows[0];
    if (!row || (row.lines ?? []).length < c.lines) return null;
    parts.push({ ...row, lines: (row.lines ?? []).slice(0, c.lines) });
  }
  return { night: stitchNight(parts, parts.length > 1 ? "night" : "chapter"), ...base };
}

export type TranscriptLine = { i: number; who: "a" | "b"; text: string; chapter: number | null; used: boolean };

/** A draft's transcript for its line picker: every line of the night it was planned from, and which already have a shot. */
export async function draftTranscript(db: Db, ownerId: string, reelId: string): Promise<TranscriptLine[] | null> {
  const d = await draftNight(db, ownerId, reelId);
  if (!d) return null;
  const used = new Set(d.shots.map((s) => s.line));
  return d.night.lines.map((l, i) => ({ i, who: l.who, text: l.text.replace(/\s+/g, " "), chapter: d.night.chapters[d.night.chapterOf[i] ?? 0]?.chapter ?? null, used: used.has(i) }));
}

/**
 * The owner's own moments (David, 2026-11-04): 1 to PICK_LINES_MAX lines of the night, each a planned shot in the night's
 * order among the director's, its picture framed by how far the night had gone and its motion from the line's own
 * action (as the director's spread does), ready to draw, reword or start from a picture like any other. A line that
 * already has a shot, or whose words cross David's lines, is left out.
 */
export async function addShotLines(db: Db, ownerId: string, reelId: string, picked: readonly number[]): Promise<MakeReelResult> {
  const d = await draftNight(db, ownerId, reelId);
  if (!d) return { ok: false, status: 404, error: "not_found", message: "That storyboard's night isn't here any more." };
  if (d.status !== "draft") return { ok: false, status: 409, error: "not_draft", message: "This storyboard has already been filmed." };
  const { night } = d;
  const want = [...new Set(picked)].filter((i) => Number.isInteger(i) && i >= 0 && i < night.lines.length && !d.shots.some((s) => s.line === i)).sort((x, y) => x - y);
  if (!want.length) return { ok: false, status: 422, error: "no_lines", message: "Pick a line that isn't in the storyboard yet." };
  if (want.length > PICK_LINES_MAX) return { ok: false, status: 422, error: "too_many", message: `Up to ${PICK_LINES_MAX} lines at a time.` };
  const room = STORYBOARD_MAX - d.shots.filter((s) => !s.archived_at).length;
  if (want.length > room) return { ok: false, status: 409, error: "full", message: room > 0 ? `The storyboard has room for ${room} more shot${room === 1 ? "" : "s"}: drop one to add more.` : `A storyboard holds ${STORYBOARD_MAX} shots: drop one to add another.` };
  const [ca, cb] = await Promise.all([loadCharacter(db, d.a), loadCharacter(db, d.b)]);
  if (!ca || !cb) return { ok: false, status: 404, error: "not_found", message: "One of them is missing." };
  const cast = reelCast(ca, cb, ownerId);
  const settings = await getAdultSettings(db);
  const whole = night.scope === "night" && night.chapters.length > 1 ? night : null;
  const starts = night.chapters.map((_, k, all) => all.slice(0, k).reduce((t, c) => t + c.lines, 0));
  const added = want.flatMap((i) => {
    const pick = { line: i, frame: stillOf(cast, night.stages[i] ?? 0), motion: motionOf(cast, cast[night.lines[i].who === "a" ? 0 : 1], spoken(night.lines[i].text).action) };
    const shot = lineShot(night.lines, pick, night.places, night.stages, whole, starts, settings.media_provider === "replicate");
    return shot ? [{ ...shot, picked: true as const }] : [];
  });
  if (!added.length) return { ok: false, status: 422, error: "crosses", message: "That line crosses one of the lines After Dark never crosses." };
  // A moment that already has a beat picture starts from it, as the director's do.
  await reuseBeatPictures(db, ownerId, [d.a, d.b], added, night, starts, night.places, night.stages);
  const shots = [...d.shots, ...added].sort((x, y) => x.line - y.line);
  await db.query(`update adult_reels set shots = $2::jsonb, updated_at = now() where id = $1 and status = 'draft'`, [reelId, JSON.stringify(shots)]);
  return { ok: true, reel: (await getReel(db, reelId))! };
}

/**
 * Draw (and check) the draft's keyframes (docs/PRDs/reel-storyboard.md): each `planned` shot becomes `frame_ready` with
 * its kept keyframe, or is dropped if its picture can't be drawn or doesn't pass. Only picture spend; no video, no
 * tokens. The draft stays a draft (approve, redraw or drop, then film). Safe to run again: only `planned` shots draw.
 */
export async function drawReelFrames(db: Db, ownerId: string, reelId: string, baseUrl: string, only?: number): Promise<MakeReelResult> {
  const row = await loadDraft(db, ownerId, reelId);
  if (!row) return { ok: false, status: 404, error: "not_found", message: "That storyboard isn't here." };
  if (row.status !== "draft") return { ok: false, status: 409, error: "not_draft", message: "This storyboard has already been filmed." };
  const settings = await getAdultSettings(db);
  const keys = await adultKeys(db);
  // On their own key (Connections) or ours, and Hive's for the checks.
  const where = await reelMedia(db, ownerId, settings, keys);
  if (!where.ok) return where;
  const gate = await hiveGate(db, keys.hive);
  if (!gate.ok) {
    await logPaused(db, ownerId, gate.reason);
    return { ok: false, status: 503, error: "hive_paused", message: gate.message };
  }
  try {
    const [ca, cb] = await Promise.all([loadCharacter(db, row.a), loadCharacter(db, row.b)]);
    if (!ca || !cb) throw new Error("one of them is missing");
    for (const c of [ca, cb]) await ensureBaseline(db, ownerId, c);
    const bases = await baselines(db, row.a, row.b, ownerId);
    if (!bases) throw new Error("a picture of each of them is needed first");
    const { places, stages } = shotGrids(row.shots);
    // One shot (the storyboard's per-shot draw), or every one still planned.
    const drawing = only === undefined ? row.shots : row.shots.filter((_, k) => k === only);
    const nudeBases = drawing.some((s) => s.status === "planned" && !s.from_beat && (s.stage ?? 0) >= NUDE_FROM) ? await nudeBaselines(db, ownerId, ca, cb, baseUrl) : null;
    const ctx = await withSteering(db, ownerId, { pair: [row.a, row.b], cast: reelCast(ca, cb, ownerId), places, stages, bases, nudeBases, hive: keys.hive!, baseUrl, ...where.media });
    await drawFrames(db, ownerId, drawing, ctx);
    const made = reelMadeOn(row.shots);
    await db.query(`update adult_reels set shots = $2::jsonb, provider = $3, fell_back = $4, updated_at = now() where id = $1 and status = 'draft'`, [reelId, JSON.stringify(row.shots), made.provider, made.fell_back]);
    return { ok: true, reel: (await getReel(db, reelId))! };
  } catch (err) {
    if (err instanceof HivePausedError) return { ok: false, status: 503, error: "hive_paused", message: hivePausedErrorMessage(err, false) };
    return { ok: false, status: 502, error: "not_started", message: `The pictures couldn't be drawn (${err instanceof Error ? err.message : "error"}).` };
  }
}

/**
 * Film the draft (docs/PRDs/reel-storyboard.md): spend the tokens (admins free) and queue a video for every
 * `frame_ready` shot not in the Archive, then the reel is `making`. The only place video is paid for; a failed shot's
 * share of the tokens comes back when the reel settles. Needs at least one kept picture and no other reel being made.
 */
export async function filmReel(db: Db, ownerId: string, reelId: string, baseUrl: string): Promise<MakeReelResult> {
  const row = await loadDraft(db, ownerId, reelId);
  if (!row) return { ok: false, status: 404, error: "not_found", message: "That storyboard isn't here." };
  if (row.status !== "draft") return { ok: false, status: 409, error: "not_draft", message: "This storyboard has already been filmed." };
  const ready = row.shots.filter((s) => s.status === "frame_ready" && !s.archived_at);
  if (!ready.length) {
    // Nothing to film, but there are videos they dropped in (useShotVideo): the movie is just those, so finish it now,
    // no spend. Otherwise there's nothing to make yet.
    if (row.shots.some((s) => s.status === "ready" && s.from_video && !s.archived_at)) {
      await db.query(`update adult_reels set status = 'ready', tokens = 0, updated_at = now() where id = $1 and status = 'draft'`, [reelId]);
      return { ok: true, reel: (await getReel(db, reelId))! };
    }
    return { ok: false, status: 409, error: "no_frames", message: "Draw and keep at least one picture (or add a video you've made), then film." };
  }
  // The movie is only made once the owner has approved every shot they're keeping (David, 2026-10-24).
  const toApprove = ready.filter((s) => !s.approved).length;
  if (toApprove) return { ok: false, status: 409, error: "needs_approval", message: `Approve every shot's picture first: ${toApprove} still to go.` };
  const settings = await getAdultSettings(db);
  const keys = await adultKeys(db);
  // On their own key (Connections) or ours, and Hive's for the checks.
  const where = await reelMedia(db, ownerId, settings, keys);
  if (!where.ok) return where;
  const busy = await busyReel(db, ownerId);
  if (busy) return { ok: false, status: 409, error: "busy", message: busyMessage(busy), busy };
  const pays = !where.media.own && !(await isAdmin(db, ownerId));
  const price = settings.reel_tokens;
  if (pays && !(await spendAdTokens(db, ownerId, price))) {
    return { ok: false, status: 402, error: "needs_tokens", message: `A video of the night costs ${price} tokens. ${moreTokensLine()}` };
  }
  try {
    const [ca, cb] = await Promise.all([loadCharacter(db, row.a), loadCharacter(db, row.b)]);
    if (!ca || !cb) throw new Error("one of them is missing");
    const { places, stages } = shotGrids(row.shots);
    const bases = (await baselines(db, row.a, row.b, ownerId)) ?? (["", ""] as [string, string]);
    const ctx = await withSteering(db, ownerId, { pair: [row.a, row.b], cast: reelCast(ca, cb, ownerId), places, stages, bases, hive: keys.hive!, baseUrl, ...where.media });
    // The draft becomes a reel being made before anything is queued, so "one video at a time" still holds. Its clock
    // starts now: the waits (REEL_GIVE_UP_MS) count from created_at, and a storyboard can sit for hours before filming.
    await db.query(`update adult_reels set status = 'making', tokens = $2, created_at = now(), updated_at = now() where id = $1 and status = 'draft'`, [reelId, pays ? price : 0]);
    await queueVideos(db, row.shots, ctx, ownerId);
    const made = reelMadeOn(row.shots);
    await db.query(`update adult_reels set shots = $2::jsonb, provider = $3, fell_back = $4 where id = $1`, [reelId, JSON.stringify(row.shots), made.provider, made.fell_back]);
    return { ok: true, reel: await settleIfDone(db, reelId) };
  } catch (err) {
    if (pays) await refundAdTokens(db, ownerId, price);
    // Back to a draft so they can film again; the drawn keyframes are kept.
    await db.query(`update adult_reels set status = 'draft' where id = $1 and status = 'making'`, [reelId]).catch(() => {});
    return { ok: false, status: 502, error: "not_started", message: `The video couldn't start (${err instanceof Error ? err.message : "error"}). Your tokens are back.` };
  }
}

/**
 * Each shot's beat picture, where its chapter has one at or before its line at the same stage and place (beatPictureFor),
 * each picture used once: the shot then starts from it, not from a keyframe drawn for it.
 */
export async function reuseBeatPictures(
  db: Db,
  ownerId: string,
  pair: readonly [string, string],
  shots: ReelShot[],
  night: Pick<ReelNight, "chapters" | "chapterOf">,
  starts: readonly number[],
  places: readonly (string | null)[],
  stages: readonly number[],
): Promise<void> {
  const used = new Set<string>();
  for (const s of shots) {
    const k = night.chapterOf[s.line] ?? 0;
    const part = night.chapters[k];
    if (!part) continue;
    const pic = await beatPictureFor(db, ownerId, pair, part, s.line - (starts[k] ?? 0), stages[s.line] ?? 0, places[s.line] ?? null).catch(() => null);
    if (!pic || used.has(pic.id)) continue;
    used.add(pic.id);
    // Already drawn and checked: ready to film, nothing to draw for it. Seen through one of their eyes, filmed so.
    Object.assign(s, { media_id: pic.id, frame_id: pic.id, from_beat: true, status: "frame_ready" as const, ...(pic.eyes ? { eyes: pic.eyes } : {}) });
  }
}

const failShot = (s: ReelShot, reason: string) => Object.assign(s, { status: "failed", reason: reason.slice(0, 200) });

/**
 * The id a shot's video is kept under, from who made it and its job there (Venice's queue id, Replicate's prediction
 * id; "voice" for the line said beside a Replicate shot, by that shot's id): the same job kept again is the same row and
 * file, never a second copy (2026-11-22: two passes at once kept two shots twice, and the copies showed in the Gallery
 * as loose clips).
 */
export function shotVideoId(provider: "venice" | "replicate" | "voice", job: string): string {
  const h = createHash("sha256").update(`reel shot\n${provider}\n${job}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Whether something is kept under this id already. */
const kept = async (db: Db, id: string): Promise<boolean> => (await db.query(`select 1 from adult_images where id = $1`, [id])).rows.length > 0;

/** A shot's checked video, kept under its job's id (shotVideoId): keeping the same job again changes nothing. */
async function keepShotVideo(db: Db, ownerId: string, pair: { character_a: string; character_b: string }, s: ReelShot, id: string, bytes: Buffer, provider: "venice" | "replicate"): Promise<void> {
  const file = await keepBytes("after-dark", id, bytes, "video/mp4");
  await db.query(
    `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, object_key, status, source_image, provider, fell_back, request, model) values ($1, $2, $3, $4, 'video', $5, 'video/mp4', $6, $7, 'ready', $8, $9, $10, $11::jsonb, $12)
     on conflict (id) do nothing`,
    [id, ownerId, pair.character_a, pair.character_b, `Reel shot: ${s.text}`.slice(0, 500), file.data, file.object_key, s.media_id ?? null, provider, s.fell_back === true, requestJson(s.request), s.model ?? null],
  );
}

/**
 * A shot whose video is in: what it waited on goes. A re-filmed shot's old video leaves the galleries for the new one
 * (ReelShot.replaces, `superseded_by`), so a 🩹 Fix shows in the old one's place.
 */
async function shotIn(db: Db, ownerId: string, s: ReelShot, mediaId: string): Promise<void> {
  const old = s.replaces;
  if (old && old !== mediaId) {
    await db.query(`update adult_images set superseded_by = $3 where id = $1 and owner_id = $2 and superseded_by is null`, [old, ownerId, mediaId]);
  }
  delete s.replaces;
  s.status = "ready";
  s.media_id = mediaId;
  delete s.request;
  delete s.retry_at;
  delete s.silent_retry;
  delete s.reason;
}

/** A collecting pass's hold on a reel: until when (as Postgres wrote it, to the microsecond), and when it was taken. */
type Lease = { until: string; at: number };

/**
 * A reel taken for one collecting pass (2026-11-22: the open page's poll and the host's collector, lib/adult/reel-
 * collector.ts, asked after the same reel at once and both kept its finished shots), with its shots as they are then.
 * Null: another pass has it (or it's no longer being made), and this one leaves it alone.
 */
async function claimReel(db: Db, id: string): Promise<{ lease: Lease; shots: ReelShot[] } | null> {
  const r = (
    await db.query<{ shots: ReelShot[]; until: string }>(
      `update adult_reels set collecting_until = now() + interval '${COLLECT_LEASE_S} seconds'
        where id = $1 and status = 'making' and (collecting_until is null or collecting_until < now())
        returning shots, collecting_until::text as until`,
      [id],
    )
  ).rows[0];
  return r ? { lease: { until: r.until, at: Date.now() }, shots: r.shots } : null;
}

/** The hold made longer while it's still this pass's; false once another pass has taken it, and this one stops. */
async function renewReel(db: Db, id: string, lease: Lease): Promise<boolean> {
  if (Date.now() - lease.at < RENEW_AFTER_MS) return true;
  const r = (
    await db.query<{ until: string }>(
      `update adult_reels set collecting_until = now() + interval '${COLLECT_LEASE_S} seconds' where id = $1 and collecting_until = $2::timestamptz returning collecting_until::text as until`,
      [id, lease.until],
    )
  ).rows[0];
  if (!r) return false;
  Object.assign(lease, { until: r.until, at: Date.now() });
  return true;
}

/** The hold let go, if it's still this pass's. */
const releaseReel = (db: Db, id: string, lease: Lease) =>
  db.query(`update adult_reels set collecting_until = null where id = $1 and collecting_until = $2::timestamptz`, [id, lease.until]).catch(() => {});

/**
 * One shot of a reel written back on its own, and only if it's still what the writer read (`was`): never the whole list,
 * so whatever someone else wrote meanwhile (another pass, Stop) stands. False when it had changed.
 */
async function writeShot(db: Db, id: string, k: number, was: string, now: string): Promise<boolean> {
  const { rows } = await db.query(`update adult_reels set shots = jsonb_set(shots, array[$2::text], $5::jsonb), updated_at = now() where id = $1 and shots -> ($3::int) = $4::jsonb returning 1`, [
    id,
    String(k),
    k,
    was,
    now,
  ]);
  return rows.length > 0;
}

/**
 * Collects one Replicate shot once its prediction is done: the video downloaded at once (Replicate deletes it within
 * the hour), checked by Hive, and only then stored; then, unless the talk model said it, its line said by the
 * character's stock voice (Wan 2.2 is silent), stored beside it. A talking shot the talk model couldn't make is queued
 * on the silent model instead. "checked": it went to Hive; "busy": Hive couldn't check it (it's asked again later);
 * "waiting": still being made, or failed without reaching Hive; "in": kept already, by a pass that didn't get to write
 * the shot back, so nothing was fetched or checked again.
 */
async function collectReplicateShot(
  db: Db,
  ownerId: string,
  pair: { character_a: string; character_b: string },
  s: ReelShot,
  keys: { replicate: string; hive: string | null; venice?: string | null },
  voiceModel: () => Promise<string>,
  now: number,
): Promise<"checked" | "busy" | "waiting" | "in"> {
  const mediaId = shotVideoId("replicate", s.queue_id!);
  const got = (await kept(db, mediaId)) ? "in" : await fetchReplicateShot(db, ownerId, pair, s, keys, now, mediaId);
  if (got !== "in" && got !== "checked") return got;
  if (s.status === "discarded" || s.status === "failed") return got;
  await shotIn(db, ownerId, s, mediaId);
  // A clip with no line in it (an act from the menu) stays silent; a talking shot said its line itself.
  if (!s.text.trim() || s.speaks) return got;
  // Made silent after the speech model couldn't: the voice said for it plays beside it, not a second one.
  if (s.said_id) {
    s.audio_id = s.said_id;
    return got;
  }
  // Its line, in their voice, kept by the shot's id like the shot: said already by a pass that didn't write it back.
  const audioId = shotVideoId("voice", mediaId);
  if (await kept(db, audioId)) {
    s.audio_id = audioId;
    return got;
  }
  // The words were held to the two lines when the reel started (makeReel). A voice that doesn't come leaves the shot
  // silent, with its caption, rather than losing it.
  try {
    // The voice is a job of its own: on Venice's Kokoro when Replicate is limited (the video stays where it was made).
    // On someone's own key, on that key only.
    const say = async (p: MediaProvider) =>
      p === "replicate" ? runModel(keys.replicate, await voiceModel(), replicateVoiceInput(s), { maxBytes: MAX_VOICE_BYTES, timeoutMs: 60_000 }) : veniceSpeech(keys.venice!, s.text, s.voice ?? "af_alloy");
    const said = s.own
      ? { value: await say("replicate"), provider: "replicate" as const, fell_back: false }
      : await runMedia(db, "voice", say, { configured: "replicate", available: (p) => p === "replicate" || Boolean(keys.venice) });
    const voice = said.value;
    if (!voice.mime.startsWith("audio/")) throw new Error("Replicate returned no audio");
    const file = await keepBytes("after-dark", audioId, voice.bytes, voice.mime);
    await db.query(
      `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, object_key, status, source_image, provider, fell_back) values ($1, $2, $3, $4, 'audio', $5, $6, $7, $8, 'ready', $9, $10, $11)
       on conflict (id) do nothing`,
      [audioId, ownerId, pair.character_a, pair.character_b, `Reel line: ${s.text}`.slice(0, 500), voice.mime, file.data, file.object_key, mediaId, said.provider, said.fell_back],
    );
    s.audio_id = audioId;
    if (said.fell_back) s.fell_back = true;
  } catch (err) {
    s.reason = `no voice: ${err instanceof Error ? err.message : "error"}`.slice(0, 200);
  }
  return got;
}

/**
 * The fetching half of collectReplicateShot: the finished prediction downloaded, checked by Hive and kept under
 * `mediaId`, or why not ("checked" with the shot discarded or failed, "busy", "waiting").
 */
async function fetchReplicateShot(
  db: Db,
  ownerId: string,
  pair: { character_a: string; character_b: string },
  s: ReelShot,
  keys: { replicate: string },
  now: number,
  mediaId: string,
): Promise<"checked" | "busy" | "waiting"> {
  let p: Prediction;
  try {
    p = await getPrediction(keys.replicate, s.queue_id!);
  } catch (err) {
    // Busy, or a moment's trouble at Replicate: asked again next poll. Anything else (a refused key, no such
    // prediction) won't get better.
    const status = err instanceof ReplicateError ? err.status : undefined;
    if (status === undefined || status === 429 || status >= 500) return "waiting";
    failShot(s, err instanceof Error ? err.message : "error");
    return "waiting";
  }
  if (!isDone(p)) return "waiting";
  const missing = noOutput(p);
  if (missing && s.silent_retry && p.status !== "succeeded") {
    // The talk model couldn't make it (refused the picture, failed, ran out of time): the silent model makes it instead,
    // its line said beside it. Asked again next poll if that can't be queued just now.
    try {
      // Its keyframe link signed now, for the same host: a link is good for at most MEDIA_LINK_MS from when it's checked,
      // so one signed ahead 404'd and one signed at queueing may have run out (2026-11-04, Carson × Dorian's clip).
      const image = s.silent_retry.input.image;
      const input = typeof image === "string" && s.media_id ? { ...s.silent_retry.input, image: signedMediaUrl(s.media_id, new URL(image).origin) } : s.silent_retry.input;
      // Sent where an admin's "What made it" shows it, after the talk model's request, so the clip's log isn't only that one.
      const { value: retry, requests } = await withRequestLog(() => createPrediction(keys.replicate, s.silent_retry!.model, input, { cancelAfter: "30m" }));
      Object.assign(s, {
        queue_id: retry.id,
        model: s.silent_retry.model,
        reason: `${missing} (made without its own voice instead)`.slice(0, 200),
        voiceless: missing.slice(0, 200),
        request: [...(s.request ?? []), ...requests],
      });
      delete s.speaks;
      delete s.silent_retry;
    } catch (err) {
      const status = err instanceof ReplicateError ? err.status : undefined;
      if (status === undefined || status === 429 || status >= 500) return "waiting";
      failShot(s, err instanceof Error ? err.message : "error");
    }
    return "waiting";
  }
  if (missing) {
    failShot(s, missing);
    return "waiting";
  }
  let file: ReplicateFile;
  try {
    file = await downloadOutput(outputUrls(p.output)[0], keys.replicate, MAX_SHOT_BYTES);
  } catch (err) {
    // A moment's trouble (the network, Replicate's side): next poll. Gone after its hour, or unusable: failed.
    if (!(err instanceof ReplicateError) || (err.status !== undefined && err.status >= 500)) return "waiting";
    failShot(s, err.status === 403 || err.status === 404 || err.status === 410 ? "Replicate no longer has the video (it deletes what a model made an hour after)" : err.message);
    return "waiting";
  }
  const verdict = await checkMedia(db, { base64: file.bytes.toString("base64"), mime: "video/mp4" }, "video");
  if (!verdict.ok && couldntRun(verdict)) {
    s.retry_at = askAgainAt(verdict, now);
    s.reason = waitReason(verdict);
    return "busy";
  }
  if (!verdict.ok) {
    s.status = "discarded";
    s.reason = verdict.reason.slice(0, 200);
    await db.query(`insert into adult_rejections (id, owner_id, kind, reason) values ($1, $2, 'reel', $3)`, [crypto.randomUUID(), ownerId, verdict.reason.slice(0, 300)]).catch(() => {});
    return "checked";
  }
  await keepShotVideo(db, ownerId, pair, s, mediaId, file.bytes, "replicate");
  return "checked";
}

/**
 * Checks a reel's queued shots once: stores each finished one that passes Hive, discards the rest.
 *
 * One pass at a time (2026-11-22: the open page's poll and the host's collector asked at the same moment, both fetched,
 * checked and kept the same two finished shots, and whichever wrote the shot list last won). A pass takes the reel first
 * (claimReel) and one that can't changes nothing; it writes each shot back on its own, only if no one changed it
 * meanwhile (writeShot); a video is kept under its job's id (shotVideoId), so keeping it again is a no-op; and the
 * provider's copy is deleted only once ours is kept.
 */
export async function advanceReel(db: Db, ownerId: string, id: string): Promise<Reel | null> {
  const row = (await db.query<{ owner_id: string; status: string; shots: ReelShot[]; character_a: string; character_b: string; created_at: string | Date }>(`select owner_id, status, shots, character_a, character_b, created_at from adult_reels where id = $1`, [id])).rows[0];
  if (!row || row.owner_id !== ownerId) return null;
  if (row.status !== "making") return getReel(db, id);
  // Still being filmed (filmReel is sending its shots): nothing to collect yet, and writing these shots back now would
  // undo the queued ones it's about to write.
  const age0 = Date.now() - new Date(row.created_at).getTime();
  if (row.shots.some((s) => s.status === "frame_ready" && !s.archived_at) && age0 <= REEL_GIVE_UP_MS) return getReel(db, id);
  // Another pass has it (the host's collector, or this page's last poll): it's left to that one.
  const claim = await claimReel(db, id);
  if (!claim) return getReel(db, id);
  const { lease, shots } = claim;
  try {
    const keys = await adultKeys(db);
    // Each shot as the pass took it: written back on its own, and only if it's still that.
    const was = shots.map((s) => JSON.stringify(s));
    const save = async (k: number): Promise<boolean> => {
      const now = JSON.stringify(shots[k]);
      if (now === was[k]) return true;
      if (!(await writeShot(db, id, k, was[k], now))) return false;
      was[k] = now;
      return true;
    };
    // A couple of finished shots per poll: Hive rate-limits a burst (429), and the next poll takes the rest.
    let checked = 0;
    const now = Date.now();
    const age = now - new Date(row.created_at).getTime();
    for (const s of shots) {
      // Kept to be queued, but filming was cut off before it was (a deploy mid-filmReel): it's never coming either.
      if (s.status === "frame_ready" && !s.archived_at && age > REEL_GIVE_UP_MS) Object.assign(s, { status: "failed", reason: s.reason ?? "never started" });
      if (s.status !== "queued") continue;
      // Waited long enough: shots still unchecked are given up (their share of tokens comes back), so the reel settles.
      if (age > REEL_GIVE_UP_MS) Object.assign(s, { status: "failed", reason: s.reason ?? "gave up waiting" });
      // Its start was cut off before its video was queued (makeReel stopped partway): it's never coming.
      else if (!s.queue_id && age > NEVER_QUEUED_MS) Object.assign(s, { status: "failed", reason: s.reason ?? "never started" });
    }
    // A shot made on its owner's own key is collected with that key, and never with ours.
    const ownKey = shots.some((s) => s.own && s.status === "queued") ? await jobKey(db, ownerId, "after_dark_video").catch(() => undefined) : null;
    const ownOf = (provider: "venice" | "replicate") => (ownKey?.provider === provider ? ownKey.apiKey : null);
    // Replicate's voice model, read once a poll and only when a Replicate shot needs it.
    let voiceModel: string | null = null;
    const voiceModelOf = async () => (voiceModel ??= (await getAdultSettings(db)).replicate_voice_model);
    // Hive over its daily limit (lib/adult/hive-limit.ts): nothing is fetched or sent to Hive; the shots wait where they
    // were made, unchecked, until the pause is over, and say so.
    const paused = await hivePausedUntil(db);
    if (paused) {
      for (const s of shots) {
        if (s.status !== "queued" || !s.queue_id) continue;
        if (!s.retry_at || s.retry_at < paused) s.retry_at = paused;
        s.reason = hivePausedReason(paused).slice(0, 200);
      }
    }
    for (let k = 0; k < shots.length; k++) {
      const s = shots[k];
      if (paused) break;
      if (s.status !== "queued" || !s.queue_id || !s.model || checked >= SHOTS_PER_POLL) continue;
      if (s.retry_at && now < new Date(s.retry_at).getTime()) continue;
      // Couldn't be read just now: asked again next poll. Gone (disconnected, or switched to the other provider): failed.
      if (s.own && ownKey === undefined) continue;
      if (s.own && !ownOf(s.provider ?? "venice")) {
        failShot(s, "Your key for After Dark videos isn't connected any more (Connections)");
        continue;
      }
      // Still this pass's (renewed as it goes): one that lost it stops, and the pass that has it carries on.
      if (!(await renewReel(db, id, lease))) break;
      if (s.provider === "replicate") {
        const token = s.own ? ownOf("replicate") : keys.replicate;
        if (!token) continue;
        const got = await collectReplicateShot(db, ownerId, row, s, { replicate: token, hive: keys.hive, venice: s.own ? null : keys.venice }, voiceModelOf, now);
        if (got === "checked") checked++;
        // Paid on their own key once it's in, by the pass that wrote it in.
        if ((await save(k)) && s.own && (s as ReelShot).status === "ready") await recordJobSpend(db, ownerId, "after_dark_video", "replicate", ownShotUsd(s));
        // Hive couldn't check it: nothing more goes to Hive this poll.
        if (got === "busy") break;
        continue;
      }
      const veniceKey = s.own ? ownOf("venice") : keys.venice;
      if (!veniceKey) continue;
      const [model, queueId] = [s.model, s.queue_id];
      const mediaId = shotVideoId("venice", queueId);
      // Kept already, by a pass that didn't get to write the shot back: it's in, with nothing to fetch or check again.
      if (!(await kept(db, mediaId))) {
        // Venice keeps the file until ours is kept (a check that can't run yet is tried again next poll).
        const got = await retrieveVideo(veniceKey, model, queueId);
        // A slow answer can outlast the hold: once another pass has the reel, the video is that pass's to check and keep.
        if (!(await renewReel(db, id, lease))) break;
        if (got.state === "making") continue;
        if (got.state === "failed") {
          failShot(s, got.reason);
          await save(k);
          continue;
        }
        checked++;
        const verdict = await checkMedia(db, { base64: got.bytes.toString("base64"), mime: "video/mp4" }, "video");
        // The check couldn't run (Hive busy, down, or out for the day): not a refusal yet. Try again after a wait (or
        // once the pause is over), and send nothing more to Hive this poll.
        if (!verdict.ok && couldntRun(verdict)) {
          s.retry_at = askAgainAt(verdict, now);
          s.reason = waitReason(verdict);
          await save(k);
          break;
        }
        if (!verdict.ok) {
          s.status = "discarded";
          s.reason = verdict.reason.slice(0, 200);
          await db.query(`insert into adult_rejections (id, owner_id, kind, reason) values ($1, $2, 'reel', $3)`, [crypto.randomUUID(), ownerId, verdict.reason.slice(0, 300)]).catch(() => {});
          await save(k);
          continue;
        }
        await keepShotVideo(db, ownerId, row, s, mediaId, got.bytes, "venice");
      }
      await shotIn(db, ownerId, s, mediaId);
      if ((await save(k)) && s.own) await recordJobSpend(db, ownerId, "after_dark_video", "venice", ownShotUsd(s));
      // Ours is kept: Venice's copy can go.
      await releaseVideo(veniceKey, model, queueId);
    }
    for (let k = 0; k < shots.length; k++) await save(k);
    // The shots that landed, tagged now the reel says what each shows (lib/adult/media-tags.ts tagNow).
    await tagNow(db, shots.filter((s) => s.status === "ready").map((s) => s.media_id));
    return await settleIfDone(db, id);
  } finally {
    await releaseReel(db, id, lease);
  }
}

/**
 * A shot of a reel being made that isn't in yet: queued, or kept and about to be (filmReel marks the reel making, then
 * queues its shots). Without the second, a poll landing while the shots were being sent settled the reel as failed with
 * nothing in, and the shots queued after it were never collected (2026-11-04, a new night's video).
 */
const stillOut = (s: ReelShot) => s.status === "queued" || (s.status === "frame_ready" && !s.archived_at);

/** Once no shot is still being made: ready if any came through, and the share of tokens for the ones that didn't, back. */
export async function settleIfDone(db: Db, id: string): Promise<Reel> {
  const r = (await db.query<{ owner_id: string; status: string; tokens: number; shots: ReelShot[]; kind: string | null; clip: ClipMeta | null }>(`select owner_id, status, tokens, shots, kind, clip from adult_reels where id = $1`, [id])).rows[0];
  if (r.status === "making" && !r.shots.some(stillOut)) {
    const good = r.shots.filter((s) => s.status === "ready").length;
    const status = good ? "ready" : "failed";
    // A night's video where nothing came through goes back to its storyboard, its kept pictures with it (David,
    // 2026-11-09: "it should stick as a draft"), so it's filmed again from them rather than lost behind a failure.
    const back = !good && r.kind !== "clip" && hasKeptPictures(r.shots);
    // A shot filmed again (refilmShot) settles on its own: its price back if it failed. The reel's own share was settled
    // when it was first made, so it isn't refunded twice.
    const refilmed = r.shots.filter((s) => s.refilm_tokens !== undefined);
    const refund = refilmed.length
      ? refilmed.reduce((t, s) => t + (s.status === "ready" ? 0 : (s.refilm_tokens ?? 0)), 0)
      : r.tokens - Math.ceil((r.tokens * good) / r.shots.length);
    for (const s of refilmed) {
      // The video's free 🩹 fix that didn't come through: free again.
      if (s.refilm_free && s.status !== "ready") delete s.fix_free;
      delete s.refilm_free;
      delete s.refilm_tokens;
    }
    // What failed, as it was (a shot back in its storyboard keeps its reason as last_try): logged once it's settled.
    const failed = r.shots.map((s) => ({ ...s }));
    const filmedNow = refilmed.length ? refilmed.map((s) => r.shots.indexOf(s)) : undefined;
    if (back) reopenShots(r.shots);
    const writeShots = refilmed.length > 0 || back;
    const done = await db.query(
      `update adult_reels set status = $2, updated_at = now()${back ? ", tokens = 0, returned_at = now()" : ""}${writeShots ? ", shots = $3::jsonb" : ""} where id = $1 and status = 'making' returning 1`,
      writeShots ? [id, back ? "draft" : status, JSON.stringify(r.shots)] : [id, status],
    );
    // Only by the pass that settled it, so each failure is logged once (a shot filmed again: only that one).
    if (done.rows.length) logShotFailures({ id, kind: r.kind }, failed, filmedNow);
    if (done.rows.length && refund > 0) await refundAdTokens(db, r.owner_id, refund);
    // An included clip (#1005) that didn't come through: its place in the month's allowance back (a refilm's isn't one).
    if (done.rows.length && status === "failed" && !refilmed.length && r.kind === "clip" && r.clip?.included) await giveBackIncludedClip(db, r.owner_id, r.clip.included);
  }
  return (await getReel(db, id))!;
}

/**
 * A shot that comes back to its storyboard: kept, not in, and not refused. A `discarded` one's video was refused by
 * moderation, so its start picture is never shown or filmed again (tests/keyframe-checks.test.ts).
 */
const reopens = (s: ReelShot): boolean => !s.archived_at && s.status !== "ready" && s.status !== "planned" && s.status !== "discarded";
/** A video has pictures to film again: a shot that comes back with a start picture that passed its check. */
const hasKeptPictures = (shots: readonly ReelShot[]): boolean => shots.some((s) => reopens(s) && Boolean(s.frame_id));

/**
 * Puts a filmed video's shots back as a storyboard's (David, 2026-11-09): each one that didn't come through returns to
 * its start picture, ready to film and still approved (`frame_ready`), or, with no picture kept, to `planned`; why it
 * failed is kept as `last_try`. Shots that came through, ones in the Archive and ones moderation refused (`discarded`:
 * held back for good, its picture never shown) stay as they are.
 */
export function reopenShots(shots: ReelShot[]): void {
  for (const s of shots) {
    if (!reopens(s)) continue;
    if (s.reason) s.last_try = s.reason.slice(0, 200);
    for (const f of ["queue_id", "reason", "retry_at", "audio_id", "request", "own", "voiceless", "silent_retry", "refilm_tokens", "speaks"] as const) delete s[f];
    if (s.frame_id) Object.assign(s, { status: "frame_ready" as const, media_id: s.frame_id });
    else {
      s.status = "planned";
      s.approved = false;
      delete s.media_id;
    }
  }
}

/**
 * A night's video that failed before videos came back to their storyboard (settleIfDone does it now): back to a draft,
 * by its owner's ask, so its kept pictures can be filmed again. Its tokens came back when it failed.
 */
export async function reopenReel(db: Db, ownerId: string, id: string): Promise<ArchiveResult> {
  const r = (await db.query<{ owner_id: string; status: string; shots: ReelShot[]; kind: string | null }>(`select owner_id, status, shots, kind from adult_reels where id = $1`, [id])).rows[0];
  if (!r || r.owner_id !== ownerId) return { ok: false, status: 404, error: "not_found", message: "That video isn't here." };
  if (r.status !== "failed" || r.kind === "clip") return { ok: false, status: 409, error: "not_failed", message: "Only a night's video that didn't come through goes back to its storyboard." };
  if (!hasKeptPictures(r.shots)) return { ok: false, status: 409, error: "no_pictures", message: "None of its pictures were kept, so there's nothing to film again: make a new video of the night." };
  reopenShots(r.shots);
  await db.query(`update adult_reels set status = 'draft', tokens = 0, returned_at = now(), shots = $2::jsonb, updated_at = now() where id = $1 and status = 'failed'`, [id, JSON.stringify(r.shots)]);
  return { ok: true, reel: (await getReel(db, id))! };
}

/**
 * The owner's own words for what happens in one shot's video (David, 2026-11-09), on a draft: they lead its video
 * prompt in place of the director's motion; empty words go back to the director's. Held to David's lines like a
 * keyframe's words. The picture and its approval stay: only the video is affected.
 */
export async function setShotVideoWords(db: Db, ownerId: string, reelId: string, shotIndex: number, words: string | undefined): Promise<ArchiveResult> {
  const row = await loadDraft(db, ownerId, reelId);
  if (!row) return { ok: false, status: 404, error: "not_found", message: "That storyboard isn't here." };
  if (row.status !== "draft") return { ok: false, status: 409, error: "not_draft", message: "This storyboard has already been filmed." };
  const k = findShot(row.shots, { shot: shotIndex });
  if (k < 0) return { ok: false, status: 404, error: "not_found", message: "There's no such shot." };
  const w = shotWords(words);
  if (!w.ok) return notAllowed;
  if (w.words) row.shots[k].video_words = w.words;
  else delete row.shots[k].video_words;
  await db.query(`update adult_reels set shots = $2::jsonb, updated_at = now() where id = $1 and status = 'draft'`, [reelId, JSON.stringify(row.shots)]);
  return { ok: true, reel: (await getReel(db, reelId))! };
}

type ReelRow = {
  id: string;
  status: Reel["status"];
  tokens: number;
  shots: ReelShot[];
  created_at: string | Date;
  kind: string | null;
  clip: ClipMeta | null;
  character_a: string;
  character_b: string;
  scope: string | null;
  chapters: ReelChapter[] | null;
  returned_at: string | Date | null;
};
const REEL_COLUMNS = "id, status, tokens, shots, created_at, kind, clip, character_a, character_b, scope, chapters, returned_at";
const reelOf = (r: ReelRow): Reel => ({
  id: r.id,
  status: r.status,
  tokens: r.tokens,
  // What a queued shot sent is for admins (its video row's request), never the reel's viewer.
  shots: r.shots.map(({ request: _sent, silent_retry: _retry, ...shot }) => shot),
  created_at: new Date(r.created_at).toISOString(),
  kind: r.kind === "clip" ? "clip" : "night",
  clip: r.clip ?? null,
  a: r.character_a,
  b: r.character_b,
  scope: r.scope === "night" || r.scope === "chapter" ? r.scope : null,
  chapters: r.chapters ?? null,
  returned_at: r.returned_at ? new Date(r.returned_at).toISOString() : null,
});

export async function getReel(db: Db, id: string): Promise<Reel | null> {
  const r = (await db.query<ReelRow>(`select ${REEL_COLUMNS} from adult_reels where id = $1`, [id])).rows[0];
  return r ? reelOf(r) : null;
}

/** The pair's reels and clips for this person, newest first: the last 20 reels and the last 40 clips. */
export async function listReels(db: Db, ownerId: string, x: string, y: string): Promise<Reel[]> {
  const pair = await eligiblePair(db, ownerId, x, y);
  if (!pair) return [];
  const { rows } = await db.query<ReelRow>(
    `(select ${REEL_COLUMNS} from adult_reels where owner_id = $1 and character_a = $2 and character_b = $3 and coalesce(kind, 'night') <> 'clip' and (status <> 'draft' or returned_at is not null) order by created_at desc limit 20)
     union all
     (select ${REEL_COLUMNS} from adult_reels where owner_id = $1 and character_a = $2 and character_b = $3 and kind = 'clip' and status <> 'draft' order by created_at desc limit 40)`,
    [ownerId, ...pair],
  );
  return withRatings(db, ownerId, rows.map(reelOf).sort((p, q) => q.created_at.localeCompare(p.created_at)));
}

/** A reel as the Gallery lists it: with the names of the two in it. */
export type GalleryReel = Reel & {
  a_name: string | null;
  b_name: string | null;
  /** What its shots show (act, place, pov), the most shown first, for the Gallery's filters and label; and its stars. */
  show_tags?: { kind: string; value: string }[];
  stars?: number | null;
};

/**
 * Every night's video of this person's, from every pair, newest first (the Gallery's Videos, among the clips:
 * lib/adult/gallery.ts SHOWN_NIGHT_REEL, reelItem): each as one reel that plays its shots in order, not as loose clips. Their own only (an admin's own
 * too: the house cast's nights are on their pages), with their 👍/👎 on each shot as the pair's page has them.
 */
export async function ownReels(db: Db, ownerId: string, limit = 120): Promise<GalleryReel[]> {
  const { rows } = await db.query<ReelRow & { a_name: string | null; b_name: string | null; show_tags: { kind: string; value: string }[] | null; stars: number | null }>(
    `select r.*, ca.name as a_name, cb.name as b_name,
            -- What the shots it plays show, each once, the most shown first (lib/adult/gallery.ts reelItem: its filters).
            (select json_agg(json_build_object('kind', t.kind, 'value', t.value) order by t.n desc, t.kind, t.value)
               from (select st.kind, st.value, count(*) as n
                       from jsonb_array_elements(r.shots) s
                       join adult_media_tags st on st.media_id = s->>'media_id' and not st.removed and st.kind in ('act', 'place', 'pov')
                      where s->>'status' = 'ready' and not s ? 'archived_at'
                      group by 1, 2) t) as show_tags,
            -- Its stars (the library's, for the reel).
            (select round(avg(sr.rating)::numeric, 1)::float from adult_media_ratings sr where sr.item_kind = 'reel' and sr.item_id = r.id) as stars
       from (
       select ${REEL_COLUMNS} from adult_reels where owner_id = $1 and ${SHOWN_NIGHT_REEL} order by created_at desc limit $2
     ) r left join characters ca on ca.id = r.character_a left join characters cb on cb.id = r.character_b
     order by r.created_at desc`,
    [ownerId, limit],
  );
  const extra = new Map(rows.map((r) => [r.id, { a_name: r.a_name, b_name: r.b_name, show_tags: r.show_tags ?? [], stars: r.stars ?? null }]));
  const reels = await withRatings(db, ownerId, rows.map(reelOf));
  return reels.map((r) => ({ ...r, ...(extra.get(r.id) ?? { a_name: null, b_name: null, show_tags: [], stars: null }) }));
}

/** Each shot that came through with the viewer's 👍/👎 on it (lib/adult/steering.ts), for the page's rating buttons. */
export async function withRatings(db: Db, viewerId: string, reels: Reel[]): Promise<Reel[]> {
  const ids = reels.flatMap((r) => r.shots.filter((s) => s.status === "ready" && s.media_id).map((s) => s.media_id!));
  const rated = await ratingsFor(db, viewerId, ids);
  return reels.map((r) => ({
    ...r,
    shots: r.shots.map((s) => {
      const got = s.media_id ? rated.get(s.media_id) : undefined;
      return s.status === "ready" ? { ...s, rating: got?.rating ?? null, tags: got?.tags ?? [] } : s;
    }),
  }));
}

export type ArchiveResult = { ok: true; reel: Reel } | { ok: false; status: number; error: string; message: string };

/**
 * Moves one shot that came through out of its video and into the Archive, or puts it back (David, 2026-10-24: "allow a
 * user to remove a clip from the larger video (in case it fails) which should put it in a section called archive, dont
 * delete tho"). Nothing is deleted: the shot stays in its reel, marked `archived_at`, and plays nowhere but the Archive
 * (lib/adult/clip-chains.ts playable) until it's put back. Theirs only, and not while the video is still being made
 * (its poll rewrites the shots).
 */
/**
 * A 👎 on a shot takes it out of its video of the night, and taking the 👎 back (or a 👍) puts it back (David,
 * 2026-10-24: "if the user downvotes a clip we should remove it from the highlight reel"). It's archived like
 * archiveShot does (kept, never deleted, out of every player), marked archived_by: "rating" so only these come back on
 * their own; a shot archived by hand stays archived. Reels still being made are left alone. Returns how many changed.
 */
export async function shotsFollowRating(db: Db, ownerId: string, mediaId: string, rating: 1 | -1 | 0): Promise<number> {
  const rows = (
    await db.query<{ id: string; shots: ReelShot[] }>(
      `select id, shots from adult_reels where owner_id = $1 and status <> 'making' and shots @> $2::jsonb`,
      [ownerId, JSON.stringify([{ media_id: mediaId }])],
    )
  ).rows;
  let changed = 0;
  for (const r of rows) {
    let touched = false;
    for (const shot of r.shots) {
      if (shot.media_id !== mediaId || shot.status !== "ready") continue;
      if (rating === -1 && !shot.archived_at) {
        shot.archived_at = new Date().toISOString();
        shot.archived_by = "rating";
        touched = true;
      } else if (rating !== -1 && shot.archived_by === "rating") {
        delete shot.archived_at;
        delete shot.archived_by;
        touched = true;
      }
    }
    if (!touched) continue;
    await db.query(`update adult_reels set shots = $2::jsonb, updated_at = now() where id = $1 and status <> 'making'`, [r.id, JSON.stringify(r.shots)]);
    changed++;
  }
  return changed;
}

export async function archiveShot(db: Db, ownerId: string, reelId: string, mediaId: string, archived: boolean): Promise<ArchiveResult> {
  const row = (await db.query<{ owner_id: string; status: string; shots: ReelShot[] }>(`select owner_id, status, shots from adult_reels where id = $1`, [reelId])).rows[0];
  if (!row || row.owner_id !== ownerId) return { ok: false, status: 404, error: "not_found", message: "There's no video of yours with that id." };
  if (row.status === "making") return { ok: false, status: 409, error: "still_making", message: "That video is still being made. Try again once it's done." };
  // A filmed shot (a `ready` video) or, in a draft storyboard, a drawn one (`frame_ready`, keyed by its keyframe): a
  // dropped frame_ready shot isn't filmed (filmReel skips an archived shot).
  const shot = row.shots.find((s) => (s.status === "ready" || s.status === "frame_ready") && s.media_id === mediaId);
  if (!shot) return { ok: false, status: 404, error: "not_found", message: "That video has no such shot." };
  if (archived) shot.archived_at ??= new Date().toISOString();
  else delete shot.archived_at;
  // Archived or put back by hand: no longer the rating's to undo.
  delete shot.archived_by;
  await db.query(`update adult_reels set shots = $2::jsonb, updated_at = now() where id = $1 and status <> 'making'`, [reelId, JSON.stringify(row.shots)]);
  const [reel] = await withRatings(db, ownerId, [(await getReel(db, reelId))!]);
  return { ok: true, reel };
}

/** Load a draft reel of this owner's for editing its shots; null for not-found, someone else's, or not a draft. */
async function editableDraft(db: Db, ownerId: string, reelId: string): Promise<ReelShot[] | ArchiveResult> {
  const row = (await db.query<{ owner_id: string; status: string; shots: ReelShot[] }>(`select owner_id, status, shots from adult_reels where id = $1`, [reelId])).rows[0];
  if (!row || row.owner_id !== ownerId) return { ok: false, status: 404, error: "not_found", message: "That storyboard isn't here." };
  if (row.status !== "draft") return { ok: false, status: 409, error: "not_draft", message: "This storyboard has already been filmed." };
  return row.shots;
}

/**
 * The owner approves (or un-approves) a drawn shot's picture in a draft storyboard (David, 2026-10-24: the movie is only
 * made once every kept shot is approved). `mediaId` null approves every drawn, kept shot at once ("Approve all").
 */
export async function approveShot(db: Db, ownerId: string, reelId: string, mediaId: string | null, approved: boolean): Promise<ArchiveResult> {
  const shots = await editableDraft(db, ownerId, reelId);
  if (!Array.isArray(shots)) return shots;
  const picks = shots.filter((s) => s.status === "frame_ready" && !s.archived_at && (mediaId === null || s.media_id === mediaId));
  if (!picks.length) return { ok: false, status: 404, error: "not_found", message: "There's no drawn shot to approve." };
  for (const s of picks) s.approved = approved;
  await db.query(`update adult_reels set shots = $2::jsonb, updated_at = now() where id = $1 and status = 'draft'`, [reelId, JSON.stringify(shots)]);
  const [reel] = await withRatings(db, ownerId, [(await getReel(db, reelId))!]);
  return { ok: true, reel };
}

/** The owner's own words for one shot, cleaned; refused (null) when they cross a line After Dark never crosses. */
function shotWords(custom: string | undefined): { ok: true; words: string | undefined } | { ok: false } {
  const clean = (custom ?? "").trim().replace(/\s+/g, " ").slice(0, 400) || undefined;
  return clean && (!checkAdultText({ words: clean }).ok || crossesTaboo(clean)) ? { ok: false } : { ok: true, words: clean };
}
const notAllowed = { ok: false as const, status: 422, error: "not_allowed", message: "That crosses one of the lines After Dark never crosses." };

/** A draft's shot by its place in the storyboard (`shot`), or by its picture (`mediaId`). */
function findShot(shots: ReelShot[], target: { shot?: number; mediaId?: string | null }): number {
  if (typeof target.shot === "number") return target.shot >= 0 && target.shot < shots.length ? target.shot : -1;
  return target.mediaId ? shots.findIndex((s) => s.media_id === target.mediaId || s.frame_id === target.mediaId) : -1;
}

/**
 * Draw (or redraw) one shot of a draft storyboard, to the owner's own words when they gave some (David, 2026-10-24):
 * the shot's `custom` leads a fresh keyframe, drawn and checked now — only this shot, never the others still planned.
 * Its old picture is let go and its approval cleared, so it needs a look again.
 */
export async function redrawShot(
  db: Db,
  ownerId: string,
  reelId: string,
  target: { shot?: number; mediaId?: string | null },
  custom: string | undefined,
  baseUrl: string,
  reference?: string,
): Promise<MakeReelResult> {
  const row = await loadDraft(db, ownerId, reelId);
  if (!row) return { ok: false, status: 404, error: "not_found", message: "That storyboard isn't here." };
  if (row.status !== "draft") return { ok: false, status: 409, error: "not_draft", message: "This storyboard has already been filmed." };
  const shots = row.shots;
  const k = findShot(shots, target);
  if (k < 0) return { ok: false, status: 404, error: "not_found", message: "There's no such shot to draw." };
  const words = shotWords(custom);
  if (!words.ok) return notAllowed;
  if (reference && !(await pairPicture(db, ownerId, row.a, row.b, reference))) return { ok: false, status: 404, error: "not_found", message: "That picture isn't one of this pair's." };
  const shot = shots[k];
  // Back to planned so drawReelFrames draws just this one; its old keyframe (or picked picture) and approval go.
  Object.assign(shot, { status: "planned" as const, custom: words.words, approved: false, ref_id: reference });
  if (!reference) delete shot.ref_id;
  for (const f of ["media_id", "frame_id", "archived_at", "archived_by", "reason", "from_beat", "from_picture", "from_video"] as const) delete shot[f];
  await db.query(`update adult_reels set shots = $2::jsonb, updated_at = now() where id = $1 and status = 'draft'`, [reelId, JSON.stringify(shots)]);
  return drawReelFrames(db, ownerId, reelId, baseUrl, k);
}

/** A picture suggested for a shot (shotSuggestions): how well it fits, and who's in it. */
export type ShotSuggestion = { id: string; score: number; pair: boolean; pov: boolean; pinned: boolean };

/**
 * For each shot of a draft storyboard, the pair's own pictures that fit it best (David, 2026-10-25: "a baseline for a
 * different scene"), ranked by their tags (lib/adult/media-tags.ts): the act the shot's line and still show (or what
 * the stage says), its place, how far the night had gone — the two of them, then first-person ones of one of them,
 * pinned for dates on top. Up to `per` each; a shot nothing fits gets none (the picker still lists all their pictures).
 */
export async function shotSuggestions(db: Db, ownerId: string, reelId: string, per = 8): Promise<Record<number, ShotSuggestion[]> | null> {
  const row = await loadDraft(db, ownerId, reelId);
  if (!row) return null;
  await ensureTagged(db, ownerId, [row.a, row.b]);
  const list = await candidates(db, ownerId, row.a, row.b, { stills: true });
  const out: Record<number, ShotSuggestion[]> = {};
  row.shots.forEach((s, k) => {
    const stage = s.stage ?? 0;
    const act = positionIn(`${s.text} ${s.frame ?? ""} ${s.custom ?? ""}`) ?? (stage >= 4 ? "face_to_face" : stage >= 3 ? "undress" : null);
    out[k] = rank(list, { act, places: placeKeys(s.place), stage, placed: Boolean(s.place?.trim()) })
      .slice(0, per)
      .map((c) => ({ id: c.id, score: c.score, pair: Boolean(c.character_b), pov: c.tags.some((t) => t.kind === "pov"), pinned: c.tags.some((t) => t.kind === "date") }));
  });
  return out;
}

/** One of the owner's ready pictures of this pair (the two of them, or one of them alone): a shot's start or reference. */
async function pairPicture(db: Db, ownerId: string, a: string, b: string, imageId: string): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 from adult_images
      where id = $1 and owner_id = $2 and status = 'ready' and mime like 'image/%' and kind in ('scene', 'baseline', 'frame')
        and character_id in ($3, $4) and (character_b is null or character_b in ($3, $4))`,
    [imageId, ownerId, a, b],
  );
  return rows.length > 0;
}

/**
 * Start one shot from a picture the owner already has of the two of them (David, 2026-10-24: "upload a base image from
 * the existing images in the After Dark room"): one of theirs, of this pair, ready, a picture (not a clip). It was
 * checked when it was made, so nothing is drawn or spent; the shot needs approving like any other.
 */
export async function useShotPicture(db: Db, ownerId: string, reelId: string, shotIndex: number, imageId: string): Promise<MakeReelResult> {
  const row = await loadDraft(db, ownerId, reelId);
  if (!row) return { ok: false, status: 404, error: "not_found", message: "That storyboard isn't here." };
  if (row.status !== "draft") return { ok: false, status: 409, error: "not_draft", message: "This storyboard has already been filmed." };
  const k = findShot(row.shots, { shot: shotIndex });
  if (k < 0) return { ok: false, status: 404, error: "not_found", message: "There's no such shot." };
  if (!(await pairPicture(db, ownerId, row.a, row.b, imageId))) return { ok: false, status: 404, error: "not_found", message: "That picture isn't one of this pair's." };
  const shot = row.shots[k];
  Object.assign(shot, { status: "frame_ready" as const, media_id: imageId, frame_id: imageId, from_picture: true, approved: false });
  for (const f of ["archived_at", "archived_by", "reason", "from_beat", "ref_id", "from_video", "eyes"] as const) delete shot[f];
  // A first-person picture is filmed first person (2026-10-26): told "two people only", a video of one invents the other.
  const eyes = await pictureEyes(db, imageId, [row.a, row.b]);
  if (eyes) shot.eyes = eyes;
  await db.query(`update adult_reels set shots = $2::jsonb, updated_at = now() where id = $1 and status = 'draft'`, [reelId, JSON.stringify(row.shots)]);
  return { ok: true, reel: (await getReel(db, reelId))! };
}

/**
 * Whose eyes a picture of the pair is seen through, in the pair's order, from its tags (lib/adult/media-tags.ts): a
 * first-person picture of the two ("a" or "b"), or one of them alone with the viewer ("yes": through the other one's
 * eyes); null, both in frame.
 */
export async function pictureEyes(db: Db, imageId: string, pair: readonly [string, string]): Promise<"a" | "b" | null> {
  const r = (
    await db.query<{ character_id: string | null; character_b: string | null; pov: string | null }>(
      `select i.character_id, i.character_b, (select t.value from adult_media_tags t where t.media_id = i.id and t.kind = 'pov' and not t.removed limit 1) as pov
         from adult_images i where i.id = $1`,
      [imageId],
    )
  ).rows[0];
  if (!r?.pov) return null;
  if (r.pov === "a" || r.pov === "b") {
    // The tag is in the picture's own order (character_id first): put it in the pair's.
    const viewer = r.pov === "a" ? r.character_id : r.character_b;
    return viewer === pair[0] ? "a" : viewer === pair[1] ? "b" : null;
  }
  // One of them alone, first person: seen through the other one's eyes.
  if (r.pov === "yes" && r.character_id && !r.character_b) return r.character_id === pair[0] ? "b" : r.character_id === pair[1] ? "a" : null;
  return null;
}

/** One of the owner's ready videos of this pair (a clip or a studio animation), to drop into a shot as it is. */
async function pairVideo(db: Db, ownerId: string, a: string, b: string, videoId: string): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 from adult_images
      where id = $1 and owner_id = $2 and status = 'ready' and kind = 'video'
        and character_id in ($3, $4) and (character_b is null or character_b in ($3, $4))`,
    [videoId, ownerId, a, b],
  );
  return rows.length > 0;
}

/**
 * Use one shot as a video the owner has already made, instead of drawing and filming it (David, 2026-10-25: "allow to
 * choose a video from the studio or after dark that's already been done … right now you can only select an image").
 * One of theirs, of this pair, ready. It's a finished, already-checked video, so the shot is done at once (`ready`) —
 * nothing is drawn, filmed or spent, and it's kept as-is when the movie is made.
 */
export async function useShotVideo(db: Db, ownerId: string, reelId: string, shotIndex: number, videoId: string): Promise<MakeReelResult> {
  const row = await loadDraft(db, ownerId, reelId);
  if (!row) return { ok: false, status: 404, error: "not_found", message: "That storyboard isn't here." };
  if (row.status !== "draft") return { ok: false, status: 409, error: "not_draft", message: "This storyboard has already been filmed." };
  const k = findShot(row.shots, { shot: shotIndex });
  if (k < 0) return { ok: false, status: 404, error: "not_found", message: "There's no such shot." };
  if (!(await pairVideo(db, ownerId, row.a, row.b, videoId))) return { ok: false, status: 404, error: "not_found", message: "That video isn't one of this pair's." };
  const shot = row.shots[k];
  // A finished video: the shot is ready as it is (it plays in the movie), and it never needs filming or approval.
  Object.assign(shot, { status: "ready" as const, media_id: videoId, frame_id: videoId, from_video: true, approved: true });
  for (const f of ["archived_at", "archived_by", "reason", "from_beat", "from_picture", "ref_id"] as const) delete shot[f];
  await db.query(`update adult_reels set shots = $2::jsonb, updated_at = now() where id = $1 and status = 'draft'`, [reelId, JSON.stringify(row.shots)]);
  return { ok: true, reel: (await getReel(db, reelId))! };
}

/**
 * Which of these videos are a date's that 🩹 Fix can film again (lib/adult/video-fix.ts dateShotOf), for the Studio's tiles: one query for a
 * whole gallery.
 */
export async function fixableDateVideos(db: Db, viewer: string, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return [];
  const { rows } = await db.query<{ id: string }>(
    `select distinct x.id from adult_reels r, jsonb_array_elements(r.shots) s, lateral (select coalesce(nullif(s->>'replaces', ''), s->>'media_id') as id) x
      where r.owner_id = $1 and (s->>'media_id' = any($2) or s->>'replaces' = any($2)) and x.id = any($2)
        and s ? 'frame_id' and coalesce((s->>'from_video')::boolean, false) = false`,
    [viewer, ids],
  );
  return rows.map((r) => r.id);
}

/**
 * Film one shot of a finished reel again from its own start picture (David, 2026-10-24: "a way to regenerate the
 * video"): its share of the reel's price (admins free), given back if the new video fails. The old video is let go.
 * Only once the reel is done (ready or failed), one reel at a time as ever.
 */
export async function refilmShot(db: Db, ownerId: string, reelId: string, mediaId: string, baseUrl: string, videoWords?: string, problemsAsked?: readonly string[]): Promise<MakeReelResult> {
  const r = (await db.query<{ owner_id: string; status: string; character_a: string; character_b: string; shots: ReelShot[]; kind: string | null }>(`select owner_id, status, character_a, character_b, shots, kind from adult_reels where id = $1`, [reelId])).rows[0];
  if (!r || r.owner_id !== ownerId) return { ok: false, status: 404, error: "not_found", message: "That video isn't here." };
  if (r.status !== "ready" && r.status !== "failed") return { ok: false, status: 409, error: "not_done", message: "Wait for this video to finish first." };
  // An archived shot too (David, 2026-11-30: "Is there a reason I can't fix all assets?"): a 👎 archives a shot by
  // itself (shotsFollowRating), so the videos most in need of a fix were the ones it refused. Filmed again, it's back.
  // Never a shot that IS a video they picked (useShotVideo): it has no start picture to film from.
  const shot = r.shots.find((s) => s.media_id === mediaId && s.frame_id && !s.from_video && (s.status === "ready" || s.status === "failed" || s.status === "discarded"));
  if (!shot) return { ok: false, status: 404, error: "not_found", message: "There's no such shot to film again." };
  // New words for what happens (David, 2026-11-09), held to the lines before anything is spent; none keeps the old.
  const words = videoWords === undefined ? null : shotWords(videoWords);
  if (words && !words.ok) return notAllowed;
  const settings = await getAdultSettings(db);
  const keys = await adultKeys(db);
  // On their own key (Connections) or ours, and Hive's for the checks.
  const where = await reelMedia(db, ownerId, settings, keys, r.kind === "clip" ? "clip" : "night");
  if (!where.ok) return where;
  const busy = await busyReel(db, ownerId);
  if (busy) return { ok: false, status: 409, error: "busy", message: busyMessage(busy), busy };
  const pays = !where.media.own && !(await isAdmin(db, ownerId));
  // 🩹 Fix (lib/adult/video-fix-shared.ts): what was wrong with it. The first shot of a video filmed again marked broken
  // is free, once a video, while the Studio's free redo is on (David, 2026-11-24: "go for it").
  const problems = cleanProblems(problemsAsked);
  const freeFix = pays && problems.length > 0 && settings.studio.free_redo && !r.shots.some((s) => s.fix_free);
  // A clip filmed again costs what a clip past the allowance does (#1005: extras at about cost); a night's shot, its share.
  const price = !pays || freeFix ? 0 : refilmTokens(r.kind, r.shots.length, settings);
  if (price && !(await spendAdTokens(db, ownerId, price))) {
    return { ok: false, status: 402, error: "needs_tokens", message: `Filming a shot again costs ${price} token${price === 1 ? "" : "s"}. ${moreTokensLine()}` };
  }
  try {
    const [ca, cb] = await Promise.all([loadCharacter(db, r.character_a), loadCharacter(db, r.character_b)]);
    if (!ca || !cb) throw new Error("one of them is missing");
    const { places, stages } = shotGrids(r.shots);
    const bases = (await baselines(db, r.character_a, r.character_b, ownerId)) ?? (["", ""] as [string, string]);
    const ctx = await withSteering(db, ownerId, { pair: [r.character_a, r.character_b], cast: reelCast(ca, cb, ownerId), places, stages, bases, hive: keys.hive!, baseUrl, ...where.media });
    // The video it replaces, which leaves the galleries once the new one is in (shotIn); a shot that failed or was
    // discarded since keeps the video it had before that.
    if (shot.status === "ready" && shot.media_id !== shot.frame_id) shot.replaces = shot.media_id;
    // Its start picture as it's kept now: a picture mended with 🩹 Fix and kept is the one it starts from.
    const start = (await db.query<{ id: string }>(`select coalesce(superseded_by, id) as id from adult_images where id = $1 and owner_id = $2`, [shot.frame_id, ownerId])).rows[0]?.id;
    if (start) shot.frame_id = start;
    // Back to its start picture, queued again; the reel is being made until it's in.
    Object.assign(shot, { status: "frame_ready" as const, media_id: shot.frame_id, refilm_tokens: price });
    delete shot.archived_at;
    delete shot.archived_by;
    if (words?.ok) {
      if (words.words) shot.video_words = words.words;
      else delete shot.video_words;
    }
    // What was wrong with the video it replaces, put right in the new one's prompt (a plain film again says nothing).
    if (problems.length) shot.fix = problems;
    else delete shot.fix;
    delete shot.refilm_free;
    if (freeFix) Object.assign(shot, { fix_free: true, refilm_free: true });
    for (const f of ["queue_id", "reason", "retry_at", "audio_id", "request", "own", "voiceless"] as const) delete shot[f];
    await db.query(`update adult_reels set status = 'making', updated_at = now() where id = $1 and status in ('ready', 'failed')`, [reelId]);
    await queueVideos(db, [shot], ctx, ownerId);
    if (shot.status !== "queued") throw new Error(shot.reason ?? "it couldn't be queued");
    await db.query(`update adult_reels set shots = $2::jsonb where id = $1`, [reelId, JSON.stringify(r.shots)]);
    return { ok: true, reel: await settleIfDone(db, reelId) };
  } catch (err) {
    if (price) await refundAdTokens(db, ownerId, price);
    // Back as it was: the old video stays the shot's.
    await db.query(`update adult_reels set status = $2 where id = $1 and status = 'making'`, [reelId, r.status]).catch(() => {});
    return { ok: false, status: 502, error: "not_started", message: `It couldn't be filmed again (${err instanceof Error ? err.message : "error"}).${price ? " Your tokens are back." : ""}` };
  }
}
