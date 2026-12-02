/**
 * The position set's drawing test (David, 2026-12-02: "we will test each one on one character or a pair of characters,
 * both need different type of prompts"). Skipped unless POSITION_DRAW=1: it spends real money on Venice. Each position
 * in lib/adult/acts.ts is drawn the two ways the site draws it:
 *  - pair: both of them in frame, the act's pose (actFor), for a woman and a man and for two women;
 *  - one: one of them in full, seen through the other's eyes (povFor), the way the Studio's first-person shots are.
 * On the After Dark picture model (Lustify, text to image) with the site's own negative prompt, so what's tested is the
 * words alone, before any face is put in. Every prompt is held to the two lines first (checkAdultText, crossesTaboo).
 * Writes the pictures and a contact sheet (index.html, each picture with its prompt) to POSITION_DRAW_OUT.
 *
 *   POSITION_DRAW=1 npx vitest run tests/after-dark-position-draw.test.ts
 *
 * The key: VENICE_API_KEY, else the Mac keychain's vault/botchelor/VENICE_API_KEY. Options: POSITION_DRAW_ACTS (ids,
 * comma-separated; default the new set, `all` for every explicit act), POSITION_DRAW_SAMPLES (pictures per prompt,
 * default 2), POSITION_DRAW_MODEL (default lustify-v8), POSITION_DRAW_OUT (default ~/Downloads/position-test).
 * At about $0.01 a picture, the default run is about $1.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACTS, actFor, crossesTaboo, povFor, viewerLine } from "@/lib/adult/acts";
import { NEGATIVE_PROMPT, VENICE_IMAGE } from "@/lib/adult/media";
import type { ReelPerson } from "@/lib/adult/reels";
import { checkAdultText } from "@/lib/safety";

const ON = process.env.POSITION_DRAW === "1";
const NEW = ["reverse_on_top", "squatting", "standing_behind", "lifted", "edge_of_bed", "legs_up", "prone", "reverse_lap", "side_by_side", "kneeling"];

const person = (id: string, noun: ReelPerson["noun"], tag: string, look: string): ReelPerson => ({ id, pronouns: null, noun, tag, look, voice: "", names: [] });
/** Stand-ins, plainly adult: how the site tells a picture model who's who (by the tag) and what they look like. */
const CASTS: { name: string; cast: [ReelPerson, ReelPerson] }[] = [
  {
    name: "woman-man",
    cast: [
      person("a", "woman", "the woman", "a woman in her early thirties, long wavy auburn hair, green eyes, curvy figure"),
      person("b", "man", "the man", "a man in his mid thirties, short dark hair, light stubble, athletic build"),
    ],
  },
  {
    name: "two-women",
    cast: [
      person("a", "woman", "the woman with long auburn hair", "a woman in her early thirties, long wavy auburn hair, green eyes, curvy figure"),
      person("b", "woman", "the woman with short black hair", "a woman in her late twenties, short black bob, brown eyes, slim athletic figure"),
    ],
  },
];
const STYLE = "Photorealistic photograph, natural soft light, sharp focus, detailed skin.";

type Shot = { act: string; kind: "pair" | "one"; cast: string; eyes?: "a" | "b"; prompt: string; negative?: string };

function shots(): Shot[] {
  const want = (process.env.POSITION_DRAW_ACTS ?? "").trim();
  const ids = want === "all" ? ACTS.filter((a) => a.minStage === 4 && a.id !== "afterglow").map((a) => a.id) : want ? want.split(",").map((s) => s.trim()) : NEW;
  const out: Shot[] = [];
  for (const id of ids) {
    const act = ACTS.find((a) => a.id === id);
    if (!act) throw new Error(`No act "${id}"`);
    for (const { name, cast } of CASTS) {
      const looks = `${cast[0].tag[0].toUpperCase()}${cast[0].tag.slice(1)}: ${cast[0].look}. ${cast[1].tag[0].toUpperCase()}${cast[1].tag.slice(1)}: ${cast[1].look}.`;
      out.push({ act: id, kind: "pair", cast: name, prompt: `Two adults. ${looks} ${actFor(act, cast).frame} ${STYLE}`, negative: cast.every((p) => p.noun === "woman") ? `${NEGATIVE_PROMPT}, penis, cock, man, male, men` : undefined });
      // Every first-person view the act has (through either's eyes), with the one shown described alone.
      for (const view of (["a", "b"] as const).map((eyes) => povFor(act, cast, eyes))) {
        if (view) out.push({ act: id, kind: "one", cast: name, eyes: view.viewer === 0 ? "a" : "b", prompt: `${view.still} The one shown: ${cast[view.shown].look}. ${viewerLine(cast[view.viewer].noun, cast[view.shown].noun)} Both nude. ${STYLE}`, negative: cast[view.viewer].noun === "woman" && cast[view.shown].noun === "woman" ? `${NEGATIVE_PROMPT}, penis, cock, man, male, men` : undefined });
      }
    }
  }
  return out;
}

function veniceKey(): string {
  if (process.env.VENICE_API_KEY) return process.env.VENICE_API_KEY;
  try {
    return execFileSync("security", ["find-generic-password", "-s", "vault/botchelor/VENICE_API_KEY", "-w"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    throw new Error("No Venice key: set VENICE_API_KEY or keep it in the keychain as vault/botchelor/VENICE_API_KEY.");
  }
}

async function draw(key: string, prompt: string, model: string, negative = NEGATIVE_PROMPT): Promise<Buffer> {
  const res = await fetch(VENICE_IMAGE, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model, prompt, negative_prompt: negative, width: 832, height: 1104, format: "png", safe_mode: false, hide_watermark: true }),
  });
  if (!res.ok) throw new Error(`Venice ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const b64 = ((await res.json()) as { images?: string[] }).images?.[0];
  if (!b64) throw new Error("Venice returned no picture");
  return Buffer.from(b64, "base64");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

describe("every position's prompts", () => {
  it("hold to the lines (checked whether or not anything is drawn)", () => {
    for (const s of shots()) {
      expect(checkAdultText({ text: s.prompt }).ok, s.prompt).toBe(true);
      expect(crossesTaboo(s.prompt), s.prompt).toBe(false);
    }
  });
});

describe.skipIf(!ON)("drawing every position, on one and on a pair (POSITION_DRAW=1)", () => {
  it("draws each prompt and writes a contact sheet", { timeout: 60 * 60_000 }, async () => {
    const key = veniceKey();
    const model = process.env.POSITION_DRAW_MODEL ?? "lustify-v8";
    const samples = Math.max(1, Number(process.env.POSITION_DRAW_SAMPLES ?? 2));
    const dir = process.env.POSITION_DRAW_OUT ?? join(homedir(), "Downloads", "position-test");
    mkdirSync(dir, { recursive: true });
    const list = shots();
    console.log(`${list.length} prompts × ${samples} = ${list.length * samples} pictures on ${model}, about $${(list.length * samples * 0.01).toFixed(2)}, into ${dir}`);
    const rows: string[] = [];
    let failed = 0;
    for (const s of list) {
      const cells: string[] = [];
      for (let i = 0; i < samples; i++) {
        const file = `${s.act}-${s.kind}${s.eyes ? `-${s.eyes}` : ""}-${s.cast}-${i + 1}.png`;
        try {
          writeFileSync(join(dir, file), await draw(key, s.prompt, model, s.negative));
          cells.push(`<a href="${file}"><img src="${file}" loading="lazy"></a>`);
        } catch (e) {
          failed++;
          cells.push(`<div class="err">${esc(String((e as Error).message))}</div>`);
        }
      }
      console.log(`  ${s.act} · ${s.kind}${s.eyes ? ` (${s.eyes})` : ""} · ${s.cast}`);
      rows.push(`<section><h2>${s.act} · ${s.kind === "pair" ? "both in frame" : `POV through ${s.eyes === "a" ? "the first" : "the second"}'s eyes`} · ${s.cast}</h2><div class="row">${cells.join("")}</div><p>${esc(s.prompt)}</p></section>`);
    }
    const html = `<!doctype html><meta charset="utf-8"><title>Position test</title><style>body{font:14px system-ui;margin:16px;background:#111;color:#eee}section{margin:0 0 28px}.row{display:flex;gap:8px;flex-wrap:wrap}img{height:360px;border-radius:6px}p{max-width:900px;color:#aaa}.err{width:270px;height:360px;background:#311;padding:8px}</style><h1>Position test · ${model} · ${new Date().toISOString().slice(0, 16)}</h1>${rows.join("\n")}`;
    writeFileSync(join(dir, "index.html"), html);
    console.log(`Contact sheet: ${join(dir, "index.html")}${failed ? ` (${failed} failed)` : ""}`);
    expect(failed).toBeLessThan(list.length * samples);
  });
});
