import { TOOL_DEFS } from "@/lib/mcp/tool-defs";
for (const t of process.argv.slice(2)) { const d = TOOL_DEFS.find((x) => x.name === t)!; console.log(t, Object.keys((d.inputSchema as any).properties ?? {}).join(","), "| req:", ((d.inputSchema as any).required ?? []).join(",")); }
