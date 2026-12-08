import { describe, expect, it } from "vitest";
import { onlyThePlanPays, type CompanionExtraState } from "@/lib/companion-shared";

// 2026-12-08 checkout walk: a free account's 📷 and 🔊 offer the plan, not the shop, when nothing else can pay.
const free: CompanionExtraState = { free: false, included_left: null, credits: 0, tokens: 1, bundle: 8, tokens_left: 0 };

describe("onlyThePlanPays", () => {
  it("is true for a free account with nothing bought", () => {
    expect(onlyThePlanPays(free)).toBe(true);
  });
  it("is false on the plan, for an admin, with credits or with a bought date to spend", () => {
    expect(onlyThePlanPays({ ...free, included_left: 0 })).toBe(false);
    expect(onlyThePlanPays({ ...free, included_left: 12 })).toBe(false);
    expect(onlyThePlanPays({ ...free, free: true })).toBe(false);
    expect(onlyThePlanPays({ ...free, credits: 3 })).toBe(false);
    expect(onlyThePlanPays({ ...free, tokens_left: 1 })).toBe(false);
  });
  it("is false with no extras (a guest)", () => {
    expect(onlyThePlanPays(null)).toBe(false);
    expect(onlyThePlanPays(undefined)).toBe(false);
  });
});
