import { afterEach, beforeEach } from "vitest";
import { setAdminCheckerDefaultForTests, setModerationFetchForTests } from "@/lib/adult/moderation";
import { setOwnCardOnSaveForTests } from "@/lib/adult/own-roleplay-card";
import { setBriefModelForTests } from "@/lib/adult/picture-brief";
import { setTrackerModelForTests } from "@/lib/adult/step-in-tracker-model";
import { setCompanionReaderForTests } from "@/lib/companion-reader";
import { setGiftsOnAirForTests } from "@/lib/gift-catalog";
import { setHouseLookInAfterDarkForTests } from "@/lib/house-portrait-ids";

// No test calls a picture checker's alternative for real (lib/adult/moderation.ts: Venice's vision model, Sightengine,
// an endpoint): each starts with them stubbed to refuse, never a network call; a test's own setModerationFetchForTests
// replaces it. And an admin's own pictures go to the mode (Hive) unless a test sets admin_checker itself: production's
// default sends them to the alternatives (DEFAULT_ADMIN_CHECKER), tests/after-dark-moderation.test.ts covers that.
// A scene picture's brief (lib/adult/picture-brief.ts) is off too: a test's own setBriefModelForTests scripts one.
// And airing a date brings no gift (lib/gift-catalog.ts: dealt by the date's random id, it would move a trust score
// or text an owner in one run and not the next): a test calls giftAfterAir itself.
// And a Step in scene's continuity sheet isn't read (lib/adult/step-in-tracker-model.ts): the read runs past the
// response, so it would land in a test's scripted writer at no particular moment; a test's own
// setTrackerModelForTests scripts it (tests/after-dark-step-in-tracker.test.ts).
// The same for a companion scene's story and sheet (lib/companion-reader.ts): a test's own setCompanionReaderForTests
// scripts them (tests/companion-story.test.ts).
// And saving a roleplay drafts no story card for it (lib/adult/own-roleplay-card.ts: it would ask the test's scripted
// model for one behind its back, or a model on this machine): tests/after-dark-step-in-own-roleplay.test.ts turns it on.
// And After Dark draws the house cast photographed, as before 2026-11-30 (lib/house-portrait-ids.ts): most tests use
// a house character as a plain fixture; tests/after-dark-any-style.test.ts covers the house look.
beforeEach(() => {
  setHouseLookInAfterDarkForTests(false);
  setGiftsOnAirForTests(false);
  setOwnCardOnSaveForTests(false);
  setBriefModelForTests(null);
  setTrackerModelForTests(null);
  setCompanionReaderForTests(null);
  setModerationFetchForTests(async () => {
    throw new Error("a test called a checker for real: stub it with setModerationFetchForTests");
  });
  setAdminCheckerDefaultForTests("same");
});

// And no test reaches a host outside this machine: a real call is slow and sometimes times out, and with a test's
// placeholder key it would be refused anyway. A call to any other http(s) host throws as if offline and fails the test
// that made it, naming the address and the code that called it: stub that module's fetch (its set…FetchForTests).
// The one exception: POSITION_DRAW=1, the position drawing test (tests/after-dark-position-draw.test.ts), which calls
// Venice for real on purpose and is skipped without it, and npm run sim:memory with SIM_OPENROUTER_KEY set
// (scripts/sim-memory.sim.ts), which scores the real companion model on purpose.
const realFetch = globalThis.fetch;
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
let reached: string[] = [];
if (process.env.POSITION_DRAW !== "1" && !process.env.SIM_OPENROUTER_KEY?.trim()) globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  let url: URL | null = null;
  try {
    url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  } catch {
    // Not an absolute address: the real fetch says why.
  }
  if (url && /^https?:$/.test(url.protocol) && !LOCAL.has(url.hostname)) {
    const from = new Error().stack?.split("\n").find((line) => /\/(lib|app)\//.test(line))?.trim();
    reached.push(`${url.origin}${url.pathname}${from ? ` (${from})` : ""}`);
    throw new TypeError(`fetch failed: tests don't reach ${url.host}`);
  }
  return realFetch(input, init);
}) as typeof fetch;
afterEach(() => {
  const calls = reached;
  reached = [];
  if (calls.length) throw new Error(`the test reached outside this machine; stub the module's fetch instead:\n${calls.join("\n")}`);
});
