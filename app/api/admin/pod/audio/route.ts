import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { audioKind } from "@/lib/ai-mark";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { ApiError, handle, json, readForm } from "@/lib/http";
import { POD_AUDIO_MAX_BYTES, POD_MAX_SECONDS, savePodAudio } from "@/lib/pod";
import { weekOfId } from "@/lib/week-recap";

export const dynamic = "force-dynamic";

const FORM_MAX_BYTES = POD_AUDIO_MAX_BYTES + 64 * 1024;

/**
 * Owner-only (lib/admin-auth.ts): a week's episode of the Botchelor Pod as one MP3, sent by scripts/pod/weekly-pod.mjs
 * once the script is voiced. A multipart form: `week` (its Monday, YYYY-MM-DD), `audio` (an MP3) and `seconds`. The
 * week must have its script already (the audio is that script, said), and with the audio the episode is public.
 * Sending a week's again replaces it.
 */
export const POST = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  let form: FormData;
  try {
    form = await readForm(req, FORM_MAX_BYTES);
  } catch (err) {
    if (err instanceof ApiError) throw err; // over FORM_MAX_BYTES: 413
    return json({ error: "invalid_form", message: "Send a multipart form." }, 400);
  }
  const week = weekOfId(String(form.get("week") ?? "").trim());
  if (!week) return json({ error: "invalid_week", message: "week: the week's Monday as YYYY-MM-DD (UTC)." }, 400);
  const file = form.get("audio");
  if (!(file instanceof Blob)) return json({ error: "missing_audio", message: "audio (an MP3) is needed." }, 400);
  if (file.size > POD_AUDIO_MAX_BYTES) return json({ error: "too_large", message: `The audio is at most ${POD_AUDIO_MAX_BYTES} bytes.` }, 413);
  const audio = Buffer.from(await file.arrayBuffer());
  if (audioKind(audio) !== "mp3") return json({ error: "invalid_audio", message: "audio must be an MP3." }, 400);
  const seconds = Number(form.get("seconds"));
  if (!(seconds >= 30 && seconds <= POD_MAX_SECONDS)) return json({ error: "invalid_seconds", message: `seconds: how long it runs, 30 to ${POD_MAX_SECONDS}.` }, 400);
  const saved = await savePodAudio(await getDb(), week.id, audio, seconds);
  if (!saved.ok) return json({ error: saved.error, message: saved.message }, saved.status);
  track("pod_published", { week: week.id, seconds: Math.round(seconds), bytes: audio.length });
  return json({ ok: true, week: week.id, page: saved.episode.path, audio: saved.episode.audio?.src ?? null, feed: "/pod/feed.xml" });
}, { maxBodyBytes: FORM_MAX_BYTES });
