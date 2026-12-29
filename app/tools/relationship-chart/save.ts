/** The chart as a picture, and as a link: made on this device, and handed to whoever is holding it. */
import type { Desk } from "@/lib/relationship-chart/desk";
import { drawChart, type Faces, type Look } from "@/lib/relationship-chart/draw";
import { TALL, WIDE, type Hand } from "@/lib/relationship-chart/model";
import { sceneOf } from "@/lib/relationship-chart/scene";
import type { Saved } from "./maker";

/** A file's name from the chart's title, without what a file system can't hold. */
export function fileNameFor(title: string): string {
  const name = title
    .replace(/[\\/:*?"<>|.\p{Cc}]+/gu, " ")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase();

  return `${name || "relationship-chart"}.png`;
}

/** The whole chart at full size, 1600 × 2000. */
function pictureOf({ chart, M, ways }: Desk, hand: Hand, look: Look, faces: Faces): File {
  const canvas = document.createElement("canvas");
  canvas.width = WIDE;
  canvas.height = TALL;
  drawChart(canvas.getContext("2d")!, sceneOf(chart, M, ways), { hand, look, faces, sheet: document.createElement("canvas") });
  const url = canvas.toDataURL("image/png");
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (sign) => sign.charCodeAt(0));

  return new File([bytes], fileNameFor(chart.title), { type: "image/png" });
}

export function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}

/**
 * Draws the picture and hands it over: a phone's own share sheet where it takes a picture, the downloads everywhere
 * else. All of it in one go, with nothing waited for before the sheet is asked: a phone opens it only straight from a
 * touch.
 */
export async function savePicture(desk: Desk, hand: Hand, look: Look, faces: Faces): Promise<{ url: string; name: string; how: Saved }> {
  const file = pictureOf(desk, hand, look, faces);
  const url = URL.createObjectURL(file);
  const { name } = file;

  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });

      return { url, name, how: "shared" };
    } catch (error) {
      // Closed without choosing: they've seen the sheet, so nothing is saved behind their back.
      if (error instanceof DOMException && error.name === "AbortError") return { url, name, how: "closed" };
    }
  }

  download(url, name);

  return { url, name, how: "saved" };
}

/** Puts a text on the clipboard. False when the browser won't have it. */
export async function copied(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);

    return true;
  } catch {
    return false;
  }
}
