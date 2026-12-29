/** How it went: "shared", or "closed" without choosing, or "no": there's no sheet here, or it wouldn't take this. */
export type Handed = "shared" | "closed" | "no";

/**
 * Hands something to a phone's own share sheet (navigator.share). After "shared" and "closed" the press is answered:
 * they've seen the sheet, so nothing more happens behind their back. After "no" the caller's own way is next: a copied
 * link, a download. A desktop browser with a share sheet gets "no" too, since a mouse is quicker with a link.
 *
 * Call it straight from the press, with nothing waited for before it: a phone opens the sheet for no later moment.
 */
export async function shareSheet(what: ShareData): Promise<Handed> {
  if (typeof navigator.share !== "function" || !window.matchMedia("(pointer: coarse)").matches) return "no";
  if (what.files && !navigator.canShare?.({ files: what.files })) return "no";

  try {
    await navigator.share(what);

    return "shared";
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError" ? "closed" : "no";
  }
}
