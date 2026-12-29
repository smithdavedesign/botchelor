import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as openRoute } from "@/app/api/companion/route";
import { DELETE as deleteRoute, GET as viewRoute, POST as actRoute } from "@/app/api/companion/[id]/route";
import { GET as pictureRoute } from "@/app/api/companion/[id]/pictures/[pictureId]/route";
import { setModerationFetchForTests } from "@/lib/adult/moderation";
import { saveAdultSettings } from "@/lib/adult/settings";
import { loadCharacter } from "@/lib/character";
import { companionPicturePrompt, COMPANION_PICTURE_LIMITS, parsePictureRead, sceneMomentMessages, textMomentMessages, whereOf } from "@/lib/companion-picture";
import { setCompanionModelForTests } from "@/lib/companion";
import { setCompanionReaderForTests } from "@/lib/companion-reader";
import { COMPANION_EXTRAS, companionPictureUrl } from "@/lib/companion-shared";
import { ALL_HOUSE_CHARACTERS, HOUSE_CHARACTERS } from "@/lib/house";
import { withoutExpression } from "@/lib/looks";
import { besideOf, besidePicture, bringsInViewer } from "@/lib/moment-picture";
import { grantPlan } from "@/lib/paid-plans";
import { characterPortrait, venueBackdrop } from "@/lib/portraits";
import { loggedUsage } from "@/lib/spend";
import { monthOf } from "@/lib/spend-shared";
import { setPgStudioFetchForTests } from "@/lib/studio/pg";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// A picture of the moment in a companion thread (lib/companion-picture.ts; docs/companions.md "A picture of the moment,
// the same as Step in"): the picture model and its check are faked, nothing paid is ever called.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
const FIRST = CAST.name.split(/\s+/)[0];
const PLACE = "rooftop_bar";
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
let action = "leans on the railing, grinning";
/** What the picture model was asked, and how the check answers (CLOTHED is pg). */
let drawn: { url: string; body: Record<string, unknown> }[] = [];
let clothing = "CLOTHED";

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  action = "leans on the railing, grinning";
  drawn = [];
  clothing = "CLOTHED";
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (!system.startsWith("You are ")) return "{}";
      return system.includes("playing a scene together") ? JSON.stringify({ say: "The view's better from here.", do: action }) : JSON.stringify({ messages: ["Hey you."] });
    },
  });
  setPgStudioFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    drawn.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response(PNG, { headers: { "content-type": "image/png" } });
  });
  setModerationFetchForTests(async () => Response.json({ choices: [{ message: { content: JSON.stringify({ clothing, age: "ADULTS" }) } }] }));
  await saveAdultSettings(t.db, { venice_key: "placeholder-venice" });
});
afterEach(() => {
  vi.useRealTimers();
  setCompanionModelForTests(null);
  setCompanionReaderForTests(null);
  setPgStudioFetchForTests(null);
  setModerationFetchForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const person = async (opts: { admin?: boolean; plan?: boolean } = {}) => {
  const id = crypto.randomUUID();
  if (opts.admin) await t.db.query("insert into admins (user_id) values ($1)", [id]);
  if (opts.plan) await grantPlan(t.db, id, "companion", "initial", { subscriptionId: `sub_${id.slice(0, 6)}` });
  return { id, cookie: `${signedInCookie(id)}; bz_adult=1` };
};
const tokens = (userId: string, n: number) => t.db.query(`insert into token_grants (id, user_id, episodes, granted_by) values ($1, $2, $3, 'test')`, [crypto.randomUUID(), userId, n]);
const req = (path: string, body: unknown, cookie?: string, method = "POST") =>
  new Request(BASE_URL + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(method === "GET" || method === "DELETE" ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
async function act(cookie: string | undefined, id: string, body: Record<string, unknown>) {
  const res = await actRoute(req(`/api/companion/${id}`, body, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
async function view(cookie: string, id: string) {
  return ((await (await viewRoute(req(`/api/companion/${id}`, null, cookie, "GET"), ctx(id))).json()) as Any).view;
}
const newestReply = (v: Any): string => v.messages.findLast((m: Any) => m.role === "character").id;
/** A thread with the cast member, in a scene on the rooftop: its id and the scene's newest reply. */
async function scene(cookie: string): Promise<{ id: string; reply: string }> {
  const id = ((await (await openRoute(req("/api/companion", { character_id: CAST.id }, cookie))).json()) as Any).thread_id as string;
  const r = await act(cookie, id, { action: "scene", place: PLACE });
  expect(r.status).toBe(200);
  return { id, reply: newestReply(r.body.view) };
}
const picture = (cookie: string | undefined, id: string, messageId: string, buy?: boolean) => act(cookie, id, { action: "picture", message_id: messageId, ...(buy === undefined ? {} : { buy }) });
const rows = async (threadId: string) =>
  (await t.db.query<{ status: string; paid_with: string | null; cost_usd: string | null; message_id: string }>(`select status, paid_with, cost_usd, message_id from companion_pictures where thread_id = $1 order by created_at`, [threadId])).rows;

describe("the shared kit (lib/moment-picture.ts)", () => {
  it("never lets the person into the picture, and names the one beside the scene only while it has a picture", () => {
    expect(bringsInViewer("leans toward you, smiling")).toBe(true);
    expect(bringsInViewer("takes her partner's hand")).toBe(true);
    expect(bringsInViewer("waves at Sam across the bar", ["Sam"])).toBe(true);
    expect(bringsInViewer("leans on the railing, grinning")).toBe(false);
    expect(besideOf("m1", { m1: "p1" })).toBe("m1");
    expect(besideOf("m2", { m1: "p1" })).toBeNull();
    expect(besidePicture({ beside: "m1", pictures: { m1: "p1" } })).toBe("p1");
    expect(besidePicture(null)).toBeNull();
  });

  it("is the kit both products build on: Step in's rules come from it, and the show never imports After Dark", () => {
    const stepIn = readFileSync("lib/adult/step-in-picture.ts", "utf8");
    expect(stepIn).toContain('from "../moment-picture"');
    expect(stepIn).toContain("bringsInViewer(words, viewerNames)");
    expect(readFileSync("app/after-dark/step-in/[id]/StepInPicture.tsx", "utf8")).toContain("useWhileDrawing(");
    for (const f of ["lib/companion-picture.ts", "lib/moment-picture.ts", "app/stage/MomentPicture.tsx"]) expect(readFileSync(f, "utf8")).not.toMatch(/from "[^"]*adult\//);
  });
});

describe("the picture's prompt", () => {
  it("is them alone at the scene's place, doing what the reply says, without their name or the person in it", async () => {
    const c = (await loadCharacter(t.db, CAST.id))!;
    const p = companionPicturePrompt(c, { scene: PLACE, action: `${FIRST} leans on the railing`, text: "", form: null }, { hasFace: true, hasPlace: true });
    // The place is the picture drawn on, and they're put into it: their portrait only says who they are. Drawn on their
    // portrait, the first live pictures kept its stance whatever the reply said.
    expect(p).toMatch(/^An? (photograph|.*illustration)\. The first reference picture is the place: a rooftop bar at golden hour\. Put one person into it: the person in the second reference picture \(a \d+-year-old/);
    expect(p).toContain("with exactly their face, hair and clothes, in a pose and with an expression of their own for this moment, never that picture's pose, angle, expression or framing.");
    expect(p).not.toContain("At a rooftop bar");
    // The moment, as the point of the picture, with the body posed for it.
    expect(p).toMatch(/The moment, and the point of the picture: the (man|woman|person) leans on the railing\./);
    expect(p).toContain("Caught in the middle of doing it: their body, hands and gaze are posed for that action");
    // A scene line's action has no subject: it's given one.
    const chair = companionPicturePrompt(c, { scene: PLACE, action: "Pulls out a chair at the small table near the railing", text: "", form: null }, { hasFace: true, hasPlace: true });
    expect(chair).toMatch(/The moment, and the point of the picture: the (man|woman|person) pulls out a chair at the small table near the railing\./);
    expect(p).not.toContain(FIRST);
    // A name with a title or an accent is taken out as well, whichever part of it the reply used.
    for (const [name, action] of [["Captain Oriel Vane", "Oriel leans on the railing"], ["Zoë Marsh", "Zoë leans on the railing, Zoë's scarf in the wind"]]) {
      const named = companionPicturePrompt({ ...c, name }, { scene: PLACE, action, text: "", form: null }, { hasFace: true, hasPlace: true });
      expect(named).toMatch(/the point of the picture: the (man|woman|person) leans on the railing/);
      expect(named).not.toMatch(/Oriel|Zoë/);
    }
    expect(p).toContain("Only them in the picture: nobody else, not even a hand.");
    expect(p).toContain("Everyone shown is an adult.");
    // A place with no backdrop: their portrait is the one picture, and the place is said.
    const noSet = companionPicturePrompt(c, { scene: PLACE, action: "leans on the railing", text: "", form: null }, { hasFace: true, hasPlace: false });
    expect(noSet).toMatch(/^An? (photograph|.*illustration) of the person in the first reference picture \(a \d+-year-old/);
    expect(noSet).toContain("keep their face, hair and clothes exactly, but not that picture's pose, angle, expression or framing.");
    expect(noSet).toContain("At a rooftop bar at golden hour.");
    // Words that bring the person in are never used: a plain still stands in.
    const you = companionPicturePrompt(c, { scene: PLACE, action: "takes your hand", text: "", form: null }, { hasFace: true, hasPlace: false });
    expect(you).not.toMatch(/\byour?\b/i);
    expect(you).toContain("The moment: turned toward the camera, at ease, looking straight into it.");
    expect(you).not.toContain("Caught in the middle");
    // A story reply: the first sentence of its narration that may be used, never what's said out loud.
    const story = companionPicturePrompt(c, { scene: PLACE, action: null, text: 'You hand over the menu. He sets down his glass and laughs at the sunset. "Order the fries."', form: "story" }, { hasFace: false, hasPlace: false });
    expect(story).toContain("The moment, and the point of the picture: He sets down his glass and laughs at the sunset.");
    expect(story).not.toContain("fries");
    // Texted: a selfie as they text.
    expect(companionPicturePrompt(c, { scene: null, action: null, text: "hey", form: null }, { hasFace: true, hasPlace: false })).toContain("A casual selfie, seen through the camera at the end of their own outstretched arm");
  });

  it("says how they're posed, from the pose read, held to the same rules as the reply's words", async () => {
    const c = (await loadCharacter(t.db, CAST.id))!;
    const moment = { scene: PLACE, action: "pulls out a chair, gesturing to the view", text: "", form: null } as const;
    const posed = companionPicturePrompt(c, moment, { hasFace: true, hasPlace: true, pose: `${FIRST} pulls out a chair with one hand and stretches the other arm toward the skyline, smiling.` });
    // After the moment, before the framing; the character's name never reaches the prompt.
    expect(posed).toMatch(/How they are posed: the (man|woman|person) pulls out a chair with one hand and stretches the other arm toward the skyline, smiling\./);
    expect(posed.indexOf("The moment, and the point")).toBeLessThan(posed.indexOf("How they are posed"));
    // Each hand named, so the second gesture isn't lost (the live picture of #2278 drew the chair and dropped "gesturing to the view").
    expect(posed).toContain("Both hands exactly as described, each doing its own thing.");
    expect(posed.indexOf("How they are posed")).toBeLessThan(posed.indexOf("Caught in the middle"));
    expect(posed).not.toContain(FIRST);
    // A pose with the person in it, or over the PG line, is dropped; the reply's words still stand.
    for (const pose of ["He reaches for your hand across the table.", "He strips naked by the railing."]) {
      const p = companionPicturePrompt(c, moment, { hasFace: true, hasPlace: true, pose });
      expect(p).not.toContain("How they are posed");
      expect(p).toMatch(/the point of the picture: the (man|woman|person) pulls out a chair/);
    }
    // When the reply's words can't be used, a usable pose is the moment.
    const onlyPose = companionPicturePrompt(c, { ...moment, action: "takes your hand" }, { hasFace: true, hasPlace: true, pose: "He leans on the railing, laughing, one arm stretched out toward the city." });
    expect(onlyPose).toContain("How they are posed: He leans on the railing");
    expect(onlyPose).not.toContain("turned toward the camera, at ease");
  });

  it("is read from their own lines, and only its JSON is used", () => {
    const msgs = sceneMomentMessages({ name: "Barnaby Thorne", pronouns: "he/him", place: "a rooftop bar at golden hour", action: "pulls out a chair, gesturing to the view", text: "Evening. Sit, the view's better from here.", earlier: ["picks up the menu. Hello, you."], feelings: { playful: 7 } });
    expect(msgs).toHaveLength(2);
    expect(msgs[0].content).toContain("how Barnaby is posed at that moment");
    expect(msgs[0].content).toContain('never write "you"');
    expect(msgs[0].content).toContain('say "he"');
    // Each hand on its own, and two things done at once both shown.
    expect(msgs[0].content).toContain("Left hand: <where it is and what it holds, touches or points at>. Right hand: <the same>.");
    expect(msgs[0].content).toContain("When the line has two things they do (pulls out a chair, gesturing to the view), show both: one to each hand, or a nod or a glance in the face.");
    expect(msgs[1].content).toContain("What Barnaby does: pulls out a chair, gesturing to the view");
    expect(msgs[1].content).toContain("What they say: Evening. Sit, the view's better from here.");
    expect(msgs[1].content).toContain("playful 7/10");
    // What they already held or where they sat was said a line earlier (live, 2026-12-29: a microphone handed over and gone).
    expect(msgs[1].content).toContain("Barnaby's lines just before:\n- picks up the menu. Hello, you.");
    expect(msgs[0].content).toContain("only for what carries on: what they still hold, where they sit or stand");
    expect(sceneMomentMessages({ name: "Barnaby Thorne", pronouns: null, place: "a rooftop bar", action: null, text: "Hi." })[1].content).not.toContain("just before");
    const pose = "He pulls out a chair, one arm stretched toward the skyline.";
    expect(parsePictureRead(`Sure: {"pose": "${pose}", "face": "a wide grin"}`)).toEqual({ where: null, pose, face: "a wide grin" });
    // A face said at the end of the pose is its own line all the same.
    expect(parsePictureRead(`{"pose": "${pose} Face: a wide grin, eyes on the view."}`)).toEqual({ where: null, pose, face: "a wide grin, eyes on the view." });
    expect(parsePictureRead('{"pose": "ok"}')).toBeNull();
    expect(parsePictureRead("no json")).toBeNull();
  });
});

describe("the mood in the picture (David, 2026-12-28: not tailored to the mood, emotions or action)", () => {
  it("a text's selfie is where they are, posed and with the face of how they feel, never the portrait again", async () => {
    const c = (await loadCharacter(t.db, CAST.id))!;
    const moment = { scene: null, action: null, text: "ugh, stuck at the laundromat again", form: null, feelings: { annoyed: 7, playful: 3 } };
    const p = companionPicturePrompt(c, moment, { hasFace: true, hasPlace: false, where: "a laundromat at night, dryers spinning behind them", pose: "one hand holds the phone up, the other leans on a dryer", face: `${FIRST} rolls their eyes with a crooked half-smile` });
    expect(p).toContain("Where they are: a laundromat at night, dryers spinning behind them");
    // The phone takes the selfie, so it's never in it: five of the first seven had one in their hand (live, 2026-12-29).
    expect(p).toContain("How they are posed: one arm stretched out toward the camera, that hand out of the frame, the other leans on a dryer.");
    expect(p).not.toMatch(/phone/i);
    expect(p).toMatch(/Their face: the (man|woman|person) rolls their eyes/);
    expect(p).toContain("never that picture's pose, angle, expression or framing");
    expect(p).not.toContain("a natural smile");
    expect(p).not.toContain(FIRST);
    // No read: the face their feelings put on still changes it.
    const felt = companionPicturePrompt(c, moment, { hasFace: true, hasPlace: false });
    expect(felt).toMatch(/Their face: (a faint frown|an annoyed look|an openly irritated scowl)/);
    // Nothing to go on: the plain selfie, as before.
    expect(companionPicturePrompt(c, { ...moment, feelings: null }, { hasFace: true, hasPlace: false })).toContain("a natural smile");
  });

  it("never has the phone in the selfie, however the read words it", async () => {
    const c = (await loadCharacter(t.db, CAST.id))!;
    const posed = (pose: string) => companionPicturePrompt(c, { scene: null, action: null, text: "hey", form: null }, { hasFace: true, hasPlace: false, pose }).match(/How they are posed: (.*?)\. Only them/)?.[1];
    const ARM = "one arm stretched out toward the camera, that hand out of the frame";
    expect(posed("Leaning back against the counter, phone held up in one hand, the other hand flat on the worktop")).toBe(`Leaning back against the counter, ${ARM}, the other hand flat on the worktop`);
    expect(posed("Sitting on the floor with the phone in one hand; the phone's light on their face")).toBe(`Sitting on the floor, ${ARM}`);
    expect(posed("One hand pushes back their hair")).toBe("One hand pushes back their hair");
  });

  it("leaves out the mood written into their look, so the moment's own face shows", async () => {
    // Every one of the cast: "one eyebrow raised", "laughing", "intense focused eyes" go, and what they look like stays.
    for (const h of ALL_HOUSE_CHARACTERS) {
      const look = withoutExpression(h.look);
      expect(look, h.id).not.toMatch(/grin|smirk|half-smile|laughing|raised|squint|gaze|hopeful|confident|(calm|gentle|sceptical|intense|focused) (\w+ )?eyes/i);
      expect(h.look.split(/,\s+|\s+and\s+/).filter((x) => !look.includes(x)).length, h.id).toBeLessThanOrEqual(2);
    }
    expect(withoutExpression("Tall woman with a bright smile and long red hair")).toBe("Tall woman with long red hair");
    expect(withoutExpression("smile lines, bright blue eyes, a stern face, sceptical eyes behind reading glasses")).toBe("smile lines, blue eyes, eyes behind reading glasses");
    expect(withoutExpression("laughing")).toBe("");
    const c = (await loadCharacter(t.db, "house-boaz"))!;
    const p = companionPicturePrompt(c, { scene: PLACE, action: "sings into the microphone", text: "", form: null }, { hasFace: true, hasPlace: true, pose: "He stands with both feet planted.", face: "a broad open grin, mouth open mid-note" });
    expect(p).not.toContain("intense focused eyes");
    expect(p).toContain("a neatly trimmed black beard, in a track jacket");
    expect(p).toContain("Their face: a broad open grin, mouth open mid-note. The expression is the point");
  });

  it("a scene's picture gets the face when the pose read doesn't say one", async () => {
    const c = (await loadCharacter(t.db, CAST.id))!;
    const p = companionPicturePrompt(c, { scene: PLACE, action: "leans on the railing", text: "", form: null, feelings: { shy: 8 } }, { hasFace: true, hasPlace: true });
    expect(p).toContain("Their face: a flustered, blushing smile");
    const posed = companionPicturePrompt(c, { scene: PLACE, action: "leans on the railing", text: "", form: null, feelings: { shy: 8 } }, { hasFace: true, hasPlace: true, pose: "He leans on the railing.", face: "a shy smile, looking down" });
    expect(posed).toContain("Their face: a shy smile, looking down.");
    expect(posed).not.toContain("flustered");
  });

  it("the text read sees only their own messages and how they feel", () => {
    const msgs = textMomentMessages({ name: "Barnaby Thorne", pronouns: "he/him", text: "just got out of the shower lol", earlier: ["long day at the shop"], feelings: { playful: 6 }, about: "Runs a clock shop." });
    expect(msgs[0].content).toContain('"where"');
    expect(msgs[0].content).toContain('never write "you"');
    expect(msgs[1].content).toContain("- long day at the shop");
    expect(msgs[1].content).toContain("playful 6/10");
    expect(msgs[1].content).toContain("Who Barnaby is: Runs a clock shop.");
    expect(msgs[1].content).not.toContain("last picture");
    // Whose place it is: "Stuck on a train, though. Where are you headed?" put them on the other person's train (live, 2026-12-29).
    expect(msgs[0].content.indexOf('"other": where the person they\'re texting is')).toBeLessThan(msgs[0].content.indexOf('"where": where Barnaby is'));
    expect(parsePictureRead('{"other":"on a train","where":"his kitchen counter","pose":"","face":""}')).toEqual({ where: "his kitchen counter", pose: null, face: null });
    // Where their last picture was taken: they're still there (live, 2026-12-29: in her car, then at her desk half a minute later).
    expect(textMomentMessages({ name: "Barnaby Thorne", pronouns: null, text: "ha", place: "his kitchen" })[1].content).toContain("Barnaby's last picture, a little earlier, was taken here: his kitchen");
    // A strong feeling is asked for in plain words, in both reads: "a soft, sad smile" for sad 8/10 drew no expression at all.
    for (const m of [msgs, sceneMomentMessages({ name: "Barnaby Thorne", pronouns: null, place: "a bar", action: null, text: "Hi." })]) expect(m[0].content).toContain("7 or more shows plainly on the whole face and never as soft, slight, small or faint");
    expect(parsePictureRead('ok {"where":"his kitchen","pose":"","face":"grinning"}')).toEqual({ where: "his kitchen", pose: null, face: "grinning" });
    expect(parsePictureRead("{}")).toBeNull();
  });

  it("keeps how they felt with each reply, carries it into the next, and draws a text's picture from it", async () => {
    const prompts: string[] = [];
    setCompanionModelForTests({
      async complete(messages) {
        const system = messages[0]?.content ?? "";
        if (system.startsWith("You check one message")) return `{"risk": false}`;
        if (!system.startsWith("You are ")) return "{}";
        prompts.push(messages.map((m) => m.content).join("\n"));
        const lines = ["you wish. but ok, maybe.", "friday works if you bring snacks", "fine, it's a date, happy now?"];
        return JSON.stringify({ feel: { playful: 7, shy: 3 }, messages: [lines[(prompts.length - 1) % lines.length]] });
      },
    });
    const read: string[] = [];
    setCompanionReaderForTests({
      async complete(messages) {
        if (!messages[0]?.content.startsWith("You read the text messages")) return "{}";
        read.push(messages[1].content);
        return JSON.stringify({ where: "on a sofa under a blanket", pose: "one hand holds the phone, the other hugs a cushion", face: "a teasing grin, cheeks a little pink" });
      },
    });
    const me = await person({ plan: true });
    const id = ((await (await openRoute(req("/api/companion", { character_id: CAST.id }, me.cookie))).json()) as Any).thread_id as string;
    const sent = await act(me.cookie, id, { action: "send", text: "go out with me friday?" });
    expect(sent.status).toBe(200);
    expect(prompts.at(-1)).toContain('"feel"');
    const reply = newestReply(sent.body.view);
    expect((await t.db.query(`select feelings from companion_messages where id = $1`, [reply])).rows[0].feelings).toEqual({ playful: 7, shy: 3 });
    // The next reply is written knowing it.
    await act(me.cookie, id, { action: "send", text: "is that a yes?" });
    expect(prompts.at(-1)).toContain("(How you felt after your last message: playful 7/10, shy 3/10.)");
    // The picture of the first: read with its feelings, drawn with the place, pose and face.
    const r = await picture(me.cookie, id, reply);
    expect(r.status).toBe(200);
    expect(read.at(-1)).toContain("playful 7/10");
    const prompt = String(drawn.at(-1)!.body.prompt);
    expect(prompt).toContain("Where they are: on a sofa under a blanket");
    expect(prompt).toContain("Their face: a teasing grin, cheeks a little pink");
    expect(prompt).not.toContain("a natural smile");
    expect(whereOf(prompt)).toBe("on a sofa under a blanket");
    expect(read.at(-1)).not.toContain("last picture");
    // The next reply's picture is read with where the last one was taken, and with what they said before it.
    const next = newestReply(await view(me.cookie, id));
    expect(next).not.toBe(reply);
    expect((await picture(me.cookie, id, next)).status).toBe(200);
    expect(read.at(-1)).toContain("was taken here: on a sofa under a blanket");
    expect(read.at(-1)).toContain("- you wish. but ok, maybe.");
    // Hours later they may be anywhere.
    await t.db.query(`update companion_messages set created_at = created_at - interval '3 hours' where id = $1`, [reply]);
    await picture(me.cookie, id, next);
    expect(read.at(-1)).not.toContain("was taken here");
  });
});

describe("a picture of the moment", () => {
  it("draws them in safe mode from their portrait and the place, keeps only pg, and shows it under the reply", async () => {
    const me = await person({ plan: true });
    const s = await scene(me.cookie);
    const r = await picture(me.cookie, s.id, s.reply);
    expect(r.status).toBe(200);
    expect(r.body.picture).toMatchObject({ message_id: s.reply, url: companionPictureUrl(s.id, r.body.picture.id) });
    // One draw, an edit in Venice's safe mode: on the place (drawn on first), with their face (the show's reviewed
    // portrait) second, for who they are. The pose read is off here: the reply's words alone.
    expect(drawn).toHaveLength(1);
    expect(drawn[0].url).toMatch(/\/image\/multi-edit$/);
    expect(drawn[0].body).toMatchObject({ safe_mode: true });
    expect(drawn[0].body.images).toEqual([new URL(venueBackdrop(PLACE)!, BASE_URL).toString(), new URL(characterPortrait(CAST.id)!, BASE_URL).toString()]);
    expect(String(drawn[0].body.prompt)).not.toContain("How they are posed");
    expect(String(drawn[0].body.prompt)).toMatch(/The moment, and the point of the picture: the (man|woman|person) leans on the railing, grinning\./);
    // In the thread: the reply's picture, nothing drawing, nothing in the scene yet; one of the plan's 20 taken.
    expect(r.body.view.pictures).toEqual({ can: true, pictures: { [s.reply]: r.body.picture.id }, drawing: [], beside: null, newest: false });
    expect(r.body.extras.picture).toMatchObject({ included_left: COMPANION_EXTRAS.picture.included - 1 });
    expect(await rows(s.id)).toEqual([{ status: "ready", paid_with: "included", cost_usd: "0.030000", message_id: s.reply }]);
    // The file: to the thread's owner only.
    const file = await pictureRoute(req(companionPictureUrl(s.id, r.body.picture.id), null, me.cookie, "GET"), { params: Promise.resolve({ id: s.id, pictureId: r.body.picture.id }) });
    expect(file.status).toBe(200);
    expect(file.headers.get("cache-control")).toMatch(/^private/);
    const other = await person();
    const theirs = await pictureRoute(req(companionPictureUrl(s.id, r.body.picture.id), null, other.cookie, "GET"), { params: Promise.resolve({ id: s.id, pictureId: r.body.picture.id }) });
    expect(theirs.status).toBe(404);
    // Taken again: drawn again, and the newest one shows.
    const again = await picture(me.cookie, s.id, s.reply);
    expect(again.body.view.pictures.pictures[s.reply]).toBe(again.body.picture.id);
    expect(drawn).toHaveLength(2);
  });

  it("reads how they're posed from the reply, for a try that's paid for, and adds what the read cost", async () => {
    const asked: string[] = [];
    setCompanionReaderForTests({
      async complete(messages, options) {
        if (!messages[0]?.content.startsWith("You read one line of a friendly, everyday scene")) return "{}";
        asked.push(messages[1].content);
        options?.onUsage?.({ model: "test", input: 300, cachedInput: 0, output: 40, thinking: 0, cost: 0.0002 });
        return JSON.stringify({ pose: `${FIRST} leans on the railing with both forearms, turned toward the camera.`, face: "a wide grin, eyes crinkled" });
      },
    });
    const me = await person({ plan: true });
    const s = await scene(me.cookie);
    const r = await picture(me.cookie, s.id, s.reply);
    expect(r.status).toBe(200);
    // Read from the reply: its action and words. It's the scene's first line, so nothing came before it, and what was
    // texted before the scene isn't part of it.
    expect(asked.at(-1)).toContain("leans on the railing, grinning");
    expect(asked.at(-1)).not.toContain("just before");
    expect(String(drawn[0].body.prompt)).toMatch(/How they are posed: the (man|woman|person) leans on the railing with both forearms, turned toward the camera\./);
    expect(String(drawn[0].body.prompt)).toContain("Their face: a wide grin, eyes crinkled.");
    expect(String(drawn[0].body.prompt)).not.toContain(FIRST);
    expect((await rows(s.id))[0]).toMatchObject({ status: "ready", cost_usd: "0.030200" });
    // The scene's next line is read with the one before it: what they hold and where they sit carry on.
    action = "looks out at the city";
    const more = await act(me.cookie, s.id, { action: "send", text: "The view is lovely." });
    expect((await picture(me.cookie, s.id, newestReply(more.body.view))).status).toBe(200);
    expect(asked.at(-1)).toContain("lines just before:\n- leans on the railing, grinning. The view's better from here.");
    expect(asked.at(-1)).not.toContain("The view is lovely");
    // A try refused before it's paid for reads nothing.
    const before = asked.length;
    const guest = await picture(undefined, s.id, s.reply);
    expect(guest.status).not.toBe(200);
    expect(asked.length).toBe(before);
  });

  it("is paid like a voice note: the price first, a bought date for a bundle only when asked, admins free", async () => {
    const me = await person();
    const s = await scene(me.cookie);
    const priced = await picture(me.cookie, s.id, s.reply);
    expect(priced.status).toBe(402);
    expect(priced.body).toMatchObject({ error: "price", price: { tokens: 1, bundle: COMPANION_EXTRAS.picture.bundle } });
    const broke = await picture(me.cookie, s.id, s.reply, true);
    expect(broke.body.error).toBe("needs_tokens");
    expect(drawn).toHaveLength(0);
    // Nothing was claimed by a refusal: the reply isn't left "drawing".
    expect((await view(me.cookie, s.id)).pictures.drawing).toEqual([]);
    await tokens(me.id, 1);
    const bought = await picture(me.cookie, s.id, s.reply, true);
    expect(bought.status).toBe(200);
    expect(bought.body.extras.picture).toMatchObject({ credits: COMPANION_EXTRAS.picture.bundle - 1 });
    expect((await rows(s.id))[0]).toMatchObject({ paid_with: "credit" });
    const admin = await person({ admin: true });
    const a = await scene(admin.cookie);
    expect((await picture(admin.cookie, a.id, a.reply)).status).toBe(200);
    expect((await rows(a.id))[0]).toMatchObject({ paid_with: "admin" });
  });

  it("keeps nothing the check doesn't rate pg, and gives back what it took", async () => {
    const me = await person({ plan: true });
    const s = await scene(me.cookie);
    clothing = "REVEALING";
    const r = await picture(me.cookie, s.id, s.reply);
    expect(r.status).toBe(422);
    expect(r.body.error).toBe("refused");
    expect(r.body.extras.picture.included_left).toBe(COMPANION_EXTRAS.picture.included);
    expect(r.body.view.pictures.pictures).toEqual({});
    // The try is on record with what it cost us.
    expect(await rows(s.id)).toEqual([{ status: "refused", paid_with: null, cost_usd: "0.030000", message_id: s.reply }]);
  });

  it("never lets a moment's words over the PG line reach the picture: a plain still stands in", async () => {
    const me = await person({ plan: true });
    action = "leans on the railing";
    const s = await scene(me.cookie);
    // The moment's words are checked before they're used; the place and the tail are the show's own.
    await t.db.query(`update companion_messages set action = 'strips naked' where id = $1`, [s.reply]);
    const r = await picture(me.cookie, s.id, s.reply);
    // The unusable words were dropped for the plain still: still drawn, never with them.
    expect(r.status).toBe(200);
    expect(String(drawn[0].body.prompt)).not.toMatch(/naked|strip/);
  });

  it("is for an account's own replies, never a guest's, never paused, one at a time", async () => {
    const me = await person({ plan: true });
    const s = await scene(me.cookie);
    expect(await picture("bz_adult=1", s.id, s.reply)).toMatchObject({ status: 401, body: { error: "sign_in" } });
    const other = await person({ plan: true });
    expect((await picture(other.cookie, s.id, s.reply)).status).toBe(404);
    const mine = (await view(me.cookie, s.id)).messages.find((m: Any) => m.role === "system");
    expect((await picture(me.cookie, s.id, mine.id)).status).toBe(404);
    // Being taken elsewhere: said, nothing drawn; the page shows it as drawing.
    await t.db.query(`update companion_messages set picture_at = now() where id = $1`, [s.reply]);
    expect(await picture(me.cookie, s.id, s.reply)).toMatchObject({ status: 409, body: { error: "drawing" } });
    expect((await view(me.cookie, s.id)).pictures.drawing).toEqual([s.reply]);
    // A claim cut off long ago is let go.
    await t.db.query(`update companion_messages set picture_at = now() - interval '10 minutes' where id = $1`, [s.reply]);
    expect((await picture(me.cookie, s.id, s.reply)).status).toBe(200);
    expect((await view(me.cookie, s.id)).pictures.drawing).toEqual([]);
    await t.db.query(`update companion_threads set paused_at = now() where id = $1`, [s.id]);
    expect((await picture(me.cookie, s.id, s.reply)).status).toBe(409);
    expect((await view(me.cookie, s.id)).pictures.can).toBe(false);
    expect(drawn).toHaveLength(1);
  });

  it("stops at the person's cap for the day", async () => {
    const me = await person({ admin: true });
    const s = await scene(me.cookie);
    for (let i = 0; i < COMPANION_PICTURE_LIMITS.perHour; i++) expect((await picture(me.cookie, s.id, s.reply)).status).toBe(200);
    expect((await picture(me.cookie, s.id, s.reply)).status).toBe(429);
    expect(drawn).toHaveLength(COMPANION_PICTURE_LIMITS.perHour);
  });

  it("is offered nowhere without Venice's key, and the pictures made still show", async () => {
    const me = await person({ plan: true });
    const s = await scene(me.cookie);
    const r = await picture(me.cookie, s.id, s.reply);
    await saveAdultSettings(t.db, { venice_key: "" });
    const v = await view(me.cookie, s.id);
    expect(v.pictures).toMatchObject({ can: false, pictures: { [s.reply]: r.body.picture.id } });
    expect((await picture(me.cookie, s.id, s.reply)).status).toBe(409);
  });
});

describe("the scene's picture, in their place", () => {
  it("is one the thread already has: chosen by its reply, null puts the portrait back, a new scene puts it away", async () => {
    const me = await person({ plan: true });
    const s = await scene(me.cookie);
    expect(await act(me.cookie, s.id, { action: "picture_beside", message_id: s.reply })).toMatchObject({ status: 409, body: { error: "no_picture" } });
    const made = await picture(me.cookie, s.id, s.reply);
    const on = await act(me.cookie, s.id, { action: "picture_beside", message_id: s.reply });
    expect(on.body.view.pictures.beside).toBe(s.reply);
    expect(await act(me.cookie, s.id, { action: "picture_beside", message_id: null })).toMatchObject({ status: 200, body: { view: { pictures: { beside: null } } } });
    await act(me.cookie, s.id, { action: "picture_beside", message_id: s.reply });
    // Only the thread's owner chooses.
    const other = await person();
    expect((await act(other.cookie, s.id, { action: "picture_beside", message_id: s.reply })).status).toBe(404);
    // Another scene: the portrait again.
    const moved = await act(me.cookie, s.id, { action: "scene", place: "corner_cafe" });
    expect(moved.body.view.pictures.beside).toBeNull();
    expect(moved.body.view.pictures.pictures[s.reply]).toBe(made.body.picture.id);
  });

  it("always the newest picture: the person's own switch, every picture they take stands there as it lands", async () => {
    const me = await person({ plan: true });
    const s = await scene(me.cookie);
    const first = await picture(me.cookie, s.id, s.reply);
    // On in a thread that has pictures: the newest goes there now.
    const on = await act(me.cookie, s.id, { action: "picture_newest", on: true });
    expect(on.body.view.pictures).toMatchObject({ newest: true, beside: s.reply });
    // Kept with their account: another thread has it on too, and its first picture stands in its scene by itself.
    const t2 = ((await (await openRoute(req("/api/companion", { character_id: HOUSE_CHARACTERS[1].id }, me.cookie))).json()) as Any).thread_id as string;
    const sc = await act(me.cookie, t2, { action: "scene", place: PLACE });
    const reply = newestReply(sc.body.view);
    const taken = await picture(me.cookie, t2, reply);
    expect(taken.body.view.pictures).toMatchObject({ newest: true, beside: reply });
    expect(first.body.picture.id).not.toBe(taken.body.picture.id);
    // Off: what stands there stays.
    expect((await act(me.cookie, t2, { action: "picture_newest", on: false })).body.view.pictures).toMatchObject({ newest: false, beside: reply });
  });

  it("goes with the thread when it's deleted, and what it cost us stays in the day's total, nobody's", async () => {
    vi.useFakeTimers({ now: new Date(), toFake: ["Date"] }); // one day (and month) throughout, even across 00:00 UTC
    const me = await person({ plan: true });
    const s = await scene(me.cookie);
    await picture(me.cookie, s.id, s.reply);
    clothing = "REVEALING";
    await picture(me.cookie, s.id, s.reply);
    expect((await deleteRoute(req(`/api/companion/${s.id}`, null, me.cookie, "DELETE"), ctx(s.id))).status).toBe(200);
    expect(await rows(s.id)).toEqual([]);
    // Both tries, the one kept and the one refused, are still counted, with no person or thread on them.
    const spend = await t.db.query<{ usd: number; tries: number; kept: number }>(`select usd, tries, kept from companion_picture_spend`);
    expect(spend.rows).toHaveLength(1);
    expect(spend.rows[0]).toMatchObject({ tries: 2, kept: 1 });
    expect(spend.rows[0].usd).toBeCloseTo(0.06, 6);
    expect(await loggedUsage(t.db, monthOf(new Date()))).toMatchObject({ picture_tries: 2, picture_kept: 1, picture_usd: 0.06 });
  });
});

describe("the page", () => {
  it("offers it under the newest reply in the site's words, with the scene's picture in their place on the stage", () => {
    const chat = readFileSync("app/companion/[id]/CompanionChat.tsx", "utf8");
    expect(chat).toContain("<MomentPicture");
    expect(chat).toContain("faceA={");
    const kit = readFileSync("app/stage/MomentPicture.tsx", "utf8");
    expect(kit).toMatch(/^"use client";/);
    expect(kit).toContain('t("Picture of this moment")');
    expect(kit).toContain('t("Use as the scene\'s picture")');
    expect(kit).toContain('t("Always the newest picture")');
    const css = readFileSync("app/ux/stage.css", "utf8");
    expect(css.slice(css.indexOf(".stage-picture.has-picture {"), css.indexOf(".stage-picture.has-picture {") + 120)).toContain("flex-direction: column");
  });
});
