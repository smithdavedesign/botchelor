import { TOOL_CARD_SIZE, toolCard } from "@/app/tools/card";

export const alt = "Botchelor's quiz: what's your type? Eight questions, one character.";
export const size = TOOL_CARD_SIZE;
export const contentType = "image/png";

/** The link preview for the quiz itself; a result has its own card with the character's face (app/api/og/quiz). */
export default function Image() {
  return toolCard({ kicker: "The quiz", headline: "What's your type?", sub: "Eight questions. One of the show's characters comes out. Free, no sign-up." });
}
