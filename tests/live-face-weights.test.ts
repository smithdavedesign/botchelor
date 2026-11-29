import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The live-face worker's image bakes its weights in at build (workers/live-face/weights.py): each Hugging Face repo is
// fetched at a pinned commit and each other file is checked against a pinned sha256, so a later push upstream can't
// change what the image runs.
const src = readFileSync(join(__dirname, "..", "workers", "live-face", "weights.py"), "utf8");

describe("the live-face worker's weights", () => {
  it("fetches every Hugging Face repo at a pinned commit", () => {
    const jobs = [...src.matchAll(/\("([\w.-]+\/[\w.-]+)", "([0-9a-f]*)", "models/g)];
    expect(jobs.map((m) => m[1]).sort()).toEqual(["TMElyralab/MuseTalk", "openai/whisper-tiny", "stabilityai/sd-vae-ft-mse", "yzd-v/DWPose"]);
    for (const m of jobs) expect(m[2], m[1]).toMatch(/^[0-9a-f]{40}$/);
    expect(src).toMatch(/snapshot_download\(repo_id=repo, revision=revision,/);
  });

  it("checks each file from elsewhere against its sha256 and stops the build on a mismatch", () => {
    const files = [...src.matchAll(/\("(models\/face-parse-bisent\/[\w.-]+)", "([0-9a-f]+)",/g)];
    expect(files.map((m) => m[1])).toEqual(["models/face-parse-bisent/79999_iter.pth", "models/face-parse-bisent/resnet18-5c106cde.pth"]);
    for (const m of files) expect(m[2], m[1]).toMatch(/^[0-9a-f]{64}$/);
    // torchvision names its files by their hash's first eight digits.
    expect(files[1][2].startsWith("5c106cde")).toBe(true);
    expect(src).toMatch(/if got != want:\n\s+sys\.exit\(/);
  });
});
