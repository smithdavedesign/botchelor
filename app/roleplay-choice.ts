/**
 * A roleplay picker's choice and what a booking sends for it, apart from the picker (app/RoleplayPicker.tsx) and the
 * roleplay library it lists (lib/roleplays.ts), so a page can book with it and load the picker only when it opens.
 */

/** What a picker chose: one of the show's roleplays, or one written for the date, and which role is the booker's. */
export type RoleplayChoice =
  | { roleplay_id: string; my_role: 0 | 1 }
  | { custom: { title: string; premise: string; roles?: [string, string] }; my_role: 0 | 1 };

/** The fields a booking or a proposal sends for a choice (POST /api/episodes, the couple's roleplay route). */
export function roleplayFields(c: RoleplayChoice | null, key: "roleplay" | "terms" = "roleplay"): Record<string, unknown> {
  if (!c) return {};
  if (key === "terms") return "roleplay_id" in c ? { roleplay_id: c.roleplay_id, my_role: c.my_role } : { custom: c.custom, my_role: c.my_role };
  return { roleplay: "roleplay_id" in c ? c.roleplay_id : c.custom, my_role: c.my_role };
}

/** A written roleplay is ready to send: a title, a premise of 20 characters or more, and both roles or neither. */
export function choiceReady(c: RoleplayChoice | null): boolean {
  if (!c) return false;
  if ("roleplay_id" in c) return true;
  const roles = c.custom.roles;
  return c.custom.title.trim().length > 0 && c.custom.premise.trim().length >= 20 && (!roles || (roles[0].trim().length > 0) === (roles[1].trim().length > 0));
}
