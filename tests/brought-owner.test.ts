// What somebody sees of the character they brought here from another app (lib/brought.ts): nothing blank where the short
// form asked them nothing, one link that finishes it, and only what's true of one nobody else knows is there. The gates
// behind it are tests/brought-dates.test.ts and tests/brought-public.test.ts.
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined) }),
  headers: async () => new Headers(),
}));

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GET as cardRoute } from "@/app/api/characters/[id]/card/route";
import CharacterPhone from "@/app/CharacterPhone";
import EditCharacterPage from "@/app/characters/[id]/edit/page";
import OwnerControls from "@/app/characters/[id]/OwnerControls";
import CharacterPage from "@/app/characters/[id]/page";
import CreatePage from "@/app/create/page";
import I18nProvider from "@/app/I18nProvider";
import { whoLines } from "@/lib/adult/voice";
import { saveBrought } from "@/lib/bring";
import { unfinished } from "@/lib/brought-gate";
import { characterPublicView, characterSelfView, loadCharacter } from "@/lib/character";
import { sendCharacterWeeks, weekOf } from "@/lib/character-life";
import { characterPhone } from "@/lib/character-phone";
import { listMyCharacters } from "@/lib/game";
import { HOUSE_CHARACTERS } from "@/lib/house";
import es from "@/lib/i18n/messages/es";
import type { Messages } from "@/lib/i18n/translate";
import { portraitPrompt } from "@/lib/image";
import { dealtEvent } from "@/lib/life";
import { handleMcpMessage } from "@/lib/mcp";
import { seasonIdAt } from "@/lib/season-cast";
import { sinceYouWereHere } from "@/lib/since";
import { veoClipPrompt } from "@/lib/video";
import { api, BASE_URL, episodeJson, scriptedModel, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";
import { inUse } from "./in-use";

type Someone = { id: string; cookie: string };

const SHEET = { traits: ["gentle", "dry", "nocturnal"], want: "Someone who hears the bells", dealbreaker: "Alarm clocks" };

const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  jar.cookies.clear();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const someone = (): Someone => {
  const id = randomUUID();

  return { id, cookie: signedInCookie(id) };
};

/** As the short form saves it. */
const brought = async (whose: Someone): Promise<string> =>
  (await saveBrought(t.db, { userId: whose.id, key: randomUUID(), name: "Quillon Thistlewood", age: 41, who: "He mends clocks.", pronouns: "he/him", from: "cai", left: ["We were in the tower."], about: [] })).characterId;

/** The same, when what they wrote about it may have been about themselves: those words aren't kept (app/api/characters/bring/route.ts). */
const broughtUnsaid = async (whose: Someone): Promise<string> => {
  const id = await brought(whose);
  await t.db.query(`update characters set bio = '' where id = $1`, [id]);

  return id;
};

const edit = async (id: string, body: Record<string, unknown>, whose: Someone) => expect((await api.editCharacter(id, body, whose.cookie)).status).toBe(200);

const drawn = (element: React.ReactElement) => renderToStaticMarkup(element).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/** A page as its reader gets it, signed in as `whose`. */
async function page(of: (props: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) => Promise<React.ReactElement>, id: string, whose: Someone): Promise<string> {
  jar.cookies = new Map([[whose.cookie.slice(0, whose.cookie.indexOf("=")), whose.cookie.slice(whose.cookie.indexOf("=") + 1)]]);

  return drawn(await of({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
}

async function dated(id: string, whose: Someone, partner = HOUSE_CHARACTERS[0].id): Promise<void> {
  scriptedModel([episodeJson()]);
  const { id: episode } = await (await api.createEpisode({ character_id: id, partner_id: partner }, whose.cookie)).json();
  expect((await api.reveal(episode, whose.cookie)).status).toBe(200);
}

describe("its page", () => {
  it("leaves out what isn't written, and says once how to finish it", async () => {
    const me = someone();
    const id = await broughtUnsaid(me);
    const line = `<a href="/characters/${id}/edit">Finish Quillon's profile to send them on dates</a>`;

    const half = await page(CharacterPage, id, me);
    expect(half).not.toMatch(/Wants:|<ul class="chips"><\/ul>|<p><\/p>/);
    expect(half.split(line)).toHaveLength(2);

    await edit(id, SHEET, me);
    expect(await page(CharacterPage, id, me)).toContain(line);
    await edit(id, { bio: "He mends clocks." }, me);
    const whole = await page(CharacterPage, id, me);
    expect(whole).toContain(`<strong>Wants:</strong> ${SHEET.want}`);
    expect(whole).toContain(`<li class="chip">${SHEET.traits[0]}</li>`);
    expect(whole).not.toContain(line);
  });

  it("asks for the one thing it needs next: its profile, a date, and swiping only once others can swipe back", async () => {
    const me = someone();
    const id = await brought(me);
    const next = async () => /<p class="cta-row owner-manage-row"><a class="button" href="([^"]+)">([^<]+)<\/a>/.exec(await page(CharacterPage, id, me))?.slice(1);

    expect(await next()).toEqual([`/characters/${id}/edit`, "Finish Quillon's profile"]);
    expect(await page(CharacterPage, id, me)).not.toContain(`/create?character=${id}`);
    await edit(id, SHEET, me);
    expect(await next()).toEqual([`/create?character=${id}`, "Send on a date now"]);
    await edit(id, { visibility: "public", extras: PROFILE }, me);
    expect(await next()).toEqual([`/swipe?character=${id}`, "Swipe for Quillon"]);
  });

  it("offers nothing that needs other people to see it until they can", async () => {
    const me = someone();
    const id = await brought(me);
    await edit(id, { ...SHEET, extras: PROFILE, open_to_dates: true }, me);
    await dated(id, me);
    const offered = [`/swipe?character=${id}`, `/graph?focus=${id}`, "Open to dates</span>", "Which new shows would you enter Quillon in?"];
    const others = ["Others rate your character", "Others review your character", "What's public shows here for everyone"];

    for (const talk of ["1", "0"]) {
      vi.stubEnv("CHARACTER_TALK", talk);
      const off = await page(CharacterPage, id, me);
      expect([...offered, ...others, 'id="tab-talk"', 'id="tab-audience"', "This week:"].filter((what) => off.includes(what))).toEqual([]);
      expect(off).toContain("Only you can see it until you put them on the show.");
    }

    await edit(id, { visibility: "public" }, me);
    const on = await page(CharacterPage, id, me);
    expect([...offered, ...others].filter((what) => !on.includes(what))).toEqual([]);
    // The show has no news for one it didn't make up.
    expect(on).not.toContain(dealtEvent(id, seasonIdAt(new Date())));
  });
});

describe("the owner's controls", () => {
  const controls = (over: Partial<React.ComponentProps<typeof OwnerControls>>) =>
    drawn(createElement(OwnerControls, { id: "c1", name: "Quillon Thistlewood", openToDates: true, companionOpen: false, audience: "everyone", whileAway: { mode: "nothing", adopted: false }, ...over }));

  const ONLY_YOU = "🔒 Only you can see Quillon. They're on no list, and nobody else can open this page.";
  const LISTED = "🔒 Private: the directory lists them by name only, and their card shows just their name to everyone else.";
  const FOR_OTHERS = ["swipe deck", "Who can swipe for them", "While you're away"];

  it("one brought here and kept private is on no list: that, and the way onto the show", () => {
    const said = controls({ private: true, brought: true });

    expect(said).toMatch(new RegExp(`${ONLY_YOU.replace(/[.]/g, "\\.")} <button[^>]*>Make public</button>`));
    expect([LISTED, ...FOR_OTHERS].filter((words) => said.includes(words))).toEqual([]);
  });

  it.each([
    ["any other private character is listed by name, as it always was", { private: true }, LISTED],
    ["one brought here and put on the show is like any other", { private: false, brought: true }, "Public: anyone can open their card from the directory."],
  ])("%s", (_, over, line) => {
    const said = controls(over);

    expect(said).toContain(line);
    expect(said).not.toContain(ONLY_YOU);
    expect(FOR_OTHERS.filter((words) => !said.includes(words))).toEqual([]);
  });

  it("one that's on the show says what else leaves with it before it's taken off", () => {
    const dates = "If you make Quillon private, their dates come off the show too, and don't come back by themselves.";

    expect(controls({ private: false, brought: true })).toMatch(new RegExp(`${dates} <button[^>]*>Make private</button>`));

    // The dates of any other character stay where they are.
    for (const over of [{ private: false }, { private: true }, { private: true, brought: true }]) expect(controls(over)).not.toContain(dates);
  });

  describe("in use", () => {
    /** The controls in English, or in Spanish when its words are given, once this is pressed. */
    const pressed = (label: string, answer: Response, messages?: Messages) => {
      const asked: string[] = [];

      vi.stubGlobal("fetch", async (url: string, { method }: RequestInit) => {
        asked.push(`${method} ${url}`);

        return answer;
      });

      const owner = inUse(createElement(I18nProvider, { locale: messages ? "es" : "en", messages: messages ?? {}, children: createElement(OwnerControls, { id: "c1", name: "Quillon Thistlewood", openToDates: false }) }));
      owner.fire(owner.find((el) => el.tag === "button" && el.text === label)!, "onClick");

      return { owner, asked };
    };

    it("one who's with somebody is said to be, in words for a person, when it can't be opened to dates", async () => {
      const { owner } = pressed("Open to dates", Response.json({ error: "taken", message: "Set them to more than one first (agents: partner_style: \"open\")." }, { status: 409 }));

      await owner.until(() => expect(owner.text()).toContain("Quillon is with someone and only wants one partner. To open them to dates, change “One partner or more” in Settings first."));
      expect(owner.text()).not.toContain("agents:");
    });

    it("deleting it is asked about first, with all that goes, in the reader's own language", async () => {
      const said: string[] = [];
      let yes = false;

      vi.stubGlobal("confirm", (words: string) => {
        said.push(words);

        return yes;
      });

      expect(pressed("Delete Quillon", Response.json({ deleted: true })).asked).toEqual([]);
      expect(said).toEqual(["Delete Quillon Thistlewood? Any conversation you've had with them goes too, and this can't be undone. If they've been on a date, that episode stays, but it's no longer yours."]);

      yes = true;
      expect(pressed("Borrar a Quillon", Response.json({ deleted: true }), es.client).asked).toEqual(["DELETE /api/characters/c1"]);
      expect(said[1]).toMatch(/^¿Borrar a Quillon Thistlewood\?.*conversación/);
    });
  });
});

describe("its edit page", () => {
  const HINT = "Traits, what they want and a dealbreaker are for dates. Leave them blank until you want to send Quillon on one.";
  const needed = (html: string) => [...html.matchAll(/<input[^>]*\bname="(trait\d|want|dealbreaker)"[^>]*>/g)].filter(([input]) => /\brequired\b/.test(input)).map(([, name]) => name);

  it("asks for none of a date's three until it's on the show, and shows it in nobody's deck", async () => {
    const me = someone();
    const id = await brought(me);
    const half = await page(EditCharacterPage, id, me);

    expect(needed(half)).toEqual([]);
    expect(half).toContain(HINT);
    expect(half).not.toMatch(/How others will see them|In the swipe deck|to save\./);
    expect(half).not.toContain(dealtEvent(id, seasonIdAt(new Date())));
    expect(half).toContain("Change picture");

    await edit(id, { ...SHEET, visibility: "public" }, me);
    const on = await page(EditCharacterPage, id, me);
    expect(needed(on)).toEqual(["trait1", "trait2", "trait3", "want", "dealbreaker"]);
    expect(on).not.toContain(HINT);
    expect(on).toContain("How others will see them");
  });
});

it("the page that sends them on a date is the one that finishes them, until there's a whole sheet to send", async () => {
  const me = someone();
  const id = await broughtUnsaid(me);
  const send = () => page(() => CreatePage({ searchParams: Promise.resolve({ character: id }) }), id, me);
  const finishing = { digest: expect.stringMatching(new RegExp(`^NEXT_REDIRECT;[a-z]+;/characters/${id}/edit;`)) };

  await expect(send()).rejects.toMatchObject(finishing);
  await edit(id, SHEET, me);
  await expect(send()).rejects.toMatchObject(finishing);
  await edit(id, { bio: "He mends clocks." }, me);
  expect(await send()).toContain("Quillon Thistlewood");
});

describe("making another, for somebody who has only brought one", () => {
  const steps = (html: string) => [...html.matchAll(/aria-label="Step \d+: ([^"(]+)/g)].map((m) => m[1].trim());

  it("is their first here until the one they brought is on the show: one sentence, and nothing between a paste and its first date", async () => {
    const me = someone();
    const id = await brought(me);
    const create = (query: Record<string, string>) => page(() => CreatePage({ searchParams: Promise.resolve(query) }), id, me);

    expect(await create({})).toContain("Describe them in a sentence or two");
    expect(steps(await create({ imported: "1" }))).toEqual(["Identity", "Look", "Review"]);

    await edit(id, { ...SHEET, visibility: "public" }, me);
    expect(await create({})).not.toContain("Describe them in a sentence or two");
    expect(steps(await create({ imported: "1" }))).toEqual(["Identity", "Look", "Dating profile", "Review"]);
  });

  it("the browser hears that it's off the show, and nothing on its sheet", async () => {
    const me = someone();
    const id = await brought(me);
    let given: unknown;

    await page(async () => {
      const made = await CreatePage({ searchParams: Promise.resolve({}) });
      given = made.props.children.props.myCharacters;

      return made;
    }, id, me);
    expect(given).toEqual([{ id, name: "Quillon Thistlewood", hue: null, portrait: null, private: true, offShow: true, taken: null }]);
  });
});

it("a refusal names everything that's missing, and joins it as its reader's language does", async () => {
  const nothing = { id: "c1", name: "Quillon Thistlewood", bio: "", traits: [], want: null, dealbreaker: null };

  expect((await unfinished(nothing))?.message).toBe("Give Quillon a bio, three traits, something to want and a dealbreaker first.");
  jar.cookies.set("bz_lang", "ko");
  expect((await unfinished({ ...nothing, bio: "He mends clocks.", traits: SHEET.traits }))?.message).toBe("먼저 Quillon에게 원하는 것 및 절대 안 되는 것을 정해 주세요.");
});

describe("wherever its sheet is read", () => {
  /** A label with nothing after it, or a list of nothing. */
  const BLANK = /(Bio|Traits|Wants|Can't stand[^:]*|described as|personality is)[:]?\s*([.,"\n]|$)|undefined|\(\s*\)/m;

  it("a picture, a clip, a scene and the chat are told what's written and nothing else", async () => {
    const me = someone();
    const id = await broughtUnsaid(me);
    const c = (await loadCharacter(t.db, id))!;
    const sitter = { name: c.name, age: c.age, bio: c.bio, traits: [...c.persona.traits], appearance: c.look.appearance, pronouns: c.pronouns };

    for (const [what, words] of Object.entries({
      portrait: portraitPrompt(sitter),
      clip: veoClipPrompt(sitter, true),
      scene: whoLines(c).join("\n"),
      chat: JSON.stringify(characterSelfView(c)),
      partner: JSON.stringify(characterPublicView(c)),
    })) {
      expect(words, what).not.toMatch(BLANK);
      expect(words, what).not.toMatch(/"(bio|traits|want|dealbreaker)"/);
    }

    expect(portraitPrompt(sitter)).toContain("Quillon Thistlewood (he/him), an adult around 41. ");
  });

  it("the card it downloads and the sheet an agent exports are the ones it has", async () => {
    vi.stubEnv("LEGACY_BARE_UID", "1");
    const me = someone();
    const id = await brought(me);
    const card = async (of = id) => (await (await cardRoute(new Request(`${BASE_URL}/api/characters/${of}/card`, { headers: { cookie: me.cookie } }), { params: Promise.resolve({ id: of }) })).json()).data;

    const exported = async (of = id) => {
      const said = await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "export_character", arguments: { character_id: of, agent_id: me.id } } }, {});

      return (said!.result as { structuredContent: { character: Record<string, unknown>; note: string } }).structuredContent;
    };

    const half = await card();
    expect(half.description).toBe("Quillon Thistlewood, 41 (he/him). He mends clocks.");
    expect(half).toMatchObject({ personality: "", scenario: "", extensions: { botchelor: { name: "Quillon Thistlewood", age: 41, bio: "He mends clocks.", pronouns: "he/him" } } });
    const sheet = await exported();
    expect(Object.keys(sheet.character)).not.toEqual(expect.arrayContaining(["traits"]));
    expect(sheet.note).toBe("create_character needs what this one doesn't have yet: traits, want, dealbreaker.");

    const unsaid = await broughtUnsaid(me);
    expect(await card(unsaid)).toMatchObject({ description: "Quillon Thistlewood, 41 (he/him).", extensions: { botchelor: { name: "Quillon Thistlewood", age: 41, pronouns: "he/him" } } });
    expect((await card(unsaid)).extensions.botchelor).not.toHaveProperty("bio");
    expect((await exported(unsaid)).note).toBe("create_character needs what this one doesn't have yet: bio, traits, want, dealbreaker.");

    await edit(id, { ...SHEET, visibility: "public" }, me);
    expect(await card()).toMatchObject({ description: expect.stringContaining(`Wants: ${SHEET.want}`), scenario: expect.stringContaining("is a contestant on Botchelor") });
    expect((await exported()).note).toMatch(/^create_character takes this as it is/);
  });
});

describe("the home page", () => {
  const phone = async (whose: Someone) => (await characterPhone(t.db, whose.id, await listMyCharacters(t.db, whose.id)))!;

  it("its phone leads to its texts and to its profile, then to a first date", async () => {
    const me = someone();
    const id = await brought(me);
    const half = await phone(me);
    const finish = `/characters/${id}/edit`;

    expect(half.next).toEqual([{ key: "first_date", text: "Finish Quillon's profile to send them on dates", href: finish, at: null }]);
    expect(half.action).toEqual({ kind: "open", label: "Open Quillon's texts", href: half.threadHref });
    expect(half.empty).toBe("Nothing new from Quillon.");
    expect(drawn(CharacterPhone({ phone: half }))).toContain(`href="${finish}"`);

    // Its chat deleted, there's still one thing to do and nothing it can't.
    await t.db.query(`delete from companion_threads where character_id = $1`, [id]);
    expect(await phone(me)).toMatchObject({ action: { kind: "link", label: "Finish Quillon's profile", href: finish }, empty: "No dates yet" });

    await edit(id, SHEET, me);
    expect(await phone(me)).toMatchObject({ action: { label: "Send Quillon on a first date", href: `/create?character=${id}` }, next: [{ text: "A first date is a speed date: about a minute, and free" }] });
  });

  it("nobody takes it out and its week is on no show while it's off it", async () => {
    const me = someone();
    const id = await brought(me);
    await edit(id, { ...SHEET, open_to_dates: true }, me);
    await dated(id, me);
    await t.db.query(`insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating) values ('its-face', $1, 'portrait', 'generated', 'm', 'data:image/png;base64,AAAA', 'approved', 'pg')`, [id]);

    expect((await phone(me)).next).toEqual([]);
    await edit(id, { visibility: "public" }, me);
    expect((await phone(me)).next.map((n) => n.key)).toEqual(["weekly", "recap"]);
  });

  it("“since you were here” sends them to finish it, not on a date it can't go on", async () => {
    const me = someone();
    const id = await brought(me);
    const row = async () => (await sinceYouWereHere(t.db, me.id, await listMyCharacters(t.db, me.id)))[0];

    expect(await row()).toMatchObject({ news: "No dates yet", action: "Finish Quillon's profile", href: `/characters/${id}/edit` });
    await edit(id, SHEET, me);
    expect(await row()).toMatchObject({ news: "No dates yet", action: "Send on a date", href: `/create?character=${id}` });
  });
});

it("Sunday's recap is of the show: it has nothing about one that isn't on it", async () => {
  const me = someone();
  const id = await brought(me);
  await edit(id, SHEET, me);
  await dated(id, me);

  expect(await weekOf(t.db, me.id)).toEqual([]);
  expect(await sendCharacterWeeks(t.db, new Date(), { force: true })).toBe(0);

  const { id: ada } = await (await api.createCharacter(validCharacter({ name: "Ada Fenwick" }), me.cookie)).json();
  await dated(ada, me);
  expect(await sendCharacterWeeks(t.db, new Date(), { force: true })).toBe(1);
  const { rows } = await t.db.query<{ title: string; body: string }>(`select title, body from notifications where user_id = $1 and kind = 'character_week'`, [me.id]);
  expect(rows).toEqual([{ title: "📺 Ada's week on the show: 1 date", body: expect.not.stringContaining("Quillon") }]);
});
