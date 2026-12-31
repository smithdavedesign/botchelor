/**
 * The MCP server's source, for the tests that read it as text. lib/mcp/dispatcher.ts routes each tool to its handler in
 * lib/mcp/tools/ (one module per area), with the helpers around them in lib/mcp/; until the 2026-12 split all of it was
 * the one file, and a tool's handler was its `case` in runTool's switch.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");

/** The dispatcher and every module split out of it. */
export const DISPATCHER_FILES: string[] = [
  "lib/mcp/dispatcher.ts",
  ...["session", "instructions", "catalog", "waits", "heads-up", "args", "replies", "tool-list", "guide", "error-codes"].map((f) => `lib/mcp/${f}.ts`),
  ...readdirSync(join(ROOT, "lib/mcp/tools"))
    .filter((f) => f.endsWith(".ts"))
    .sort()
    .map((f) => `lib/mcp/tools/${f}`),
];

const read = (f: string): string => readFileSync(join(ROOT, f), "utf8");

/** Every one of those files, one after the other. */
export const dispatcherSource = (): string => DISPATCHER_FILES.map(read).join("\n");

/**
 * The handler a tool's case in the router calls, or null when the router has none. A case that falls through
 * (`case "a":` then `case "b": return handleB(…)`) shares b's handler: `fallThrough: false` reads a's as none, the way
 * the switch's own text gave a's case no body.
 */
export function handlerName(tool: string, fallThrough = true): string | null {
  const router = read("lib/mcp/dispatcher.ts");
  const at = router.indexOf(`\n    case "${tool}":`);
  if (at < 0) return null;
  const re = fallThrough ? /^(?:\n {4}case "[a-z_]+":)+\n {6}return (\w+)\(/ : /^\n {4}case "[a-z_]+":\n {6}return (\w+)\(/;
  return re.exec(router.slice(at))?.[1] ?? null;
}

/** A tool's handler as source, from `export async function handleX(` to its closing brace ("" when it has none). */
export function handlerSource(tool: string, fallThrough = true): string {
  const fn = handlerName(tool, fallThrough);
  if (!fn) return "";
  for (const f of DISPATCHER_FILES) {
    const src = read(f);
    const at = src.indexOf(`\nexport async function ${fn}(`);
    if (at >= 0) return src.slice(at, src.indexOf("\n}\n", at) + 3);
  }
  return "";
}
