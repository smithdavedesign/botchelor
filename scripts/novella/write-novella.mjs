// The season novella's local run (lib/novella.ts, docs/novella.md): asks the show for a closed season's plan (its
// chapters, each with the prompt that writes it), runs every prompt on a model on this Mac, and sends the chapters
// back as a draft. The show checks every chapter and keeps nothing that fails; nothing is public until --publish.
//
// $0: the model is local. By default that is Ollama's OpenAI-compatible endpoint; any other OpenAI-compatible
// endpoint works through NOVELLA_LLM_BASE / NOVELLA_LLM_MODEL / NOVELLA_LLM_KEY.
//
// Out: CLIPS_DIR/novella/<season>/ with one file a chapter (so a run that stops can carry on), novella.md and
// novella.html (the file for Kindle: KDP takes HTML).
//   --season <YYYY-MM-DD>  the season by its first day. Default: the season that just closed.
//   --model <name>         the local model. Default NOVELLA_LLM_MODEL, else llama3.1.
//   --redo <n,n>           write these chapters again (the show names the ones it refused).
//   --dry                  print the plan and write nothing.
//   --upload               send the chapters to the show as a draft.
//   --publish              put the stored draft on the site (after someone has read it). --unpublish takes it down.
//   (CROWD_BASE, CLIPS_DIR, FRONTIER_PASSWORD as elsewhere)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { adminKey } from "../clips/daily-clip.mjs";

export const NOVELLA_DEFAULT_BASE = "http://127.0.0.1:11434/v1";
// Tried on the Mac's models with one date (2026-12-11): llama3.1 wrote the most readable chapter (45 s); qwen3:8b kept
// closer to the lines but repeated itself (79 s); dolphin-mistral drifted from what was said.
export const NOVELLA_DEFAULT_MODEL = "llama3.1";
/** A chapter of about 1,400 words is near 2,000 tokens; room for a model that runs long. */
export const NOVELLA_MAX_TOKENS = 3200;
/** A chapter shorter than this is asked for again (the show refuses under 250 words). */
export const NOVELLA_MIN_WORDS = 400;
export const NOVELLA_TRIES = 3;

/** A chapter as a model gave it, tidied (pure): thinking and markup gone, paragraphs a blank line apart. */
export function tidyLocalChapter(raw) {
  return String(raw ?? "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((p) => p.trim().replace(/\s*\n\s*/g, " ").replace(/^#{1,6}\s+.*$/, "").replace(/[*_`]{1,3}/g, "").trim())
    .filter((p) => p && !/^(chapter\s+\w+|the end)\b[\s:.-]*$/i.test(p))
    .join("\n\n");
}

export const wordsIn = (text) => String(text ?? "").split(/\s+/).filter(Boolean).length;

/** The chat-completions request for one chapter (pure). */
export function chapterRequest(model, messages) {
  return { model, messages, temperature: 0.85, max_tokens: NOVELLA_MAX_TOKENS, stream: false };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The book as Markdown (pure). */
export function novellaMarkdown(plan, texts, model) {
  const head = `# ${plan.title}\n\n${plan.blurb}\n\n_Written by an AI model (${model}) from the season's aired dates. Everyone in it is a fictional adult._`;
  return `${head}\n\n${plan.chapters.map((c, i) => `## ${c.n}. ${c.title}\n\n${texts[i]}`).join("\n\n")}\n`;
}

/** The book as one plain HTML file (pure): what KDP takes, with the AI note Kindle asks for and the way to the cast. */
export function novellaHtml(plan, texts, model, site = "https://botchelor.com") {
  const chapters = plan.chapters
    .map((c, i) => `<h2 id="chapter-${c.n}">${c.n}. ${esc(c.title)}</h2>\n${texts[i].split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join("\n")}`)
    .join("\n<hr>\n");
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${esc(plan.title)}</title></head>
<body>
<h1>${esc(plan.title)}</h1>
<p>${esc(plan.blurb)}</p>
<p><em>Written by an AI model (${esc(model)}) from the aired dates of Botchelor, the AI dating show. Everyone in it is a fictional adult.</em></p>
<hr>
${chapters}
<hr>
<p>The book ends. They don't: everyone in this story answers a text at ${esc(site)}/companion, and the season's dates are free to watch at ${esc(site)}.</p>
</body>
</html>
`;
}

const flag = (argv, name) => {
  const i = argv.indexOf(name);
  const v = i < 0 ? undefined : argv[i + 1];
  return v && !v.startsWith("--") ? v : undefined;
};

async function ask(base, key, path, body) {
  const res = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "x-frontier-key": key, "user-agent": "botchelor-novella/1.0", ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(180_000),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

/** One chapter from the local model: asked again when it comes back too short. */
async function writeChapter({ llm, model, key, messages }) {
  let best = "";
  for (let attempt = 1; attempt <= NOVELLA_TRIES; attempt++) {
    const res = await fetch(`${llm}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(chapterRequest(model, messages)),
      signal: AbortSignal.timeout(20 * 60_000),
    });
    if (!res.ok) throw new Error(`the local model answered ${res.status}: is it running, and is "${model}" pulled?`);
    const data = await res.json();
    const text = tidyLocalChapter(data?.choices?.[0]?.message?.content);
    if (wordsIn(text) > wordsIn(best)) best = text;
    if (wordsIn(best) >= NOVELLA_MIN_WORDS) break;
  }
  return best;
}

async function main() {
  const argv = process.argv.slice(2);
  const base = (process.env.CROWD_BASE || "https://botchelor.com").replace(/\/$/, "");
  const clips = process.env.CLIPS_DIR || join(homedir(), "BotchelorClips");
  const llm = (process.env.NOVELLA_LLM_BASE || NOVELLA_DEFAULT_BASE).replace(/\/$/, "");
  const model = flag(argv, "--model") ?? process.env.NOVELLA_LLM_MODEL ?? NOVELLA_DEFAULT_MODEL;
  const season = flag(argv, "--season") ?? "last";
  const key = adminKey();
  if (!key) throw new Error("no admin key (FRONTIER_PASSWORD or the keychain): the plan is the show's to hand over");

  for (const action of ["publish", "unpublish"]) {
    if (!argv.includes(`--${action}`)) continue;
    const done = await ask(base, key, "/api/admin/novella", { action, season });
    if (!done.ok) throw new Error(`${action} refused: ${done.status} ${done.data?.error ?? ""} ${done.data?.message ?? ""}`);
    console.log(action === "publish" ? `Published: ${base}${done.data.novella.path}` : `Taken down: season ${done.data.season}`);
    return;
  }

  const got = await ask(base, key, `/api/admin/novella?season=${encodeURIComponent(season)}`);
  if (!got.ok) throw new Error(`the show has no plan for season ${season} (${got.status} ${got.data?.error ?? ""}): ${got.data?.message ?? ""}`);
  const { plan } = got.data;
  console.log(`${plan.title}: ${plan.chapters.length} chapters, ${plan.dates} dates, cast of ${plan.cast.length}`);
  if (argv.includes("--dry")) {
    for (const c of plan.chapters) console.log(`  ${c.n}. ${c.title}${c.episode_id ? `  (${base}/episodes/${c.episode_id})` : ""}`);
    return;
  }

  const out = join(clips, "novella", got.data.season);
  mkdirSync(out, { recursive: true });
  const redo = new Set((flag(argv, "--redo") ?? "").split(",").map((x) => Number(x.trim())).filter(Boolean));
  const texts = [];
  for (const c of plan.chapters) {
    const file = join(out, `chapter-${String(c.n).padStart(2, "0")}.txt`);
    if (existsSync(file) && !redo.has(c.n)) {
      texts.push(readFileSync(file, "utf8").trim());
      continue;
    }
    const started = Date.now();
    const text = await writeChapter({ llm, model, key: process.env.NOVELLA_LLM_KEY, messages: c.messages });
    if (wordsIn(text) < NOVELLA_MIN_WORDS) throw new Error(`chapter ${c.n} came out ${wordsIn(text)} words after ${NOVELLA_TRIES} tries: try --model with a larger one`);
    writeFileSync(file, `${text}\n`);
    texts.push(text);
    console.log(`  ${c.n}. ${c.title}: ${wordsIn(text)} words in ${Math.round((Date.now() - started) / 1000)} s`);
  }
  writeFileSync(join(out, "novella.md"), novellaMarkdown(plan, texts, model));
  writeFileSync(join(out, "novella.html"), novellaHtml(plan, texts, model, base));
  console.log(`The book: ${out}\n  ${texts.reduce((n, t) => n + wordsIn(t), 0)} words; novella.html is the file for Kindle`);

  if (argv.includes("--upload")) {
    const sent = await ask(base, key, "/api/admin/novella", { action: "save", season: got.data.season, chapters: texts, written_by: model });
    if (sent.ok) console.log(`  kept as a draft on the show (${sent.data.novella.words} words). Read ${join(out, "novella.html")}, then run again with --publish.`);
    else {
      console.error(`upload refused: ${sent.status} ${sent.data?.error ?? ""} ${sent.data?.message ?? ""}`);
      const again = (sent.data?.chapters ?? []).map((x) => x.n);
      if (again.length) console.error(`  write those again: --redo ${again.join(",")} --upload`);
      process.exitCode = 1;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err?.message ?? err);
    process.exit(1);
  });
}
