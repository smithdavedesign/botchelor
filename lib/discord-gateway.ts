/**
 * The companions' app's line to Discord (lib/discord-app.ts, docs/discord-app.md): one WebSocket to Discord's Gateway.
 * Words a person types to an app's bot arrive only this way; Discord has no webhook for them. Hand-written, because the
 * app hears one kind of event and Node has a WebSocket of its own: no library, no cache, no shards.
 *
 * It does what Discord asks of a client: says hello, keeps the heartbeat, and after a drop resumes where it was, so what
 * was said meanwhile is replayed. A restart of the server can't resume; lib/discord-app.ts catches up on its READY.
 * A refusal that trying again can't fix (a wrong token, an intent the app doesn't have) stops it and says so once.
 */
import { z } from "zod";
import type { Json } from "./discord-api";
import { logSoft } from "./soft";

/** The parts of a WebSocket this uses, so a test can stand in for it. */
export type GatewaySocket = {
  send(data: string): void;
  close(code?: number): void;
  addEventListener(type: "message", fn: (e: { data: string }) => void): void;
  addEventListener(type: "close", fn: (e: { code: number }) => void): void;
};

export type GatewayOptions = {
  token: string;
  /** Bits of Discord's intents: which events to be sent. */
  intents: number;
  /** Where to connect (GET /gateway/bot), asked for each new session. Null: Discord isn't answering. */
  address: () => Promise<string | null>;
  onEvent: (type: string, data: Json) => void;
  open?: (url: string) => GatewaySocket;
};

const OP = { event: 0, heartbeat: 1, identify: 2, resume: 6, reconnect: 7, invalidSession: 9, hello: 10, heartbeatAck: 11 } as const;

/** Close codes that a new try would only meet again: authentication, sharding, API version, intents. */
const FINAL_CLOSES: ReadonlySet<number> = new Set([4004, 4010, 4011, 4012, 4013, 4014]);

/** Close codes that end the session: the next connection starts a new one. */
const SESSION_CLOSES: ReadonlySet<number> = new Set([4007, 4009]);

/** What this end closes with: 1000 and 1001 would end the session, and there'd be nothing to resume. */
const OURS = 4000;
const HELLO_WITHIN_MS = 20_000;
const RETRY_FIRST_MS = 1_000;
const RETRY_MOST_MS = 5 * 60_000;

/** A connection that lasted this long was a good one: the next drop waits from the start again. */
const STEADY_MS = 60_000;

/** The token goes to this address, so only to Discord's own. */
const GATEWAY_HOST = /^wss:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.discord\.gg\/?$/;

const Frame = z.object({ op: z.number(), d: z.json().default(null), s: z.number().nullish(), t: z.string().nullish() });
const Hello = z.object({ heartbeat_interval: z.number().positive() });
const Ready = z.object({ session_id: z.string(), resume_gateway_url: z.string() });

/** What Discord has always asked for, should a hello ever come without it. */
const HEARTBEAT_MS = 41_250;

export type GatewayLine = { stop: () => void };

/** Connects, and stays connected until `stop`. */
export function connectGateway(o: GatewayOptions): GatewayLine {
  const open = o.open ?? ((url: string): GatewaySocket => new WebSocket(url));
  let socket: GatewaySocket | null = null;
  let session: { id: string; address: string } | null = null;
  let seq: number | null = null;
  let heard = true;
  let tries = 0;
  let readyAt: number | null = null;
  let stopped = false;
  let beat: ReturnType<typeof setTimeout> | undefined;
  let next: ReturnType<typeof setTimeout> | undefined;

  /** Lets go of the current socket and connects again after a wait that grows with each failure. */
  function again(opts: { resume: boolean; waitMs?: number }): void {
    const old = socket;
    socket = null;
    clearTimeout(beat);
    clearTimeout(next);

    try {
      old?.close(OURS);
    } catch {
      // Already closed, or never opened.
    }

    if (stopped) return;

    if (!opts.resume) {
      session = null;
      seq = null;
    }

    if (readyAt !== null && Date.now() - readyAt >= STEADY_MS) tries = 0;
    readyAt = null;
    const backoff = Math.min(RETRY_MOST_MS, RETRY_FIRST_MS * 2 ** tries) * (1 + Math.random() / 2);
    tries += 1;
    next = setTimeout(() => void connect(), Math.max(opts.waitMs ?? 0, backoff));
  }

  async function connect(): Promise<void> {
    const address = session?.address ?? (await o.address());

    if (stopped) return;

    if (!address || !GATEWAY_HOST.test(address)) return again({ resume: false });
    let ws: GatewaySocket;

    try {
      ws = open(`${address.replace(/\/$/, "")}/?v=10&encoding=json`);
    } catch (err) {
      logSoft("discord gateway: open", err);

      return again({ resume: true });
    }

    socket = ws;
    next = setTimeout(() => again({ resume: true }), HELLO_WITHIN_MS);
    // A socket that was let go still speaks for a moment: only the current one is listened to.
    ws.addEventListener("message", (e) => {
      if (ws === socket) hear(ws, e.data);
    });
    ws.addEventListener("close", (e) => {
      if (ws !== socket) return;

      if (FINAL_CLOSES.has(e.code)) {
        logSoft("discord gateway", new Error(`closed for good, code ${e.code}: check the app's token and settings`));

        return stop();
      }

      again({ resume: !SESSION_CLOSES.has(e.code) });
    });
  }

  function hear(ws: GatewaySocket, data: string): void {
    const frame = readFrame(data);

    if (!frame) return;

    if (frame.s != null) seq = frame.s;

    switch (frame.op) {
      case OP.hello:
        return greet(ws, Hello.safeParse(frame.d).data?.heartbeat_interval ?? HEARTBEAT_MS);
      case OP.heartbeatAck:
        heard = true;

        return;
      case OP.heartbeat:
        return say(ws, OP.heartbeat, seq);
      case OP.reconnect:
        return again({ resume: true });
      case OP.invalidSession:
        // Discord asks for a pause of one to five seconds before the next hello.
        return again({ resume: frame.d === true, waitMs: 1_000 + Math.random() * 4_000 });
      case OP.event:
        return event(frame.t ?? "", frame.d);
    }
  }

  function event(type: string, data: Json): void {
    if (type === "READY") {
      const ready = Ready.safeParse(data).data;

      session = ready ? { id: ready.session_id, address: ready.resume_gateway_url } : null;
    }

    if (type === "READY" || type === "RESUMED") readyAt = Date.now();

    o.onEvent(type, data);
  }

  /** Their hello: ours back (a resume where there's a session to pick up), and the heartbeat from here on. */
  function greet(ws: GatewaySocket, everyMs: number): void {
    clearTimeout(next);
    heard = true;

    if (session) say(ws, OP.resume, { token: o.token, session_id: session.id, seq });
    else say(ws, OP.identify, { token: o.token, intents: o.intents, properties: { os: process.platform, browser: "botchelor", device: "botchelor" } });

    const tick = () => {
      // The last beat went unanswered: the line is dead, whatever the socket says.
      if (!heard) return again({ resume: true });
      heard = false;
      say(ws, OP.heartbeat, seq);
      beat = setTimeout(tick, everyMs);
    };

    // The first one early and at random, so every client of a restarted Gateway doesn't beat at once.
    beat = setTimeout(tick, everyMs * Math.random());
  }

  function say(ws: GatewaySocket, op: number, d: Json): void {
    try {
      ws.send(JSON.stringify({ op, d }));
    } catch (err) {
      logSoft("discord gateway: send", err);
    }
  }

  function stop(): void {
    stopped = true;
    again({ resume: false });
  }

  void connect();

  return { stop };
}

function readFrame(data: string): z.infer<typeof Frame> | null {
  try {
    return Frame.safeParse(JSON.parse(data)).data ?? null;
  } catch {
    return null;
  }
}
