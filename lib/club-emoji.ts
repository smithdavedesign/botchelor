/** The emoji a club can wear (lib/clubs.ts). A leaf, so the browser's form can import it without the server code. */
export const CLUB_EMOJI = ["✨", "🌹", "🔥", "💔", "🎭", "🍸", "🌙", "🦋", "🎲", "🐍", "👑", "🌊", "🍒", "🕯️", "🎸", "🧭"] as const;

/** What the club tool can do: membership, and the club's room (lib/club-chat.ts). */
export const CLUB_ACTIONS = ["found", "join", "leave", "say", "unsay"] as const;
