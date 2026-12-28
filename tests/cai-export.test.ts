/**
 * The Character.AI export reader (lib/cai-export.ts, lib/zip-open.ts): the locked ZIP opens on the device, the chats come
 * out whole and in order, each belongs to the right character, and who said what is worked out where the file doesn't say.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { characterText, chatHandoff, chatText, exportTime, jsonRecords, lastExchange, readExport, exportReader, renamed, searchChats, swapSides, whoSaid, type ExportChat, type WhoSaid } from "@/lib/cai-export";
import { openExport } from "@/lib/cai-export-open";
import { importCharacter } from "@/lib/import-character";
import { historySource } from "@/lib/import-history";
import { isZip, readZipJson, ZipError } from "@/lib/zip-open";
import { AES128_ZIP, AES256_ZIP, PLAIN_ZIP, ZIPCRYPTO_ZIP } from "./fixtures/cai-export-zips";

const PASSWORD = "maren@example.com";
const file = (b64: string) => new Blob([Buffer.from(b64, "base64")]);

async function open(b64: string, password?: string) {
  const reader = exportReader();
  await readZipJson(file(b64), password, reader.file);

  return reader.done();
}

afterEach(() => vi.unstubAllEnvs());

/** An export with one chat in it, a line every twenty seconds. */
const oneChat = (lines: string[], characters: object[] = []) =>
  readExport([
    { name: "character.json", text: JSON.stringify(characters) },
    { name: "message.json", text: JSON.stringify(lines.map((raw_content, i) => ({ chat_id: "x", raw_content, create_time: new Date(Date.UTC(2026, 5, 1) + i * 20_000).toISOString() }))) },
  ])!;

const problem = (p: Promise<unknown>) => p.then(() => "opened", (e) => (e instanceof ZipError ? e.problem : `other: ${e}`));

describe("the locked ZIP", () => {
  for (const [lock, zip] of [["the old lock", ZIPCRYPTO_ZIP], ["AES 128", AES128_ZIP], ["AES 256", AES256_ZIP]] as const) {
    it(`opens with its password: ${lock}`, async () => {
      const read = await open(zip, PASSWORD);
      expect(read?.characters.map((c) => c.name)).toEqual(["Captain Oriel", "Sadie Bloom"]);
      expect(read?.chats.map((c) => c.lines.length)).toEqual([2, 3]);
    });
    it(`says it's locked, and says when the password is wrong: ${lock}`, async () => {
      expect(await problem(open(zip))).toBe("locked");
      expect(await problem(open(zip, "someone@example.com"))).toBe("wrong_password");
    });
  }

  it("opens one with no lock, whether or not a password was typed", async () => {
    expect((await open(PLAIN_ZIP))?.chats).toHaveLength(2);
    expect((await open(PLAIN_ZIP, PASSWORD))?.chats).toHaveLength(2);
  });
  it("says when the file is no ZIP, or is cut short", async () => {
    expect(await problem(readZipJson(new Blob(["hello"]), undefined, exportReader().file))).toBe("unreadable");
    const cut = Buffer.from(PLAIN_ZIP, "base64").subarray(0, 700);
    expect(await problem(readZipJson(new Blob([cut]), undefined, exportReader().file))).toBe("unreadable");
    expect(isZip(new Uint8Array(Buffer.from(PLAIN_ZIP, "base64")))).toBe(true);
    expect(isZip(new TextEncoder().encode('{"a":1}'))).toBe(false);
  });
});

describe("the file a person picks", () => {
  const opened = async (b64: string, password?: string) => {
    const got = await openExport(file(b64), password);

    return "read" in got ? got.read.chats.length : got.problem;
  };

  it("opens with the address as a phone types it: a capital first letter, a space after", async () => {
    expect(await opened(AES256_ZIP, "Maren@example.com ")).toBe(2);
    expect(await opened(ZIPCRYPTO_ZIP, " maren@example.com")).toBe(2);
  });

  it("asks for the password, then says when it's the wrong one", async () => {
    expect(await opened(AES256_ZIP)).toBe("locked");
    expect(await opened(AES256_ZIP, "someone@example.com")).toBe("wrong_password");
  });

  it("says so when the file is no export: a photo, an empty download, a web page saved as the ZIP", async () => {
    for (const bytes of [Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.from(""), Buffer.from("<!doctype html><title>Link expired</title>")]) {
      expect(await openExport(new Blob([bytes]))).toEqual({ problem: "unreadable" });
    }

    expect(await openExport(new Blob(['{"username":"maren"}']))).toEqual({ problem: "empty" });
  });

  it("calls a damaged file damaged, and not a wrong password", async () => {
    const zip = Buffer.from(AES256_ZIP, "base64");

    // Past the name and the lock's own bytes, in the packed chats.
    zip[zip.indexOf("message.json") + 120] ^= 0xff;
    expect(await opened(zip.toString("base64"), PASSWORD)).toBe("unreadable");
  });
});

describe("what's in it", () => {
  it("puts each chat in order, with its character, and says who spoke", async () => {
    const read = (await open(ZIPCRYPTO_ZIP, PASSWORD))!;
    const [sadie, oriel] = read.chats; // the last one talked in comes first
    expect(oriel.name).toBe("Captain Oriel");
    expect(read.characters[oriel.character!].name).toBe("Captain Oriel");
    expect(oriel.lines.map((l) => [l.who, l.text.slice(0, 12)])).toEqual([["them", "*Oriel looks"], ["you", "sorry, the f"], ["them", "*Oriel pours"]]);
    expect(oriel.told).toBe(false);
    expect(sadie.name).toBe("Sadie Bloom");
    expect(sadie.lines.map((l) => l.who)).toEqual(["them", "you"]);
  });

  it("writes a chat out as text a person can keep", async () => {
    const oriel = (await open(PLAIN_ZIP))!.chats[1];
    expect(chatText(oriel, { them: "Oriel", you: "Maren" }).split("\n")).toEqual([
      "— 2026-03-14 —",
      "Oriel: *Oriel looks up from the lamp, one glove off.* You're late, Maren. The kettle isn't.",
      "Maren: sorry, the ferry. i brought oranges",
      "Oriel: *Oriel pours, not looking at you.* Then you can hold the ladder.",
    ]);
    expect(swapSides(oriel).lines.map((l) => l.who)).toEqual(["you", "them", "you"]);
  });

  it("dates a saved chat by the day where the person is, as the page does", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");

    const late = readExport([{ name: "message.json", text: '[{"chat_id":"x","raw_content":"Goodnight.","create_time":"2026-10-03 03:30:00+00:00"}]' }])!;

    expect(chatText(late.chats[0], { them: "Oriel", you: "Maren" })).toBe("— 2026-10-02 —\nOriel: Goodnight.");
  });

  it("gives a character's record to the importer as labelled fields", async () => {
    const [oriel, sadie] = (await open(PLAIN_ZIP))!.characters;
    expect(characterText(oriel)).toContain("Name: Captain Oriel\nTagline: Keeps the light on\nDescription: A lighthouse keeper");
    expect(characterText(sadie)).not.toContain("Tagline");
  });

  it("names a chat with somebody else's character from how it is told", () => {
    const at = (s: number) => new Date(Date.UTC(2026, 5, 1) + s * 1000).toISOString();
    const lines = ["*Marisol looks up from the bar.* You again.", "me again", "*Marisol pours two.* Sit.", "ok", "*Marisol waits.* Well?"];
    const read = readExport([{ name: "message.json", text: JSON.stringify(lines.map((raw_content, i) => ({ chat_id: "x", raw_content, create_time: at(i * 20) }))) }])!;
    expect(read.chats[0]).toMatchObject({ name: "Marisol", character: null });
  });

  it("names it in the other languages too, from who the *actions* open with", () => {
    const told = {
      Camille: ["*Camille lève les yeux.* Je t'attendais. Je savais que tu viendrais.", "salut", "*Camille sourit.* Je t'ai gardé une place."],
      Marisol: ["*Marisol sonríe.* Buenas. Buenas noches, digo.", "hola", "*Marisol deja las llaves.* Buenas noticias, por fin."],
      Jonas: ["*Jonas blickt auf.* Ich habe gewartet. Ich dachte schon, du kommst nicht.", "hi", "*Jonas lacht.* Ich mach Tee."],
      Bagas: ["*Bagas menoleh pelan.* Kamu lagi.", "halo", "*Bagas menuang teh.* Duduk."],
    };

    for (const [name, lines] of Object.entries(told)) expect(oneChat(lines).chats[0].name, name).toBe(name);
  });

  it("leaves the name blank rather than put a word in front of every line", () => {
    const blank = [
      ["*I look up and smile.* Hey you. Everything is fine.", "hi", "*I pull you in.* Everything is going to be okay.", "ok", "Everything was, until today. Today was a lot. Today is over."],
      ["The door creaks. Something was moving behind it.", "who's there", "No answer. Something was dripping on the floor now."],
      ["Je t'attendais. Je savais que tu viendrais. Je t'ai gardé une place.", "salut", "Je souris. Je te regarde."],
      // Will and Rose are words too, and this chat uses them as words.
      ["Will you stay? Will looks at the clock. You will, won't you?", "yes", "Will looks away. I will too."],
    ];

    for (const lines of blank) expect(oneChat(lines).chats[0], lines[0]).toMatchObject({ name: "", character: null });
  });

  it("takes nobody's name from an *action* that says only what's done, or who does it in another language", () => {
    const blank = [
      ["*Smiles at you* Hey there, stranger.", "hi", "*Smiles and leans in* You're cute when you're nervous.", "am not", "*Laughs* You so are."],
      ["*Leaning against the doorframe, arms crossed* You're late.", "traffic", "*Leaning closer* Liar."],
      ["*Él sonríe desde la barra.* Llegas tarde.", "perdón", "*Él sirve dos copas.* Siéntate."],
      ["*Ella levanta la vista.* Otra vez tú.", "sí", "*Ella sonríe.* Siéntate."],
      ["*Ele sorri do balcão.* Você demorou.", "desculpa", "*Ele serve dois copos.* Senta."],
      ["*Je souris.* Tu es en retard.", "désolée", "*Je pose deux verres.* Assieds-toi.", "merci", "*J'attends.* Alors ?"],
      ["*Er lächelt.* Du bist spät.", "sorry", "*Er stellt zwei Gläser hin.* Setz dich."],
      ["*Dia tersenyum.* Kamu telat.", "maaf", "*Dia menuang teh.* Duduk."],
      ["Thunder rolls over the bay. You shouldn't have come.", "but i did", "Thunder rolls again, closer. Then stay."],
    ];

    for (const lines of blank) expect(oneChat(lines).chats[0].name, lines[0]).toBe("");

    // The same words are somebody's name where English follows them, and so are "Rose" and "Starling".
    for (const name of ["Ella", "Dan", "Rose", "Starling"]) expect(oneChat([`*${name} smiles.* You're late.`, "traffic", `*${name} nods.* Sit.`]).chats[0].name).toBe(name);
  });

  it("takes nobody's name when no one does most of it: a group, or a brother in the room of somebody who says I", () => {
    expect(oneChat(["*Gojo grins.* Yo! *Geto sighs.* Ignore him.", "hi both", "*Geto pours tea.* Sit. *Gojo steals it.* Mine."]).chats[0].name).toBe("");
    expect(oneChat(["*I look at the door as it opens. Marcus walks in.* Great.", "who's that", "*I sigh. Marcus sits down between us.* My brother.", "hi marcus", '*Marcus grins and steals a fry.* "So you\'re the one."']).chats[0].name).toBe("");

    const long = Array.from({ length: 200 }, (_, i) => (i % 2 ? "haha" : i === 60 || i === 140 ? "The door opens. Marcus walks in with rain in his hair." : "You always say that. Come here and say it again."));

    expect(oneChat(long).chats[0].name).toBe("");
  });

  it("knows who the person plays, and never calls the character that", () => {
    const lines = ["*Damien leans on the bar.* Elena. *Elena looks away first, she always does.*", "*Elena rolls her eyes* you wish", "*Damien laughs, low.* I do. *Elena feels her cheeks warm.*", "*Elena sits* one drink", "*Elena takes the glass and Damien watches her hands.* One drink."];

    expect(oneChat(lines).chats[0].name).toBe("Damien");
  });

  it("keeps a name that's a word as well, when the chat hardly uses the word", () => {
    const long = (name: string, word: string) => [...Array.from({ length: 60 }, (_, i) => (i % 2 ? `ok ${i}` : `*${name} leans on the rail.* Then tell me about it.`)), "go on", `*${name} flicks ${word} off the sleeve.* There.`];

    for (const [name, word] of [["Ash", "ash"], ["Rose", "a rose petal"], ["Will", "it away, I will never learn, dust"]]) expect(oneChat(long(name, word)).chats[0].name).toBe(name);
  });

  it("doesn't take a chat for one of theirs because it opens with the same short hello", () => {
    const mine = [{ name: "Test Bot", greeting: "Hi!", definition: "A test." }];
    const theirs = oneChat(["*Magnus bars the door and says nothing for a while.* You again.", "hi", "*Magnus pours two.* Sit."], mine);

    expect(theirs.chats[0]).toMatchObject({ name: "Magnus", character: null });
    expect(oneChat(["Hi!", "hey", "*Magnus pours two.* Sit.", "ok", "*Magnus nods.*"], mine).chats[0]).toMatchObject({ name: "Magnus", character: null });
    // Nothing says who it was: it's asked, not guessed.
    expect(oneChat(["Hi!", "hi yourself"], mine).chats[0]).toMatchObject({ name: "", character: null });
    expect(oneChat(["Hi!", "hi Test Bot"], mine).chats[0]).toMatchObject({ name: "Test Bot", character: 0 });
    // "Al" is a name in this chat, and not in "also".
    expect(oneChat(["Hi!", "also, hello"], [{ name: "Al", greeting: "Hi!", definition: "A test." }]).chats[0].character).toBeNull();
  });

  it("knows a greeting written without spaces, whatever the person is called in it", () => {
    const luna = { name: "ルナ", greeting: "「おかえり、{{user}}。今日も遅かったね」*ソファから手を振る*", definition: "天文学者" };

    expect(oneChat(["「おかえり、アレクサンダー。今日も遅かったね」*ソファから手を振る*", "ただいま"], [luna]).chats[0]).toMatchObject({ name: "ルナ", character: 0 });
    expect(oneChat(["こんにちは、何かお手伝いできますか？", "はい"], [{ ...luna, greeting: "こんにちは、何かお手伝いできますか？" }]).chats[0].character).toBeNull();
  });

  it("keeps every character they made: a copy they rewrote, one with no greeting, one never finished", () => {
    const vane = { name: "Luna", title: "Stargazer", greeting: "*Luna looks up from the telescope.* You're late.", definition: "A first try." };
    const made = [vane, vane, { ...vane, definition: "A second try, much longer." }, { name: "Luna", definition: "No greeting." }, { name: "Night watchman", title: "Never finished" }];

    expect(oneChat(["hello"], made).characters.map((c) => c.definition || c.title)).toEqual(["A first try.", "A second try, much longer.", "No greeting.", "Never finished"]);
    // A name and a line about them are a character in the characters' own file only: a persona has those too.
    expect(readExport([{ name: "user.json", text: JSON.stringify([{ name: "Maren", title: "Me" }]) }])).toBeNull();
  });

  it("tells two characters of theirs with one name apart by how the chat opened", () => {
    const pirate = { name: "Luna", title: "Pirate", greeting: "*Luna spins a knife on the table and grins at you.* Pay up, sailor, or swim home tonight.", definition: "A pirate." };
    const astronomer = { name: "Luna", title: "Astronomer", greeting: "*Luna locks the observatory door behind you, slowly.* Now. Tell me what you saw up there.", definition: "An astronomer." };
    const { chats, characters } = oneChat([astronomer.greeting, "a light", "*Luna writes it down.* Go on."], [pirate, astronomer]);
    const title = (name: string) => characters[renamed(chats[0], name, characters).character ?? -1]?.title;

    expect(title("Luna")).toBe("Astronomer");
    expect(title("luna ")).toBe("Astronomer");

    // Somebody else's Luna, with a greeting of her own: neither of theirs, and nobody's record goes along.
    const other = oneChat(["*Luna shakes the rain out of her coat and drops her bag.* You kept the light on for me, then.", "always", "*Luna sits.* Good."], [pirate]);

    expect(other.chats[0]).toMatchObject({ name: "Luna", character: null });

    // However she opens it, and whatever theirs opens with.
    const speech = '"You\'re late again." *Luna taps her watch and raises an eyebrow, unimpressed.* "Sit down before I change my mind about you."';
    const prose = "Luna shakes the rain out of her coat and drops her bag by the door. She has been gone for three days.";

    for (const opening of [speech, prose])
      for (const greeting of [pirate.greeting, "Hi!", ""]) expect(oneChat([opening, "sorry", "*Luna sits.* Talk."], [{ ...pirate, greeting }]).chats[0], `${opening} / ${greeting}`).toMatchObject({ name: "Luna", character: null });

    // Two of the name and no greeting to go by: neither.
    expect(renamed(oneChat(["evening"], [pirate, astronomer]).chats[0], "Luna", [pirate, astronomer].map((c) => ({ ...c, description: "" }))).character).toBeNull();
  });

  it("goes by the name inside the decorations", () => {
    const luna = { name: "🌙 Luna 🌙", greeting: "*Luna tips her hat.* You're the last one aboard tonight, sailor.", definition: "Runs the night ferry." };

    expect(oneChat(["*Luna coils the rope again.* That makes nine.", "nine what", "*Luna looks at the water.* Crossings."], [luna]).chats[0]).toMatchObject({ name: "🌙 Luna 🌙", character: 0 });
  });

  it("finds their own character by name when a long chat has lost its greeting", () => {
    const vane = { name: "Captain Vane", greeting: "*Vane tips his cap.* You're the last one aboard.", definition: "Runs the night ferry." };
    const chat = ["*Vane coils the rope again.* That makes nine.", "nine what", "*Vane looks at the water.* Crossings."];

    expect(oneChat(chat, [vane]).chats[0]).toMatchObject({ name: "Captain Vane", character: 0 });
    // Two of theirs go by it: neither is taken.
    expect(oneChat(chat, [vane, { ...vane, name: "Old Vane", greeting: "Evening." }]).chats[0]).toMatchObject({ name: "Vane", character: null });
  });

  it("lets the person say who it was: their own character brings its record, anyone else drops it", () => {
    const read = oneChat(["Hi!", "hi Test Bot"], [{ name: "Test Bot", greeting: "Hi!" }]);
    const other = renamed(read.chats[0], "Magnus", read.characters);

    expect(other).toMatchObject({ name: "Magnus", character: null });
    expect(renamed(other, "test bot ", read.characters)).toMatchObject({ name: "test bot ", character: 0 });
  });

  it("knows theirs by a word of the name, however it's typed", () => {
    const theirs = (name: string) => ({ name, greeting: "*Somebody waves from the pier.* Over here, slowpoke, the boat won't wait.", definition: "A test." });

    for (const [full, typed] of [["🌙 Luna 🌙", "luna"], ["Luna Reyes", "Luna"], ["Satoru Gojo", "gojo"], ["Zoë", "Zoe"]]) {
      const read = oneChat(["evening"], [theirs(full)]);

      expect(renamed(read.chats[0], typed, read.characters).character, `${typed} for ${full}`).toBe(0);
    }

    // The whole name wins over a word of another's, and a word two of them share picks neither.
    const two = oneChat(["evening"], [theirs("Luna Reyes"), theirs("Luna")]);
    expect(renamed(two.chats[0], "Luna", two.characters).character).toBe(1);
    const reyes = oneChat(["evening"], [theirs("Luna Reyes"), theirs("Marco Reyes")]);
    expect(renamed(reyes.chats[0], "Reyes", reyes.characters).character).toBeNull();
    // A chat told by the surname brings its record too.
    expect(oneChat(["*Gojo grins and pushes up his blindfold.* Yo.", "hi", "*Gojo laughs.* Miss me?"], [theirs("Satoru Gojo")]).chats[0]).toMatchObject({ name: "Satoru Gojo", character: 0 });
  });

  it("guesses the name again when the sides are swapped, and leaves one the person typed", () => {
    const [chat] = oneChat(["*Elena rolls her eyes and sits down.* you wish", "*Damien laughs, low.* I do.", "*Elena takes the glass.* one drink", "*Damien pours.* One drink.", "*Elena smiles.* ok two", "*Damien watches her hands.* Three, then."]).chats;

    expect(chat.name).toBe("Elena");
    expect(swapSides(chat).name).toBe("Damien");
    expect(swapSides(swapSides(chat)).name).toBe("Elena");
    expect(swapSides(renamed(chat, "D.", [])).name).toBe("D.");
  });

  it("keeps a chat in order when one line has no time, and a turn the ZIP holds twice once", () => {
    const at = (m: number) => `2026-03-14 21:0${m}:00+00:00`;

    const rows = [
      { chat_id: "x", raw_content: "three", create_time: at(3) },
      { chat_id: "x", raw_content: "no time", create_time: null },
      { chat_id: "x", raw_content: "one", create_time: at(1) },
      { chat_id: "x", raw_content: "two", create_time: at(2) },
    ];

    const text = JSON.stringify(rows);
    const read = readExport([{ name: "message.json", text: JSON.stringify(rows) }, { name: "copy/message.json", text }])!;

    expect(read.chats[0].lines.map((l) => l.text).slice(0, 4)).toEqual(["one", "two", "three", "no time"]);
    expect(read.chats[0].lines.filter((l) => l.at)).toHaveLength(3);
  });

  it("finds a chat by its words as somebody would type them, or by who it was with", () => {
    const { chats } = oneChat(["*Marisol looks up.* You’re early.", "am I", "*Marisol waits.* I kept\n\nyour seat."]);
    const lines = (asked: string) => searchChats(chats, asked).map((f) => f.line);

    expect(lines("you're EARLY")).toEqual([0]);
    expect(lines("looks up. You’re")).toEqual([0]); // across the end of an *action*
    expect(lines("kept your  seat")).toEqual([2]);
    expect(lines("marisol waits")).toEqual([2]);
    expect(lines("nothing like it")).toEqual([]);
    expect(lines(" ")).toEqual([null]);
    expect(searchChats([{ ...chats[0], name: "The Barkeep" }], "barkeep").map((f) => f.line)).toEqual([null]);
  });

  it("reads the older shapes, where the file does say who spoke", () => {
    const nested = { characters: [], histories: { histories: [{ external_id: "h1", msgs: [{ src__name: "Oriel", src__is_human: false, text: "Evening." }, { src__is_human: true, text: "Evening." }, { src__is_human: true, text: "Cold out." }] }] } };
    const turns = { turns: [{ turn_key: { chat_id: "t1" }, author: { is_human: false }, primary_candidate_id: "b", candidates: [{ candidate_id: "a", raw_content: "No." }, { candidate_id: "b", raw_content: "Yes." }] }] };
    const read = readExport([{ name: "old.json", text: JSON.stringify(nested) }, { name: "chat2.json", text: JSON.stringify(turns) }])!;
    const old = read.chats.find((c) => c.id === "h1")!;
    expect(old.told).toBe(true);
    expect(old.lines.map((l) => l.who)).toEqual(["them", "you", "you"]);
    expect(read.chats.find((c) => c.id === "t1")!.lines.map((l) => l.text)).toEqual(["Yes."]);
  });

  it("finds nothing in a file that isn't an export", () => {
    expect(readExport([{ name: "a.json", text: '{"username":"maren","first_name":"Maren"}' }])).toBeNull();
    expect(readExport([{ name: "a.json", text: "not json at all" }])).toBeNull();
    expect(readExport([{ name: "a.json", text: "" }])).toBeNull();
  });
});

describe("bringing somebody here", () => {
  const vane = { name: "Captain Vane", title: "", description: "Runs the night ferry.", greeting: "*Vane tips his cap.* You're the last one aboard, {{user}}. *He nods at the bench.* Sit.", definition: "" };

  const chat = (over: Partial<ExportChat> = {}): ExportChat => ({
    id: "x",
    lines: [
      { who: "them", at: 0, text: "*Vane pulls the blanket up.* You haven't slept since the hearing, Maren." },
      { who: "you", at: 0, text: "no" },
    ],
    character: 0,
    greeted: 0,
    name: "Captain Vane",
    told: true,
    ...over,
  });

  it("keeps how a character of theirs says hello, actions and all", () => {
    const read = importCharacter(chatHandoff(chat(), vane).text);

    if (read.ok !== true) throw new Error("not read");

    expect(read.draft.extras.lines?.hello).toBe("You're the last one aboard, you. Sit.");
  });

  it("starts the short form from where the chat stopped: its last line and the one it answered, the end of each", () => {
    const say = (who: WhoSaid, words: string) => `${who === "them" ? "Vane" : "I"}: ${words}`;
    const stopped = (lines: [WhoSaid, string][]) => lastExchange(chat({ lines: lines.map(([who, said]) => ({ who, at: 0, text: said })) }), say);

    expect(lastExchange(chat(), say)).toBe("Vane: Vane pulls the blanket up. You haven't slept since the hearing, Maren.\nI: no");
    // Two of theirs in a row, and a line with nothing in it: the last one that says something, and what it answered.
    expect(stopped([["you", "Are we lost?"], ["them", "Never."], ["them", "Maybe a little."], ["them", " "]])).toBe("I: Are we lost?\nVane: Maybe a little.");
    expect(stopped([["them", "Sit."]])).toBe("Vane: Sit.");
    expect(stopped([])).toBe("");

    const long = stopped([["them", `${"The river was high that night. ".repeat(20)}He put the lamp out.`]]);
    expect(long.length).toBeLessThan(280);
    expect(long).toMatch(/^Vane: The river was high that night\. .*He put the lamp out\.$/);
    // One sentence with nowhere to start: cut, and said to be.
    expect(stopped([["you", "and then ".repeat(80)]])).toMatch(/^I: …/);
  });

  it("never makes a private chat's first line somebody's public hello", () => {
    const { text, history } = chatHandoff(chat({ character: null }), null);
    const read = importCharacter(text);

    expect(text).toBe("Name: Captain Vane");
    expect(read.ok === true && read.draft.extras.lines?.hello).toBeFalsy();
    // It still goes along inside the chat, which stays between the two of them.
    expect(history).toContain("Captain Vane: *Vane pulls the blanket up.*");
  });

  it("hands a long chat on whole, so /import says how much of it was read", () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i): ExportChat["lines"][number] => ({ who: i % 2 ? "you" : "them", at: 0, text: `line ${i} about the ferry, the tide and the lamp` }));
    const { history, leftOut } = chatHandoff(chat({ lines: lines(900) }), null);

    expect(history).toContain("line 0 about");
    expect(leftOut).toBe(0);
    expect(historySource(history, null, leftOut)).toMatchObject({ trimmed: true, total: history.length });

    // Past what its box holds: how it began and how it stands now, and /import still counts from the whole of it.
    const all = chat({ lines: lines(9_000) });
    const huge = chatHandoff(all, null);
    const read = historySource(huge.history, null, huge.leftOut);

    expect(huge.history.length).toBeLessThanOrEqual(200_000);
    expect(huge.history).toContain("Captain Vane: line 0 about");
    expect(huge.history).toContain("You: line 8999 about");
    expect(read.total).toBe(chatText(all, { them: "Captain Vane", you: "You" }).length);
    expect(read.text).toMatch(/^Captain Vane: line 0 about[^]*You: line 8999 about/);
  });
});

describe("a big file, a piece at a time", () => {
  const records = [{ a: 'quote \\" and ] and }', n: [1, [2]] }, { b: "smile 😀, line\nbreak" }, 3, "x,y", { c: {} }];
  const text = ` \n${JSON.stringify(records, null, 1)}\n`;
  it("finds the same records wherever the pieces are cut", () => {
    for (let size = 1; size < 40; size++) {
      const got: unknown[] = [];
      const r = jsonRecords((v) => got.push(v));

      for (let i = 0; i < text.length; i += size) r.push(text.slice(i, i + size));
      r.end();
      expect(got, `pieces of ${size}`).toEqual(records);
    }
  });
  it("keeps the records before a file that was cut off", () => {
    const got: unknown[] = [];
    const r = jsonRecords((v) => got.push(v));
    r.push('[{"a":1},{"b":2},{"c":');
    r.end();
    expect(got).toEqual([{ a: 1 }, { b: 2 }]);
  });
  it("reads one record a line, and one object with everything in it", () => {
    const read = (text: string) => {
      const got: unknown[] = [];
      const r = jsonRecords((v) => got.push(v));

      r.push(text);
      r.end();

      return got;
    };

    expect(read('{"a":1}\n{"b":2}\n')).toEqual([{ a: 1 }, { b: 2 }]);
    expect(read('{"messages":\n[1,2]}')).toEqual([{ messages: [1, 2] }]);
  });
  it("reads the export's times, which Safari's own parser refuses", () => {
    expect(exportTime("2026-03-14 21:07:33.120442+00:00")).toBe(Date.UTC(2026, 2, 14, 21, 7, 33, 120));
    expect(exportTime("2026-03-14T21:07:33Z")).toBe(Date.UTC(2026, 2, 14, 21, 7, 33));

    for (const same of ["2026-03-14 21:07:33 UTC", "2026-03-14 21:07:33+00", "2026-03-14 21:07:33 +00:00", "2026-03-14 21:07:33"]) expect(exportTime(same), same).toBe(Date.UTC(2026, 2, 14, 21, 7, 33));

    for (const n of [1773522453, 1773522453e3, 1773522453e6, 1773522453e9]) expect(exportTime(n), String(n)).toBe(1773522453000);
    expect(exportTime("yesterday")).toBe(0);
  });
});

describe("who said it", () => {
  const T = Date.UTC(2026, 3, 1);

  /** [side, seconds since the line before, text] → the lines without their sides, and the sides. */
  const chat = (rows: [WhoSaid, number, string][]) => {
    let at = T;

    return { lines: rows.map(([, gap, text]) => ({ text, at: (at += gap * 1000) })), sides: rows.map(([who]) => who) };
  };

  const them = (gap: number, n: number): [WhoSaid, number, string] => ["them", gap, `*Oriel turns the lamp down a notch.* "Number ${n}, then. You were going to tell me about the ferry."`];
  const you = (gap: number, n: number): [WhoSaid, number, string] => ["you", gap, `ok number ${n}`];
  const turns = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => [you(35 + i, from + i), them(2, from + i)]).flat();

  it("takes turns, starting with the character", () => {
    const c = chat([them(0, 0), ...turns(1, 6)]);
    expect(whoSaid(c.lines, "Captain Oriel")).toEqual(c.sides);
  });
  it("keeps in step past a line the export lost", () => {
    const c = chat([them(0, 0), ...turns(1, 5), them(50, 5), ...turns(6, 10)]);
    expect(whoSaid(c.lines)).toEqual(c.sides);
  });
  it("keeps in step past a reply that was drawn again, twice", () => {
    const c = chat([them(0, 0), ...turns(1, 5), them(7, 5), them(6, 6), ...turns(7, 12)]);
    expect(whoSaid(c.lines)).toEqual(c.sides);
  });
  it("copes with one line, none, and lines with no times", () => {
    expect(whoSaid([])).toEqual([]);
    expect(whoSaid([{ text: "Hello.", at: 0 }])).toEqual(["them"]);
    const c = chat([them(0, 0), ...turns(1, 6)]);
    expect(whoSaid(c.lines.map((l) => ({ ...l, at: 0 })))).toEqual(c.sides);
  });
});
