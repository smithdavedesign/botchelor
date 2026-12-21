// The companions' line to Discord (lib/discord-gateway.ts): hello and heartbeat, a drop picked up where it was, a new
// session when there's nothing to pick up, and stopping for good on a refusal that trying again can't fix.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Json } from "@/lib/discord-api";
import { connectGateway, type GatewaySocket } from "@/lib/discord-gateway";

const EVERY = 40_000;

type Sent = { op: number; d: Json };
type Listeners = { message: ((e: { data: string }) => void)[]; close: ((e: { code: number }) => void)[] };

class FakeSocket implements GatewaySocket {
  sent: Sent[] = [];
  closedWith: number | undefined;
  private on: Listeners = { message: [], close: [] };
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close(code?: number) {
    this.closedWith = code;
  }
  addEventListener(type: "message" | "close", fn: (e: never) => void) {
    (this.on[type] as ((e: never) => void)[]).push(fn);
  }
  hear(frame: Json) {
    this.on.message.forEach((fn) => fn({ data: JSON.stringify(frame) }));
  }
  drop(code: number) {
    this.on.close.forEach((fn) => fn({ code }));
  }
  ops() {
    return this.sent.map((s) => s.op);
  }
}

let sockets: FakeSocket[];
let events: [string, Json][];
let address: string | null;
let line: { stop: () => void };
const last = () => sockets.at(-1)!;
const HOME = "wss://gateway.discord.gg";
const RESUME = "wss://gateway-us-east1-b.discord.gg";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  [sockets, events, address] = [[], [], HOME];
});

afterEach(() => {
  line.stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const start = async () => {
  line = connectGateway({
    token: "not-a-real-token",
    intents: 4096,
    address: async () => address,
    onEvent: (type, data) => events.push([type, data]),
    open: (url) => {
      sockets.push(new FakeSocket(url));

      return last();
    },
  });
  await vi.advanceTimersByTimeAsync(0);
};

const hello = () => last().hear({ op: 10, d: { heartbeat_interval: EVERY } });
const ready = () => last().hear({ op: 0, t: "READY", s: 1, d: { session_id: "s-1", resume_gateway_url: RESUME } });

/** Past the first wait before a reconnect. */
const settle = () => vi.advanceTimersByTimeAsync(2_000);

describe("the line to Discord", () => {
  it("says who it is, asks for direct messages only, passes events on and keeps the heartbeat", async () => {
    await start();
    expect(last().url).toBe(`${HOME}/?v=10&encoding=json`);
    hello();
    expect(last().sent[0]).toMatchObject({ op: 2, d: { token: "not-a-real-token", intents: 4096 } });
    ready();
    last().hear({ op: 0, t: "MESSAGE_CREATE", s: 7, d: { id: "1" } });
    expect(events.map(([type]) => type)).toEqual(["READY", "MESSAGE_CREATE"]);
    await vi.advanceTimersByTimeAsync(EVERY / 2);
    expect(last().sent.at(-1)).toEqual({ op: 1, d: 7 });
    last().hear({ op: 11 });
    await vi.advanceTimersByTimeAsync(EVERY);
    expect(last().ops()).toEqual([2, 1, 1]);
    // Asked for a beat, it gives one at once.
    last().hear({ op: 1 });
    expect(last().ops()).toEqual([2, 1, 1, 1]);
    expect(sockets).toHaveLength(1);
  });

  it("picks up where it was after a drop, at the address Discord gave for it", async () => {
    await start();
    hello();
    ready();
    last().hear({ op: 0, t: "MESSAGE_CREATE", s: 9, d: {} });
    last().drop(1006);
    await settle();
    expect(sockets).toHaveLength(2);
    expect(last().url).toBe(`${RESUME}/?v=10&encoding=json`);
    hello();
    expect(last().sent[0]).toEqual({ op: 6, d: { token: "not-a-real-token", session_id: "s-1", seq: 9 } });
  });

  it("does the same when Discord asks it to reconnect, or a heartbeat goes unanswered, and hangs up so the session lives", async () => {
    await start();
    hello();
    ready();
    const first = last();
    first.hear({ op: 7 });
    expect(first.closedWith).toBe(4000);
    // The old socket's own goodbye changes nothing.
    first.drop(4000);
    await settle();
    expect(sockets).toHaveLength(2);
    hello();
    expect(last().ops()).toEqual([6]);
    // The second beat finds the first one unanswered.
    await vi.advanceTimersByTimeAsync(EVERY / 2 + EVERY);
    expect(last().closedWith).toBe(4000);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sockets).toHaveLength(3);
  });

  it("starts a new session when the old one is gone", async () => {
    await start();
    hello();
    ready();
    last().hear({ op: 9, d: false });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(last().url).toBe(`${HOME}/?v=10&encoding=json`);
    hello();
    expect(last().ops()).toEqual([2]);
    ready();
    last().drop(4009);
    await vi.advanceTimersByTimeAsync(5_000);
    hello();
    expect(last().ops()).toEqual([2]);
  });

  it("stops for good, once and without the token in the log, on a refusal a retry would only meet again", async () => {
    await start();
    hello();
    last().drop(4004);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(sockets).toHaveLength(1);
    const logged = vi.mocked(console.error).mock.calls.flat().join("\n");
    expect(logged).toContain("4004");
    expect(logged).not.toContain("not-a-real-token");
  });

  it("waits longer each time Discord doesn't answer, and gives its token to Discord's own address only", async () => {
    address = null;
    await start();
    address = "wss://gateway.discord.gg.example.com";
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(0);
    address = HOME;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    // No hello within 20 seconds: that socket is given up too, and the waits have grown to minutes.
    expect(sockets.length).toBeGreaterThan(0);
    expect(sockets.length).toBeLessThan(10);
    expect(sockets.every((s) => s.closedWith === undefined || s.closedWith === 4000)).toBe(true);
  });

  it("hangs up when told to stop", async () => {
    await start();
    hello();
    line.stop();
    expect(last().closedWith).toBe(4000);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(sockets).toHaveLength(1);
  });
});
