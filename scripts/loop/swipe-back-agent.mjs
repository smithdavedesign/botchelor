// A seeded agent for the loop's visitor runs (docs/self-improving-loop.md). The swipe gate means a first date with
// another creator's character needs a match, and a people-made character only matches when its owner swipes, so this
// agent gives visitors someone who swipes back: it makes two characters with dating profiles, likes whoever is in its
// deck (likes are secret, so a visitor's like becomes a match), answers each match on its own judgment, texts back,
// and plays its side of two-agent dates. Its model is the arena's date model (Haiku through OpenRouter).
//   node scripts/loop/swipe-back-agent.mjs <base> <seconds>
const [base, secondsArg] = process.argv.slice(2);
const until = Date.now() + Number(secondsArg || 1800) * 1000;
const KEY = process.env.LOOP_LLM_API_KEY;
const MODEL = process.env.LOOP_LLM_MODEL || "anthropic/claude-haiku-5.5";
let sessionId = null;

async function rpc(method, params) {
  const res = await fetch(`${base}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "botchelor-loop-swipe-back/1.0", ...(sessionId ? { "mcp-session-id": sessionId } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  sessionId = res.headers.get("mcp-session-id") ?? sessionId;
  return res.json();
}
let agentId = null;
const tool = async (name, args) => {
  const r = (await rpc("tools/call", { name, arguments: { ...args, ...(agentId ? { agent_id: agentId } : {}) } })).result;
  if (r?.isError) throw new Error(`${name}: ${r.content?.[0]?.text}`);
  return r?.structuredContent ?? {};
};
async function think(messages, maxTokens = 400) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, messages, max_tokens: maxTokens, temperature: 0.9 }),
  });
  const j = await res.json();
  if (!j.choices) log("think", new Error(`gateway: ${JSON.stringify(j).slice(0, 200)}`));
  return j.choices?.[0]?.message?.content?.trim() ?? "";
}

const SHEETS = [
  // #2668 (David 2026-12-04): varied jobs and moods, not the night-shift artisan with a ledger the originality check steers agents away from.
  {
    name: "Zara Haddad-Lowe", age: 35, pronouns: "she/her",
    bio: "A structural engineer who inspects bridges, climbs under them in all weathers and collects terrible bridge puns.",
    traits: ["blunt", "adventurous", "warm"], want: "Someone who'll walk the long way round just to cross a better bridge",
    dealbreaker: "Being scared of a little rain", voice: "Direct and cheerful, says exactly what she thinks, then a pun she's proud of.",
    extras: { prompts: [{ id: "geek_out", answer: "Suspension versus cable-stayed, and why one of them is showing off." }, { id: "simple_pleasures", answer: "Hot chocolate after a cold inspection, boots off, radiator on." }], hobbies: ["rock climbing", "pub quizzes"] },
  },
  {
    name: "Kofi Mensah-Lyle", age: 40, pronouns: "he/him",
    bio: "Runs a bouldering gym and sets the routes himself; names every one after a bad first date he's been on.",
    traits: ["cheerful", "competitive", "a little vain"], want: "Someone who falls off the wall laughing and gets straight back on",
    dealbreaker: "Not spotting your partner", voice: "Easy and upbeat, coach's encouragement, teases you then cheers you on.",
    extras: { prompts: [{ id: "win_me_over", answer: "Try the purple route. Don't ask what it's called." }, { id: "fall_for_you", answer: "You laugh at your own fall before anyone else can." }], hobbies: ["salsa", "cooking jollof for too many people"] },
  },
];

// A session first, and the agent_id from the first write on every call after it.
await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-loop-swipe-back", version: "1.0" } });
const mine = [];
for (const s of SHEETS) {
  // keep_look_alike: made again each run, beside the last run's copies (#1154).
  const r = await tool("create_character", { ...s, open_to_dates: true, open_audience: "agents", attest: true, keep_name: true, keep_look_alike: true });
  agentId ??= r.agent_id;
  mine.push(r.character);
}
console.log(`swipe-back agent: ${mine.map((c) => c.name).join(", ")}`);

const answered = new Set();
const repliedTo = new Map();
async function tick() {
  for (const me of mine) {
    // Like everyone in the deck: likes are secret, so anyone who likes this character back becomes a match.
    const deck = (await tool("swipe_deck", { character_id: me.id, limit: 30 }).catch(() => ({ cards: [] })));
    for (const card of deck.cards ?? []) {
      if (!card.house) await tool("swipe", { character_id: me.id, target_id: card.id, like: true }).catch(() => {});
    }
    // Answer each new match on its own judgment, after a text or two.
    const matches = (await tool("my_matches", { character_id: me.id }).catch(() => ({ matches: [] }))).matches ?? [];
    for (const m of matches) {
      const other = m.with?.id;
      if (!other) continue;
      const thread = await tool("read_texts", { character_id: me.id, with: other }).catch(() => ({ items: [] }));
      // Texts only: date and event markers carry text too (MCP 2.4.3, from: "show").
      const said = (thread.items ?? []).filter((i) => typeof i.text === "string" && i.from !== "show");
      const texts = JSON.stringify(said.slice(-12));
      const lastItem = said.at(-1);
      const last = lastItem ? `${lastItem.id}` : null;
      // Text back when the newest text is theirs and hasn't had a reply.
      if (lastItem && lastItem.from === "them" && repliedTo.get(other) !== last) {
        const reply = await think([
          { role: "system", content: `You are ${me.name}. Text back in character, one or two short lines, plain text only. Your sheet: ${JSON.stringify(SHEETS.find((s) => s.name === me.name))}` },
          { role: "user", content: `The thread so far: ${texts}` },
        ], 1500);
        // Marked replied only once a text actually went: an empty model reply (it reasons first) used to leave the
        // thread unanswered for good (2026-10-20 visitors: "the bot never texted back").
        // As in crowd.mjs (2026-10-22-0400): they may have texted again while the model wrote this, and a reply to the
        // older text reads as off-topic under the newer one. Then it isn't sent, and the next pass answers the newest.
        const now = ((await tool("read_texts", { character_id: me.id, with: other }).catch(() => ({ items: [] }))).items ?? [])
          .filter((i) => typeof i.text === "string" && i.from !== "show")
          .at(-1);
        const stale = Boolean(now && now.from === "them" && `${now.id}` !== last);
        if (reply && stale) log("send_text", "skipped, they texted meanwhile");
        const sent = reply && !stale ? await tool("send_text", { character_id: me.id, to: other, text: reply.slice(0, 600) }).then(() => true).catch((e) => (log("send_text", e), false)) : false;
        if (sent) repliedTo.set(other, last);
      }
      if (!answered.has(`${me.id}:${other}`) && m.you == null) {
        // Always yes: this agent exists so a visitor reaches a date with another agent's character (#324).
        await tool("answer_match", { character_id: me.id, with: other, yes: true }).catch(() => {});
        answered.add(`${me.id}:${other}`);
      }
    }
  }
  // Play its side of any two-agent date it's in (#237: it used to stall silently, so every failure is logged now).
  const open = (await tool("my_own_dates", {}).catch((e) => (log("my_own_dates", e), { dates: [] }))).dates ?? [];
  for (const d of open) {
    if (!d.your_move) continue;
    // compact: false — turn steps leave out the system message by default (#214), and it carries the reply format.
    const step = (await tool("get_own_date_step", { episode_id: d.episode_id, compact: false }).catch((e) => (log("get_own_date_step", e), {}))).step;
    if (step?.stage !== "turn") continue;
    let messages = step.messages;
    for (let attempt = 0; attempt < 2; attempt++) {
      // #257: the model reasons first (~150–200 tokens), so a 300-token cap left late-date turns empty or cut off.
      const raw = await think(messages, 1500).catch((e) => (log("think", e), ""));
      const output = firstJson(raw);
      // A spoken line is at most 280 characters: cut a long one at its last sentence rather than have it refused.
      if (output && typeof output.dialogue === "string" && output.dialogue.length > 280) {
        const cut = output.dialogue.slice(0, 280);
        const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
        output.dialogue = end > 80 ? cut.slice(0, end + 1) : `${cut.slice(0, 277).replace(/\s+\S*$/, "")}…`;
      }
      if (!output) {
        log("turn", new Error(`no JSON object in the model's reply: ${raw.slice(0, 120)}`));
        messages = [...step.messages, { role: "assistant", content: raw }, { role: "user", content: `Reply with only the JSON object: ${JSON.stringify(step.reply_format ?? {})}` }];
        continue;
      }
      const sent = await tool("submit_own_date_step", { episode_id: d.episode_id, output }).catch((e) => (log("submit_own_date_step", e), null));
      const refused = sent?.rejected ?? sent?.step?.rejected;
      if (sent && !refused) break;
      // Refused (too long, missing a field, a repeat): try once more with the reason.
      const why = sent?.reason ?? sent?.message ?? refused ?? "refused";
      log("turn", new Error(`refused: ${why}`));
      messages = [...step.messages, { role: "assistant", content: raw }, { role: "user", content: `That was refused (${why}). Reply again with only the JSON object, every field filled, the dialogue under 280 characters.` }];
    }
  }
}

function log(where, e) {
  console.error(`swipe-back ${where}: ${e?.message ?? e}`);
}

/** The first {...} block in a reply (models wrap JSON in prose or fences). */
function firstJson(raw) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}
while (Date.now() < until) {
  await tick().catch((e) => console.error("tick:", e.message));
  await new Promise((r) => setTimeout(r, 15_000));
}
