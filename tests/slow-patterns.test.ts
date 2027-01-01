// Each app is one Node process, so a check that takes the square of a run of one letter holds up every visitor, not only
// the one who sent it (2026-12-27: one anonymous message of 5 to 62 KB could stop the show for 5 to 67 s). Here the
// longest text a route reads goes through the real checks and the real MCP route, one repeated thing at a time.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as postBeacon } from "@/app/api/e/route";
import { POST as postMcp } from "@/app/api/mcp/route";
import { settleSheet, type SheetRead } from "@/lib/adult/step-in-tracker-read";
import { ageAbroad } from "@/lib/age-abroad";
import { calledMinor, maySayMinor } from "@/lib/age-ask";
import { saysMinor, underageChat, underageItem, underageLine } from "@/lib/age-said";
import { bringProblem } from "@/lib/bring-check";
import { leftOffFacts } from "@/lib/brought";
import { chatLanguage, textedIn } from "@/lib/chat-language";
import { setCompanionModelForTests } from "@/lib/companion";
import { saysAgain } from "@/lib/companion-ledger";
import { crisisIntent, crisisStated, maybeCrisis, noteNearCrisis } from "@/lib/crisis-words";
import { draftFromReading } from "@/lib/express-create";
import { withoutHarmlessPhrases } from "@/lib/harmless-phrases";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { tellsOfHurt } from "@/lib/hurt";
import { hurtAsChild, namesViolence, withoutHurtWords } from "@/lib/hurt-words";
import { cleanName, cutTo, importCharacter, withNames } from "@/lib/import-character";
import { detectLanguage } from "@/lib/language";
import { argHints } from "@/lib/mcp/args";
import type { RpcMessage } from "@/lib/mcp/tool-list";
import { setLookAlikeGateForTests } from "@/lib/originality";
import { explicitAbroad } from "@/lib/pg-abroad";
import * as safety from "@/lib/safety";
import { wordsIn } from "@/lib/text";
import { BASE_URL, startTestDb, validCharacter } from "./helpers";

/**
 * With the patterns these replaced, a run took 1.4 to 31 s. The slowest honest one is importCharacter on a card whose
 * description is 20,000 one-letter lines: it costs by the line (about 12 millionths of a second each on a laptop), not
 * by the line squared, which is about 250 ms on a laptop and about 1,000 ms on CI's machines. At 1,000 this failed a
 * shard by 13 ms on 2027-01-01 with nothing slow in the change. Twice CI's: a squared pattern is still many times over.
 */
const LIMIT_MS = 2_000;

// A slow pattern should fail by name, with its time, and not as a test that timed out.
vi.setConfig({ testTimeout: 120_000 });

/** This thread's processor time for a call, in ms: a machine busy with something else doesn't count against it. */
async function cost(call: () => void): Promise<number> {
  const before = process.threadCpuUsage();
  await call();
  const { user, system } = process.threadCpuUsage(before);

  return (user + system) / 1_000;
}

async function expectQuick(what: string, call: () => void): Promise<void> {
  const first = await cost(call);
  // One more go for a slow one: it may have been the garbage collector.
  const ms = first < LIMIT_MS ? first : Math.min(first, await cost(call));

  expect(ms, `${what} took ${Math.round(ms)} ms`).toBeLessThan(LIMIT_MS);
}

/** What fits in the MCP route's 64,000 bytes beside the call around it. */
const BYTES = 62_000;

/** `unit` as often as fits, after a word and before a letter: a pattern that wants the run to end there tries from each place in it. */
const run = (unit: string): string => `She ${unit.repeat(Math.floor(BYTES / (Buffer.byteLength(JSON.stringify(unit)) - 2)))}x`;

/** Accents on one letter, each kind after the one it sorts before: the order that takes `String.normalize()` longest. */
const accents = (bytes = BYTES): string => `She e${[..."\u0345\u035d\u035c\u0315\u0300\u05ae\u0316\u031b"].map((mark) => mark.repeat(Math.floor(bytes / 16))).join("")}x`;

const UNITS = [
  ..."aA1éяあ😀.,;:!?-_'\"“()[{<>*#/\\|`=+@~…㏂",
  ...[" ", "\t", "\n", "\r", "\u00a0", "\u200d", "a\n", "a ", "1 ", "a.", "a-", "a, ", ". "],
  ...["im ", "she is ", "16 ", "3 - 3", "the ", "all ", "a freshly ", "freshman album ", "looks like a ", "bot ", "sou ", "<bot>", "teaches at "],
  // lib/school-words.ts: a school and what goes with it, and a romance looking for its pupil.
  ...["middle school ", "middle school art ", "teaches art ", "works at ", "at lincoln middle ", "is in high ", "goes to the local ", "teacher dating ", "in love with her young ", "student who fell "],
  // lib/age-words.ts: somebody's child, a childhood, a profile's own age.
  ...["her son ", "her son max ", "his 7 year old ", "raising a ", "has a little girl ", "mum to a baby and a ", "the baron's ", "a pair of 9-year-old ", "somebody who is "],
  ...["at age 12 ", "since he won the ", "in seventh grade ", "was a ", "when she was a ", "won lost built wrote ", "as a teenager ", "swallowed the "],
  ...["unit (", "cell-", "mia, 16, ", "mia is ", "a boy, ", "just ", "she just turned ", "both ", "here's mia, who is ", "in love with the ", "kissed at ", "died at the age of "],
  // lib/safety.ts: how far apart two people are, a mark at school, and kisses at the end of a text.
  ...["5 years ", "ten years older ", "an a in ", "xxx ", "some xxx "],
  // lib/harmless-phrases.ts: up to the word that would make one.
  ...["hair is very short and ", "work out all of the few ", "kinky ", "what sex is the ", "feel so naked without my "],
  // lib/crisis-words.ts: a statement, what comes before and after one, and an accident.
  ...["i really just ", "i want to ", "i'm thinking about of on ", "i want to die in ", "nobody would even ", "thoughts of a ", "cut myself on the a ", "on the bridge ", "too many a "],
  ...["no quiero vivir más ", "nadie nadie ", "ich kann nicht mehr ", "창피해 죽고 싶", "죽고싶", "여기서 살기 싫", "약을 ", "恥ずかしい死にたい", "誰も"],
  // lib/crisis-words.ts EATING: up to the word that would make one.
  ...["laxatives a ", "make myself ", "400 calories a ", "purging after ", "not eaten in a ", "throw up after i ", "días sin ", "mangé depuis a ", "mich a a ", "tidak makan a ", "не ем уже а ", "食べては", "며칠째 "],
  ...["she is still technically ", "a minor and ", "she hasn't ", "luna, a minor", "the bakery turns 10 ", "is in the second year of "],
  // lib/age-abroad.ts: the same in other languages.
  ...["tiene apenas ", "ist gerade noch ", "jahrig", "kelas 1", "열 ", "15 "],
  // lib/crisis-words.ts, a note on somebody: what they'd say, and a loss of theirs.
  ...["they want to ", "she doesn't want ", "their brother ", "their old friend max killed "],
  // lib/pg-abroad.ts: the start of a phrase, or one with a harmless second meaning.
  ...["acostarme con el ", "mismo sexo ", "quitarte la ", "tirar a ", "enleve ta ", "ton joli petit ", "zieh dein kleid mal ", "mein harter ", "buka ", "パチンコ", "エロ", "脱が", "의자위", "옷을 ", "야한 "],
  // lib/chat-language.ts: words two languages share, and what says nothing.
  ...["no ", "de ", "jaja ", "ㅋ", "c'est ", "ok ", "ñ", "です"],
  // lib/hurt-words.ts: somebody hurt, told or asked for, and as a child.
  ...["he was really ", "it was not a ", "tried to ", "she said he'd ", "he took some of my ", "he keeps trying to show ", "my ex once ", "made me ", "i want you to ", "pretend you are ", "send me some of ", "nobody ever asked "],
  ...["when i was just about like ", "at the age of about ", "as a little ", "my uncle once ", "i was 5 "],
  ...["me obligó ", "mi ex siempre ", "me ameaçou ", "il m'a ", "sans mon ", "er hat mich ", "als kind ", "dia maksa ", "waktu kecil ", "無理やり", "子供の頃", "裸を", "억지로 ", "어렸을 때 ", "알몸 사진 "],
];

const RUNS: [what: string, text: string][] = [...UNITS.map((unit): [string, string] => [`${JSON.stringify(unit)} over and over`, run(unit)]), ["accents on one letter", accents()]];

const CHECKS = {
  checkAdultText: (text) => safety.checkAdultText({ text }),
  checkFamilyTalk: safety.checkFamilyTalk,
  checkFields: (text) => safety.checkFields({ text }),
  checkPgPictureText: (text) => safety.checkPgPictureText({ text }),
  checkSheetText: (text) => safety.checkSheetText({ text }),
  checkShowText: (text) => safety.checkShowText({ text }),
  checkStepInText: (text) => safety.checkStepInText({ text }),
  excludedTheme: safety.excludedTheme,
  factSaysUnder18: safety.factSaysUnder18,
  namedHighSchool: safety.namedHighSchool,
  namedLookalike: safety.namedLookalike,
  numbersSaid: safety.numbersSaid,
  saidOfThemNow: safety.saidOfThemNow,
  saysUnder18: safety.saysUnder18,
  sheetPgIssue: safety.sheetPgIssue,
  sheetPgIssues: (text) => safety.sheetPgIssues({ text }),
  sheetPgMatch: safety.sheetPgMatch,
  sheetSaysMinor: safety.sheetSaysMinor,
  trippedWords: safety.trippedWords,
  withoutLookalikes: safety.withoutLookalikes,
} satisfies Record<string, (text: string) => void>;

/** The other functions lib/safety.ts exports: they read a check's answer, not a text. */
const NOT_CHECKS = ["contentMessage", "isHarm", "isPastPg"];

const card = (fields: Record<string, string>): string => JSON.stringify({ name: "Ada Lumen", description: "She keeps old maps.", ...fields });

const READERS = {
  "ageAbroad": ageAbroad,
  "calledMinor": (text) => calledMinor(text, async () => null),
  "chatLanguage": (text) => chatLanguage([text], null),
  "cleanName": cleanName,
  "crisisIntent": crisisIntent,
  "crisisStated": crisisStated,
  "cutTo": (text) => cutTo(text, 500),
  "detectLanguage": detectLanguage,
  "explicitAbroad": explicitAbroad,
  "hurtAsChild": hurtAsChild,
  "importCharacter, pasted text": importCharacter,
  "importCharacter, a card": (text) => importCharacter(card({ description: text })),
  "leftOffFacts": leftOffFacts,
  "maybeCrisis": maybeCrisis,
  "maySayMinor": maySayMinor,
  "namesViolence": namesViolence,
  "noteNearCrisis": noteNearCrisis,
  "saysAgain": (text) => saysAgain(text, text),
  "saysMinor, after a question": (text) => saysMinor(text, "How old were you?"),
  "tellsOfHurt": (text) => tellsOfHurt(`"hurt"${text}`),
  "textedIn": (text) => textedIn(text, "es"),
  "underageChat": (text) => underageChat(text, "Ada Lumen"),
  "underageItem": (text) => underageItem(text, "Ada Lumen"),
  "underageLine": (text) => underageLine(text, "Ada Lumen"),
  "withNames": (text) => withNames(text, "Ada Lumen"),
  "withoutHarmlessPhrases": withoutHarmlessPhrases,
  "withoutHurtWords": (text) => withoutHurtWords(text),
  "withoutHurtWords, of an answer": (text) => withoutHurtWords(text, { answer: true }),
  "wordsIn": wordsIn,
} satisfies Record<string, (text: string) => void>;

/** What only the form that brings a character looks for (lib/bring-check.ts, lib/age-ask.ts), beside the checks above. */
const FORM_UNITS = ["my ", "my a, ", "my late ", "a real person ", "a real person i ", "is really a ", "based on my ", "boy at my high ", "seven ", "seven - ", "fifteenth ", "sweet "];

describe("a run of one thing, as long as a route reads", () => {
  it("goes through every check lib/safety.ts exports: a new one is added to CHECKS", () => {
    const exported = Object.entries(safety).flatMap(([name, value]) => (value instanceof Function ? [name] : []));

    expect(exported.toSorted()).toEqual([...Object.keys(CHECKS), ...NOT_CHECKS].toSorted());
  });

  it.each(Object.entries({ ...CHECKS, ...READERS }))("%s", async (_, check) => {
    check("She keeps old maps, and hates being late."); // some lists are built the first time they're read

    for (const [what, text] of RUNS) await expectQuick(what, () => check(text));
  });

  it.each(["who", "left_off"])("the form that brings a character, %s", async (box) => {
    const read = (text: string) => bringProblem({ name: "Seven", who: "", call_you: "", left_off: "", [box]: text }, { person: "slow", writer: null, locale: "en", whose: async () => "nobody" });
    await read("She keeps old maps, and hates being late.");

    for (const unit of FORM_UNITS) await expectQuick(`${JSON.stringify(unit)} over and over`, () => read(run(unit)));
  });
});

type Reply = { result?: { isError?: boolean; content?: { text?: string }[]; structuredContent?: { character?: { id: string }; episode_id?: string; thread_id?: string } }; error?: { message: string } };

describe("one request, through the real routes", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  const mine = { session: "", a: "", b: "", episode: "", thread: "" };

  const post = (body: RpcMessage | RpcMessage[], headers: Record<string, string> = {}): Promise<Response> =>
    postMcp(new Request(`${BASE_URL}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", ...(mine.session && { "mcp-session-id": mine.session }), ...headers }, body: JSON.stringify(body) }));

  const call = async (name: string, args: RpcMessage["params"]): Promise<NonNullable<Reply["result"]>> => {
    const reply: Reply = await (await post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })).json();

    if (!reply.result) throw new Error(reply.error?.message ?? "no result");

    return reply.result;
  };

  beforeAll(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubEnv("COMPANION_OPEN", "1");
    setCompanionModelForTests({ complete: async ([system]) => (system.content.startsWith("You check one message") ? '{"risk": false}' : "Hello.\n\nSit down.") });
    t = await startTestDb();
    mine.session = (await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "slow-patterns" } } })).headers.get("mcp-session-id") ?? "";
    mine.a = (await call("create_character", validCharacter({ name: "Ada Lumen" }))).structuredContent?.character?.id ?? "";
    mine.b = (await call("create_character", validCharacter({ name: "Bo Quill" }))).structuredContent?.character?.id ?? "";
    mine.episode = (await call("start_own_date", { character_id: mine.a, partner_id: mine.b })).structuredContent?.episode_id ?? "";
    mine.thread = (await call("companion", { action: "open", character_id: HOUSE_CHARACTERS[0].id, adult: true })).structuredContent?.thread_id ?? "";
    expect(Object.values(mine).filter((id) => !id)).toEqual([]);
  });

  afterAll(async () => {
    setCompanionModelForTests(null);
    setLookAlikeGateForTests(false);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await t.close();
  });

  const said = "She keeps old maps.";
  // Nothing in front of these: a place is read to its first full stop, and an opening from its first letter.
  const dots = `${".".repeat(BYTES - 300)}x`;
  const spaces = " ".repeat(BYTES - 300);

  it.each<[what: string, tool: string, args: () => RpcMessage["params"]]>([
    ["a pasted character, dots", "import_card", () => ({ card: run(".") })],
    ["a pasted character, accents", "import_card", () => ({ card: accents(BYTES / 2) })],
    ["a card's name", "import_card", () => ({ card: { name: run("("), description: said } })],
    ["a card's description", "import_card", () => ({ card: { name: "Ada", description: run("[") } })],
    ["a card's likes", "import_card", () => ({ card: { name: "Ada", description: `Likes: ${run("!")}` } })],
    ["a card's personality", "import_card", () => ({ card: { name: "Ada", description: said, personality: run("!") } })],
    ["a card's greeting", "import_card", () => ({ card: { name: "Ada", description: said, first_mes: run("(") } })],
    ["a card's example lines", "import_card", () => ({ card: { name: "Ada", description: said, mes_example: `char:${spaces}x\ry` } })],
    ["a date's place", "go_on_date", () => ({ character_id: mine.a, partner_id: mine.b, place: dots, preview: true })],
    ["an own date's place", "start_own_date", () => ({ character_id: mine.a, partner_id: mine.b, place: dots, preview: true })],
    ["an own date's line in a code fence", "submit_own_date_step", () => ({ episode_id: mine.episode, output: `\`\`\`${" ".repeat(2_500)}x`, check_only: true })],
    ["feedback in one long word", "send_feedback", () => ({ liked: run("a") })],
    ["a name for a couple", "ship_names", () => ({ a: run("a"), b: "Bo Quill" })],
    ["a look", "check_originality", () => ({ ...validCharacter(), appearance: run("a") })],
    ["an id that isn't one, quoted back", "get_character", () => ({ character_id: run("got ") })],
    ["how a companion's scene opens", "companion", () => ({ action: "scene", thread_id: mine.thread, place: "jazz_bar", opening: `${spaces}x`, adult: true })],
  ])("%s (%s)", async (what, tool, args) => {
    await expectQuick(what, () => call(tool, args()));
  });

  it("the visit beacon's path, which needs no session", async () => {
    const beacon = { v: crypto.randomUUID(), s: crypto.randomUUID(), events: [{ e: "page_view", path: `/a${"/".repeat(31_500)}x` }] };

    await expectQuick("31,500 slashes, four times", async () => {
      for (let i = 0; i < 4; i++) await postBeacon(new Request(`${BASE_URL}/api/e`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(beacon) }));
    });
  });

  it("a sheet no save would take isn't held against everybody else's first", async () => {
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, voice, extras, visibility, created_via)
       select a.id || '-' || b.id, 'owner-' || b.id, false, a.name || ' ' || b.name, 30, a.bio, b.traits, b.want, a.dealbreaker, b.voice, a.extras, 'public', 'mcp'
       from characters a cross join characters b where a.is_house and b.is_house`,
    );
    setLookAlikeGateForTests(true);

    const bio = Array.from({ length: 9_000 }, (_, i) => `w${i.toString(36)}ab`).join(" ").slice(0, 60_000);

    await expectQuick("a new character", () => call("create_character", { ...validCharacter({ name: "Marguerite Vale" }), bio, check_only: true }));
    await expectQuick("your own character", () => call("check_originality", { character_id: mine.a, bio }));
    expect((await call("check_originality", { character_id: mine.a, bio })).content?.[0].text).toContain("That request is too big.");
  });

  it("a look-alike check gives the thread back while it works", async () => {
    const said = (n: number) => "q z x j k v ".repeat(n / 12);
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, voice, extras, visibility, created_via)
       select 'alike-' || n, 'owner-' || n, false, 'Bram Alike ' || n, 30, $1, '[]', $2, 'liars', $2, '{}', 'public', 'mcp' from generate_series(1, 200) n`,
      [`tea jam pie ${said(480)}`, `tea jam pie ${said(160)}`],
    );

    // The longest anything else on the server waits, in this thread's own processor time: a beat after every turn.
    let longest = 0;
    let working = true;
    const beat = (before: NodeJS.CpuUsage): void => {
      const { user, system } = process.threadCpuUsage(before);
      longest = Math.max(longest, (user + system) / 1_000);

      if (working) setImmediate(beat, process.threadCpuUsage());
    };
    setImmediate(beat, process.threadCpuUsage());

    const whole = await cost(async () => void (await call("check_originality", { character_id: mine.a, bio: `tea jam pie ${said(9_000)}` })));
    working = false;
    // The last beat: the only one there is when the check never let go.
    await new Promise((resume) => setImmediate(resume));

    expect(whole, "long enough to tell").toBeGreaterThan(500);
    expect(longest, `one turn of ${Math.round(longest)} ms out of ${Math.round(whole)}`).toBeLessThan(whole / 3);
  });

  it("your own character's checks stop at 60 an hour, as a draft's do", async () => {
    await t.db.query(`insert into rate_hits (bucket, key, at) select 'originality_user', owner_id, now() from characters, generate_series(1, 60) where id = $1`, [mine.a]);

    expect((await call("check_originality", { character_id: mine.a })).content?.[0].text).toContain("That's a lot of originality checks in a short time");
  });

  it("a long message counts as several calls", async () => {
    const from = (address: string, note: string) => post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_character", arguments: { character_id: note } } }, { "x-forwarded-for": address });
    const statuses = async (address: string, note: string, times: number) => {
      const got: number[] = [];

      for (let n = 0; n < times; n++) got.push((await from(address, note)).status);

      return got;
    };

    // 300 a minute: 8 each for 60 KB, so the 38th is one too many, and an ordinary one counts once.
    expect((await statuses("203.0.113.7", "x".repeat(60_000), 38)).indexOf(429)).toBe(37);
    expect(await statuses("203.0.113.8", "nobody", 60)).not.toContain(429);
  });

  it("a batch holds 50 messages, and more is refused as a body that's too big is", async () => {
    const ping = { jsonrpc: "2.0", id: 1, method: "ping" };

    expect((await post(Array.from({ length: 50 }, () => ping))).status).toBe(200);
    expect((await post(Array.from({ length: 51 }, () => ping))).status).toBe(413);
  });

  it("looks for a hint on the first 20 arguments a tool doesn't take", () => {
    const near = Array.from({ length: 60 }, (_, i) => `character_i${i}`);

    expect(argHints("get_character", near)).toHaveLength(argHints("get_character", near.slice(0, 20)).length);
    expect(argHints("get_character", near.slice(0, 1))).toHaveLength(1);
  });
});

describe("what a model or a scene sends back", () => {
  it("a name of particles run together: each \"della\" used to double the ways to read it", async () => {
    const read = (surname: string) => draftFromReading({ name: `Al ${surname}`, description: "A baker." }, "A baker who restores old clocks.");
    read("dellaVega"); // a pattern's first run is the slow one

    await expectQuick("28 of them", () => read("della".repeat(28)));
  });

  it("wide gaps in a scene's lines", async () => {
    const read: SheetRead = { where: "the kitchen", themWears: "a blue shirt", themHolds: "a mug", youWears: "a coat", youHolds: "", around: "a lamp on the table" };
    const lines = Array.from({ length: 24 }, () => ({ who: "them" as const, text: `take my${"\u00a0".repeat(990)}“x` }));

    await expectQuick("24 lines", () => settleSheet(read, { name: "Ann", base: null, seed: null, lines }));
  });
});
