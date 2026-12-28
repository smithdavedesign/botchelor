// Cloudflare keeps every share picture (/api/og/*, */opengraph-image*) for an hour and hands it to whoever asks next,
// ignoring the app's own cache headers (docs/hosting.md, "Rules at Cloudflare"); a .png is kept too. So none of them may
// draw anything that depends on who is asking: the first asker's copy would be everybody's. That was only a sentence in
// the docs until 2026-12-28, when the date's snapshot was found drawing a private character's face for its owner.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const files = readdirSync(join(ROOT, "app"), { recursive: true, encoding: "utf8" })
  .map((f) => `app/${f}`)
  .filter((f) => /^app\/api\/og\/.*\/route\.tsx?$/.test(f) || /\/(?:opengraph|twitter)-image\.tsx?$/.test(f) || /\.png\/route\.tsx?$/.test(f))
  .sort();

/** The modules that know who is asking (their session, their language), and the names in them that don't look. */
const KNOWS_THE_VISITOR: Record<string, readonly string[]> = {
  "@/lib/http": ["handle", "json"],
  "@/lib/i18n/server": ["tFor"],
  "@/lib/auth": [],
  "next/headers": [],
};
/** The request's own headers and cookies, read by hand. */
const READS_THE_REQUEST = /\.headers\.get\(|\.cookies\b|\bcookies\(/;

/** What `source` takes from a module that knows the visitor, and any header or cookie it reads. */
function looksAtTheVisitor(source: string): string[] {
  const names = [...source.matchAll(/^import (?:type )?\{([^}]*)\} from "([^"]+)";/gm)].flatMap(([, list, from]) =>
    from in KNOWS_THE_VISITOR
      ? list
          .split(",")
          .map((n) => n.trim().split(" as ")[0])
          .filter((n) => n && !n.startsWith("type ") && !KNOWS_THE_VISITOR[from].includes(n))
          .map((n) => `${n} from ${from}`)
      : [],
  );
  const read = READS_THE_REQUEST.exec(source)?.[0];
  return read ? [...names, read] : names;
}

describe("the pictures Cloudflare keeps for everyone", () => {
  it("are all found", () => {
    expect(files.length).toBeGreaterThan(35);
    expect(files).toEqual(expect.arrayContaining(["app/api/og/date-photo/[id]/route.tsx", "app/characters/[id]/opengraph-image.tsx", "app/characters/[id]/moment.png/route.tsx"]));
  });

  it("never look at who is asking", () => {
    expect(Object.fromEntries(files.map((f) => [f, looksAtTheVisitor(readFileSync(join(ROOT, f), "utf8"))]).filter(([, found]) => found.length))).toEqual({});
  });

  it("would be caught if one did", () => {
    expect(looksAtTheVisitor('import { authFromRequest, handle, json } from "@/lib/http";')).toEqual(["authFromRequest from @/lib/http"]);
    expect(looksAtTheVisitor('import { getT } from "@/lib/i18n/server";')).toEqual(["getT from @/lib/i18n/server"]);
    expect(looksAtTheVisitor('import { cookies } from "next/headers";')).toEqual(["cookies from next/headers"]);
    expect(looksAtTheVisitor('const who = req.headers.get("cookie");')).toEqual([".headers.get("]);
    expect(looksAtTheVisitor('import { handle, json, type Auth } from "@/lib/http";\nimport { tFor } from "@/lib/i18n/server";')).toEqual([]);
  });
});
