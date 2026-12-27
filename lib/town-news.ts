/**
 * The day's news as a phone has it (app/town/TownStreet.tsx, NARROW): one line at a time in the slot over the pad,
 * today's story's headline first and then each notice, each folding away by itself into a dot on the bar's button for
 * it, About's for the notices. The page's rules for it, pure, so they are tested with what they are given
 * (tests/town-news.test.ts). Browser-safe.
 */

/** A line of the day's news: today's story's headline, a show night (lib/town-night.ts), the town's event. */
export type News = "story" | "night" | "event";

/**
 * Folds a line of news away (`fold`) after `wait` ms, unless it is in use (`held`: focus is in it, a keyboard's or a
 * screen reader's): then it waits as long again and asks again, so it never goes from under somebody reading it. Not
 * the pointer: put away by hand, a notice leaves the pointer over the next line, which would then never fold. Returns
 * what stops it.
 */
export function foldLater(fold: () => void, held: () => boolean, wait: number): () => void {
  let timer: ReturnType<typeof setTimeout>;

  const later = () => {
    if (held()) timer = setTimeout(later, wait);
    else fold();
  };

  timer = setTimeout(later, wait);

  return () => clearTimeout(timer);
}

/** The notices About lists at its top, whole: opening it reads them, folded into its dot yet or not. */
export const listedInAbout = (v: { night: unknown; event: unknown }): News[] => [...(v.night ? (["night"] as const) : []), ...(v.event ? (["event"] as const) : [])];

/**
 * Whether About's button wears a dot on a phone: a notice has folded into it, and has been neither put away by hand
 * (`closed`) nor listed in About when it was last opened (`read`). Today's story has a button and a dot of its own.
 */
export const aboutDot = (o: { narrow: boolean; folded: readonly News[]; closed: readonly string[]; read: readonly News[] }): boolean =>
  o.narrow && o.folded.some((n) => n !== "story" && !o.closed.includes(n) && !o.read.includes(n));

/** The local who greeted a plan member by name this visit (TownStreet), and whether the member is still beside them. */
export type Hi = { id: string; live: boolean } | null;

/**
 * Who greets a plan member by name, and when it stops: the first local they walk up to on a visit, walking as one of
 * their own characters, while they stay beside them; then nobody again that visit (`greetedBefore`: the tab already has
 * been, sessionStorage). Returns `hi` itself when nothing changes.
 */
export function nextHi(hi: Hi, o: { member: boolean; walkingAs: boolean; reach: { id: string; kind: string } | null; greetedBefore: boolean }): Hi {
  if (hi?.live && o.reach?.id !== hi.id) return { id: hi.id, live: false };

  if (hi || !o.member || !o.walkingAs || o.reach?.kind !== "local") return hi;

  if (o.greetedBefore) return { id: "", live: false };

  return { id: o.reach.id, live: true };
}
