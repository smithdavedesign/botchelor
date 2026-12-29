import { geminiVoiceMode, voiceEngines } from "@/lib/voice";
import { VOICE_PICKS } from "@/lib/voice-picks";

/**
 * The voices an owner can pick for their character (lib/voice-picks.ts), for the builder's picker, and whether picking
 * is open (VOICE_PICKER): only the engines on now (lib/voice.ts voiceEngines). `own_key`: Gemini's voices speak only on
 * the owner's own Google key (VOICE_GEMINI=own), so the picker says so. Public and the same for everyone.
 */
export async function GET() {
  const engines = voiceEngines();
  return Response.json(
    {
      on: engines.length > 0,
      picks: VOICE_PICKS.filter((p) => engines.includes(p.engine)).map(({ id, label, whole, sounds, engine }) => ({ id, label, whole, sounds, engine })),
      ...(engines.includes("gemini") && geminiVoiceMode() === "own" ? { own_key: ["gemini"] } : {}),
    },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
