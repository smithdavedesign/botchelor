/**
 * The Character.AI export reader (lib/cai-export.ts, lib/zip-open.ts): the locked ZIP opens on the device, the chats come
 * out whole and in order, each belongs to the right character, and who said what is worked out where the file doesn't say.
 */
import { describe, expect, it } from "vitest";
import { characterText, chatText, exportTime, jsonRecords, readExport, exportReader, swapSides, whoSaid, type WhoSaid } from "@/lib/cai-export";
import { isZip, readZipJson, ZipError } from "@/lib/zip-open";
import { AES128_ZIP, AES256_ZIP, PLAIN_ZIP, ZIPCRYPTO_ZIP } from "./fixtures/cai-export-zips";

const PASSWORD = "maren@example.com";
const file = (b64: string) => new Blob([Buffer.from(b64, "base64")]);

async function open(b64: string, password?: string) {
  const reader = exportReader();
  await readZipJson(file(b64), password, reader.file);
  return reader.done();
}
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
    expect(chatText(oriel, "Oriel", "Maren").split("\n")).toEqual([
      "— 2026-03-14 —",
      "Oriel: *Oriel looks up from the lamp, one glove off.* You're late, Maren. The kettle isn't.",
      "Maren: sorry, the ferry. i brought oranges",
      "Oriel: *Oriel pours, not looking at you.* Then you can hold the ladder.",
    ]);
    expect(swapSides(oriel).lines.map((l) => l.who)).toEqual(["you", "them", "you"]);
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
  it("reads the export's times, which Safari's own parser refuses", () => {
    expect(exportTime("2026-03-14 21:07:33.120442+00:00")).toBe(Date.UTC(2026, 2, 14, 21, 7, 33, 120));
    expect(exportTime("2026-03-14T21:07:33Z")).toBe(Date.UTC(2026, 2, 14, 21, 7, 33));
    expect(exportTime(1773522453)).toBe(1773522453000);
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
