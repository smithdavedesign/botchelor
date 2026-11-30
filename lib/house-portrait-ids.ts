/** Pure data: imported by lib/art-style.ts and lib/portraits.ts without a cycle. */
/**
 * The house characters that have a reviewed portrait (all 17 today). Listed explicitly rather than derived
 * from the cast so a character without a committed, reviewed image can never render a broken `<img>`; a new
 * house portrait is added here once its file is reviewed and committed. `tests/portraits.test.ts` keeps this
 * in lock-step with both `lib/house.ts` and the files on disk.
 */
export const HOUSE_PORTRAIT_IDS: ReadonlySet<string> = new Set([
  "house-rafe", "house-juniper", "house-dex", "house-marisol", "house-teo", "house-nell", "house-sable",
  "house-orin", "house-imogen", "house-kaz", "house-wally", "house-perpetua", "house-ines", "house-boaz",
  "house-lior", "house-vesper", "house-odalys",
]);

let houseLookInAfterDark = true;
/**
 * Whether After Dark draws the house cast in their 2.5D house look (David, 2026-11-30: "Yes, 2.5D house look"). Always
 * on in the app. Tests that use a house character as a plain fixture keep the photographed look before it
 * (tests/setup-no-live-checks.ts); tests/after-dark-any-style.test.ts turns it on.
 */
export const houseLookInAfterDarkOn = (): boolean => houseLookInAfterDark;
export function setHouseLookInAfterDarkForTests(on: boolean | null): void {
  houseLookInAfterDark = on ?? true;
}
