// 2026-11-28 audit, OPS-1: report emails to the house shared the site's daily email cap, and past it a report about a
// minor ("[48 hours]") reached nobody, with no trace. Now the house's alerts have a reserve beside the cap
// (lib/email.ts ALERT_EMAIL_KINDS), an urgent report skips the report-email limit, and a report that reaches nobody
// writes a server_errors row.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { alertAdmins, REPORT_EMAIL_LIMITS, saveContentReport } from "@/lib/content-reports";
import { RECOVERY_KINDS } from "@/lib/account-recovery";
import { RESET_KIND } from "@/lib/adult/privacy";
import { ACCOUNT_EMAIL_KINDS, emailAccountReserve, emailAlertReserve, emailDailyCap, everydaySendsToday, sendAccountEmail, setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { newsletterBudget } from "@/lib/newsletter";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

let sent: EmailMessage[] = [];
beforeEach(async () => {
  await t.reset();
  // reset() leaves the send log and the error log alone.
  await t.db.query(`delete from email_sends`);
  await t.db.query(`delete from server_errors`);
  sent = [];
  setEmailSenderForTests(async (msg) => {
    sent.push(msg);
  });
  vi.stubEnv("RESEND_API_KEY", ["placeholder", "resend", "key"].join("-"));
  vi.stubEnv("CONTACT_EMAIL", "help@example.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  setEmailSenderForTests(null);
});

/** Fills the day's everyday mail to the cap (sign-ups, resets, confirmations). */
async function fillTheCap(n = emailDailyCap()) {
  for (let i = 0; i < n; i++) await t.db.query(`insert into email_sends (id, user_id, kind) values ($1, $2, 'confirm')`, [randomUUID(), randomUUID()]);
}
const urgent = { category: "minor" as const, target: "/episodes/x", details: "looks under 18", email: null };
const errors = async () => (await t.db.query<{ kind: string; message: string }>(`select kind, message from server_errors`)).rows;

describe("report alerts past the daily email cap", () => {
  it("an urgent report is still emailed with everyday mail at the cap, and everyday mail stays held", async () => {
    await fillTheCap();
    expect(await sendAccountEmail(t.db, "u1", "ad_invite_welcome", "a@example.test", { subject: "s", text: "t", html: "h" })).toBe("capped");
    await saveContentReport(t.db, urgent, { userId: randomUUID(), account: false, userAgent: "Mozilla/5.0" });
    expect(sent).toHaveLength(1);
    expect(sent[0].subject.startsWith("[48 hours] ")).toBe(true);
    expect(await errors()).toEqual([]);
    // The alert took the reserve, not the everyday room.
    expect(await everydaySendsToday(t.db)).toBe(emailDailyCap());
  });

  it("alerts never eat the everyday cap inside their reserve, and the newsletter's budget sees the same", async () => {
    for (let i = 0; i < emailAlertReserve(); i++) await t.db.query(`insert into email_sends (id, user_id, kind) values ($1, 'operator', 'content_report')`, [randomUUID()]);
    expect(await everydaySendsToday(t.db)).toBe(0);
    expect((await newsletterBudget(t.db)).confirms).toBeGreaterThan(0);
    expect(await sendAccountEmail(t.db, "u1", "pin_reset", "a@example.test", { subject: "s", text: "t", html: "h" })).toBe("sent");
  });

  it("past cap + reserve nothing more goes out, and a report that reached nobody is logged", async () => {
    vi.stubEnv("EMAIL_DAILY_CAP", "2");
    vi.stubEnv("EMAIL_ALERT_RESERVE", "1");
    await fillTheCap(2);
    await t.db.query(`insert into email_sends (id, user_id, kind) values ($1, 'operator', 'content_report')`, [randomUUID()]);
    await saveContentReport(t.db, urgent, { userId: randomUUID(), account: false, userAgent: "Mozilla/5.0" });
    expect(sent).toHaveLength(0);
    const logged = await errors();
    expect(logged).toHaveLength(1);
    expect(logged[0].kind).toBe("report_alert");
    expect(logged[0].message).toContain("reached nobody");
  });

  it("an urgent report skips the report-email limit; an everyday one still waits on the list", async () => {
    for (let i = 0; i < REPORT_EMAIL_LIMITS.perHour; i++) {
      await saveContentReport(t.db, { category: "other", target: `/episodes/x${i}`, details: "looks off", email: null }, { userId: randomUUID(), account: false, userAgent: "Mozilla/5.0" });
    }
    const before = sent.length;
    await saveContentReport(t.db, { category: "other", target: "/episodes/more", details: "looks off", email: null }, { userId: randomUUID(), account: false, userAgent: "Mozilla/5.0" });
    expect(sent.length).toBe(before);
    await saveContentReport(t.db, urgent, { userId: randomUUID(), account: false, userAgent: "Mozilla/5.0" });
    expect(sent.length).toBe(before + 1);
  });

  it("an urgent report is sent whatever its user agent says; an everyday one from our own checks still emails no one", async () => {
    // A person reporting from a script, or a browser that names itself like our checks.
    for (const userAgent of ["curl/8.4.0", "botchelor-live-check", "e2e-runner"]) {
      sent = [];
      await saveContentReport(t.db, urgent, { userId: randomUUID(), account: false, userAgent });
      expect(sent, userAgent).toHaveLength(1);
      expect(sent[0].subject.startsWith("[48 hours] ")).toBe(true);
      sent = [];
      await saveContentReport(t.db, { category: "other", target: "/episodes/y", details: "a check", email: null }, { userId: randomUUID(), account: false, userAgent });
      // #2609 (David 2026-12-04): curl isn't one of our checks any more, so its everyday report is a person's.
      expect(sent, userAgent).toHaveLength(userAgent.startsWith("curl/") ? 1 : 0);
    }
  });

  it("posts to REPORT_ALERT_WEBHOOK with the reason and the link, never the report's words", async () => {
    const posts: string[] = [];
    const doFetch = (async (_url: string, init: RequestInit) => {
      posts.push(String(init.body));
      return new Response("ok");
    }) as unknown as typeof fetch;
    const r = { id: "r1", ...urgent, flag: null };
    expect(await alertAdmins(t.db, r, { ...process.env, REPORT_ALERT_WEBHOOK: "https://hooks.example.test/x" }, doFetch)).toMatchObject({ posted: true });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain("[48 hours]");
    expect(posts[0]).toContain("/admin/reports");
    expect(posts[0]).not.toContain("looks under 18");
    // Off when unset: no post.
    expect((await alertAdmins(t.db, r, process.env, doFetch)).posted).toBe(false);
    expect(posts).toHaveLength(1);
  });
});

describe("sign-in mail past the daily email cap", () => {
  const reset = (to: string) => sendAccountEmail(t.db, randomUUID(), RECOVERY_KINDS.reset, to, { subject: "Reset your Botchelor password", text: "t", html: "h" });

  it("covers every reset, recovery and PIN email the account code sends", () => {
    for (const kind of [...Object.values(RECOVERY_KINDS), RESET_KIND]) expect(ACCOUNT_EMAIL_KINDS, kind).toContain(kind);
  });

  it("a password reset still goes with newsletter sign-ups and notifications at the cap, up to its own reserve", async () => {
    await fillTheCap();
    for (let i = 0; i < emailAccountReserve(); i++) expect(await reset(`r${i}@example.test`)).toBe("sent");
    expect(sent).toHaveLength(emailAccountReserve());
    // Past the reserve, with no everyday room left, it waits like the rest.
    expect(await reset("late@example.test")).toBe("capped");
    // The resets took their reserve, not the everyday room: everyday mail is still held at the cap, no more.
    expect(await everydaySendsToday(t.db)).toBe(emailDailyCap());
    expect((await newsletterBudget(t.db)).confirms).toBe(0);
  });

  it("inside its reserve it never eats the everyday cap, and past it it uses the everyday room like any mail", async () => {
    vi.stubEnv("EMAIL_ACCOUNT_RESERVE", "1");
    expect(await reset("a@example.test")).toBe("sent");
    expect(await everydaySendsToday(t.db)).toBe(0);
    expect(await reset("b@example.test")).toBe("sent");
    expect(await everydaySendsToday(t.db)).toBe(1);
  });
});
