// The privacy page's "Who processes it" names every company the code can send people's data to: each provider key the
// code reads maps to the names the page must carry, and a new provider key with no entry here fails until it's added
// (to this map and to the page).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrivacySections } from "@/app/legal/sections";
import { PROVIDER_INFO, USER_PROVIDERS } from "@/lib/connections-shared";

/** A provider key the code reads, and the names the privacy page has to give for it. */
const NAMED_BY_KEY: Record<string, string[]> = {
  DEEPGRAM_API_KEY: ["Deepgram"],
  DIDIT_API_KEY: ["Didit"],
  DID_API_KEY: ["D-ID"],
  REPLICATE_API_TOKEN: ["Replicate"],
  RESEND_API_KEY: ["Resend"],
  RUNPOD_API_KEY: ["Runpod"],
  // Simli's face streams over LiveKit, which sees the viewer's connection.
  SIMLI_API_KEY: ["Simli", "LiveKit"],
  // The show's own model keys: OpenRouter, with Google's Gemini standing in and making the embeddings.
  LLM_API_KEY: ["OpenRouter"],
  FRONTIER_LLM_API_KEY: ["OpenRouter"],
  ADULT_LLM_API_KEY: ["OpenRouter"],
  GOOGLE_API_KEY: ["Gemini"],
  EMBED_API_KEY: ["Gemini"],
  EVAL_GOOGLE_API_KEY: ["Gemini"],
  // Keys named otherwise.
  WORKERS_AI_KEY: ["Workers AI"],
  MEDIA_BUNNY_KEY: ["Bunny"],
  STRIPE_WEBHOOK_SECRET: ["Stripe"],
};

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(readFileSync(path, "utf8"));
  }
  return out;
}

describe("the privacy page names every data processor the code is wired to", () => {
  const code = [...sources(join(process.cwd(), "lib")), ...sources(join(process.cwd(), "app"))].join("\n");
  const page = renderToStaticMarkup(createElement(PrivacySections)).replace(/&#x27;|&apos;/g, "'");

  it("every provider key in the code has an entry here", () => {
    const keys = [...new Set(code.match(/\b[A-Z][A-Z0-9_]*_API_(?:KEY|TOKEN)\b/g) ?? [])].sort();
    expect(keys.length).toBeGreaterThan(5);
    expect(keys.filter((k) => !(k in NAMED_BY_KEY))).toEqual([]);
  });

  it("every entry here is still read by the code, and names a company the page names", () => {
    for (const [key, names] of Object.entries(NAMED_BY_KEY)) {
      expect(code.includes(key), key).toBe(true);
      for (const name of names) expect(page.includes(name), `${key}: ${name}`).toBe(true);
    }
  });

  it("every provider you can connect your own key for is named", () => {
    for (const p of USER_PROVIDERS) {
      const label = PROVIDER_INFO[p].label;
      expect(page.includes(label), `${p}: ${label}`).toBe(true);
    }
  });
});
