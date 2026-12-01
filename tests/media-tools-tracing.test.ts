import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import config from "@/next.config";

// ffmpeg's binary (~75 MB) ships with the routes that run it only (2026-10-26: a static import let the build's file tracer follow
// ffmpeg-static into 236 of 247 routes, and production's deploy ran out of disk; #929 reverted it).
describe("the ffmpeg binary", () => {
  it("is never imported by its package's name, anywhere in the app", () => {
    expect(readFileSync("lib/media-tools/ffmpeg.ts", "utf8")).not.toMatch(/["'`]ffmpeg-static["'`]/);
    // git grep exits 1 when nothing matches.
    let hits = "";
    try {
      hits = execFileSync("git", ["grep", "-l", "-E", "from [\"']ffmpeg-static[\"']|import\\([\"']ffmpeg-static[\"']\\)|require\\([\"']ffmpeg-static[\"']\\)", "--", "lib", "app"], { encoding: "utf8" }).trim();
    } catch (err) {
      if ((err as { status?: number }).status !== 1) throw err;
    }
    expect(hits).toBe("");
  });

  it("never takes public/ along: the CDN serves it, no function reads it", () => {
    expect(config.outputFileTracingExcludes).toEqual({ "/**": ["./public/**/*"] });
  });

  it("goes with the routes that run it, and no others", () => {
    const includes = Object.entries(config.outputFileTracingIncludes ?? {});
    const withFfmpeg = includes.filter(([, files]) => files.some((f) => f.includes("ffmpeg-static"))).map(([route]) => route);
    expect(withFfmpeg).toEqual(["/api/admin/after-dark/moments", "/api/admin/after-dark/export", "/api/admin/after-dark/shorts", "/api/admin/showcase/animate", "/api/jobs/showcase-check", "/api/face-kit", "/api/characters/[id]/tape"]);
    // The only other files traced in by hand are the share cards' fonts (lib/og-type.tsx, about 800 KB), and only into the
    // routes that draw a card.
    const others = includes.filter(([route]) => !withFfmpeg.includes(route));
    expect(others.every(([, files]) => files.length === 1 && files[0] === "./assets/fonts/*.ttf")).toBe(true);
    expect(others.every(([route]) => /opengraph-image$|\.png$|^\/api\/og\//.test(route))).toBe(true);
  });
});
