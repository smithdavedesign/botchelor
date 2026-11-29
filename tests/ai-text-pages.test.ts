// Pages that show generated text carry the machine-readable "AI-generated" header (EU AI Act Art. 50(2)), and the content
// policy says what's marked and how (2026-11-29).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ContentPolicyPage, { CONTENT_POLICY_UPDATED } from "@/app/content-policy/page";
import { AI_HEADERS, AI_TEXT_PAGES, aiTextPageHeaders } from "@/lib/ai-mark";
import nextConfig from "@/next.config";

describe("AI_TEXT_PAGES", () => {
  it("names real routes, the front page alone and every other one with what's under it", () => {
    for (const p of AI_TEXT_PAGES) if (p !== "/") expect(existsSync(join(process.cwd(), "app", p)), p).toBe(true);
    const entries = aiTextPageHeaders();
    expect(entries.find((e) => e.source === "/")).toBeTruthy();
    expect(entries.map((e) => e.source)).toContain("/characters/:path*");
    for (const e of entries) expect(Object.fromEntries(e.headers.map((h) => [h.key, h.value]))).toEqual(AI_HEADERS);
  });

  it("leaves pages without generated text unmarked", () => {
    for (const p of ["terms", "privacy", "content-policy", "pricing", "account", "contact", "admin", "api"]) {
      expect(AI_TEXT_PAGES as readonly string[], p).not.toContain(p);
    }
  });

  it("is wired into next.config's headers", async () => {
    const all = await nextConfig.headers!();
    const marked = all.filter((e) => e.headers.some((h) => h.key === "x-ai-generated" && h.value === "true")).map((e) => e.source);
    expect(marked).toEqual(expect.arrayContaining(["/", "/characters/:path*", "/date/:path*", "/after-dark/:path*", "/cast/:file*"]));
  });
});

describe("/content-policy, AI-generated content", () => {
  const html = renderToStaticMarkup(ContentPolicyPage()).replace(/&#x27;|&apos;/g, "'");
  it("says what's AI, how people are told and how programs are told", () => {
    expect(html).toContain('<h2 id="ai">AI-generated content</h2>');
    expect(html).toMatch(/Botchelor is an AI system\./);
    expect(html).toMatch(/trainedAlgorithmicMedia/);
    expect(html).toContain("<code>X-AI-Generated: true</code>");
    expect(html).toMatch(/every\s+page that shows generated text/);
    expect(html).toMatch(/We don't sign files with C2PA/);
    expect(html).toContain('href="#ai"');
  });
  it("carries its own date", () => {
    expect(CONTENT_POLICY_UPDATED).toBe("Last updated 29 November 2026.");
    expect(html).toContain(CONTENT_POLICY_UPDATED);
  });
});
