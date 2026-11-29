import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_SERVER_INFO } from "@/lib/mcp";

// The official MCP Registry entry (registry/server.json, published by .github/workflows/mcp-registry.yml when it changes on
// main) drifted three versions behind the live server once. Bump both together: a version can be published only once.
describe("MCP Registry entry", () => {
  it("carries the live server's version", () => {
    const entry = JSON.parse(readFileSync(join(__dirname, "..", "registry", "server.json"), "utf8")) as { version: string };
    expect(entry.version).toBe(MCP_SERVER_INFO.version);
  });

  it("runs the publisher only after its download matches a pinned sha256", () => {
    const wf = readFileSync(join(__dirname, "..", ".github", "workflows", "mcp-registry.yml"), "utf8");
    // Downloaded to a file (never piped straight into tar), checked, then unpacked.
    expect(wf).not.toMatch(/curl[^\n]*\|\s*tar/);
    const sha = /MCP_PUBLISHER_SHA256: ([0-9a-f]{64})\n/.exec(wf)?.[1];
    expect(sha).toBeTruthy();
    const check = wf.indexOf('sha256sum -c -');
    expect(check).toBeGreaterThan(wf.indexOf("curl -fsSL -o mcp-publisher.tar.gz"));
    expect(check).toBeLessThan(wf.indexOf("tar xzf mcp-publisher.tar.gz"));
    expect(wf.indexOf("tar xzf mcp-publisher.tar.gz")).toBeLessThan(wf.indexOf("./mcp-publisher login"));
  });
});
