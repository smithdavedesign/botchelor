import { TOOL_CARD_SIZE, toolCard } from "../card";

export const alt = "Botchelor's free reader for a Character.AI data export";
export const size = TOOL_CARD_SIZE;
export const contentType = "image/png";

/** The link preview: what it opens, and that the file stays where it is. */
export default function Image() {
  return toolCard({ kicker: "Free tool", headline: "Open your Character.AI export", sub: "Read, search and save your chats, in your own browser. Nothing is uploaded." });
}
