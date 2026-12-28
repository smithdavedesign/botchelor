import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The address behind the request being handled (a keyed hash, lib/limits.ts visitorKey), held for as long as a route runs
 * (lib/http.ts handle) or an MCP tool call does (lib/mcp/dispatcher.ts). Code deep under either, such as an under-18 flag
 * (lib/minor-flags.ts), can count per address without every caller passing it down.
 * Null, or nothing held: no address is known (local runs, scripts, the tests).
 */
export const requestAddress = new AsyncLocalStorage<string | null>();

/** The address held for this request, or null. */
export const currentAddress = (): string | null => requestAddress.getStore() ?? null;
