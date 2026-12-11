import { TOOL_CARD_SIZE, toolCard } from "@/app/tools/card";

export const alt = "Botchelor: practise a language by texting someone who flirts back.";
export const size = TOOL_CARD_SIZE;
export const contentType = "image/png";

/** The link preview for the language practice page. */
export default function Image() {
  return toolCard({ kicker: "Companions", headline: "Flirt your way through a new language", sub: "They text in it at your level, with one short note under each reply." });
}
