/** The guard every test runs under (tests/setup-no-live-checks.ts): a test that would reach a host outside this machine fails. */
import { createServer, get } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { webhookDeps } from "@/lib/webhooks";

describe("a test that would reach the internet", () => {
  const stopped: string[] = [];
  const note = (error: Error) => stopped.push(error.message);

  // Nothing in the two throws: it's the guard that fails them, for having tried.
  it.fails("fails for a fetch", async () => {
    await fetch("https://example.com/").catch(note);
  });

  it.fails("fails for node's own request, which the webhooks send with", async () => {
    await webhookDeps.fetch("https://example.com/hook", { method: "POST", body: "{}" }, "93.184.215.14").catch(note);
  });

  it("never got through", () => {
    expect(stopped).toEqual(["fetch failed: tests don't reach example.com", "fetch failed: tests don't reach 93.184.215.14"]);
  });

  it("still reaches a server on this machine, either way", async () => {
    const server = createServer((_, answer) => answer.end("here")).listen(0, "127.0.0.1");
    await new Promise((ready) => server.once("listening", ready));
    // SAFETY: it listens on a port of this machine, so its address is never a pipe's name or null.
    const { port } = server.address() as AddressInfo;
    const address = `http://127.0.0.1:${port}/`;

    expect(await (await fetch(address)).text()).toBe("here");
    expect(await new Promise((resolve, reject) => get(address, (answer) => resolve(answer.statusCode)).on("error", reject))).toBe(200);
    server.close();
  });
});
