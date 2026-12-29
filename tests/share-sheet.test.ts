/** app/shareSheet.ts: a phone's own share sheet, asked in one place, and what its callers do next. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { shareSheet } from "@/app/shareSheet";

const LINK = { title: "Juno × Pell", url: "https://botchelor.com/episodes/e1" };

/** A browser with or without a sheet, in a hand or under a mouse. */
function device({ finger = true, share, canShare }: { finger?: boolean; share?: (what: ShareData) => Promise<void>; canShare?: (what: ShareData) => boolean }) {
  vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: query === "(pointer: coarse)" && finger }) });
  vi.stubGlobal("navigator", { share, canShare });
}

afterEach(() => vi.unstubAllGlobals());

describe("the share sheet", () => {
  it("hands the thing over in the same breath as the press", () => {
    const share = vi.fn(async () => {});
    device({ share });
    void shareSheet(LINK);
    // Before anything is waited for: a phone opens the sheet for no later moment.
    expect(share).toHaveBeenCalledWith(LINK);
  });

  it("says it was shared, or closed without choosing", async () => {
    device({ share: async () => {} });
    expect(await shareSheet(LINK)).toBe("shared");
    device({ share: () => Promise.reject(new DOMException("closed", "AbortError")) });
    expect(await shareSheet(LINK)).toBe("closed");
  });

  it("says no where there is none, under a mouse, or when it fails", async () => {
    device({});
    expect(await shareSheet(LINK)).toBe("no");
    const share = vi.fn(async () => {});
    device({ share, finger: false });
    expect(await shareSheet(LINK)).toBe("no");
    expect(share).not.toHaveBeenCalled();
    device({ share: () => Promise.reject(new DOMException("not now", "NotAllowedError")) });
    expect(await shareSheet(LINK)).toBe("no");
  });

  it("asks first whether it takes a file", async () => {
    const share = vi.fn(async () => {});
    const picture = { files: [new File(["x"], "chart.png", { type: "image/png" })] };
    device({ share, canShare: () => false });
    expect(await shareSheet(picture)).toBe("no");
    device({ share });
    expect(await shareSheet(picture)).toBe("no");
    expect(share).not.toHaveBeenCalled();
    device({ share, canShare: ({ files }) => files?.length === 1 });
    expect(await shareSheet(picture)).toBe("shared");
  });
});
