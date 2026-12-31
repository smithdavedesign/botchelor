// Residents are invited to the town's days (lib/resident-invites.ts; docs/PRDs/heartsease-world.md, phase 5): on a
// calendar day's first day, each person whose own character has a public place in town hears once. Every day here is
// passed in.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { inviteDue, inviteResidents, residentInvite, residentInvitesOn } from "@/lib/resident-invites";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { ENDING_WORDS } from "@/lib/tabloid";
import { townDay } from "@/lib/town-day";
import { TOWN_EVENTS } from "@/lib/town-map";
import { venueName } from "@/lib/venues";
import { api, HOUSE_PARTNER_ID, newUserCookie, startTestDb, userIdOf, validCharacter } from "./helpers";

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (day: string) => new Date(`${day}T16:20:00Z`);
// The night market's birthday: 20 and 21 March.
const FIRST = at("2025-03-20");
const SECOND = at("2025-03-21");
/** A day in 2025 with only the week's surprise on, and one with nothing on at all. */
const days2025 = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2025, 0, 1, 16, 20) + i * DAY_MS));
const SURPRISE = days2025.find((d) => townDay(d).happening?.surprise)!;
const PLAIN = days2025.find((d) => !townDay(d).happening)!;

describe("when an invitation is due (pure)", () => {
  it("is the first day of a day on the town's calendar, and no other day", () => {
    expect(inviteDue(FIRST)).toMatchObject({ id: "market-birthday", surprise: false });
    expect(inviteDue(SECOND)).toBeNull();
    expect(inviteDue(PLAIN)).toBeNull();
    // A day that runs over New Year starts once, on the 31st.
    expect(inviteDue(at("2025-12-31"))).toMatchObject({ id: "new-year" });
    expect(inviteDue(at("2026-01-01"))).toBeNull();
  });

  it("is never the week's surprise", () => {
    expect(townDay(SURPRISE).happening?.surprise).toBe(true);
    expect(inviteDue(SURPRISE)).toBeNull();
  });

  it("every day on the calendar starts once a year", () => {
    for (const e of TOWN_EVENTS) {
      const starts = days2025.filter((d) => inviteDue(d)?.id === e.id);
      expect(starts, e.id).toHaveLength(1);
    }
  });
});

describe("the notice (pure)", () => {
  const on = inviteDue(FIRST)!;

  it("names the resident and the day, and links the street it's on, once an event a year", () => {
    const invite = residentInvite("Wren", on, 2025, {});
    expect(invite.title).toBe("🎪 Wren is invited: The night market's birthday");
    expect(invite.body).toContain("Every stall gives one thing away tonight.");
    expect(invite.body).toContain("The town expects Wren there.");
    expect(invite.link).toBe("/heartsease/the-docks?on=market-birthday-2025");
    expect(residentInvite("Wren", on, 2026, {}).link).not.toBe(invite.link);
    expect(`${invite.title} ${invite.body}`).not.toMatch(ENDING_WORDS);
  });

  it("links the town when place pages are off", () => {
    expect(residentInvite("Wren", on, 2025, { PLACE_PAGES: "0" }).link).toBe("/town?on=market-birthday-2025");
  });

  it("no day on the calendar has a line that tells an ending", () => {
    for (const e of TOWN_EVENTS) expect(`${e.name} ${e.line}`, e.id).not.toMatch(ENDING_WORDS);
  });
});

describe("who is told", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const [VENUE, OTHER_VENUE] = NEIGHBOURHOODS[0].venues;
  const OUT_OF_TOWN = "nowhere_on_any_street";
  const placeId = (venue: string) => `venue:${venue}`;

  /** A person's own public character, and whose it is. */
  async function own(name: string, cookie = newUserCookie()) {
    const made = await (await api.createCharacter(validCharacter({ name }), cookie)).json();
    return { id: String(made.id), owner: userIdOf(cookie), cookie };
  }
  /** A membership of a venue's place: public unless told otherwise, `minutesAgo` old. */
  async function member(characterId: string, venue: string, o: { visibility?: string; minutesAgo?: number; ended?: boolean } = {}) {
    await t.db.query(`insert into social_places (id, key, kind, name, venue_id, source) values ($1, $1, 'venue', $2, $3, 'house') on conflict (id) do nothing`, [placeId(venue), venueName(venue).slice(0, 60), venue]);
    await t.db.query(
      `insert into social_place_members (place_id, character_id, role, source, visibility, ended_at, created_at, updated_at)
       values ($1, $2, 'regular', 'owner', $3, case when $4 then now() end, now() - make_interval(mins => $5::int), now() - make_interval(mins => $5::int))`,
      [placeId(venue), characterId, o.visibility ?? "public", Boolean(o.ended), o.minutesAgo ?? 0],
    );
  }
  const notices = async (owner: string) => (await t.db.query<{ title: string; body: string | null; link: string | null }>(`select title, body, link from notifications where user_id = $1 and kind = 'house_talk' order by created_at`, [owner])).rows;

  it("each resident's owner hears once on the day's first day, and not again that day or the next", async () => {
    const wren = await own("Wren Alder");
    await member(wren.id, VENUE);

    expect(await inviteResidents(t.db, PLAIN, {})).toBe(0);
    expect(await inviteResidents(t.db, SURPRISE, {})).toBe(0);
    expect(await inviteResidents(t.db, FIRST, {})).toBe(1);
    expect(await notices(wren.owner)).toEqual([{ ...residentInvite("Wren", inviteDue(FIRST)!, 2025, {}) }]);
    expect(await inviteResidents(t.db, FIRST, {})).toBe(0);
    expect(await inviteResidents(t.db, SECOND, {})).toBe(0);
    expect(await notices(wren.owner)).toHaveLength(1);
    // The same day a year on is a new invitation.
    expect(await inviteResidents(t.db, at("2026-03-20"), {})).toBe(1);
  });

  it("an owner with two residents gets one notice, naming the one whose place is newest", async () => {
    const first = await own("Odile Marsh");
    const second = await own("Bram Kettle", first.cookie);
    await member(first.id, VENUE, { minutesAgo: 30 });
    await member(second.id, OTHER_VENUE, { minutesAgo: 5 });

    expect(await inviteResidents(t.db, FIRST, {})).toBe(1);
    expect((await notices(first.owner)).map((n) => n.title)).toEqual(["🎪 Bram is invited: The night market's birthday"]);
  });

  it("nobody is read from a private place, an ended one, one out of town, or the house's own cast", async () => {
    const [hidden, gone, away] = [await own("Hidden Hal"), await own("Gone Gia"), await own("Away Ava")];
    await member(hidden.id, VENUE, { visibility: "private" });
    await member(gone.id, VENUE, { ended: true });
    await member(away.id, OUT_OF_TOWN);
    await member(HOUSE_PARTNER_ID, VENUE);

    expect(await inviteResidents(t.db, FIRST, {})).toBe(0);
    for (const who of [hidden, gone, away]) expect(await notices(who.owner)).toEqual([]);
  });

  it("RESIDENT_INVITES=0 tells nobody", async () => {
    const wren = await own("Wren Alder");
    await member(wren.id, VENUE);
    expect(residentInvitesOn({})).toBe(true);
    expect(residentInvitesOn({ RESIDENT_INVITES: "0" })).toBe(false);
    expect(await inviteResidents(t.db, FIRST, { RESIDENT_INVITES: "0" })).toBe(0);
    expect(await notices(wren.owner)).toEqual([]);
  });
});
