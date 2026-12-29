import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { examplePicture } from "@/lib/relationship-chart/example";
import { soft } from "@/lib/soft";
import { TOOL_CARD_SIZE, toolCard } from "../card";

export const alt = "Botchelor's free relationship chart maker: who feels what about whom, for your own characters";
export const size = TOOL_CARD_SIZE;
export const contentType = "image/png";

/** A chart the maker drew, as next/og takes a picture: it can't read WebP. */
const example = async (): Promise<string | null> => {
  const file = await readFile(join(process.cwd(), "public", examplePicture(DEFAULT_LOCALE)));

  return `data:image/png;base64,${(await sharp(file).png().toBuffer()).toString("base64")}`;
};

/** The link preview: a finished chart, and what it's for. */
export default async function Image() {
  return toolCard({
    kicker: "Free chart maker",
    headline: "Who feels what about whom.",
    sub: "Your characters, their faces, every arrow. Free, no sign-up.",
    picture: await example().catch(soft("tools.relationship-chart.card", null)),
  });
}
