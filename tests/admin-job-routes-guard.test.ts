// Every admin and job route refuses outsiders. A sweep over app/api/admin/**/route.ts and app/api/jobs/**/route.ts: each
// exported method is called with no identity, as a signed-in account that isn't an admin, with a bare (unsigned) cookie
// naming a real admin's id, and with wrong keys in every header the guards read (x-frontier-key: lib/model.ts
// frontierAuthorized; x-jobs-token and Authorization: Bearer: lib/jobs.ts internalJobAuthorized). Each must answer 401,
// 403 or 404 with nothing but an error, and change no rows. tests/admin-access.test.ts covers what an admin may do.
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAdminKeyFailuresForTests } from "@/lib/admin-key";
import { USER_COOKIE } from "@/lib/http";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// Background work after a response (lib/sets.ts) never runs here: a refused call must not have queued any.
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

// Known test values, so a wrong key is wrong and not merely unset (an unset secret refuses everything by itself).
const SECRETS = {
  FRONTIER_PASSWORD: ["guard", "sweep", "admin", "key"].join("-"),
  CRON_SECRET: ["guard", "sweep", "cron"].join("-"),
  WATCH_ADMIN_TOKEN: ["guard", "sweep", "jobs", "token"].join("-"),
};
const WRONG = "not-the-right-value-0123456789";

/**
 * Routes under these trees that answer an outsider on purpose, keyed "<file> <method>", with the callers they answer. Each entry says why; anything else
 * that answers 2xx/3xx/5xx (or 400/422 before it checks who's asking) fails the sweep.
 */
const ANSWERS_OUTSIDERS: Record<string, { callers: Caller[]; why: string }> = {
  // /admin's "am I an admin?" check: it reports the caller's own status (false for them), nothing about anyone else.
  "app/api/admin/claim/route.ts GET": { callers: ["anonymous", "signed_in", "bare_admin_id", "wrong_keys"], why: "reports the caller's own admin status (false)" },
  // Giving up admin on your own account: for a non-admin it removes nothing (removed: false).
  "app/api/admin/claim/route.ts DELETE": { callers: ["anonymous", "signed_in", "bare_admin_id", "wrong_keys"], why: "releases the caller's own admin status; a non-admin has none to release" },
  // A person's own After Dark profile (download and delete): any signed-in account, by design (data rights don't end
  // with a subscription). A non-admin gets their own empty profile, never anyone else's.
  "app/api/admin/after-dark/profile/route.ts GET": { callers: ["signed_in"], why: "a signed-in person's own After Dark profile export" },
  "app/api/admin/after-dark/profile/route.ts DELETE": { callers: ["signed_in"], why: "a signed-in person deletes their own After Dark profile" },
};

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type Caller = "anonymous" | "signed_in" | "bare_admin_id" | "wrong_keys";
const CALLERS: Caller[] = ["anonymous", "signed_in", "bare_admin_id", "wrong_keys"];

// Tables an outsider's call must never change. creator_payouts / creator_payout_methods: app/api/admin/earnings.
const WATCHED = ["characters", "episodes", "plan_entitlements", "creator_payouts", "creator_payout_methods", "admins", "orders", "token_grants", "payment_events"];

const root = join(__dirname, "..");
function routeFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name === "route.ts")
    .map((e) => relative(root, join(e.parentPath, e.name)))
    .sort();
}
const FILES = [...routeFiles("app/api/admin"), ...routeFiles("app/api/jobs")];

const UUID = "7d1e3c52-9a4b-4f0e-8c6d-2b5a1e9f4c3d";
/** The route's dynamic params ([id], [mediaId], …), each a plausible uuid, as Next passes them: a resolved Promise. */
function paramsOf(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of file.matchAll(/\[(?:\.\.\.)?([A-Za-z]+)\]/g)) out[m[1]] = UUID;
  return out;
}
const urlOf = (file: string) => "/" + file.replace(/^app\//, "").replace(/\/route\.ts$/, "").replace(/\[(?:\.\.\.)?[A-Za-z]+\]/g, UUID);

let t: Awaited<ReturnType<typeof startTestDb>>;
const ADMIN_ID = randomUUID();
beforeAll(async () => {
  t = await startTestDb();
  await t.db.query("insert into admins (user_id) values ($1)", [ADMIN_ID]);
});
afterAll(async () => {
  await t?.close();
});
beforeEach(() => {
  forgetAdminKeyFailuresForTests();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  for (const [k, v] of Object.entries(SECRETS)) vi.stubEnv(k, v);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function headersFor(caller: Caller): Record<string, string> {
  switch (caller) {
    case "anonymous":
      return {};
    case "signed_in":
      return { cookie: signedInCookie(randomUUID()) };
    case "bare_admin_id":
      // Anyone can type an admin's id into a cookie; only a signed session counts (lib/http.ts authFromRequest).
      return { cookie: `${USER_COOKIE}=${ADMIN_ID}` };
    case "wrong_keys":
      return { "x-frontier-key": WRONG, "x-jobs-token": WRONG, authorization: `Bearer ${WRONG}` };
  }
}

async function counts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of WATCHED) out[table] = (await t.db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n;
  return out;
}

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const loaded: { file: string; method: string }[] = [];

describe("every admin and job route refuses outsiders", () => {
  it("finds the routes", () => {
    expect(FILES.length).toBeGreaterThan(100);
    expect(FILES).toContain("app/api/admin/earnings/route.ts");
    // Every allowlist entry names a route that still exists.
    for (const key of Object.keys(ANSWERS_OUTSIDERS)) expect(FILES, key).toContain(key.split(" ")[0]);
  });

  it.each(FILES)("%s", async (file) => {
    const mod = (await import(/* @vite-ignore */ join(root, file))) as Partial<Record<(typeof METHODS)[number], Handler>>;
    const exported = METHODS.filter((m) => typeof mod[m] === "function");
    expect(exported.length, `${file} exports no HTTP method`).toBeGreaterThan(0);
    const before = await counts();
    const problems: string[] = [];
    for (const method of exported) {
      loaded.push({ file, method });
      const allowed = ANSWERS_OUTSIDERS[`${file} ${method}`];
      for (const caller of CALLERS) {
        const body = method === "GET" || method === "DELETE" ? undefined : "{}";
        const req = new Request(`${BASE_URL}${urlOf(file)}?id=${UUID}`, {
          method,
          headers: { ...headersFor(caller), ...(body ? { "content-type": "application/json" } : {}) },
          body,
        });
        const res = await mod[method]!(req, { params: Promise.resolve(paramsOf(file)) });
        const text = await res.text();
        if (allowed?.callers.includes(caller)) continue;
        const where = `${method} ${file} as ${caller}`;
        if (![401, 403, 404].includes(res.status)) {
          problems.push(`${where}: ${res.status} ${text.slice(0, 200)}`);
          continue;
        }
        // Nothing beyond an error: a JSON body holds only error/message, a text one only says which refusal (or nothing at all).
        if (text.trim()) {
          // A media route's plain-text refusal ("Not found") is an error too.
          if (/^(not found|unauthorized|forbidden)$/i.test(text.trim())) continue;
          let parsed: unknown;
          try {
            parsed = JSON.parse(text);
          } catch {
            problems.push(`${where}: a non-JSON refusal: ${text.slice(0, 200)}`);
            continue;
          }
          const extra = parsed && typeof parsed === "object" ? Object.keys(parsed).filter((k) => !["error", "message"].includes(k)) : ["(not an object)"];
          if (extra.length) problems.push(`${where}: the refusal carries ${extra.join(", ")}: ${text.slice(0, 200)}`);
        }
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
    expect(await counts(), `${file} changed rows for an outsider`).toEqual(before);
  });

  it("covered every route's methods", () => {
    expect(new Set(loaded.map((l) => l.file)).size).toBe(FILES.length);
  });
});
