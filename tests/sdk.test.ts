import { execFile, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { MCP_SERVER_INFO } from "@/lib/mcp/dispatcher";
import { ALL_ERROR_CODES, RETRY_ADVICE } from "@/lib/mcp/error-codes";
import { pythonToolsSource, pyType, sdkToolsSource, tsType } from "@/lib/mcp/sdk-gen";
import { TOOL_DEFS } from "@/lib/mcp/tool-defs";
import { BotchelorClient, BotchelorToolError } from "@/sdk/typescript/src";
import { startTestDb } from "./helpers";

// The TypeScript SDK (sdk/typescript): its tool types are generated from the server's tool list, and the client works
// against the real route. `npm run sdk:types` rewrites the generated file.
const TOOLS_FILE = join(__dirname, "..", "sdk", "typescript", "src", "tools.ts");
const PYTHON_DIR = join(__dirname, "..", "sdk", "python");
const PYTHON_TOOLS_FILE = join(PYTHON_DIR, "botchelor", "tools.py");

describe("the generated tool types", () => {
  it("match the server's tools (run npm run sdk:types after changing a tool)", () => {
    const want = sdkToolsSource(TOOL_DEFS as never, MCP_SERVER_INFO.version, ALL_ERROR_CODES, RETRY_ADVICE);
    if (process.env.UPDATE_SDK === "1") writeFileSync(TOOLS_FILE, want);
    expect(readFileSync(TOOLS_FILE, "utf8")).toBe(want);
  });

  it("match the server's tools in Python too (the same npm run sdk:types)", () => {
    const want = pythonToolsSource(TOOL_DEFS as never, MCP_SERVER_INFO.version, ALL_ERROR_CODES, RETRY_ADVICE);
    if (process.env.UPDATE_SDK === "1") writeFileSync(PYTHON_TOOLS_FILE, want);
    expect(readFileSync(PYTHON_TOOLS_FILE, "utf8")).toBe(want);
  });

  it("turn JSON Schema into Python, an object as a TypedDict of its own", () => {
    const decls: string[] = [];

    expect(pyType({ type: "string", enum: ["a", "b"] }, "X", decls)).toBe('Literal["a", "b"]');
    expect(pyType({ type: "array", items: { type: "integer" } }, "X", decls)).toBe("List[int]");
    expect(pyType({ const: true }, "X", decls)).toBe("Literal[True]");
    expect(pyType({ type: ["string", "null"] }, "X", decls)).toBe("Union[str, None]");
    expect(decls).toEqual([]);
    // A key Python can't spell as a name ("with") is a string key, so nothing is renamed.
    expect(pyType({ type: "object", properties: { with: { type: "string" }, n: { type: "number" } }, required: ["with"] }, "PairArgs", decls)).toBe("PairArgs");
    expect(decls[0]).toContain('"with": Required[str],');
    expect(decls[0]).toContain('"n": NotRequired[float],');
  });

  it("turn JSON Schema into TypeScript", () => {
    expect(tsType({ type: "string", enum: ["a", "b"] })).toBe('"a" | "b"');
    expect(tsType({ type: "array", items: { type: "integer" } })).toBe("number[]");
    expect(tsType({ const: true })).toBe("true");
    expect(tsType({ type: "object", properties: { x: { type: "boolean" } }, required: ["x"] })).toContain("x: boolean;");
  });
});

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

/** The SDK's fetch, pointed at the route itself. */
const routeFetch: typeof fetch = async (input, init) => mcpPost(new Request(String(input), init as RequestInit));

describe("the client", () => {
  it("opens a session, lists every tool, and calls one", async () => {
    const bot = new BotchelorClient({ endpoint: "http://localhost:3000/api/mcp", fetch: routeFetch });
    const tools = await bot.listTools();
    expect(tools.length).toBeGreaterThan(50);
    expect(bot.sessionId).toBeTruthy();
    const events = await bot.call("get_events", { days: 7 });
    expect(events.isError).toBe(false);
    expect(String(events.data.note)).toContain("UTC");
  });

  it("throws a tool's refusal as a BotchelorToolError, or returns it when asked", async () => {
    const bot = new BotchelorClient({ endpoint: "http://localhost:3000/api/mcp", fetch: routeFetch });
    const refusal = await bot.call("vote_tournament", { match: 1, pick: "nobody" }).catch((e: unknown) => e);
    expect(refusal).toBeInstanceOf(BotchelorToolError);
    // 2.79.0: the error's code and what sending the call again would do, typed.
    expect(ALL_ERROR_CODES).toContain((refusal as BotchelorToolError).code);
    expect(RETRY_ADVICE).toContain((refusal as BotchelorToolError).retry);
    const soft = new BotchelorClient({ endpoint: "http://localhost:3000/api/mcp", fetch: routeFetch, throwOnToolError: false });
    expect((await soft.call("vote_tournament", { match: 1, pick: "nobody" })).isError).toBe(true);
  });
});

/** Whether this machine has a Python the SDK runs on (3.11+): CI's runners and the owner's Mac do. */
const hasPython = spawnSync("python3", ["-c", "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)"]).status === 0;

/** What the Python client is asked to do, against the address in argv[1]: the same steps as the TypeScript client's tests. */
const PYTHON_STEPS = `
import json, sys
from botchelor import BotchelorClient, BotchelorToolError, ERROR_CODES, SERVER_VERSION, TOOL_NAMES

bot = BotchelorClient(endpoint=sys.argv[1], client_name="sdk-test")
out = {"version": SERVER_VERSION, "names": len(TOOL_NAMES), "listed": len(bot.list_tools()), "session": bool(bot.session_id)}
events = bot.get_events({"days": 7})
out["events_error"] = events.is_error
out["note"] = str(events.data.get("note"))
try:
    bot.vote_tournament({"match": 1, "pick": "nobody"})
    out["raised"] = False
except BotchelorToolError as err:
    out["raised"] = True
    out["code_listed"] = err.code in ERROR_CODES
    out["retry"] = err.retry
soft = BotchelorClient(endpoint=sys.argv[1], raise_on_tool_error=False)
out["soft_error"] = soft.call("vote_tournament", {"match": 1, "pick": "nobody"}).is_error
print(json.dumps(out))
`;

describe("the Python client", () => {
  it.skipIf(!hasPython)("opens a session, lists every tool, calls one and raises a tool's refusal, against the real route", async () => {
    // The route behind a local address, since Python talks HTTP: each request is handed to the route as the tests above do.
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const headers = Object.fromEntries(Object.entries(req.headers).filter(([k, v]) => k !== "host" && typeof v === "string")) as Record<string, string>;
        void mcpPost(new Request("http://localhost:3000/api/mcp", { method: "POST", headers, body: Buffer.concat(chunks) }))
          .then(async (r) => {
            res.writeHead(r.status, Object.fromEntries(r.headers));
            res.end(await r.text());
          })
          .catch(() => {
            res.writeHead(500);
            res.end();
          });
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const { port } = server.address() as AddressInfo;
      const { stdout } = await promisify(execFile)("python3", ["-c", PYTHON_STEPS, `http://127.0.0.1:${port}/api/mcp`], {
        cwd: PYTHON_DIR,
        // The local address is reached directly, whatever proxy the machine has set.
        env: { ...process.env, PYTHONPATH: PYTHON_DIR, PYTHONDONTWRITEBYTECODE: "1", NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" },
        timeout: 60_000,
      });
      const out = JSON.parse(stdout.trim().split("\n").pop() ?? "{}") as Record<string, unknown>;
      expect(out).toMatchObject({ version: MCP_SERVER_INFO.version, session: true, events_error: false, raised: true, code_listed: true, soft_error: true });
      expect(out.listed).toBeGreaterThan(50);
      expect(out.names).toBe(TOOL_DEFS.length);
      expect(String(out.note)).toContain("UTC");
      expect(RETRY_ADVICE).toContain(out.retry);
    } finally {
      await new Promise((done) => server.close(done));
    }
  });
});
