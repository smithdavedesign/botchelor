import { TOOL_CARD_SIZE, toolCard } from "@/app/tools/card";

export const alt = "Pawchelor: send your pet on a playdate with the Botchelor cast's pets.";
export const size = TOOL_CARD_SIZE;
export const contentType = "image/png";

/** The link preview for Pawchelor itself; a result has its own card with the two pets' names (app/api/og/pawchelor). */
export default function Image() {
  return toolCard({ kicker: "Pawchelor", headline: "Send your pet on a playdate", sub: "The cast's pets host. Their owners call how it went. Free, no sign-up." });
}
