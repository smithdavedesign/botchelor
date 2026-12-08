// "Text them yourself" (2026-12-08, Dave: use the show as bait for the Companion). Every daily short ends on a person
// you can text right now and an address short enough to type off a phone screen: botchelor.com/text/teo
// (app/text/[who]/route.ts, lib/clip-text.ts) lands on that character's page, where Text is the first thing offered,
// with the visit tagged utm_source=clip. On a month with a lead (December 2026: Teo), the lead is who you text, and the
// lead's dates come first in the pick (daily-clip.mjs pickClip `lead`). Never a character who can't be texted: the
// lead only when /api/story says a stranger may text them, else a house character in the date (the house cast is
// always open to texts), else nobody, and the clip ends as before.

/** A house character's id is `house-<first name>`: its short address drops the prefix (lib/clip-text.ts textSlug). */
export function textSlug(id) {
  const s = String(id ?? "");
  return s.startsWith("house-") ? s.slice("house-".length) : s;
}

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * The season's lead from GET /api/story ({lead: {id, name, textable, path}}), or null: no lead this month, an older
 * deploy, or no answer. Best effort.
 */
export async function fetchLead(base, headers = { "user-agent": "botchelor-clip/1.0" }) {
  try {
    const res = await fetch(`${base}/api/story`, { headers, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const lead = (await res.json())?.lead;
    return lead?.id && lead?.name ? { id: String(lead.id), name: String(lead.name), textable: lead.textable === true } : null;
  } catch (err) {
    console.error(`text link: couldn't read the season's lead (${String(err?.message ?? err).slice(0, 120)})`);
    return null;
  }
}

/**
 * Who the clip of date `e` tells you to text (pure): the season's lead when they're in it and textable, else a house
 * character in it, else null. `lead`: fetchLead's answer.
 */
export function textTarget(e, lead = null) {
  const cast = (e?.characters ?? []).filter((c) => c?.id && c?.name && !c.private);
  const isLead = lead?.textable ? cast.find((c) => c.id === lead.id) : null;
  const pick = isLead ?? cast.find((c) => c.house === true && !(lead && c.id === lead.id && !lead.textable)) ?? null;
  return pick ? { id: pick.id, name: pick.name, first: firstName(pick.name), slug: textSlug(pick.id) } : null;
}

/** The short address for a target (pure), without the scheme: "botchelor.com/text/teo". `s`: the channel tag. */
export function textUrl(target, base = "https://botchelor.com", s = null) {
  const host = new URL(base).host;
  return `${host}/text/${encodeURIComponent(target.slug)}${s ? `?s=${encodeURIComponent(s)}` : ""}`;
}

/** The caption's line (pure): "Text Teo yourself, right now: botchelor.com/text/teo?s=tiktok". */
export function textLine(target, base = "https://botchelor.com", s = "tiktok") {
  return `Text ${target.first} yourself, right now: ${textUrl(target, base, s)}`;
}

/** The end card's line (pure), short enough for the card: "Text Teo: botchelor.com/text/teo". */
export function textCardUrl(target, base = "https://botchelor.com") {
  return `Text ${target.first}: ${textUrl(target, base)}`;
}
