import { ServerResponse, type IncomingMessage, type OutgoingHttpHeader } from "node:http";
import { EDGE_REQUEST_HEADER, EDGE_VARY } from "./edge-cache";

/**
 * Keeps EDGE_VARY on the pages the proxy marked for the edge (lib/edge-cache.ts). The proxy can't say it alone: Next's
 * app-page handler sets its own `Vary` (rsc, next-router-…) with setHeader after the proxy's response headers are
 * applied, which replaced ours. Found 2026-12-10 when Cloudflare served an English copy to a Spanish browser: without
 * Accept-Language and X-Bz-Place in Vary, Cloudflare kept one copy of each page for everyone.
 *
 * So every `Vary` set on an answer to a marked request (the proxy's EDGE_REQUEST_HEADER, which it removes from every
 * request it didn't mark) gets EDGE_VARY added. Run once per process, from instrumentation.ts.
 */
const PATCHED = Symbol.for("bz.edgeVary");

/** The Vary value with EDGE_VARY's headers added, each once. */
export function withEdgeVary(value: OutgoingHttpHeader): string {
  const parts = (Array.isArray(value) ? value.join(", ") : String(value)).split(",").map((s) => s.trim()).filter(Boolean);
  const have = new Set(parts.map((p) => p.toLowerCase()));
  for (const name of EDGE_VARY.split(",").map((s) => s.trim())) if (!have.has(name.toLowerCase())) parts.push(name);
  return parts.join(", ");
}

/** Whether the proxy marked this request for the edge. */
function edgeMarked(req: IncomingMessage | undefined): boolean {
  return req?.headers[EDGE_REQUEST_HEADER] === "1";
}

export function keepEdgeVary(): void {
  const proto = ServerResponse.prototype as ServerResponse & { [PATCHED]?: true };
  if (proto[PATCHED]) return;
  proto[PATCHED] = true;
  const setHeader = proto.setHeader;
  proto.setHeader = function (this: ServerResponse, name: string, value: number | string | readonly string[]) {
    if (name.toLowerCase() === "vary" && edgeMarked(this.req)) return setHeader.call(this, name, withEdgeVary(value as OutgoingHttpHeader));
    return setHeader.call(this, name, value);
  } as typeof proto.setHeader;
}
