/**
 * Calls to Discord's REST API for the companions' app (lib/discord-app.ts, docs/discord-app.md). The show's own posts
 * to its server go through webhooks instead (lib/discord.ts).
 *
 * Never throws, and hands back only what the caller's schema says it reads. A failure logs what was being done, the
 * HTTP status and Discord's error code: never the address, which can hold an interaction's token, nor a header, which
 * holds the bot's.
 */
import { z } from "zod";
import { DISCORD_TIMEOUT_MS } from "./discord";
import { siteUrl } from "./site";
import { logSoft } from "./soft";

const API = "https://discord.com/api/v10";

/** A wait Discord asks for that's worth sitting out; a longer one is a failure. */
const RETRY_AT_MOST_S = 5;

export type Json = z.infer<ReturnType<typeof z.json>>;

/** `data` is null when Discord said no, or said something the schema doesn't read. */
export type DiscordAnswer<T> = { ok: boolean; status: number | null; data: T | null };

export type DiscordRequest = { method: string; headers: Headers; body?: string; signal?: AbortSignal };

type DiscordFetch = (url: string, init: DiscordRequest) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

let fetchForTests: DiscordFetch | null = null;

/** Tests stand in for Discord: every call goes to this in place of the network (null: the real one again). */
export function setDiscordFetchForTests(f: DiscordFetch | null): void {
  fetchForTests = f;
}

export type DiscordCall<T> = {
  /** What it's for, in the log. */
  what: string;
  method: "GET" | "POST" | "PUT" | "PATCH";
  path: string;
  /** The Authorization header; null for the calls that carry their own proof (a code exchange, an interaction's answer). */
  auth: string | null;
  json?: Json;
  form?: Record<string, string>;
  /** What the caller reads of the answer. */
  reads: z.ZodType<T>;
};

/** For a call whose answer isn't read, only whether it worked. */
export const NOTHING = z.null();

const RateLimited = z.object({ retry_after: z.number().min(0) });
const Refused = z.object({ code: z.union([z.number(), z.string()]) });

type Raw = { ok: boolean; status: number | null; body: string };

/** One call, tried once more when Discord asks for a short wait. */
export async function discordCall<T>(c: DiscordCall<T>): Promise<DiscordAnswer<T>> {
  const first = await once(c);
  const wait = first.status === 429 ? (read(RateLimited, first.body)?.retry_after ?? Infinity) : Infinity;

  if (wait > RETRY_AT_MOST_S) return answer(c, first);

  await new Promise((done) => setTimeout(done, wait * 1000));

  return answer(c, await once(c));
}

function answer<T>(c: DiscordCall<T>, raw: Raw): DiscordAnswer<T> {
  if (raw.ok) return { ok: true, status: raw.status, data: read(c.reads, raw.body) };

  logSoft(`discord app: ${c.what}`, new Error(raw.status === null ? "no answer" : `HTTP ${raw.status}, code ${read(Refused, raw.body)?.code ?? "none"}`));

  return { ok: false, status: raw.status, data: null };
}

/** A body as the schema reads it; null for an empty one (a 204) or an error page from the edge. */
function read<T>(schema: z.ZodType<T>, body: string): T | null {
  try {
    return schema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    return null;
  }
}

async function once<T>(c: DiscordCall<T>): Promise<Raw> {
  // Discord turns away a client that doesn't name itself this way.
  const headers = new Headers({ "user-agent": `DiscordBot (${siteUrl()}, 1)` });
  let body: string | undefined;

  if (c.auth) headers.set("authorization", c.auth);

  if (c.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(c.json);
  } else if (c.form) {
    headers.set("content-type", "application/x-www-form-urlencoded");
    body = new URLSearchParams(c.form).toString();
  }

  try {
    const send: DiscordFetch = fetchForTests ?? fetch;
    const res = await send(`${API}${c.path}`, { method: c.method, headers, body, signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS) });

    return { ok: res.ok, status: res.status, body: await res.text() };
  } catch {
    return { ok: false, status: null, body: "" };
  }
}
