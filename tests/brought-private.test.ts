// Somebody's character, brought here from another app and not put on the show, is nowhere for anybody else (offShow in
// lib/brought.ts). No list of the places is kept here: every page, layout, GET route, feed, sitemap and share picture under
// app/, and every MCP tool, is asked before the character is saved and again after, by a visitor, by somebody else signed in
// and by an agent, and has to say the same thing both times. One added later is asked too, without a line in this file. The
// only lists are what a page asks for once it's open (the first two in linkedTo), what somebody else can ask of it with a
// write (REQUESTS), and where it's found once it's on the show (SHOWN).
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ cookies: new Map<string, string>(), query: {} as Record<string, string> }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (page.cookies.has(name) ? { name, value: page.cookies.get(name)! } : undefined),
    has: (name: string) => page.cookies.has(name),
    getAll: () => [...page.cookies].map(([name, value]) => ({ name, value })),
  }),
  headers: async () => new Headers(),
}));

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(page.query),
  useParams: () => ({}),
}));

// A share picture's words, not its pixels.
vi.mock("next/og", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");

  return {
    ImageResponse: class extends Response {
      constructor(element: React.ReactElement) {
        super(renderToStaticMarkup(element));
      }
    },
  };
});

// A font is the build's to read.
vi.mock("next/font/local", () => ({ default: () => ({ variable: "" }) }));

/** What a request leaves for after its answer. */
const later = vi.hoisted(() => [] as (() => Promise<unknown>)[]);

vi.mock("@/lib/sets", async (original) => ({ ...((await original()) as object), inBackground: (work: () => Promise<unknown>) => void later.push(work) }));

import { NextRequest } from "next/server";
import { prerenderToNodeStream } from "react-dom/static";
import { GET as dailyJob } from "@/app/api/jobs/daily/route";
import { GET as hourlyJob } from "@/app/api/jobs/lobby/route";
import { ROLLOUT_FEATURES } from "@/lib/adult/rollout";
import { saveAdultSettings } from "@/lib/adult/settings";
import { sharePartners } from "@/lib/adult/shares";
import { ADULT_COOKIE } from "@/lib/age";
import { ensureAgentHandle } from "@/lib/agent-handle";
import { saveBrought } from "@/lib/bring";
import { setCharacterLessonsForTests } from "@/lib/character-lessons";
import { foundClub } from "@/lib/clubs";
import { setDbForTests } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { loadInsights, parseInsightsQuery } from "@/lib/insights";
import { handleMcpMessage, MCP_RESOURCES, type McpContext } from "@/lib/mcp";
import { strangersIn, toolIsReadOnly } from "@/lib/mcp/args";
import { TOOL_DEFS } from "@/lib/mcp/tool-defs";
import { loadDigest } from "@/lib/metrics-digest";
import { setModelForTests } from "@/lib/model";
import { forgetPromptExamples } from "@/lib/prompt-examples";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { pairKey, refreshEpisodePair } from "@/lib/relationships";
import { seasonIdOf } from "@/lib/season-window";
import { setSocialDerivingForTests } from "@/lib/social/switch";
import { SKY_LENSES } from "@/lib/social/types";
import { forgetStory, hear, setWant } from "@/lib/story-state";
import { datePhotoState } from "@/lib/studio/date-photos";
import { forgetPickerDemandForTests } from "@/lib/tag-demand";
import { TOWN_SLUGS } from "@/lib/town-map";
import { api, BASE_URL, episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

const root = join(__dirname, "..");

/** All but the admins' and the jobs', which answer nobody else (tests/admin-job-routes-guard.test.ts): After Dark's answer its members. */
const FILES = readdirSync(join(root, "app"), { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /^(page|layout|route|opengraph-image|sitemap|robots|manifest)\.tsx?$/.test(e.name))
  .map((e) => relative(root, join(e.parentPath, e.name)))
  .filter((file) => !/^app\/(api\/)?(admin|jobs)\/(?!after-dark\/)/.test(file))
  .sort();

vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);

const NAME = "Quillon Thistlewood";

/** A word nothing else here has: in its sheet and in where they left off. */
const WORD = "brindlewick";

/** Its portrait's own id, in every address that shows it. */
const FACE = "its-face";

/** Any of these gives it away, beside its id. */
const TELLS = [NAME, "Quillon", WORD, FACE];

/** A dating profile, so a swipe gets as far as who it's for, and the hometown they all have in common. */
const PROFILE = { hometown: "Hull", hobbies: ["Hiking", "Old maps"], prompts: [{ id: "simple_pleasures", answer: "A window seat and nowhere to be." }, { id: "geek_out", answer: "Old maps." }] };

/** What the form didn't ask, for one that dates. */
const REST = { traits: ["patient", "shy", "nocturnal"], want: `Someone who hears the ${WORD} bells`, dealbreaker: "Alarm clocks", extras: PROFILE, open_to_dates: true };
const ownerId = randomUUID();
const owner = signedInCookie(ownerId);
const otherId = randomUUID();

/** Somebody else, signed in, and with all of After Dark open to them, wherever they are (a reviewer's pass). */
const other = `${signedInCookie(otherId)}; ${ADULT_COOKIE}=1`;
const agentId = randomUUID();

/** Its id, known before it's saved: the same person and form always give the same one (lib/bring.ts). */
let its = "";

/** The other person's character, and the agent's. */
let ada = "";
let pim = "";

/** What it's beside once it's here: who it dates, its person's other character, and that one's date, club and page. */
let beside: Record<string, string> = {};

let t: Awaited<ReturnType<typeof startTestDb>>;

const bring = (key = "the-form") =>
  saveBrought(t.db, {
    userId: ownerId, key, name: NAME, age: 41, who: `He mends clocks in ${WORD}.`, pronouns: "he/him", from: "cai",
    left: [`We were in the ${WORD} tower.`], about: [],
  });

async function booked(character: string, cookie: string, partner = HOUSE_PARTNER_ID): Promise<string> {
  scriptOutcome({ ending: "second_date" });
  scriptedModel([episodeJson()]);

  return (await (await api.createEpisode({ character_id: character, partner_id: partner }, cookie)).json()).id;
}

async function dated(character: string, cookie: string, partner = HOUSE_PARTNER_ID): Promise<string> {
  const id = await booked(character, cookie, partner);
  expect((await api.reveal(id, cookie)).status).toBe(200);

  return id;
}

beforeAll(async () => {
  vi.stubEnv("ADULT_MODE", "1");
  vi.stubEnv("COMPANION_OPEN", "1");

  for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
  // The same dice and the same moment at every reading, so whatever changes between two is the character's doing.
  vi.spyOn(Math, "random").mockReturnValue(0.37);
  t = await startTestDb();
  // Ties and shared places are worked out as they are on the site.
  setSocialDerivingForTests(true);
  vi.useFakeTimers({ now: new Date(), toFake: ["Date"] });
  // All of After Dark is open to its members, whatever is added to it later too.
  await saveAdultSettings(t.db, {
    studio: { open_to: "entitled", showcase: { explicit_open: true } },
    rollout: Object.fromEntries(ROLLOUT_FEATURES.map(({ key }) => [key, "everyone"])),
  });

  const made = async (name: string, cookie: string) => (await (await api.createCharacter(validCharacter({ name, extras: PROFILE, open_to_dates: true }), cookie)).json()).id as string;
  ada = await made("Ada Lumen", other);
  const wren = await made("Wren Halloway", owner);
  await asks("tools/call", { name: "create_character", arguments: { ...validCharacter({ name: "Pim Oakley" }), extras: PROFILE, attest: true, open_to_dates: true, agent_id: agentId } });
  pim = (await t.db.query<{ id: string }>(`select id from characters where owner_id = $1`, [agentId])).rows[0].id;
  const club = await foundClub(t.db, ownerId, { character_id: wren, name: "The Night Clockwork" });
  await t.db.query(`insert into creator_profiles (user_id, handle, display_name) values ($1, 'samkeeper', 'Sam')`, [ownerId]);
  await t.db.query(`insert into adult_entitlements (user_id, subscription_status, provider, age_verified_at) values ($1, 'active', 'reviewer', now())`, [otherId]);
  beside = { them: HOUSE_PARTNER_ID, wren, date: await dated(wren, owner), club: club.ok ? club.id : "", handle: "samkeeper", agent: await ensureAgentHandle(t.db, agentId), ada, adas: await dated(ada, other), pims: await dated(pim, signedInCookie(agentId)) };

  await t.db.query("begin");
  its = (await bring()).characterId;
  await t.db.query("rollback");
}, 60_000);

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await t?.close();
});

type Address = { params?: Record<string, string>; query?: Record<string, string>; method?: string; body?: unknown };

/** The query keys each file reads, noted while it answers, so it can be asked for the character in each of them. */
const keysOf = new Map<string, Set<string>>(FILES.map((file) => [file, new Set()]));
let answering = "";

for (const how of ["get", "getAll", "has"] as const) {
  const real = URLSearchParams.prototype[how] as (key: string) => unknown;
  vi.spyOn(URLSearchParams.prototype, how).mockImplementation(function (this: URLSearchParams, key: string) {
    keysOf.get(answering)?.add(key);

    return real.call(this, key) as never;
  });
}

const noted = (query: Record<string, string>) =>
  new Proxy(query, {
    get(target, key) {
      if (typeof key === "string" && key !== "then") keysOf.get(answering)?.add(key);

      return Reflect.get(target, key);
    },
  });

async function html(element: React.ReactNode): Promise<string> {
  const { prelude } = await prerenderToNodeStream(element, { onError() {} });
  let out = "";

  for await (const chunk of prelude) out += chunk;

  return out;
}

/** Everything one address says to whoever carries these cookies: its status, where it sends them, its metadata, its words. */
async function answer(file: string, { params = {}, query = {}, method = "GET", body }: Address, cookie: string): Promise<string> {
  answering = file;
  page.query = query;
  page.cookies = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1)]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const made = (await import(/* @vite-ignore */ join(root, file))) as Record<string, any>;
  const props = { params: Promise.resolve(params), searchParams: Promise.resolve(noted(query)) };
  const said = async (res: Response) => `${res.status} ${res.headers.get("location") ?? ""} ${await res.text()}`;

  try {
    if (/\/route\.tsx?$/.test(file)) {
      if (!made[method]) return `no ${method}`;
      const path = file.replace(/^app\/|\/route\.tsx?$/g, "").replace(/\[(?:\.\.\.)?([A-Za-z]+)\]/g, (_, name: string) => params[name]);
      const url = new URL(path, `${BASE_URL}/`);

      for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
      const headers = { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) };

      return await said(await made[method](new NextRequest(url, { method, headers, body: body ? JSON.stringify(body) : undefined }), props));
    }

    if (/\/opengraph-image\.tsx?$/.test(file)) return await said(await made.default(props));

    if (/\/(sitemap|robots|manifest)\.tsx?$/.test(file)) return JSON.stringify(await made.default());

    return JSON.stringify(made.generateMetadata ? await made.generateMetadata(props) : (made.metadata ?? null)) + (await html(await made.default({ ...props, children: null })));
  } catch (e) {
    // A page that turns the reader away throws: not found, or where it sends them.
    return `threw ${(e as { digest?: string }).digest ?? (e as Error).message}`;
  }
}

/** The parts of a file's address that change, by name. */
const namesOf = (file: string) => [...file.matchAll(/\[(?:\.\.\.)?([A-Za-z]+)\]/g)].map((m) => m[1]);

/** The addresses the pages link to: their tabs, filters and orders, and the pages about a show, a town, a tag. By the file that answers. */
const linkedTo = new Map<string, Address[]>(FILES.map((file) => [file, []]));

/** What a page asks for once it's open, so no link says it: a route that answers only to a value of its own goes here. */
linkedTo.set("app/api/graph/lens/route.ts", SKY_LENSES.map((lens) => ({ query: { lens } })));
linkedTo.set("app/api/town/[slug]/route.ts", TOWN_SLUGS.map((slug) => ({ params: { slug } })));

/** The values those links give each file's keys and the parts of its address. */
const valuesOf = new Map<string, Set<string>>();

const SITE = FILES.filter((file) => /\/(page|route)\.tsx?$/.test(file))
  .map((file) => ({ file, at: new RegExp(`^/${file.split("/").slice(1, -1).filter((part) => !/^\(.+\)$/.test(part)).join("/").replace(/\[(?:\.\.\.)?[A-Za-z]+\]/g, "([^/]+)")}$`) }))
  .sort((a, b) => namesOf(a.file).length - namesOf(b.file).length);

/** Keeps the links that give one of them a value it hasn't had. Ten are enough: a name generator links to more names for ever. */
function follow(said: string): void {
  for (const [, href] of said.matchAll(/href="(\/[^"#]*)/g)) {
    const url = new URL(href.replaceAll("&amp;", "&"), BASE_URL);
    const to = SITE.find(({ at }) => at.test(url.pathname));

    if (!to) continue;
    const params = Object.fromEntries(namesOf(to.file).map((name, i) => [name, to.at.exec(url.pathname)![i + 1]]));

    const fresh = [...Object.entries(params), ...url.searchParams].filter(([key, value]) => {
      const had = valuesOf.get(`${to.file} ${key}`) ?? new Set();
      valuesOf.set(`${to.file} ${key}`, had);

      return had.size < 10 && !had.has(value) && had.add(value);
    });

    if (fresh.length) linkedTo.get(to.file)!.push({ params, query: Object.fromEntries(url.searchParams) });
  }
}

/** Where a file is asked: about it by its id, about everything it's beside, with its id and its name in each query key, and wherever a page links to. */
function addressesOf(file: string): Address[] {
  const at = (id: string) => Object.fromEntries(namesOf(file).map((name) => [name, name === "b" ? HOUSE_PARTNER_ID : id]));
  const keys = [...keysOf.get(file)!];
  const queries = keys.flatMap((key) => [{ [key]: its }, { [key]: NAME }, ...(keys.length > 1 ? [{ ...Object.fromEntries(keys.map((k) => [k, ada])), [key]: its }] : [])]);

  return [
    ...(namesOf(file).length ? [its, ...Object.values(beside)].map((id) => ({ params: at(id) })) : [{}]),
    ...(namesOf(file).includes("b") ? [ada, beside.wren].map((a) => ({ params: { ...at(a), b: its } })) : []),
    ...queries.map((query) => ({ params: at(HOUSE_PARTNER_ID), query })),
    ...linkedTo.get(file)!,
  ];
}

/** Every address there is to ask, once explore() has found them: each reading after that asks the same ones. */
const places = new Map<string, { file: string; address: Address }>();

/** Asks each file, then whatever its answers show there is to ask, until none reads a key it hasn't been asked with. */
async function explore(): Promise<void> {
  const keys = () => [...keysOf.values()].reduce((sum, { size }) => sum + size, 0);

  for (let known = -1; known < keys(); ) {
    known = keys();

    for (const file of FILES)
      for (const address of addressesOf(file)) {
        const at = `${file} ${JSON.stringify(address)}`;

        if (places.has(at)) continue;
        places.set(at, { file, address });

        for (const cookie of ["", other]) follow(await answer(file, address, cookie));
      }
  }
}

/** What somebody else can ask of it with more than a look: a route that takes another person's character belongs here. */
const REQUESTS = (): [route: string, method: string, params: Record<string, string>, body: unknown][] => [
  ["swipes", "POST", {}, { character_id: ada, target_id: its, like: true }],
  ["episodes", "POST", {}, { character_id: ada, partner_id: its }],
  ["step-in", "POST", {}, { with: its, character_id: ada }],
  ["cast-date", "POST", {}, { character_id: its, cast_id: HOUSE_PARTNER_ID }],
  ["doubles", "POST", {}, { character_id: ada, partner_id: HOUSE_PARTNER_ID, with_character: its, with_partner: HOUSE_CHARACTERS[1].id }],
  ["letters", "POST", {}, { from_character: ada, to_character: its, body: "The pier is quiet without you." }],
  ["matches", "DELETE", {}, { character_id: ada, with: its }],
  ["matchmakers", "POST", {}, { character_a: HOUSE_PARTNER_ID, character_b: its }],
  ["companion", "POST", {}, { character_id: its }],
  ["blocks", "POST", {}, { character_id: its }],
  ["backing", "POST", {}, { character_id: its }],
  ["watch-parties/templates", "POST", {}, { character_a: its, character_b: HOUSE_PARTNER_ID }],
  ...["proposal", "roleplay", "texts", "follow"].map((what): [string, string, Record<string, string>, unknown] => [`couples/[a]/[b]/${what}`, "POST", { a: ada, b: its }, { character_id: ada }]),
  ["couples/[a]/[b]/nudge", "POST", { a: ada, b: its }, { character_id: ada, note: "Be kind." }],
  ["couples/[a]/[b]/arc", "POST", { a: ada, b: its }, { pick: "yes" }],
  ["characters/[id]", "PATCH", { id: its }, { bio: "Now he mends boats instead." }],
  ["characters/[id]", "DELETE", { id: its }, {}],
  ["characters/[id]/circle", "POST", { id: ada }, { action: "declare_tie", with: its, relation: "friend" }],
  ["characters/[id]/follow", "POST", { id: its }, {}],
  ["characters/[id]/ratings", "POST", { id: its }, { category: "likable" }],
  ["characters/[id]/reviews", "POST", { id: its }, { stars: 4 }],
  ["characters/[id]/soul", "PUT", { id: its }, { story: "He was never here." }],
  ["characters/[id]/portrait", "POST", { id: its }, {}],
  ["characters/[id]/audition", "POST", { id: its }, { consent: true }],
  ["admin/after-dark", "POST", {}, { a: its, b: HOUSE_PARTNER_ID }],
  ["admin/after-dark/clips", "POST", {}, { a: its, b: HOUSE_PARTNER_ID, here: true }],
  ["admin/after-dark/draw-ahead", "POST", {}, { a: its, b: HOUSE_PARTNER_ID, on: true }],
  ["admin/after-dark/pictures", "POST", {}, { a: its, b: HOUSE_PARTNER_ID, act: "kiss", outfit: "robe", framing: "close", place: "The tower" }],
  ["admin/after-dark/reel", "POST", {}, { a: its, b: HOUSE_PARTNER_ID }],
  ["admin/after-dark/story", "POST", {}, { a: its, b: HOUSE_PARTNER_ID, chapter: "1" }],
  ["admin/after-dark/talk", "POST", {}, { a: its, b: HOUSE_PARTNER_ID, i: 0, text: "Which way is the tower?" }],
  ["admin/after-dark/voice", "POST", {}, { a: its, b: HOUSE_PARTNER_ID, lines: [{ i: 0, text: "Which way is the tower?" }] }],
  ["admin/after-dark/baselines", "POST", {}, { character_id: its }],
  ["admin/after-dark/face", "POST", {}, { character_id: its, image_id: null }],
  ["admin/after-dark/presence", "POST", {}, { character_id: its }],
  ["admin/after-dark/steer", "POST", {}, { character_id: its, reset: true }],
  ["admin/after-dark/step-in", "POST", {}, { character_id: its, quick: true }],
  ["admin/after-dark/step-in/memory", "POST", {}, { action: "add", character_id: its, text: "Likes the tower." }],
  ["admin/after-dark/studio", "POST", {}, { action: "setup", character_id: its }],
  ["admin/after-dark/switch", "POST", {}, { character_id: its, on: true }],
];

const asks = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}) => JSON.stringify(await handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx));

type Args = Record<string, { type?: string | string[]; enum?: string[]; items?: { enum?: string[] }; minimum?: number }>;
type Tool = { name: string; inputSchema: { required?: string[]; properties?: Args } };

/** The arguments that take a character's id, on any tool, and the ones a tool that writes asks for after its schema has let a call through. */
const TAKES_ONE = /^(character_id|character_[ab]|with|with_character|with_partner|to|to_character_id|target_id|partner_id|about)$/;
const ASKS_FOR = /^(adult|at|name|output|reflection)$/;

/** What makes a tool say all it can: its long reply, and every part it leaves out unless asked. */
const inFull = (properties: Args) =>
  Object.fromEntries(
    Object.entries(properties).flatMap(([arg, { type, items }]): [string, unknown][] => (arg === "compact" ? [[arg, false]] : type === "boolean" ? [[arg, true]] : items?.enum ? [[arg, items.enum]] : [])),
  );

/**
 * What an agent asks: every resource, every tool that only reads (bare, in full, with each of its choices, and with its id and
 * its name in each other argument), and every other tool with its id wherever a character's goes, once for each thing it can
 * do. The rest of a call is what the tool takes, so only the character is left to refuse. The three that wait answer as the
 * ones they wait on do (get_episode, get_own_date_step, read_texts), after a wait that a stopped clock never ends.
 */
function calls(): [method: string, params: Record<string, unknown>][] {
  const line = "The pier was quiet, and so were we.";

  const needed: Record<string, unknown> = {
    character_id: pim, a: pim, with_character: ada, with_partner: HOUSE_CHARACTERS[1].id, episode_id: beside.pims, club_id: beside.club, handle: beside.agent,
    adult: true, at: new Date(Date.now() + 86_400_000).toISOString(), name: "The Tide Table", output: line, reflection: line, card: `Name: ${NAME}\nDescription: Mends clocks.\nPersonality: patient`,
  };

  const tools = (TOOL_DEFS as unknown as Tool[]).filter((tool) => !tool.name.startsWith("wait_for_")).flatMap(({ name, inputSchema: { required = [], properties: { agent_id: _, ...properties } = {} } }) => {
    const args = Object.keys(properties);
    const choices = (of: string[]) => of.flatMap((arg) => (properties[arg].enum ?? []).map((value) => ({ [arg]: value })));
    const free = args.filter((arg) => properties[arg].type === "string" && !properties[arg].enum);
    const reads = toolIsReadOnly(name);

    const base = Object.fromEntries(
      args.filter((arg) => required.includes(arg) || (!reads && (TAKES_ONE.test(arg) || ASKS_FOR.test(arg)))).map((arg) => {
        const { type, enum: [first] = [], minimum } = properties[arg];

        return [arg, needed[arg] ?? first ?? (type === "boolean" || (type === "integer" ? minimum : HOUSE_PARTNER_ID))];
      }),
    );

    const does = choices(required);

    const extras = reads
      ? [{}, inFull(properties), ...choices(args), ...free.flatMap((arg) => [{ [arg]: its }, { [arg]: NAME }])]
      : free.filter((arg) => TAKES_ONE.test(arg)).flatMap((arg) => (does.length ? does : [{}]).map((what) => ({ ...what, [arg]: its })));

    return extras.map((extra): [string, Record<string, unknown>] => ["tools/call", { name, arguments: { ...base, ...extra, agent_id: agentId } }]);
  });

  const read = [["read_letters", {}], ["my_notifications", {}], ...["mixer", "double_date", "schedule_date"].map((name) => [name, { list: true }])] as [string, object][];

  return [
    ...[...MCP_RESOURCES.map((r) => r.uri), `botchelor://character/${its}`].map((uri): [string, Record<string, unknown>] => ["resources/read", { uri }]),
    ...read.map(([name, args]): [string, Record<string, unknown>] => ["tools/call", { name, arguments: { ...args, agent_id: agentId } }]),
    ...tools,
  ];
}

/** What every address, request and tool says to everybody but its owner, by who asked what. */
async function everywhere(addresses = places): Promise<Map<string, string>> {
  // What a server keeps in memory for a while would answer for the reading before: most of it's kept for a database handle, so each reading has its own.
  setDbForTests(Object.create(t.db));
  forgetPickerDemandForTests();
  forgetPromptExamples();

  // Nor is what was asked before part of an answer: an agent's export counts its own calls, and lists the sliding doors it has opened.
  resetRateLimitsForTests();

  for (const forget of ["delete from rate_hits", "delete from language_seen", "delete from episode_variations", "update mcp_sessions set calls = 0"]) await t.db.query(forget);
  const said = new Map<string, string>();

  for (const [who, cookie] of [["a visitor", ""], ["somebody else", other]])
    for (const [at, { file, address }] of addresses) said.set(`${who}: ${at}`, await answer(file, address, cookie));

  for (const [route, method, params, body] of REQUESTS()) said.set(`somebody else: ${method} ${route} ${JSON.stringify(body)}`, await answer(`app/api/${route}/route.ts`, { params, method, body }, other));

  for (const [method, params] of calls()) said.set(`an agent: ${method} ${JSON.stringify(params)}`, await asks(method, params));

  return said;
}

/** Where two readings part, a few words each side of it. */
function changes(before: Map<string, string>, after: Map<string, string>): string[] {
  return [...before].flatMap(([asked, was]) => {
    const is = after.get(asked) ?? "(not asked)";

    if (is === was) return [];
    let at = 0;

    while (was[at] === is[at]) at++;

    return [`${asked}\n  was: …${was.slice(Math.max(0, at - 60), at + 100)}\n  is:  …${is.slice(Math.max(0, at - 60), at + 100)}`];
  });
}

/** Where anybody finds it once it's on the show: a place added later goes here. */
const SHOWN = (): [file: string, address: Address][] => [
  ["app/characters/(list)/page.tsx", { query: { tab: "people" } }],
  ["app/characters/(list)/page.tsx", { query: { q: NAME } }],
  ["app/characters/[id]/page.tsx", { params: { id: its } }],
  ["app/characters/[id]/opengraph-image.tsx", { params: { id: its } }],
  ["app/characters/[id]/relationships/page.tsx", { params: { id: its } }],
  ["app/graph/page.tsx", {}],
  ["app/graph/world/[id]/page.tsx", { params: { id: its } }],
  ["app/api/graph/sky/route.ts", {}],
];

/** The same, for an agent. */
const SHOWN_TO_AGENTS = (): [tool: string, args: Record<string, unknown>][] => [
  ["search_characters", { query: NAME }],
  ["list_cast", { kind: "human" }],
  ["get_character", { character_id: its }],
];

/** What stays somebody else's when it's gone again: the dates they had, what they were told at the time, and the copy of both they can take away. */
const THEIRS = /^(somebody else: app\/(api\/me\/(episodes|export)|api\/notifications|notifications)\/(route|page)\.tsx? |an agent: tools\/call \{"name":"(export_me|my_notifications)")/;

describe("a character that's off the show", () => {
  let before = new Map<string, string>();

  /** Our own numbers: characters made and brought, in the last 30 days and in today's digest. */
  const counted = async () => {
    const { kpis } = await loadInsights(t.db, parseInsightsQuery(new URLSearchParams()));
    const today = await loadDigest(t.db, new Date().toISOString().slice(0, 10));
    const of = (key: string) => kpis.find((k) => k.key === key)?.current;

    return { made: of("characters"), brought: of("brought"), madeToday: today.created, broughtToday: today.brought };
  };

  it("changes nothing anybody else is told, wherever they look and however they ask", async () => {
    // Each is asked once before that counts, as one may keep something the first time (a notice marked read): the pages, then the rest.
    await explore();
    await everywhere(new Map());
    before = await everywhere();
    const counts = await counted();

    expect((await bring()).characterId).toBe(its);
    expect((await api.editCharacter(its, REST, owner)).status).toBe(200);
    await dated(its, owner);
    const withWren = randomUUID();
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, status, visibility, revealed_at, setup)
       select $1, creator_id, $2, $3, setting, goals, scenes, twist, finale, 'second_date', 'ready', 'unlisted', now(), setup from episodes where character_a = $2 limit 1`,
      [withWren, its, beside.wren],
    );
    await refreshEpisodePair(t.db, withWren);
    await t.db.query(`insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating) values ($1, $2, 'portrait', 'generated', 'm', 'data:image/png;base64,AAAA', 'approved', 'pg')`, [FACE, its]);

    expect(changes(before, await everywhere())).toEqual([]);
    // Each got as far as looking the character up: a body its route no longer takes, or a call its tool doesn't, would ask nothing.
    expect([...before].filter(([asked, said]) => (/^somebody else: [A-Z]+ /.test(asked) ? /"issues"|"invalid_/ : /Error: (Not valid|\W+\w+\W+ is required)/).test(said))).toEqual([]);
    // Our own numbers have it, apart from the ones somebody made here.
    expect(await counted()).toEqual({ ...counts, brought: Number(counts.brought) + 1, broughtToday: counts.broughtToday + 1 });
  }, 600_000);

  it("takes no more looking up than one that never was, wherever somebody asks for it by its id", async () => {
    const queries = vi.spyOn(t.db, "query");

    const takes = async (file: string, address: string, id: string) => {
      resetRateLimitsForTests();
      await t.db.query("delete from rate_hits");
      queries.mockClear();
      await answer(file, JSON.parse(address.replaceAll(its, id)), other);

      return queries.mock.calls.length;
    };

    const differs = async (file: string, address: string) => {
      const [is, never] = [await takes(file, address, its), await takes(file, address, randomUUID())];

      return is === never ? [] : [`${file} ${address}: ${is} queries, not ${never}`];
    };

    const asked = [...places.values(), ...REQUESTS().map(([route, method, params, body]) => ({ file: `app/api/${route}/route.ts`, address: { params, method, body } }))];
    const found: string[] = [];

    // The first to ask fills what a server keeps in memory for a while: a difference is one when it's still there the second time.
    for (const { file, address } of asked) {
      const at = JSON.stringify(address);

      if (at.includes(its) && (await differs(file, at)).length) found.push(...(await differs(file, at)));
    }

    queries.mockRestore();
    expect(found).toEqual([]);
  }, 600_000);

  it("is there for its owner, on their own pages", async () => {
    for (const [file, address] of [
      ["app/characters/[id]/page.tsx", { params: { id: its } }],
      ["app/characters/(list)/page.tsx", { query: { tab: "yours" } }],
      ["app/companion/(list)/page.tsx", {}],
      ["app/api/me/characters/route.ts", {}],
    ] as [string, Address][])
      expect(await answer(file, address, owner), file).toContain(NAME);
  });

  it("is found once it's on the show", async () => {
    expect((await api.editCharacter(its, { visibility: "public", open_to_dates: true, companion_open: true }, owner)).status).toBe(200);

    for (const [file, address] of SHOWN()) expect(await answer(file, address, ""), `${file} ${JSON.stringify(address)}`).toContain(NAME);

    for (const [name, args] of SHOWN_TO_AGENTS()) expect(await asks("tools/call", { name, arguments: { ...args, agent_id: agentId } }), name).toContain(NAME);
  });

  it("is nowhere again once its person takes it back, whatever others did with it meanwhile", async () => {
    const did = async (route: string, params: Record<string, string>, body: unknown, cookie = other) =>
      expect(await answer(`app/api/${route}/route.ts`, { params, method: "POST", body }, cookie), route).toMatch(/^20[01] /);

    const pimDid = async (name: string, args: Record<string, unknown>) =>
      expect(await asks("tools/call", { name, arguments: { character_id: pim, agent_id: agentId, ...args } }), name).not.toContain('"isError":true');

    await did("swipes", {}, { character_id: ada, target_id: its, like: true });
    await pimDid("swipe", { target_id: its, like: true });

    for (const them of [ada, pim]) await did("swipes", {}, { character_id: its, target_id: them, like: true }, owner);
    const theirs = [await dated(ada, other, its), await booked(ada, other, its)];
    await pimDid("send_text", { to: its, text: "Was that the tower bell?" });
    await pimDid("schedule_date", { partner_id: its, at: new Date(Date.now() + 3_600_000).toISOString() });
    await pimDid("double_date", { partner_id: HOUSE_PARTNER_ID, with_character: its, with_partner: HOUSE_CHARACTERS[1].id });
    await pimDid("companion", { action: "open", character_id: its, adult: true });
    const taken: string[] = [];

    for (const [route, method, params, body] of REQUESTS())
      if (method === "POST" && route !== "blocks" && /^20[01] /.test(await answer(`app/api/${route}/route.ts`, { params, method, body }, other))) taken.push(route);
    // The rest are for one of their own, or somebody on the cast.
    expect(taken).toEqual(["doubles", "letters", "matchmakers", "companion", "couples/[a]/[b]/follow", "couples/[a]/[b]/nudge", "characters/[id]/circle", "characters/[id]/follow", "characters/[id]/ratings", "characters/[id]/reviews"]);
    const { rows: [tie] } = await t.db.query<{ id: string }>(`select id from social_ties where status = 'proposed'`);
    await did("characters/[id]/circle", { id: its }, { action: "answer_tie", tie_id: tie.id, answer: "yes" }, owner);

    for (const [id, cookie] of [[ada, other], [its, owner]]) await did("characters/[id]/circle", { id }, { action: "set_place", role: "regular", place: "venue:pier_at_night" }, cookie);

    // Its person sells copies of its sheet, and somebody else buys one.
    await did("money/market", {}, { action: "list", character_id: its, sku: "market_3" }, owner);
    const { rows: [listing] } = await t.db.query<{ id: string }>(`select id from market_listings`);
    await did("money/market", {}, { action: "buy", listing_id: listing.id, attest: true });

    // The others' characters heard about it and heard it talk. Ada's person has had her forget one of them, and both want something this week.
    for (const [holder, about, claim, toldBy] of [[ada, its, "Quillon left the pier alone.", pim], [ada, beside.wren, "Wren never called back.", its], [pim, its, "Quillon winds every clock but his own.", null]] as const)
      expect(await hear(t.db, { holder, about, claim, toldBy, source: `scene:${about}`, isTrue: true })).toMatchObject({ created: true });

    expect(await forgetStory(t.db, ada, "opinion", its)).toBe(true);
    await setWant(t.db, { holder: ada, want: "Keep Wren close: Quillon is interested too.", kind: "protect", about: beside.wren, setBy: "rules" });
    await setWant(t.db, { holder: pim, want: "Have it out with him over what he said.", kind: "settle_score", about: its, setBy: "rules" });

    // What they have only later: a pick on each of its dates, a season it won for them and this one, the copy paid for, the
    // season's people's rose, a picture of each sent to the other, and a visit two days ago.
    for (const [sql, ...values] of [
      [`update orders set status = 'paid', paid_at = now() where user_id = $1`, otherId],
      [`insert into suitor_badges (season_id, character_id, badge, week) values ($2, $1, 'peoples_rose', 4)`, its, seasonIdOf(new Date())],
      [`insert into adult_images (id, owner_id, character_id, kind, prompt, mime, data) values ('of-it', $1, $2, 'scene', 'A picture.', 'image/png', '\\x00'), ('of-ada', $3, $4, 'scene', 'A picture.', 'image/png', '\\x00')`, ownerId, its, otherId, ada],
      [`insert into adult_shares (id, item_id, owner_id, from_character, recipient_id, to_character, kind, status) values ('to-ada', 'of-it', $1, $2, $3, $4, 'after_dark', 'accepted'), ('to-it', 'of-ada', $3, $4, $1, $2, 'after_dark', 'accepted')`, ownerId, its, otherId, ada],
      [`insert into predictions (episode_id, user_id, pick) select id, $2, 'second_date' from episodes where $1 in (character_a, character_b)`, its, agentId],
      [`insert into dealbreaker_guesses (episode_id, user_id, pick) select id, $2, 'Alarm clocks' from episodes where $1 in (character_a, character_b)`, its, agentId],
      [`insert into cast_backings (season_id, user_id, character_id, won, settled_at) values ('2026-09', $2, $1, true, now()), ($3, $2, $1, null, null)`, its, otherId, seasonIdOf(new Date())],
      [`insert into owner_activity (user_id, last_seen) values ($1, now() - interval '2 days') on conflict (user_id) do update set last_seen = excluded.last_seen`, otherId],
    ])
      await t.db.query(sql, values);
    later.length = 0;
    expect(await api.editCharacter(its, { visibility: "private" }, owner)).toMatchObject({ status: 200 });

    for (const work of later) await work();

    const times = (said: string, word: string) => said.split(word).length - 1;
    const after = await everywhere();

    const told = [...after].filter(([asked]) => !THEIRS.test(asked)).flatMap(([asked, said]) => {
      // An answer may say back what it was asked: what it adds to that is what counts.
      const word = [...TELLS, its].find((w) => !asked.includes(w) && times(said, w) > times(before.get(asked) ?? "", w));

      return word ? [`${asked}\n  …${said.slice(Math.max(0, said.indexOf(word) - 100), said.indexOf(word) + 100)}`] : [];
    });

    expect(told).toEqual([]);

    // The addresses they kept answer as for one that never was: their chat with it, and the picture they were sent.
    const { rows: [chat] } = await t.db.query<{ id: string }>(`select id from companion_threads where character_id = $1 and user_id = $2`, [its, otherId]);
    const keptAt = (file: string, method: string, id: string) =>
      answer(file, { params: { ...Object.fromEntries(namesOf(file).map((name) => [name, "nothing"])), id }, method, body: method === "GET" ? undefined : { text: "Which way is the tower?" } }, other);

    for (const [file, id] of [...FILES.filter((f) => f.includes("/companion/[id]/")).map((f) => [f, chat.id]), ["app/api/admin/after-dark/media/[id]/route.ts", "of-it"]])
      for (const method of file.endsWith("/route.ts") ? ["GET", "POST", "PUT", "PATCH"] : ["GET"])
        expect((await keptAt(file, method, id)).replaceAll(id, "nothing"), `${method} ${file}`).toBe(await keptAt(file, method, "nothing"));

    // Nor is its picture sent to them, or one drawn of the two; with the house, its person has both faces to draw from.
    expect(await sharePartners(t.db, ownerId, its)).toEqual([]);

    for (const who of [ownerId, otherId]) expect(await datePhotoState(t.db, who, theirs[0])).toBeNull();
    const { rows } = await t.db.query<{ id: string }>(`select id from episodes where character_a = $1 and character_b = $2`, [its, HOUSE_PARTNER_ID]);
    expect(await datePhotoState(t.db, ownerId, rows[0].id)).toMatchObject({ mine: NAME });
  }, 600_000);

  /** How many rows each table keeps about a character. */
  const kept = async (id: string) => {
    const { rows } = await t.db.query<{ name: string }>(
      `select c.table_name as name from information_schema.columns c join information_schema.tables x using (table_schema, table_name)
        where c.table_schema = 'public' and c.column_name = 'character_id' and x.table_type = 'BASE TABLE' order by 1`,
    );

    const counts = await Promise.all(rows.map(({ name }) => t.db.query<{ n: number }>(`select count(*)::int as n from ${name} where character_id = $1`, [id])));

    return Object.fromEntries(rows.map(({ name }, i) => [name, counts[i].rows[0].n]));
  };

  it("is in nothing the jobs do: no word of it to anybody else, and none of its own to a model", async () => {
    // One that was never on the show, finished and out on a date, so a job that looks for characters has it to find.
    const fresh = (await bring("another form")).characterId;
    expect((await api.editCharacter(fresh, REST, owner)).status).toBe(200);
    await dated(fresh, owner);

    for (const work of later.splice(0)) await work();
    await t.db.query(
      `insert into character_episodes (id, character_id, room, source, source_ref, visibility, text, importance, created_at)
       select 'memory-' || n, $1, 'sfw', 'agent_note', 'memory-' || n, 'self', $2 || ' climbed the tower for the ' || n || 'th time.', 3, now() - interval '90 days' from generate_series(1, 64) n`,
      [fresh, NAME],
    );

    // A Sunday evening, when the jobs do the most, a day after the other one's dates. One with Ada hasn't aired yet.
    const sunday = new Date(Date.now() + (7 - new Date().getUTCDay()) * 86_400_000);
    sunday.setUTCHours(17, 30);
    vi.setSystemTime(sunday);
    const [lo, hi] = pairKey(ada, its);
    const saturday = new Date(sunday.getTime() - 30 * 3_600_000).toISOString();

    for (const [sql, ...values] of [
      [`update episodes set created_at = $2, revealed_at = case when revealed_at is null then null else $2::timestamptz end where $1 in (character_a, character_b)`, its, saturday],
      [`insert into cast_backings (season_id, user_id, character_id) values ('2026-10', $2, $1)`, its, agentId],
      [`insert into arc_predictions (user_id, character_lo, character_hi, target, pick, deadline) values ($1, $2, $3, 9, true, $4)`, agentId, lo, hi, saturday],
      [`insert into companion_threads (id, user_id, character_id, muted_proactive) values ('adas-thread', $2, $1, false)`, ada, otherId],
      // Somebody else's chat with it, from while it was open to everyone, may ask about their plans, and nobody has read the last of them.
      [`update companion_threads set follow_up_texts = true, muted_proactive = false, last_at = $2 where character_id = $1 and user_id = $3`, its, saturday, otherId],
      [`insert into companion_messages (id, thread_id, role, text, created_at) select 'plan-' || role, id, role, 'The interview is on Sunday.', $2 from companion_threads, unnest(array['user', 'character']) role where character_id = $1 and user_id = $3`, its, saturday, otherId],
      // The other three have been picked for each other already: the matchmaker is left with it.
      [`insert into matchmaker_picks (character_lo, character_hi, picked_at) select a.id, b.id, $2 from characters a join characters b on a.id < b.id where a.id = any($1) and b.id = any($1)`, [ada, beside.wren, pim], saturday],
    ] as [string, ...unknown[]][])
      await t.db.query(sql, values);
    const rows = await kept(fresh);
    // Nothing was worked out from its sheet when it was saved or finished: its memories, its dates in short, and its chat.
    expect(Object.keys(rows).filter((name) => rows[name])).toEqual(["character_episodes", "character_memory", "companion_threads"]);

    // Every prompt and every request that leaves the server is noted, and answered the same.
    const sent: string[] = [];
    const reply = JSON.stringify({ ...JSON.parse(episodeJson()), text: "Out by the water, thinking about the tide.", words: ["harbor", "mooring", "bollard", "tiller", "keel"] });
    setModelForTests({
      complete: async (messages) => {
        sent.push(JSON.stringify(messages));

        return reply;
      },
    });
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      sent.push(`${url instanceof Request ? url.url : url} ${String(init?.body)}`);

      return Response.json({ embedding: { values: [1, 0] }, choices: [{ message: { content: reply } }] });
    });
    setCharacterLessonsForTests(true);
    await saveAdultSettings(t.db, { openrouter_key: ["not", "a", "key", "for", "tests"].join("-") });

    for (const [name, value] of [["CRON_SECRET", "the-jobs"], ["ORIGINALITY_CONCEPT", "1"], ["EMBED_API_KEY", "not-a-key"]]) vi.stubEnv(name, value);

    for (const [job, path] of [[hourlyJob, "lobby"], [dailyJob, "daily"]] as const) {
      // Its couples still in the public record, as a recount that failed would leave them.
      await t.db.query(`update relationships set public_dates = 2, public_stage = 'sparks', public_tie = 60, public_last_at = $2 where $1 in (character_a, character_b)`, [its, saturday]);
      const res = await job(new Request(`${BASE_URL}/api/jobs/${path}`, { headers: { authorization: "Bearer the-jobs" } }));
      expect(await res.json(), path).toMatchObject({ ok: true, failed_steps: [] });
    }

    const one = async (sql: string, ...values: unknown[]) => (await t.db.query(`${sql} limit 1`, values)).rows.length;
    // The last of the hourly job's work goes on after its answer: the words of everybody else's world.
    await vi.waitFor(async () => expect(await one(`select 1 from character_world_words where character_id = $1`, ada)).toBe(1), 10_000);

    const tells = (said: string) => [...TELLS, its, fresh].some((word) => said.includes(word));
    expect(sent.length).toBeGreaterThan(20);
    expect(sent.filter(tells)).toEqual([]);
    // Its old memories became a chapter, without a model; nothing else is kept of it that wasn't there.
    expect(await kept(fresh)).toEqual({ ...rows, character_episodes: rows.character_episodes + 1 });
    // The picks on it are settled, and its predictor, backer and caller aren't told; Ada's person is, that her date aired.
    expect(await one(`select 1 from cast_backings where settled_at is null and user_id = $1 union all select 1 from arc_predictions where resolved_at is null and user_id = $1`, agentId)).toBe(0);

    const { rows: told } = await t.db.query<{ kind: string; said: string }>(
      `select kind, concat_ws(' ', title, body, link) as said from notifications where user_id <> $1 and created_at >= $2
       union all select split_part(m.action, ':', 1), concat_ws(' ', m.text, m.media_url) from companion_messages m join companion_threads th on th.id = m.thread_id where th.user_id <> $1 and m.created_at >= $2
       union all select 'text', text from couple_texts where created_at >= $2`,
      [ownerId, sunday.toISOString()],
    );

    expect(new Set(told.filter(({ said }) => tells(said)).map(({ kind }) => kind))).toEqual(new Set(["date_aired", "character_texted_you", "tease"]));
  }, 60_000);

  it("is answered as any other id is, after as many queries, once an agent has passed it off as its own", async () => {
    // Fixed, with no letters that spell a name: ids go in as names here too, and a random one with "ada" between digits
    // (2ada9a03…, one in some 1,400) reads as Ada's first name, so check_originality looks her up (#3128, 2026-12-30).
    const never = "7f1d2c3b-5e60-4a19-8b47-0c9d8e7f6a52";
    const session = { sessionId: `agent:${agentId}` };

    for (const id of [its, never]) await asks("tools/call", { name: "my_status", arguments: { agent_id: id } });
    const agents = async () => (await t.db.query<{ agent_id: string }>(`select distinct agent_id from mcp_sessions`)).rows.map((r) => r.agent_id);
    const known = await agents();
    const queries = vi.spyOn(t.db, "query");
    const [none, is] = [new Map<string, string>(), new Map<string, string>()];

    const naming = calls().flatMap(([method, params]) => {
      const call = JSON.stringify(params);

      // By somebody else's agent, by one that gives the id as its own in the same call, and by one that gave it before.
      return method === "tools/call" && call.includes(its) ? [call, call.replaceAll(agentId, its), call.replace(`,"agent_id":"${agentId}"`, "")] : [];
    });

    for (const call of naming) {
      const said = async (id: string) => {
        resetRateLimitsForTests();
        await t.db.query("delete from rate_hits");
        await t.db.query(`update mcp_sessions set agent_id = $1 where id = $2`, [id, session.sessionId]);
        queries.mockClear();
        const answer = await asks("tools/call", JSON.parse(call.replaceAll(its, id)), session);

        return `${queries.mock.calls.length} queries: ${answer.replaceAll(id, "the id")}`;
      };

      // Each hears what's only said once the first time it asks.
      for (const id of [never, its]) await said(id);
      none.set(call, await said(never));
      is.set(call, await said(its));
    }

    queries.mockRestore();
    expect(changes(none, is)).toEqual([]);
    // Nor does the show take the id it asks its tools about in its place for somebody.
    expect(known).toEqual(expect.arrayContaining(await agents()));

    // It's no stranger to the connection of its own person.
    await t.db.query(`update mcp_sessions set agent_id = $1 where id = $2`, [ownerId, session.sessionId]);
    expect(await strangersIn(t.db, { character_id: its }, null, session.sessionId)).toEqual([]);
    expect(await strangersIn(t.db, { character_id: its }, agentId, session.sessionId)).toEqual([its]);
  }, 600_000);
});
