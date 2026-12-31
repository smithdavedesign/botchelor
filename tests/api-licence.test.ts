/**
 * The API licence page (lib/api-licence.ts, /legal/api-licence): built and off. It answers 404 and nothing links to it
 * until API_LICENCE=1; then the agents' pricing page and /llms.txt point at it. It sets no price and makes no offer.
 */
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

// The pricing page reads the visitor's language through next/headers: an empty jar reads as English.
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined), has: (name: string) => jar.cookies.has(name), getAll: () => [] }),
}));

import ApiLicencePage from "@/app/legal/api-licence/page";
import AgentPricingPage from "@/app/agents/pricing/page";
import { llmsText } from "@/lib/agents";
import { API_LICENCE_PATH, apiLicenceOn } from "@/lib/api-licence";
import { OPERATOR_FULL } from "@/lib/legal-entity";

const NOT_FOUND = /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/;

/** A page as the server streams it, its text-node markers dropped so words can be matched across them. */
const render = async (page: ReactNode): Promise<string> => (await new Response((await prerender(page)).prelude).text()).replace(/<!-- -->/g, "");

/** What a page threw (Next's not-found is a throw with a digest), or null when it rendered. */
const thrown = (page: () => unknown): string | null => {
  try {
    page();

    return null;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
};

beforeEach(() => {
  vi.stubEnv("CONTACT_EMAIL", "hello@example.test");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the API licence switch", () => {
  it("is off unless API_LICENCE is exactly 1", () => {
    expect(apiLicenceOn({})).toBe(false);
    expect(apiLicenceOn({ API_LICENCE: "" })).toBe(false);
    expect(apiLicenceOn({ API_LICENCE: "0" })).toBe(false);
    expect(apiLicenceOn({ API_LICENCE: "true" })).toBe(false);
    expect(apiLicenceOn({ API_LICENCE: " 1 " })).toBe(true);
  });
});

describe("/legal/api-licence", () => {
  it("is not found while the switch is off, and nothing points at it", async () => {
    vi.stubEnv("API_LICENCE", "");

    expect(thrown(() => ApiLicencePage())).toMatch(NOT_FOUND);
    expect(await render(await AgentPricingPage())).not.toContain(API_LICENCE_PATH);
    expect(llmsText()).not.toContain(API_LICENCE_PATH);
  });

  it("says who needs a licence, what one covers and never covers, and how to ask, once it's on", async () => {
    vi.stubEnv("API_LICENCE", "1");
    const html = await render(ApiLicencePage());

    expect(html).toContain("<h1>The API licence</h1>");
    for (const id of ["free", "needed", "covers", "never", "ask", "small-print"]) expect(html, id).toContain(`<h2 id="${id}">`);
    // Playing stays free, and the terms stay the rules for everyone.
    expect(html).toContain("free to play with");
    expect(html).toContain('href="/terms"');
    // The four things a business needs a licence for.
    expect(html).toContain("Sells access to Botchelor");
    expect(html).toContain("for its own customers");
    expect(html).toContain("inside its own product");
    expect(html).toContain("higher limits");
    // A licence is a signed agreement with the operator; the page is neither one nor an offer, and names no price.
    expect(html).toContain(OPERATOR_FULL);
    expect(html).toContain("There is no price list, and nothing is charged without a signed licence.");
    expect(html).toContain("not an offer");
    expect(html).not.toMatch(/\$\d/);
    // Training on dates is the research partner licence, which reaches only people who opted in.
    expect(html).toContain('href="/privacy#research-partners"');
    expect(html).toContain("After Dark, Companion conversations, private and unlisted dates");
    // Asking is by email, to the address the other policy pages give.
    expect(html).toContain('<a href="mailto:hello@example.test">hello@example.test</a>');
  });

  it("is linked from the agents' pricing page and /llms.txt once it's on", async () => {
    vi.stubEnv("API_LICENCE", "1");
    const pricing = await render(await AgentPricingPage());

    expect(pricing).toContain(`<a href="${API_LICENCE_PATH}">The API licence</a> says when a business needs one.`);
    // The agents' text file tags its links, so the address is matched up to its query.
    expect(llmsText()).toMatch(/\[The API licence\]\([^)]*\/legal\/api-licence[^)]*\): playing is free; a business that sells access to Botchelor/);
  });
});
