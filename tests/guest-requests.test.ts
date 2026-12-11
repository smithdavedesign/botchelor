// Guest spots (lib/guest-requests.ts, app/guest, 2026-12-11): a creator with an audience asks for a casting invite,
// and the admin answers with one press. The ask (who may send it, what's kept, that it can't be probed or flooded),
// the answer (one invite made, the link emailed or shown), and the page.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/guest",
  useSearchParams: () => new URLSearchParams(),
}));

import { GET as adminGet, POST as adminPost } from "@/app/api/admin/guest-requests/route";
import { POST as ask } from "@/app/api/guest-requests/route";
import GuestPage from "@/app/guest/page";
import { loadInvite } from "@/lib/casting-invites";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { askForGuestSpot, cleanGuestLink, decideGuestRequest, GUEST_PATH, GUEST_REQUESTS_PER_DAY, guestInviteEmail, listGuestRequests } from "@/lib/guest-requests";
import { PUBLIC_PATHS } from "@/lib/site";
import { isUngatedPath } from "@/proxy";
import { BASE_URL, jsonRequest, startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const PW = ["pw", "for", "guest", "tests"].join("-");
let sent: EmailMessage[] = [];
beforeEach(async () => {
  await t.reset();
  await t.db.query(`delete from guest_requests`);
  await t.db.query(`delete from casting_invites`);
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("SITE_URL", "https://botchelor.com");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
  vi.stubEnv("FRONTIER_PASSWORD", PW);
  vi.spyOn(console, "log").mockImplementation(() => {});
  sent = [];
  setEmailSenderForTests(async (msg) => {
    sent.push(msg);
    return "id-1";
  });
});
afterEach(() => {
  setEmailSenderForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const GOOD = { name: "Mara Ink", email: "Mara@Example.test", link: "https://example.test/@maraink", about: "A lighthouse keeper who collects storms.", attest: true };
const post = (body: unknown, headers: Record<string, string> = {}) => {
  const req = jsonRequest("/api/guest-requests", body);
  for (const [k, v] of Object.entries(headers)) req.headers.set(k, v);
  return ask(req);
};
const admin = (method: "GET" | "POST", body?: unknown, key = PW) =>
  (method === "GET" ? adminGet : adminPost)(
    new Request(`${BASE_URL}/api/admin/guest-requests`, { method, headers: { "content-type": "application/json", "x-frontier-key": key }, ...(body ? { body: JSON.stringify(body) } : {}) }),
  );

describe("asking for a guest spot", () => {
  it("keeps what was typed, once an address, and answers the same for a repeat", async () => {
    expect((await post(GOOD)).status).toBe(201);
    expect((await post({ ...GOOD, name: "Someone Else" })).status).toBe(201);
    const all = await listGuestRequests(t.db);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ name: "Mara Ink", email: "mara@example.test", link: "https://example.test/@maraink", status: "new", invite_url: null, emailed: false });
  });

  it("refuses a bad ask: no 18+ box, no address, a link with spaces or a script's scheme", async () => {
    expect((await post({ ...GOOD, attest: false })).status).toBe(422);
    expect((await post({ ...GOOD, email: "not-an-address" })).status).toBe(422);
    expect((await post({ ...GOOD, link: "my page somewhere" })).status).toBe(422);
    expect((await post({ ...GOOD, link: "javascript:alert(1)" })).status).toBe(422);
    expect(await listGuestRequests(t.db)).toHaveLength(0);
    expect(cleanGuestLink("@maraink")).toBe("@maraink");
    expect(cleanGuestLink("tiktok.com/@maraink")).toBe("tiktok.com/@maraink");
    expect(cleanGuestLink("https://example.test/a b")).toBeNull();
    expect(cleanGuestLink("ftp://example.test/x")).toBeNull();
  });

  it("is for people: a bot is turned away, and a script that fills the hidden box is told ok and dropped", async () => {
    expect((await post(GOOD, { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.0)" })).status).toBe(403);
    expect((await post({ ...GOOD, website: "https://spam.test" })).status).toBe(201);
    expect(await listGuestRequests(t.db)).toHaveLength(0);
  });

  it("stops taking asks once the day's are used up", async () => {
    for (let i = 0; i < GUEST_REQUESTS_PER_DAY; i++) expect(await askForGuestSpot(t.db, { ...GOOD, email: `a${i}@example.test` })).toEqual({ ok: true });
    expect(await askForGuestSpot(t.db, { ...GOOD, email: "late@example.test" })).toEqual({ ok: false, reason: "full" });
    expect((await post({ ...GOOD, email: "later@example.test" })).status).toBe(429);
  });
});

describe("the admin's answer", () => {
  it("needs the admin", async () => {
    expect((await admin("GET", undefined, "wrong")).status).toBe(403);
    expect((await admin("POST", { id: "x", action: "invite" }, "wrong")).status).toBe(403);
  });

  it("invite makes one creator invite for them and emails its link, once", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key");
    await post(GOOD);
    const [req] = ((await (await admin("GET")).json()) as { requests: { id: string }[] }).requests;
    const res = await admin("POST", { id: req.id, action: "invite" });
    expect(res.status).toBe(200);
    const { request } = (await res.json()) as { request: { status: string; invite_url: string; emailed: boolean } };
    expect(request).toMatchObject({ status: "invited", emailed: true });
    expect(request.invite_url).toMatch(/^https:\/\/botchelor\.com\/casting\/invite\/[\w-]{10}$/);
    const code = request.invite_url.split("/").pop()!;
    expect(await loadInvite(t.db, code)).toMatchObject({ note: "guest: Mara Ink (https://example.test/@maraink)", used_at: null });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "mara@example.test", subject: "Your guest spot on Botchelor" });
    expect(sent[0].text).toContain(request.invite_url);
    expect(sent[0].text).toContain("Hi Mara,");
    // Answered once: a second press changes nothing and sends nothing.
    expect((await admin("POST", { id: req.id, action: "invite" })).status).toBe(409);
    expect((await admin("POST", { id: req.id, action: "decline" })).status).toBe(409);
    expect(sent).toHaveLength(1);
    expect((await t.db.query(`select count(*)::int as n from casting_invites`)).rows[0]).toEqual({ n: 1 });
    // Their address is free to ask again later.
    expect((await post(GOOD)).status).toBe(201);
    expect((await listGuestRequests(t.db)).map((r) => r.status)).toEqual(["new", "invited"]);
  });

  it("without email set up, or when the send fails, the link is the admin's to send", async () => {
    await askForGuestSpot(t.db, { ...GOOD, email: "one@example.test" });
    await askForGuestSpot(t.db, { ...GOOD, email: "two@example.test" });
    const [a, b] = await listGuestRequests(t.db);
    const first = await decideGuestRequest(t.db, a.id, "invite");
    expect(first.ok && first.request).toMatchObject({ status: "invited", emailed: false });
    expect(sent).toHaveLength(0);
    vi.stubEnv("RESEND_API_KEY", "test-key");
    setEmailSenderForTests(async () => {
      throw new Error("resend: down");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const second = await decideGuestRequest(t.db, b.id, "invite");
    expect(second.ok && second.request).toMatchObject({ status: "invited", emailed: false });
    expect(second.ok && second.request.invite_url).toBeTruthy();
  });

  it("decline marks it and sends nothing; invites switched off refuses the invite and leaves the ask waiting", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key");
    await post(GOOD);
    const [req] = await listGuestRequests(t.db);
    vi.stubEnv("CASTING_INVITES", "0");
    expect(await decideGuestRequest(t.db, req.id, "invite")).toEqual({ ok: false, reason: "invites_closed" });
    expect((await listGuestRequests(t.db))[0].status).toBe("new");
    const res = await admin("POST", { id: req.id, action: "decline" });
    expect(((await res.json()) as { request: { status: string } }).request.status).toBe("declined");
    expect(sent).toHaveLength(0);
    expect((await t.db.query(`select count(*)::int as n from casting_invites`)).rows[0]).toEqual({ n: 0 });
    expect((await admin("POST", { id: "nobody", action: "decline" })).status).toBe(404);
  });

  it("writes the email in plain words, with the link once as a link", () => {
    const m = guestInviteEmail("Mara Ink", "https://botchelor.com/casting/invite/abc");
    expect(m.text).toContain("https://botchelor.com/casting/invite/abc");
    expect(m.html.match(/<a href=/g)).toHaveLength(1);
    expect(guestInviteEmail("<b>x</b>", "https://botchelor.com/casting/invite/abc").html).not.toContain("<b>");
  });
});

describe("the page", () => {
  it("is open to anyone, says what a guest gets and carries the ask", async () => {
    expect(PUBLIC_PATHS).toContain(GUEST_PATH);
    expect(isUngatedPath(GUEST_PATH)).toBe(true);
    const html = renderToStaticMarkup((await GuestPage()) as ReactElement);
    expect(html).toContain("Put your character on the show");
    expect(html).toContain('name="email"');
    expect(html).toContain('name="link"');
    expect(html).toContain('href="/casting/rules"');
    expect(html).toContain('href="/privacy"');
  });
});
