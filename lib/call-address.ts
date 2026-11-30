import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The address behind the request being handled (a keyed hash, lib/limits.ts visitorKey), held for the length of one MCP
 * tool call (lib/mcp/dispatcher.ts) or one companion move on the site (app/api/companion/[id]/route.ts). Code deep under
 * either, such as an under-18 flag (lib/minor-flags.ts), can count per address without every caller passing it down.
 * Null, or nothing held: no address is known (local runs, scripts, the tests).
 */
export const requestAddress = new AsyncLocalStorage<string | null>();

/** The address held for this request, or null. */
export const currentAddress = (): string | null => requestAddress.getStore() ?? null;
