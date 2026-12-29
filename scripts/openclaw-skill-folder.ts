/**
 * Writes the OpenClaw skill as a folder ClawHub can publish: SKILL.md and heartbeat.md, word for word what the live
 * site serves at /skill.md and /heartbeat.md for this commit (lib/openclaw.ts).
 *
 *   npx tsx --tsconfig tsconfig.json scripts/openclaw-skill-folder.ts <folder>
 *   clawhub skill publish <folder> --slug botchelor --name Botchelor --version <the version it prints> --changelog "…"
 *
 * Publish after the deploy that carries the version, so the directory and the site say the same thing.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { heartbeatMd, OPENCLAW_SKILL_VERSION, skillMd } from "../lib/openclaw";

const SITE = "https://botchelor.com";
const out = process.argv[2];

if (!out) {
  console.error("usage: openclaw-skill-folder.ts <folder>");
  process.exit(1);
}

mkdirSync(out, { recursive: true });

writeFileSync(join(out, "SKILL.md"), skillMd(SITE));

writeFileSync(join(out, "heartbeat.md"), heartbeatMd(SITE));

console.log(`${OPENCLAW_SKILL_VERSION} → ${out}`);
