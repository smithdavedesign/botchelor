// What the clip scripts try again: Chromium's launch (2026-11-20: one 180 s launch timed out on a starved Mac at 17:01, so
// the day had no clip and no kit; the same launch took 3 s that night), and the site itself (December 2026: a run that
// started as the Mac woke had no network yet, and that day had no clip either).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { launchChromium, waitForSite } from "../scripts/clips/daily-clip.mjs";

function fake(failures: number) {
  const calls: Record<string, unknown>[] = [];
  return {
    calls,
    chromium: {
      async launch(options: Record<string, unknown>) {
        calls.push(options);
        if (calls.length <= failures) throw new Error("browserType.launch: Timeout 90000ms exceeded.\nCall log: …");
        return { browser: calls.length };
      },
    },
  };
}

describe("launchChromium", () => {
  it("returns the first browser that starts, each try with its own timeout, waiting between tries", async () => {
    const { calls, chromium } = fake(2);
    const waits: number[] = [];
    const lines: string[] = [];
    const b = await launchChromium(chromium, { executablePath: "/chrome", sleep: async (ms) => void waits.push(ms), log: (l) => void lines.push(l) });
    expect(b).toEqual({ browser: 3 });
    expect(calls).toEqual([0, 1, 2].map(() => ({ executablePath: "/chrome", timeout: 90_000 })));
    expect(waits).toEqual([60_000, 60_000]);
    expect(lines).toEqual([
      "Chromium didn't start (try 1 of 3): browserType.launch: Timeout 90000ms exceeded.",
      "Chromium didn't start (try 2 of 3): browserType.launch: Timeout 90000ms exceeded.",
    ]);
  });

  it("gives up after the last try with the launch's own error, and doesn't wait after it", async () => {
    const { calls, chromium } = fake(5);
    const waits: number[] = [];
    await expect(launchChromium(chromium, { executablePath: "/chrome", attempts: 2, timeout: 5, wait: 7, sleep: async (ms) => void waits.push(ms), log: () => {} })).rejects.toThrow(/Timeout 90000ms/);
    expect(calls).toHaveLength(2);
    expect(waits).toEqual([7]);
  });

  it("passes other launch options through, and a first-try start never waits", async () => {
    const { calls, chromium } = fake(0);
    const waits: number[] = [];
    await launchChromium(chromium, { executablePath: "/chrome", headless: true, sleep: async (ms) => void waits.push(ms) });
    expect(calls).toEqual([{ executablePath: "/chrome", headless: true, timeout: 90_000 }]);
    expect(waits).toEqual([]);
  });

  it("is how every clip script starts Chromium", () => {
    for (const f of ["short-film.mjs", "cliffhanger.mjs", "episode-cut.mjs"]) {
      const src = readFileSync(`scripts/clips/${f}`, "utf8");
      expect(src, f).toContain("await launchChromium(chromium)");
      expect(src, f).not.toMatch(/chromium\.launch\(\{ executablePath/);
    }
  });
});

describe("waitForSite", () => {
  const offline = () => Promise.reject(new TypeError("fetch failed", { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } }));
  const answers = (...list: (() => Promise<{ ok: boolean; status: number }>)[]) => {
    const asked: string[] = [];
    const waits: number[] = [];
    const lines: string[] = [];

    return {
      asked,
      waits,
      lines,
      opts: {
        send: (url: string) => (asked.push(url), list[Math.min(asked.length, list.length) - 1]()),
        sleep: async (ms: number) => void waits.push(ms),
        log: (l: string) => void lines.push(l),
      },
    };
  };

  it("goes on as soon as the site answers, after no network and a restart", async () => {
    const site = answers(offline, async () => ({ ok: false, status: 503 }), async () => ({ ok: true, status: 200 }));
    await waitForSite("https://botchelor.com", site.opts);

    expect(site.asked).toEqual(Array(3).fill("https://botchelor.com/api/health"));
    expect(site.waits).toEqual([30_000, 30_000]);
    expect(site.lines).toEqual([
      "The site didn't answer (try 1 of 10): UND_ERR_CONNECT_TIMEOUT",
      "The site didn't answer (try 2 of 10): https://botchelor.com answered 503",
    ]);
  });

  it("gives up with the last failure", async () => {
    const site = answers(offline);
    await expect(waitForSite("https://botchelor.com", { ...site.opts, attempts: 2 })).rejects.toThrow("fetch failed");
    expect(site.waits).toEqual([30_000]);
  });
});
