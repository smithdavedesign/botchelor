// Both sides of the date, the local run (lib/both-sides.ts, docs/both-sides.md): asks the show which sides of aired
// dates are still waiting to be told (each with the prompt that writes it), runs every prompt on a model on this Mac,
// and sends the tellings back. The show checks each one and keeps only what passes; a refused side is written again
// in the same run (--tries), and offered again on later runs until the show has refused it five times.
//
// $0: the model is local. By default that is Ollama's OpenAI-compatible endpoint; any other OpenAI-compatible endpoint
// works through BOTH_SIDES_LLM_BASE / BOTH_SIDES_LLM_MODEL / BOTH_SIDES_LLM_KEY.
//
// A prompt holds its own character's private soul, so nothing is written to disk and no prompt is printed: the
// prompts live in this process's memory and go to the local model only. Point it at a model on this machine.
//   --dates <n>     how many dates to tell this run (default 20, at most 60), newest aired first.
//   --house         only dates between two of the show's own cast.
//   --model <name>  the local model. Default BOTH_SIDES_LLM_MODEL, else llama3.1.
//   --tries <n>     how often a refused side is written again in this run (default 1).
//   --dry           list the sides that are waiting and write nothing.
//   (CROWD_BASE, FRONTIER_PASSWORD as elsewhere)
import { pathToFileURL } from "node:url";
import { adminKey } from "../clips/daily-clip.mjs";

export const SIDES_DEFAULT_BASE = "http://127.0.0.1:11434/v1";

/** The novella's pick of the Mac's models (docs/novella.md): the most readable of the three tried. */
export const SIDES_DEFAULT_MODEL = "llama3.1";

/** A telling is under 600 characters, about 150 tokens; room for a model that thinks first or runs long. */
export const SIDES_MAX_TOKENS = 500;
export const SIDES_TRIES = 1;

/** How many sides go back to the show in one save. */
export const SIDES_BATCH = 10;

/** The chat-completions request for one side (pure). A little warmer each time it's written again. */
export function sideRequest(model, messages, attempt = 0) {
  return { model, messages, temperature: Math.min(1.1, 0.8 + attempt * 0.1), max_tokens: SIDES_MAX_TOKENS, stream: false };
}

/** What a model answered, without its thinking (pure). The show tidies and checks the rest. */
export function answerOf(data) {
  return String(data?.choices?.[0]?.message?.content ?? "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
}

/** The sides in groups of `size`, in order (pure). */
export function batches(list, size = SIDES_BATCH) {
  const out = [];

  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));

  return out;
}

const flag = (argv, name) => {
  const i = argv.indexOf(name);
  const v = i < 0 ? undefined : argv[i + 1];

  return v && !v.startsWith("--") ? v : undefined;
};

async function ask(base, key, path, body) {
  const headers = { "x-frontier-key": key, "user-agent": "botchelor-both-sides/1.0" };
  const init = { method: "GET", headers, signal: AbortSignal.timeout(180_000) };

  if (body) {
    headers["content-type"] = "application/json";
    init.method = "POST";
    init.body = JSON.stringify(body);
  }

  const res = await fetch(`${base}${path}`, init);
  let data = null;

  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return { ok: res.ok, status: res.status, data };
}

async function tell({ llm, model, key, messages, attempt }) {
  const headers = { "content-type": "application/json" };

  if (key) headers.authorization = `Bearer ${key}`;

  const res = await fetch(`${llm}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(sideRequest(model, messages, attempt)),
    signal: AbortSignal.timeout(10 * 60_000),
  });

  if (!res.ok) throw new Error(`the local model answered ${res.status}: is it running, and is "${model}" pulled?`);

  return answerOf(await res.json());
}

async function main() {
  const argv = process.argv.slice(2);
  const base = (process.env.CROWD_BASE || "https://botchelor.com").replace(/\/$/, "");
  const llm = (process.env.BOTH_SIDES_LLM_BASE || SIDES_DEFAULT_BASE).replace(/\/$/, "");
  const model = flag(argv, "--model") ?? process.env.BOTH_SIDES_LLM_MODEL ?? SIDES_DEFAULT_MODEL;
  const tries = Math.max(0, Number(flag(argv, "--tries") ?? SIDES_TRIES) || 0);
  const key = adminKey();

  if (!key) throw new Error("no admin key (FRONTIER_PASSWORD or the keychain): the prompts are the show's to hand over");

  const query = new URLSearchParams();

  if (flag(argv, "--dates")) query.set("dates", flag(argv, "--dates"));

  if (argv.includes("--house")) query.set("house", "1");

  const got = await ask(base, key, `/api/admin/both-sides?${query}`);

  if (!got.ok) throw new Error(`the show handed out no sides (${got.status} ${got.data?.error ?? ""}): ${got.data?.message ?? ""}`);
  let waiting = got.data.sides ?? [];
  console.log(`${waiting.length} sides of ${got.data.dates ?? 0} dates are waiting to be told`);

  if (argv.includes("--dry")) {
    for (const s of waiting) console.log(`  ${s.name}'s side of the date with ${s.with}  (${base}/episodes/${s.episode_id})`);

    return;
  }

  let kept = 0;

  for (let attempt = 0; attempt <= tries && waiting.length; attempt++) {
    const again = [];

    for (const group of batches(waiting)) {
      const written = [];

      for (const s of group) {
        const started = Date.now();
        const text = await tell({ llm, model, key: process.env.BOTH_SIDES_LLM_KEY, messages: s.messages, attempt });
        written.push({ episode_id: s.episode_id, side: s.side, text });
        console.log(`  ${s.name} on the date with ${s.with}: ${text.length} characters in ${Math.round((Date.now() - started) / 1000)} s`);
      }

      const sent = await ask(base, key, "/api/admin/both-sides", { action: "save", sides: written, written_by: model });

      if (!sent.ok) throw new Error(`save refused: ${sent.status} ${sent.data?.error ?? ""} ${sent.data?.message ?? ""}`);
      kept += sent.data.kept ?? 0;

      for (const r of sent.data.refused ?? []) {
        const side = group.find((s) => s.episode_id === r.episode_id && s.side === r.side);
        console.log(`    refused (${r.why}): ${side?.name ?? r.side} on ${r.episode_id}`);

        // A side the show no longer wants (kept back, already told, off the air) isn't written again.
        if (side && r.why !== "not_wanted") again.push(side);
      }
    }

    waiting = again;
  }

  console.log(`${kept} sides kept${waiting.length ? `, ${waiting.length} still refused after ${tries + 1} tries (the show stops asking for a side it has refused five times)` : ""}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err?.message ?? err);
    process.exit(1);
  });
}
