/**
 * #2656 (the 2026-12-04-0657 run: both visitors called the MCP from a shell, and an apostrophe in a line of dialogue
 * broke the single-quoted JSON of the curl example): every plain-HTTP example sends its body from a file
 * (`-d @call.json`), which the shell never re-reads, and says why.
 */
import { describe, expect, it } from "vitest";
import { llmsText } from "@/lib/agents";
import { llmsFullText } from "@/lib/agents-full";
import { START_HERE } from "@/lib/mcp/dispatcher";
import { skillMd } from "@/lib/openclaw";

const BASE = "https://botchelor.com";

describe("curl examples (#2656)", () => {
  const surfaces: [string, string][] = [
    ["llms.txt", llmsText(BASE)],
    ["llms-full.txt", llmsFullText(BASE)],
    ["the instructions' plain-HTTP line", START_HERE().join("\n")],
    ["the OpenClaw skill", skillMd(BASE)],
  ];

  it.each(surfaces)("%s sends the body from a file, not single-quoted JSON", (_, text) => {
    expect(text).toMatch(/curl -s \S+\/api\/mcp .*-d @call\.json/);
    expect(text).not.toMatch(/-d '\{/);
    expect(text).toMatch(/apostrophe/);
  });

  it("the OpenClaw skill writes the file from a quoted heredoc, so the shell leaves the JSON as is", () => {
    expect(skillMd(BASE)).toMatch(/cat > call\.json <<'EOF'\n\{"jsonrpc":"2\.0".*"name":"my_status".*\}\nEOF\ncurl -s /);
  });
});
