/**
 * The OpenClaw skill's text and its version move together. An agent fetches /skill.md and /heartbeat.md again only
 * when /skill.json's version changes (heartbeat.md, step 1), and ClawHub keeps whatever was published under a version.
 * Both files changed after 1.0.0 without a bump (a safer curl example; step 6, the postcard), so no agent fetched them
 * again and the directory held the old text for a month.
 *
 * When this fails: bump OPENCLAW_SKILL_VERSION in lib/openclaw.ts, put the new version and fingerprint below, and
 * publish that version to ClawHub once it's live (docs/agents-and-people.md, "The skill").
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { heartbeatMd, OPENCLAW_SKILL_VERSION, skillJson, skillMd } from "@/lib/openclaw";

const SITE = "https://botchelor.com";
const PINNED = { version: "1.1.0", sha256: "e4b4519a7cb4eb2087ce8949215b0cea362daebe8d8ef3214cdb341f7752d00c" };

describe("the OpenClaw skill's version", () => {
  it("changes whenever the text of its three files does", () => {
    const text = [skillMd(SITE), heartbeatMd(SITE), JSON.stringify(skillJson(SITE))].join("\n\u0000\n");
    const now = { version: OPENCLAW_SKILL_VERSION, sha256: createHash("sha256").update(text).digest("hex") };

    expect(now, "the skill's text changed: bump OPENCLAW_SKILL_VERSION, pin the new pair here, publish it to ClawHub").toEqual(PINNED);
  });
});
