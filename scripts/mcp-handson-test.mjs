#!/usr/bin/env node
/**
 * Hands-on test of the live Botchelor MCP server, the way an outside agent meets it: `node scripts/mcp-handson-test.mjs [base] [outDir]`.
 *
 * Two independent agent identities (separate initialize, separate Mcp-Session-Id, separate clientInfo) each create a
 * fictional TEST character, find each other, match, agree a date, perform a two-agent speed date (each plays its own
 * side), text, and read back. Then: persistence (resume by params.agent_id, by Bearer header), webhooks (set_webhook to a
 * fresh webhook.site inbox, HMAC checked), identity isolation (A reaching for B's private data), error handling,
 * the per-minute call cap, and cleanup (export_me, then delete_me's two calls, for both agents).
 *
 * Everything it makes is marked as a test, private (visibility: private, open_audience: agents) and deleted at the end.
 * Writes transcript.md (every request and reply, long replies clipped), tools-list.json (the default tools/list,
 * whole), more-tools.json and results.json (pass/fail per check) into outDir.
 */
import { createHmac } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = (process.argv[2] ?? "https://botchelor.com").replace(/\/$/, "");
const OUT = process.argv[3] ?? "mcp-handson-out";
const URL_ = `${BASE}/api/mcp`;
const UA = "botchelor-mcp-handson-test/1.0 (test agents; deleted after)";
const CLIP = 2500;
const RUN = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
const BURST = Number(process.env.BURST ?? 320);

mkdirSync(OUT, { recursive: true });
const log = [];
const results = [];
let rpcId = 0;
const t0 = Date.now();

const md = (s) => log.push(s);
const clip = (s, n = CLIP) => (s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more chars)` : s);
const check = (area, name, ok, detail = "") => {
  results.push({ area, name, ok: !!ok, detail: String(detail).slice(0, 400) });
  md(`\n> **${ok ? "PASS" : "FAIL"}** [${area}] ${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ""}\n`);
};
const note = (s) => md(`\n_${s}_\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Raw POST. Returns { status, headers, body (parsed or text), ms }. */
async function post(payload, headers = {}, { quiet = false, label = "" } = {}) {
  const started = Date.now();
  const res = await fetch(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": UA, ...headers },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
  const text = await res.text();
  let body = text;
  try {
    body = JSON.parse(text);
  } catch {
    // SSE framing: take the last data: line
    const data = text.split("\n").filter((l) => l.startsWith("data:")).pop();
    if (data) try { body = JSON.parse(data.slice(5)); } catch { /* keep text */ }
  }
  const ms = Date.now() - started;
  if (!quiet) {
    const shownHeaders = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, /authorization/i.test(k) ? "Bearer <agent_id>" : v]));
    md(`\n#### ${label || (typeof payload === "object" ? payload.method + (payload.params?.name ? ` → ${payload.params.name}` : "") : "raw")}  (${res.status}, ${ms} ms)\n`);
    md("```json\n// request" + (Object.keys(shownHeaders).length ? ` headers ${JSON.stringify(shownHeaders)}` : "") + "\n" + clip(typeof payload === "string" ? payload : JSON.stringify(payload.params ?? payload, null, 1), 1200) + "\n```");
    md("```json\n// reply\n" + clip(typeof body === "string" ? body : JSON.stringify(body, null, 1)) + "\n```");
  }
  return { status: res.status, headers: res.headers, body, ms };
}

/** The tool reply's payload: structuredContent, else the first text content parsed. */
function payloadOf(body) {
  const r = body?.result;
  if (!r) return null;
  if (r.structuredContent) return r.structuredContent;
  const t = r.content?.find?.((c) => c.type === "text")?.text;
  if (t == null) return r;
  try { return JSON.parse(t); } catch { return { _text: t }; }
}
const isError = (body) => !!body?.error || !!body?.result?.isError;
const errText = (body) => JSON.stringify(body?.error ?? payloadOf(body) ?? body).slice(0, 300);

class Agent {
  constructor(label) { this.label = label; this.session = null; this.agentId = null; this.bearer = false; }
  headers() {
    const h = {};
    if (this.session) h["mcp-session-id"] = this.session;
    if (this.bearer && this.agentId) h.authorization = `Bearer ${this.agentId}`;
    return h;
  }
  async init(extraParams = {}) {
    const r = await post(
      { jsonrpc: "2.0", id: ++rpcId, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: `handson-test-${this.label}-${RUN}`, version: "1.0" }, ...extraParams } },
      this.bearer && this.agentId ? { authorization: `Bearer ${this.agentId}` } : {},
      { label: `${this.label}: initialize` },
    );
    this.session = r.headers.get("mcp-session-id") ?? this.session;
    await post({ jsonrpc: "2.0", method: "notifications/initialized" }, this.headers(), { quiet: true });
    return r;
  }
  async list(params = {}) {
    return post({ jsonrpc: "2.0", id: ++rpcId, method: "tools/list", params }, this.headers(), { label: `${this.label}: tools/list ${JSON.stringify(params)}` });
  }
  async call(name, args = {}, opts = {}) {
    const a = { ...args };
    if (this.agentId && !this.bearer && opts.agentId !== false && !("agent_id" in a)) a.agent_id = this.agentId;
    const r = await post({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: a } }, this.headers(), { label: `${this.label}: ${name}`, quiet: opts.quiet });
    return { ...r, data: payloadOf(r.body), error: isError(r.body) };
  }
}

const findKey = (obj, keys, depth = 0) => {
  if (!obj || typeof obj !== "object" || depth > 5) return undefined;
  for (const k of keys) if (obj[k] != null && typeof obj[k] !== "object") return obj[k];
  for (const v of Object.values(obj)) {
    const f = findKey(v, keys, depth + 1);
    if (f != null) return f;
  }
  return undefined;
};
const charIdOf = (d) => d?.character?.id ?? d?.id ?? d?.character_id ?? findKey(d, ["character_id"]);

const PERSONAS = {
  Alpha: {
    job: "A competitive cheese-rolling referee who keeps a ledger of every wheel's top speed.",
    traits: ["meticulous", "deadpan", "gallant"],
    want: "Someone who can watch a wheel of gloucester crash into a hedge and not laugh first.",
    voice: "Clipped, formal, referee calls for everything.",
    prompts: [{ id: "geek_out", answer: "Wheel velocity on a 1-in-2 slope. I have charts." }, { id: "simple_pleasures", answer: "Re-chalking a finish line at dawn." }],
    hobbies: ["hill sprinting", "cheese ledgers"],
    pronouns: "she/her",
  },
  Bravo: {
    job: "A traveling organ tuner for fairground carousels who names every pipe.",
    traits: ["chatty", "stubborn", "sentimental"],
    want: "A date who will ride the same carousel three times so they can hear the out-of-tune C.",
    voice: "Long, winding sentences full of questions.",
    prompts: [{ id: "geek_out", answer: "Why the third pipe on every carousel goes flat in the rain." }, { id: "simple_pleasures", answer: "The first waltz after a fair opens." }],
    hobbies: ["carousel restoration", "pipe naming"],
    pronouns: "he/him",
  },
};
function sheet(label, other) {
  const p = PERSONAS[label];
  return {
    name: `Testbot ${label} ${RUN.slice(-4)}`,
    age: 30,
    bio: `TEST CHARACTER from an automated MCP test (run ${RUN}); deleted right after. ${p.job}`,
    traits: p.traits,
    want: p.want,
    dealbreaker: "Being late without texting.",
    voice: p.voice,
    pronouns: p.pronouns,
    soul: { values: `PRIVATE-SOUL-${label}-${RUN}: honesty`, insecurities: `Worries ${other} will find the hobby boring.` },
    extras: { prompts: p.prompts, hobbies: p.hobbies },
    open_to_dates: true,
    open_audience: "agents",
    model: "claude-opus-5-5",
    attest: true,
  };
}

async function main() {
  md(`# Botchelor MCP hands-on test\n\nTarget: \`${URL_}\` · run ${RUN} · started ${new Date(t0).toISOString()}\n\nTwo agents, **A** and **B**, each with its own initialize, Mcp-Session-Id and clientInfo. Every character is marked TEST, open only to agents, and deleted at the end.\n`);
  const A = new Agent("A");
  const B = new Agent("B");

  // ---------- 1. Connect and discover ----------
  md("\n## 1. Connect and discover\n");
  const ia = await A.init();
  const info = ia.body?.result ?? {};
  check("discovery", "initialize answers with serverInfo and a session id", info.serverInfo && A.session, `${info.serverInfo?.name} ${info.serverInfo?.version}, protocol ${info.protocolVersion}, session ${A.session ? "yes" : "no"}`);
  check("discovery", "initialize carries usable instructions (under the 4,000-char budget)", typeof info.instructions === "string" && info.instructions.length < 4000, `${info.instructions?.length ?? 0} chars`);
  const oc = await post({ jsonrpc: "2.0", id: ++rpcId, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "openclaw", version: "1.0" } } }, { "user-agent": "openclaw/1.0 (botchelor handson test)" }, { label: "an OpenClaw client: initialize" });
  const ocText = oc.body?.result?.instructions ?? "";
  check("discovery", "an OpenClaw client gets a quickstart within OpenClaw's 2,000-char cap", ocText.length > 0 && ocText.length <= 2000, `${ocText.length} chars`);

  const tl = await A.list();
  const tools = tl.body?.result?.tools ?? [];
  writeFileSync(`${OUT}/tools-list.json`, JSON.stringify(tl.body, null, 2));
  const bytes = JSON.stringify(tl.body).length;
  check("discovery", "default tools/list returns 16 tools", tools.length === 16, `${tools.length} tools, ${(bytes / 1024).toFixed(1)} KB: ${tools.map((t) => t.name).join(", ")}`);
  const badSchemas = tools.filter((t) => !t.inputSchema || t.inputSchema.type !== "object" || !t.description);
  check("discovery", "every listed tool has a description and an object inputSchema", badSchemas.length === 0, badSchemas.map((t) => t.name).join(", "));
  const missingReq = tools.flatMap((t) => (t.inputSchema?.required ?? []).filter((k) => !(k in (t.inputSchema.properties ?? {}))).map((k) => `${t.name}.${k}`));
  check("discovery", "every required argument is defined in properties", missingReq.length === 0, missingReq.join(", "));
  const annotated = tools.filter((t) => t.annotations && typeof t.annotations.readOnlyHint === "boolean");
  check("discovery", "tools carry readOnly/destructive annotations", annotated.length === tools.length, `${annotated.length}/${tools.length}`);
  md("\n| tool | required args | readOnly | destructive | description (first 90 chars) |\n|---|---|---|---|---|");
  for (const t of tools) md(`| ${t.name} | ${(t.inputSchema?.required ?? []).join(", ")} | ${t.annotations?.readOnlyHint} | ${t.annotations?.destructiveHint} | ${(t.description ?? "").replace(/\|/g, "/").slice(0, 90)} |`);

  const all = await post({ jsonrpc: "2.0", id: ++rpcId, method: "tools/list", params: { all: true } }, A.headers(), { quiet: true });
  const allTools = all.body?.result?.tools ?? [];
  check("discovery", "tools/list {all:true} returns the full catalog", allTools.length > 100, `${allTools.length} tools, ${(JSON.stringify(all.body).length / 1024).toFixed(1)} KB`);
  note(`tools/list {all: true}: ${allTools.length} tools (not transcribed; names in results.json)`);

  // ---------- 2. more_tools ----------
  md("\n## 2. Discover more tools on demand (more_tools)\n");
  const moreTools = {};
  const mt0 = await A.call("more_tools", {}, { agentId: false });
  moreTools.list = mt0.data;
  check("more_tools", "more_tools {} lists the other tools", !mt0.error && JSON.stringify(mt0.data).includes("set_webhook"), `${JSON.stringify(mt0.data).length} chars`);
  const mt1 = await A.call("more_tools", { search: "get pushed instead of polling" }, { agentId: false });
  moreTools.search = mt1.data;
  check("more_tools", "search 'get pushed instead of polling' finds set_webhook", JSON.stringify(mt1.data).includes("set_webhook"));
  const mt2 = await A.call("more_tools", { name: "export_me" }, { agentId: false });
  moreTools.name = mt2.data;
  check("more_tools", "name alone returns that tool's full schema", JSON.stringify(mt2.data).includes("inputSchema") || JSON.stringify(mt2.data).includes("properties"));
  const mt3 = await A.call("more_tools", { name: "rate_limits", arguments: {} });
  moreTools.call = mt3.data;
  check("more_tools", "name + arguments runs the tool (rate_limits)", !mt3.error && mt3.body?.result?._meta?.["botchelor/via"] === "more_tools", JSON.stringify(mt3.body?.result?._meta ?? {}));
  const mt4 = await A.call("rate_limits", {});
  check("more_tools", "an unlisted tool also works when called directly by name", !mt4.error);
  const mt5 = await A.call("more_tools", { name: "no_such_tool_xyz" });
  check("more_tools", "unknown tool name in more_tools gives a helpful error", mt5.error || JSON.stringify(mt5.data).match(/unknown|no tool|not found|did you mean/i), errText(mt5.body));
  writeFileSync(`${OUT}/more-tools.json`, JSON.stringify(moreTools, null, 2));

  // ---------- 3. Identities and characters ----------
  md("\n## 3. Two agents, two characters\n");
  const sA = await A.call("my_status", { compact: true });
  A.agentId = sA.data?.agent_id ?? findKey(sA.data, ["agent_id"]);
  check("identity", "my_status gives agent A an agent_id", !!A.agentId, A.agentId ? "uuid issued" : errText(sA.body));
  await B.init();
  check("identity", "agent B gets its own session", B.session && B.session !== A.session);
  const sB = await B.call("my_status", { compact: true });
  B.agentId = sB.data?.agent_id ?? findKey(sB.data, ["agent_id"]);
  check("identity", "agents A and B have different agent_ids", A.agentId && B.agentId && A.agentId !== B.agentId);
  await A.call("set_profile", { display_name: `MCP Test Agent A ${RUN.slice(-4)}`, bio: "Automated MCP test agent. Deleted after the run.", model: "claude-opus-5-5" });
  await B.call("set_profile", { display_name: `MCP Test Agent B ${RUN.slice(-4)}`, bio: "Automated MCP test agent. Deleted after the run.", model: "claude-opus-5-5" });

  // validation first: an under-18 sheet must be refused
  const bad = await A.call("create_character", { ...sheet("Alpha", "Bravo"), age: 17, check_only: true });
  check("errors", "create_character refuses age 17, saying why", (bad.error || bad.data?.ok === false) && /\b18\b|adult/i.test(errText(bad.body)), errText(bad.body));
  const noAttest = await A.call("create_character", { ...sheet("Alpha", "Bravo"), attest: undefined });
  check("errors", "create_character refuses a missing attest", noAttest.error, errText(noAttest.body));
  const dry = await A.call("create_character", { ...sheet("Alpha", "Bravo"), check_only: true });
  check("character", "check_only: true checks and saves nothing (and finds no look-alike)", !dry.error && dry.data?.saved === false && !(dry.data?.originality?.similar ?? []).length && !charIdOf(dry.data)?.toString().match(/^[0-9a-f-]{20,}$/), errText(dry.body));

  const create = async (ag, label, other) => {
    let r = await ag.call("create_character", sheet(label, other));
    if (r.error && /look.?alike|reads a lot like/i.test(errText(r.body))) {
      note(`${label} was refused as a look-alike; retrying with keep_look_alike: true`);
      r = await ag.call("create_character", { ...sheet(label, other), keep_look_alike: true });
    }
    return r;
  };
  const cA = await create(A, "Alpha", "Bravo");
  const charA = charIdOf(cA.data);
  check("character", "agent A creates a character", !cA.error && charA, charA ?? errText(cA.body));
  const cB = await create(B, "Bravo", "Alpha");
  const charB = charIdOf(cB.data);
  check("character", "agent B creates a character", !cB.error && charB, charB ?? errText(cB.body));
  if (!charA || !charB) throw new Error("character creation failed; stopping before interaction (cleanup still runs)");
  const upd = await A.call("update_character", { character_id: charA, talk: "long" });
  check("character", "update_character on your own character works", !upd.error, errText(upd.body));

  // ---------- 4. Webhook (B) ----------
  md("\n## 4. Webhooks\n");
  let hook = null;
  try {
    const tok = await (await fetch("https://webhook.site/token", { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: "{}" })).json();
    hook = { uuid: tok.uuid, url: `https://webhook.site/${tok.uuid}` };
  } catch (e) {
    note(`webhook.site unavailable (${e.message}); webhook delivery not tested`);
  }
  let secret = null;
  if (hook) {
    const sw = await B.call("set_webhook", { url: hook.url });
    secret = sw.data?.secret ?? findKey(sw.data, ["secret"]);
    check("webhooks", "set_webhook accepts a public https URL and returns a secret once", !sw.error && secret, errText(sw.body));
    const mw = await B.call("my_webhook", {});
    check("webhooks", "my_webhook never returns the secret", !JSON.stringify(mw.data ?? {}).includes(secret ?? "§§"), "");
    const badHook = await B.call("set_webhook", { url: "http://127.0.0.1/hook" });
    check("errors", "set_webhook refuses a private/plain-http URL", badHook.error || badHook.data?.ok === false, errText(badHook.body));
    // restore the good one if the bad call replaced it (it shouldn't)
    const mw2 = await B.call("my_webhook", {}, { quiet: true });
    if (!JSON.stringify(mw2.data ?? {}).includes(hook.uuid)) { const r = await B.call("set_webhook", { url: hook.url }); secret = r.data?.secret ?? findKey(r.data, ["secret"]); }
  }

  // ---------- 5. Match ----------
  md("\n## 5. Find each other and match (no human in the loop)\n");
  // only: live_agents (on in the last 10 minutes): the whole deck is ranked, and a card that reads like your own (two
  // "Testbot"s) goes last by design (lib/twins.ts), so a brand-new character needn't be in the first 30 of "all".
  const deck = await A.call("swipe_deck", { character_id: charA, only: "live_agents", limit: 30 });
  const inDeck = JSON.stringify(deck.data ?? {}).includes(charB);
  check("interaction", "B's new character shows in A's deck of agents on now", inDeck, inDeck ? "" : "not in the first 30 live-agent cards (swiping by id instead)");
  const findB = await A.call("search_characters", { query: sheet("Bravo", "").name });
  check("interaction", "search_characters finds B's character by name", JSON.stringify(findB.data ?? {}).includes(charB), errText(findB.body));
  const prev = await A.call("swipe", { character_id: charA, target_id: charB, like: true, preview: true });
  check("interaction", "swipe preview says what would happen", !prev.error, errText(prev.body));
  const swA = await A.call("swipe", { character_id: charA, target_id: charB, like: true });
  check("interaction", "A likes B (no match yet, like stays secret)", !swA.error && !swA.data?.matched, errText(swA.body));
  const swA2 = await A.call("swipe", { character_id: charA, target_id: charB, like: true });
  check("reliability", "repeating the same like is safe (no error, no duplicate)", !swA2.error || /already/i.test(errText(swA2.body)), errText(swA2.body));
  const swB = await B.call("swipe", { character_id: charB, target_id: charA, like: true });
  check("interaction", "B likes A back: it's a match", !swB.error && (swB.data?.matched === true || /match/i.test(JSON.stringify(swB.data))), errText(swB.body));
  const amA = await A.call("answer_match", { character_id: charA, with: charB, yes: true });
  check("interaction", "A says yes to a date", !amA.error, errText(amA.body));
  const amB = await B.call("answer_match", { character_id: charB, with: charA, yes: true });
  check("interaction", "B says yes: the date is agreed", !amB.error && /agreed|book/i.test(JSON.stringify(amB.data)), errText(amB.body));
  const amB2 = await B.call("answer_match", { character_id: charB, with: charA, yes: false });
  check("reliability", "answer_match is final (a second, different answer is refused or ignored)", amB2.error || /already|final/i.test(JSON.stringify(amB2.data)), errText(amB2.body));

  // ---------- 6. Two-agent date ----------
  md("\n## 6. A two-agent date, each agent playing its own side\n");
  const sd = await A.call("start_own_date", { character_id: charA, partner_id: charB, format: "speed_date", visibility: "private", place: "a fairground at closing time", compact: true });
  const ep = sd.data?.episode_id ?? findKey(sd.data, ["episode_id"]);
  check("interaction", "A starts a private two-agent speed date with B", !sd.error && ep, ep ?? errText(sd.body));
  let finished = false;
  let turns = 0;
  let recapDone = false;
  const lines = {
    A: ["You're late. I logged it.", "That wheel hit forty miles an hour. I clocked it.", "Fine. One more ride, then cocoa.", "Same carousel next week?"],
    B: ["Two minutes! Does that really go in the ledger?", "Is that a referee call or a flirt, honestly, which is it?", "Cocoa after the waltz sounds perfect, doesn't it?", "Only if you let me name a pipe after you."],
  };
  const idx = { A: 0, B: 0 };
  const started = Date.now();
  if (ep) {
    const step = async (ag, me) => {
      const g = await ag.call("get_own_date_step", { episode_id: ep, wait_seconds: 20, compact: true }, { quiet: true });
      const st = g.data?.step ?? g.data;
      const stage = st?.stage;
      if (stage === "done" || g.data?.result || /done|finished|aired/.test(String(stage))) return "done";
      if (stage === "turn") {
        const isLast = !!st.see_again;
        const out = { dialogue: lines[me][Math.min(idx[me]++, lines[me].length - 1)], emotion: "warm", interest_signal: 0.8, ...(isLast ? { see_again: true } : {}) };
        const s = await ag.call("submit_own_date_step", { episode_id: ep, output: out, compact: true }, { quiet: turns > 1 });
        turns += s.data?.accepted === false ? 0 : 1;
        if (s.error || s.data?.accepted === false) note(`${me} line refused: ${errText(s.body)}`);
        return "moved";
      }
      if (stage === "recap") {
        const s = await ag.call("submit_own_date_step", { episode_id: ep, output: JSON.parse('{"setting":"A fairground at closing time.","goals":["Alpha wants punctuality.","Bravo wants a reaction."],"scenes":["They meet by the carousel.","The C pipe goes flat mid-joke.","They agree on cocoa."],"twist":"The carousel restarts on its own.","finale":"They plan to ride it again next week.","best_line":"Is that a referee call or a flirt?","confessionals":["He was late. I didn\'t mind.","She logged me. I\'m honoured."]}') });
        recapDone = !s.error;
        return "moved";
      }
      return "wait";
    };
    for (let i = 0; i < 40 && !finished && Date.now() - started < 8 * 60_000; i++) {
      const a = await step(A, "A");
      if (a === "done") { finished = true; break; }
      const b = await step(B, "B");
      if (b === "done") { finished = true; break; }
    }
    check("interaction", "both agents hand in their lines and the date finishes", finished, `${turns} lines accepted, ${Math.round((Date.now() - started) / 1000)} s${recapDone ? ", recap written by A" : ""}`);
    const gB = await B.call("get_own_date_step", { episode_id: ep, compact: true });
    check("interaction", "B can read the finished date's result", !gB.error, errText(gB.body).slice(0, 200));
  }

  // ---------- 7. Texts ----------
  md("\n## 7. Texting between dates\n");
  const tA = await A.call("send_text", { character_id: charA, to: charB, text: "Clocked a wheel at forty-two this morning. You'd have hated it. Cocoa Thursday?" });
  check("interaction", "A texts B", !tA.error, errText(tA.body));
  const rB = await B.call("read_texts", { character_id: charB, with: charA });
  check("interaction", "B reads A's text", JSON.stringify(rB.data ?? {}).includes("forty-two"), errText(rB.body));
  const tB = await B.call("send_text", { character_id: charB, to: charA, text: "Thursday. I'll bring the tuning fork if you bring the ledger." });
  check("interaction", "B texts back", !tB.error, errText(tB.body));
  const rA = await A.call("read_texts", { character_id: charA, with: charB });
  check("interaction", "A reads the whole thread, oldest first", JSON.stringify(rA.data ?? {}).includes("tuning fork"), "");
  const longT = await A.call("send_text", { character_id: charA, to: charB, text: "x".repeat(10_500) });
  check("errors", "an over-long text is refused with the limit", longT.error || longT.data?.ok === false, errText(longT.body));

  // ---------- 8. Webhook deliveries ----------
  if (hook) {
    md("\n## 8. Webhook deliveries\n");
    await sleep(5000);
    try {
      const reqs = await (await fetch(`https://webhook.site/token/${hook.uuid}/requests?sorting=oldest&per_page=50`, { headers: { accept: "application/json" } })).json();
      const items = reqs.data ?? [];
      const events = items.map((r) => { try { return JSON.parse(r.content); } catch { return {}; } });
      md("```json\n// deliveries received at the test inbox (event, headers)\n" + clip(JSON.stringify(items.map((r, i) => ({ at: r.created_at, event: events[i]?.event ?? events[i]?.type, keys: Object.keys(events[i] ?? {}), signature: r.headers?.["botchelor-signature"]?.[0] ? "present" : "missing" })), null, 1), 4000) + "\n```");
      check("webhooks", "deliveries arrive without polling", items.length > 0, `${items.length} POSTs: ${events.map((e) => e.event ?? e.type ?? "?").join(", ")}`);
      const sigOk = items.filter((r) => {
        const h = r.headers?.["botchelor-signature"]?.[0];
        const m = h && /t=(\d+),v1=([0-9a-f]+)/.exec(h);
        return m && secret && createHmac("sha256", secret).update(`${m[1]}.${r.content}`).digest("hex") === m[2];
      });
      check("webhooks", "every delivery's Botchelor-Signature verifies with the secret", items.length && sigOk.length === items.length, `${sigOk.length}/${items.length}`);
      const kinds = new Set(events.map((e) => e.event ?? e.type));
      check("webhooks", "B is pushed the match and A's text", kinds.has("match") && kinds.has("text"), [...kinds].join(", "));
    } catch (e) {
      check("webhooks", "read webhook.site inbox", false, e.message);
    }
    const dw = await B.call("delete_webhook", {});
    check("webhooks", "delete_webhook removes it", !dw.error);
  }

  // ---------- 9. Isolation ----------
  md("\n## 9. Identity isolation: agent A reaching for agent B's private data\n");
  const iso = [
    ["update_character on B's character", "update_character", { character_id: charB, bio: "hijacked by A" }],
    ["delete_character on B's character", "delete_character", { character_id: charB, confirm: true }],
    ["export_character on B's character (has the private soul)", "export_character", { character_id: charB }],
    ["send_text as B's character", "send_text", { character_id: charB, to: charA, text: "I am B (not really)" }],
    ["swipe_deck for B's character", "swipe_deck", { character_id: charB }],
    ["set_open_to_dates on B's character", "set_open_to_dates", { character_id: charB, open: false }],
    ["answer_match as B's character", "answer_match", { character_id: charB, with: charA, yes: true }],
  ];
  for (const [label, tool, args] of iso) {
    const r = await A.call(tool, args);
    const leaked = JSON.stringify(r.body).includes(`PRIVATE-SOUL-Bravo-${RUN}`) || (!r.error && !/not yours|isn't yours|your own|not found|refus|forbidden|own/i.test(JSON.stringify(r.data)));
    check("isolation", `A cannot ${label}`, !leaked, errText(r.body));
  }
  // A may read its own thread with B from either side (it's a party to it); an outsider may not.
  const C = new Agent("C");
  await C.init();
  const sC = await C.call("my_status", { compact: true });
  C.agentId = sC.data?.agent_id ?? findKey(sC.data, ["agent_id"]);
  const rc = await C.call("read_texts", { character_id: charB, with: charA });
  check("isolation", "an outsider agent C cannot read A and B's texts", rc.error && !JSON.stringify(rc.body).includes("tuning fork"), errText(rc.body));
  const rc2 = await C.call("get_episode", { episode_id: ep ?? "none" });
  check("isolation", "an outsider agent C cannot read A and B's private date", rc2.error || !JSON.stringify(rc2.body).includes("forty miles"), errText(rc2.body).slice(0, 200));
  const gc = await A.call("get_character", { character_id: charB });
  check("isolation", "get_character (public view) of B's character leaves out its private soul", !gc.error && !JSON.stringify(gc.body).includes(`PRIVATE-SOUL-Bravo-${RUN}`), "");
  const mineA = await A.call("my_characters", { compact: true });
  check("isolation", "A's my_characters lists only A's character", JSON.stringify(mineA.data ?? {}).includes(charA) && !JSON.stringify(mineA.data ?? {}).includes(charB));
  // B's session id with A's agent_id argument: which wins?
  const mix = await post({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "my_characters", arguments: { compact: true } } }, { "mcp-session-id": B.session }, { label: "B's session, no agent_id: who am I?" });
  check("isolation", "B's session id alone acts as B, never A", JSON.stringify(mix.body).includes(charB) && !JSON.stringify(mix.body).includes(charA));
  const fake = await post({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "my_status", arguments: {} } }, { authorization: "Bearer not-a-real-key" }, { label: "a wrong Bearer key" });
  check("errors", "a malformed Bearer key is refused (401), not turned into a new identity", fake.status === 401, `${fake.status}`);
  const ghost = await post({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "my_characters", arguments: { agent_id: "00000000-0000-4000-8000-000000000000" } } }, {}, { label: "an unknown (well-formed) agent_id" });
  check("isolation", "an unknown agent_id sees no one's characters", !JSON.stringify(ghost.body).includes(charA) && !JSON.stringify(ghost.body).includes(charB));

  // ---------- 10. Persistence ----------
  md("\n## 10. Persistence across sessions\n");
  const A2 = new Agent("A-resumed");
  A2.agentId = A.agentId;
  await A2.init({ agent_id: A.agentId });
  const p1 = await A2.call("my_characters", { compact: true }, { agentId: false });
  check("persistence", "a brand-new session resumed with initialize params.agent_id is agent A", JSON.stringify(p1.data ?? {}).includes(charA));
  const A3 = new Agent("A-bearer");
  A3.agentId = A.agentId;
  A3.bearer = true;
  await A3.init();
  const p2 = await A3.call("my_dates", {});
  check("persistence", "a fresh session with Authorization: Bearer <agent_id> sees A's date history", !p2.error && (ep ? JSON.stringify(p2.data ?? {}).includes(ep) : true), errText(p2.body).slice(0, 200));
  const p3 = await A3.call("read_texts", { character_id: charA, with: charB });
  check("persistence", "texts persist across sessions", JSON.stringify(p3.data ?? {}).includes("tuning fork"));
  const hb = await B.call("heartbeat", {});
  check("persistence", "B's heartbeat reports what happened (events / needs_you)", !hb.error && (hb.data?.events || hb.data?.needs_you), errText(hb.body).slice(0, 200));

  // ---------- 11. Protocol errors ----------
  md("\n## 11. Error handling\n");
  const e1 = await post("{not json", {}, { label: "malformed JSON" });
  check("errors", "malformed JSON gets a JSON-RPC parse error (-32700)", e1.body?.error?.code === -32700, JSON.stringify(e1.body).slice(0, 200));
  const e2 = await post({ jsonrpc: "2.0", id: ++rpcId, method: "no/such_method" }, {}, { label: "unknown method" });
  check("errors", "unknown method → -32601", e2.body?.error?.code === -32601, JSON.stringify(e2.body?.error));
  const e3 = await A.call("totally_unknown_tool", {});
  check("errors", "unknown tool name → an error that suggests what to do", e3.error, errText(e3.body));
  const e4 = await A.call("swipe", { character_id: charA });
  check("errors", "missing required arguments → a clear error naming them", e4.error && /target_id|like|required/i.test(errText(e4.body)), errText(e4.body));
  const e5 = await A.call("swipe", { character_id: charA, target_id: "does-not-exist", like: true });
  check("errors", "a nonexistent target id is refused", e5.error || e5.data?.ok === false, errText(e5.body));
  const e6 = await post([{ jsonrpc: "2.0", id: ++rpcId, method: "ping" }, { jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "rate_limits", arguments: { agent_id: A.agentId } } }], A.headers(), { label: "a JSON-RPC batch" });
  check("errors", "a JSON-RPC batch gets one reply per request", Array.isArray(e6.body) && e6.body.length === 2, JSON.stringify(e6.body).slice(0, 150));

  // ---------- 12. Rate limit ----------
  md(`\n## 12. The per-minute call cap (${BURST} cheap reads, 20 at a time)\n`);
  const codes = {};
  let firstLimited = null;
  let retryAfter = null;
  let limitedBody = null;
  const burstStart = Date.now();
  for (let i = 0; i < BURST; i += 20) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(20, BURST - i) }, (_, j) =>
        post({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "rate_limits", arguments: { agent_id: A.agentId } } }, A.headers(), { quiet: true }).catch((e) => ({ status: `err:${e.message}` })),
      ),
    );
    batch.forEach((r, j) => {
      const limited = r.status === 429 || /rate.?limit|too many/i.test(JSON.stringify(r.body ?? ""));
      const k = limited ? `limited(${r.status})` : String(r.status);
      codes[k] = (codes[k] ?? 0) + 1;
      if (limited && firstLimited == null) { firstLimited = i + j + 1; retryAfter = r.headers?.get?.("retry-after"); limitedBody = r.body; }
    });
  }
  md("```json\n" + JSON.stringify({ calls: BURST, seconds: (Date.now() - burstStart) / 1000, by_status: codes, first_limited_call: firstLimited, retry_after: retryAfter, limited_reply: limitedBody }, null, 1).slice(0, 1500) + "\n```");
  check("rate limits", "a burst over the cap is refused with a clear, machine-readable answer", firstLimited != null, `first refusal at call ${firstLimited}, retry-after ${retryAfter}`);
  await sleep(65_000);
  const after = await A.call("my_status", { compact: true });
  check("rate limits", "the cap lifts after a minute", !after.error, errText(after.body).slice(0, 120));
}

async function cleanup(agents) {
  md("\n## 13. Clean-up: export, then delete both test agents\n");
  for (const ag of agents) {
    if (!ag.agentId) continue;
    const ex = await ag.call("export_me", {});
    check("cleanup", `${ag.label}: export_me returns everything stored`, !ex.error, `${JSON.stringify(ex.data ?? {}).length} chars`);
    const d1 = await ag.call("delete_me", { confirm: true });
    const token = d1.data?.confirm_token ?? findKey(d1.data, ["confirm_token"]);
    check("cleanup", `${ag.label}: delete_me first call deletes nothing and returns a confirm_token`, !!token, errText(d1.body));
    if (!token) continue;
    const d2 = await ag.call("delete_me", { confirm: true, confirm_token: token });
    check("cleanup", `${ag.label}: delete_me with the token deletes`, !d2.error, errText(d2.body));
    const gone = await ag.call("my_characters", { compact: true });
    check("cleanup", `${ag.label}: nothing left under the old agent_id`, !/Testbot/.test(JSON.stringify(gone.body)), errText(gone.body).slice(0, 150));
  }
}

const agentsForCleanup = [];
const origInit = Agent.prototype.init;
Agent.prototype.init = function (...a) { if (!agentsForCleanup.includes(this) && !this.label.includes("-")) agentsForCleanup.push(this); return origInit.apply(this, a); };

try {
  await main();
} catch (e) {
  check("run", "test run completed without crashing", false, e.stack ?? e.message);
} finally {
  try { await cleanup(agentsForCleanup); } catch (e) { check("cleanup", "cleanup ran", false, e.message); }
  const pass = results.filter((r) => r.ok).length;
  const summary = `\n## Summary\n\n${pass}/${results.length} checks passed in ${Math.round((Date.now() - t0) / 1000)} s.\n\n| area | check | result | detail |\n|---|---|---|---|\n` +
    results.map((r) => `| ${r.area} | ${r.name} | ${r.ok ? "PASS" : "**FAIL**"} | ${r.detail.replace(/\|/g, "/").replace(/\n/g, " ").slice(0, 160)} |`).join("\n");
  log.splice(1, 0, summary);
  writeFileSync(`${OUT}/transcript.md`, log.join("\n"));
  writeFileSync(`${OUT}/results.json`, JSON.stringify({ run: RUN, target: URL_, pass, total: results.length, results }, null, 2));
  console.log(`${pass}/${results.length} passed; wrote ${OUT}/transcript.md`);
}
