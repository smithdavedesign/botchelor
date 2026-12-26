// "Meet them yourself" (2026-12-08, Dave: use the show as bait for the Companion). Every daily short ends on a person
// you can talk to right now and an address short enough to type off a phone screen: botchelor.com/meet/teo
// (app/meet/[who]/route.ts, lib/meet-door.ts). Since 2026-12-19 it is the front-door test's (docs/PRDs/walkable-heartsease.md):
// a new visitor is dealt, half and half and for good, Teo's page, where Text is the first thing offered (what
// botchelor.com/text/teo has always done), or the walkable town, on the street where Teo is, walking straight up to him.
// So the words are true behind either door: "Meet Teo", never "Text Teo". The visit is tagged utm_source=clip, or
// ?s=<channel>. On a month with a lead (December 2026: Teo), the lead is who you meet, and the lead's dates come first in
// the pick (daily-clip.mjs pickClip `lead`). Never a character who can't be texted: the lead only when /api/story says a
// stranger may text them, else a house character in the date (the house cast is always open to texts), else nobody,
// and the clip ends as before.

/** A house character's id is `house-<first name>`: its short address drops the prefix (lib/clip-text.ts textSlug). */
export function textSlug(id) {
  const s = String(id ?? "");
  return s.startsWith("house-") ? s.slice("house-".length) : s;
}

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * The month's show from GET /api/story `show` (lib/clip-text.ts clipShow), whatever its format: who to feature
 * ({id, name, textable}[]: a lead season's lead, any other format's house cast) and an open audience vote
 * ({question, path, closes_at}) or null. Falls back to `lead` on an older deploy. Never throws: no answer is
 * {featured: [], vote: null}, and the clip is cut as it always was.
 */
export async function fetchShow(base, headers = { "user-agent": "botchelor-clip/1.0" }) {
  const none = { featured: [], vote: null };
  try {
    const res = await fetch(`${base}/api/story`, { headers, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return none;
    const body = await res.json();
    const raw = Array.isArray(body?.show?.featured) ? body.show.featured : body?.lead ? [body.lead] : [];
    const featured = raw.filter((c) => c?.id && c?.name).map((c) => ({ id: String(c.id), name: String(c.name), textable: c.textable === true }));
    const v = body?.show?.vote;
    const vote = v?.question && v?.path ? { question: String(v.question), path: String(v.path), closes_at: v.closes_at ? String(v.closes_at) : null } : null;
    return { featured, vote };
  } catch (err) {
    console.error(`text link: couldn't read the month's show (${String(err?.message ?? err).slice(0, 120)})`);
    return none;
  }
}

/**
 * Who the clip of date `e` tells you to text (pure): a featured character (the lead on a lead season) when they're in it
 * and textable, else a house character in it, else null. `lead`: one featured character or fetchShow's answer.
 */
export function textTarget(e, lead = null) {
  // `lead` is one featured character ({id, name, textable}) or the show's list (fetchShow's {featured}): the first featured one in
  // the date who can be texted wins; one who can't is never offered, even as a house character.
  const featured = Array.isArray(lead?.featured) ? lead.featured : lead ? [lead] : [];
  const cast = (e?.characters ?? []).filter((c) => c?.id && c?.name && !c.private);
  const closed = new Set(featured.filter((f) => !f.textable).map((f) => f.id));
  const star = featured.filter((f) => f.textable).map((f) => cast.find((c) => c.id === f.id)).find(Boolean);
  const pick = star ?? cast.find((c) => c.house === true && !closed.has(c.id)) ?? null;
  return pick ? { id: pick.id, name: pick.name, first: firstName(pick.name), slug: textSlug(pick.id) } : null;
}

/** The short address for a target (pure), without the scheme: "botchelor.com/meet/teo". `s`: the channel tag. */
export function textUrl(target, base = "https://botchelor.com", s = null) {
  const host = new URL(base).host;
  return `${host}/meet/${encodeURIComponent(target.slug)}${s ? `?s=${encodeURIComponent(s)}` : ""}`;
}

/** The caption's line (pure): "Meet Teo yourself: botchelor.com/meet/teo?s=tiktok". */
export function textLine(target, base = "https://botchelor.com", s = "tiktok") {
  return `Meet ${target.first} yourself: ${textUrl(target, base, s)}`;
}

/** The end card's line (pure), short enough to type off the card: "Meet Teo: botchelor.com/meet/teo". */
export function textCardUrl(target, base = "https://botchelor.com") {
  return `Meet ${target.first}: ${textUrl(target, base)}`;
}

/** What the host says over the end card (pure): "Meet Teo yourself, at botchelor dot com slash meet slash teo." */
export function textSay(target) {
  return `Meet ${target.first} yourself, at botchelor dot com slash meet slash ${target.slug}.`;
}

/** The caption's vote line (pure): "Who should Teo keep Sunday? Vote: botchelor.com/watch?s=tiktok". Null without an open vote. */
export function voteLine(vote, base = "https://botchelor.com", s = "tiktok") {
  if (!vote?.question || !vote?.path) return null;
  const host = new URL(base).host;
  const [path] = String(vote.path).split("#");
  return `${vote.question} Vote: ${host}${path}${s ? `?s=${encodeURIComponent(s)}` : ""}`;
}

