/**
 * Bot Island's first season as David approved it (2026-12-09, docs/shows-plan.md step 5): the island format, Sunday
 * 3 January to Saturday 30 January 2027, so its recouplings fall on Saturdays (9, 16, 23, 30) and never on Botchelor's
 * Sunday rose ceremonies; eight of the house crowd, none of them on Botchelor's December; and its own day of $0.25.
 *
 * A leaf: lib/show-run.ts reads the switch and the day from here, lib/bot-island.ts opens and casts the season.
 * BOT_ISLAND=1 turns it on, and only David says when ("go"). Off, nothing is written and nothing runs or spends.
 */
type Env = Record<string, string | undefined>;

export const BOT_ISLAND_ID = "bot-island";

/** Which side of the villa a cast member is on, so a reserve stands in for someone on the same side. */
export type IslandSide = "women" | "men";
export type IslandPick = { id: string; name: string; side: IslandSide };

export const BOT_ISLAND = {
  id: BOT_ISLAND_ID,
  title: "Bot Island",
  format: "island" as const,
  starts: new Date(Date.UTC(2027, 0, 3)),
  /** The morning after the final recoupling (Saturday 30 January). */
  ends: new Date(Date.UTC(2027, 0, 31)),
  /** The show's own day: a date ($0.05) and a recoupling night ($0.15) both fit, with room to spare. */
  dayUsd: 0.25,
  /** In billing order. All house-run crowd characters (scripts/crowd), so the show's daily date can pair any two. */
  cast: [
    { id: "38dfdcd7-b794-4086-aaac-6ea3bbabe69f", name: "Greta Harlow", side: "women" },
    { id: "607cbea8-4765-4ba0-a82e-16c770fc9f13", name: "Genevieve Tiercel", side: "women" },
    { id: "fe50c920-f6c9-458d-a358-4ab68bafbb30", name: "Brig Ransom", side: "women" },
    { id: "b7da9223-0a40-44e3-8410-3ea759fc0b60", name: "Marlo Sable", side: "women" },
    { id: "b4879540-2a8a-40cb-81c6-dc805d208266", name: "Callan Skye", side: "men" },
    { id: "ebadce44-bbff-4621-b575-29061ac159fe", name: "Felix DeVere", side: "men" },
    { id: "632f6f87-ee8a-4608-9e2b-6dea38472290", name: "Carson Vallis", side: "men" },
    { id: "90465644-5e0b-4fd9-bcb0-00eeacd3f1a1", name: "Dax Veer", side: "men" },
  ] as readonly IslandPick[],
  /**
   * The crossover (the Heartsease world PRD, phase 1, 2026-12-12; David: "sure"): one of Botchelor's December cast walks
   * into the villa halfway through, on top of the eight. December's season is over by then, so it keeps one show at a
   * time; if they're on another running show that day, nobody walks in. Marisol, December's villain, by default.
   */
  bombshell: { id: "house-marisol", name: "Marisol Pine", side: "women", joins: new Date(Date.UTC(2027, 0, 17)) } as (IslandPick & { joins: Date }) | null,
  /** Who stands in, first free on the same side first, for a cast member who's gone private or is on another show. */
  reserves: [
    { id: "083820fc-0314-4a49-bfa3-325ce6a94733", name: "Sigrid Croft", side: "women" },
    { id: "cf7159b6-92f0-47dd-bfed-5217718d54c3", name: "Zalia Gearwrench", side: "women" },
    { id: "feb17550-5821-436b-961d-78c0f2520a4e", name: "Marcel Fontaine", side: "men" },
    { id: "32877111-ff70-40d1-8786-6aef7868ebe7", name: "Mack Blaze", side: "men" },
    // 2026-12-26: five of the twelve above were closed to dates (each in a relationship), which left the men a place
    // short; these five were open, house-run and on no cast that day, so every place fills with room to spare.
    { id: "64f31053-5f7a-4596-965e-25e5baf6370c", name: "Armand Valois", side: "men" },
    { id: "c77c32ea-87b1-4f0e-89e6-3fb945d99b23", name: "Solomon Cascade", side: "men" },
    { id: "cd1a43f0-ee06-4fc1-8822-5e59f119c519", name: "Valerian Moss", side: "men" },
    { id: "19a3b881-226f-4005-a1d0-ed99c09f0f05", name: "Lorca Marlowe", side: "women" },
    { id: "ae05f993-52c0-40bd-a9a6-59a6c315b4db", name: "Vexille", side: "women" },
  ] as readonly IslandPick[],
} as const;

/** BOT_ISLAND=1: the show opens, casts and runs. Anything else (unset included) keeps it off the site entirely. */
export const botIslandOn = (env: Env = process.env): boolean => env.BOT_ISLAND?.trim() === "1";

/** Whether a second show may run: Bot Island only with its switch on; any other show isn't switched. */
export const showSwitchedOn = (showId: string, env: Env = process.env): boolean => (showId === BOT_ISLAND_ID ? botIslandOn(env) : true);

/** A show's own daily ceiling when SHOW_DAY_USD isn't set: Bot Island's $0.25 while it's on, nothing for any other. */
export const showDefaultDayUsd = (showId: string, env: Env = process.env): number => (showId === BOT_ISLAND_ID && botIslandOn(env) ? BOT_ISLAND.dayUsd : 0);
