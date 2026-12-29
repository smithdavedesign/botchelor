/**
 * The charts to start from: a whole cast with names to type over. Each is a plain list (./list.ts), translated whole, so
 * every language has a cast with names and turns of phrase of its own; the kinds in it stay as they are.
 */
import { clientMsg } from "../i18n/translate";
import { HUES } from "./kinds";
import type { Listed } from "./list";
import type { Person } from "./model";

export type Cast = { id: string; name: string; list: string };

export const CASTS: readonly Cast[] = [
  {
    id: "triangle",
    name: clientMsg("Love triangle"),
    list: clientMsg("Rafe -> Mira: [love] hopelessly in love\nMira -> Rafe: [friends] thinks they're friends\nMira -> Dex: [crush] can't stop staring\nDex -> Mira: [secret] knows, says nothing\nRafe <-> Dex: [rivals] rivals since day one"),
  },
  {
    id: "lovers",
    name: clientMsg("Enemies to lovers"),
    list: clientMsg("Vesper -> Caspian: [hate] hates him, says so daily\nCaspian -> Vesper: [love] started it to be noticed\nTam -> Vesper: [friends] has money on the wedding\nVesper -> Tam: [trust] tells everything\nLorne -> Vesper: [ex] wants a second chance\nCaspian <-> Lorne: [rivals] one duel each"),
  },
  {
    id: "family",
    name: clientMsg("Found family"),
    list: clientMsg("Odette -> Pip: [family] would fight the sea for\nPip -> Odette: [family] called her Mum once\nBram -> Pip: [trust] lets him hold the map\nJuno <-> Bram: [friends] bicker like siblings\nWick -> Odette: [trust] follows her anywhere\nJuno -> Wick: [love] feeds him under the table\nOdette -> Juno: [secret] hides the letter from"),
  },
  {
    id: "houses",
    name: clientMsg("Rival houses"),
    list: clientMsg("Isolde Vale <-> Lucan Thorne: [secret] secretly married\nCorin Vale -> Lucan Thorne: [hate] wants a duel\nLucan Thorne -> Corin Vale: [trust] admires his sword arm\nSera Thorne -> Corin Vale: [crush] sends him bad poems\nLady Maren Vale <-> Duke Thorne: [ex] engaged, long ago\nCorin Vale <-> Isolde Vale: [family] twins\nDuke Thorne -> Isolde Vale: [rivals] suspects something\nLucan Thorne <-> Sera Thorne: [family] siblings"),
  },
  {
    id: "friends",
    name: clientMsg("Messy friends"),
    list: clientMsg("Noa <-> Teo: [ex] broke up, same flat\nTeo -> Priya: [crush] learnt her coffee order\nPriya -> Jules: [love] in love, not telling\nJules <-> Kit: [friends] best friends\nKit -> Priya: [rivals] jealous of\nMarlo -> Noa: [secret] knows everything\nSuki <-> Marlo: [family] cousins\nSuki -> Teo: [hate] wants her money back\nNoa -> Kit: [trust] calls at 2 a.m."),
  },
];

/** Names for whoever is added, until they have their own: nobody on a chart is ever blank. */
export const STAND_INS = clientMsg("Wren, Sable, Ivo, Juniper, Marlow, Tamsin, Cass, Orin, Lark, Bex, Quill, Nessa, Ozias, Fenn");

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** A stand-in name nobody has. `names`: `STAND_INS` in the reader's language. */
export function freeName(names: string, taken: readonly string[]): string {
  const all = names.split(/[,、]\s*/);
  const free = all.find((name) => !taken.some((other) => same(name, other)));

  if (free) return free;

  let number = 2;

  while (taken.some((other) => same(`${all[0]} ${number}`, other))) number++;

  return `${all[0]} ${number}`;
}

/** The first colour nobody's initial sits on yet. */
export const freeHue = (taken: readonly number[]): number => Math.max(0, HUES.findIndex((_, i) => !taken.includes(i)));

/**
 * A cast with somebody's own characters in it, colours and all, in the places of its first ones: so trying another cast
 * never loses a name. Whoever is left of the cast gives way to them: another name, another colour.
 */
export function castWith({ people, ties }: Pick<Listed, "people" | "ties">, own: readonly Person[], names: string): Pick<Listed, "people" | "ties"> {
  const inPlaceOf = new Map(own.slice(0, people.length).map((p, i) => [people[i].id, p.id]));
  const cast: Person[] = own.map((p) => ({ ...p }));

  for (const [i, extra] of people.entries()) {
    if (i < own.length) continue;

    const taken = cast.map((p) => p.name);
    const hues = cast.map((p) => p.hue);
    const rest = people.slice(i + 1).map((p) => p.name);

    cast.push({
      ...extra,
      own: false,
      name: taken.some((name) => same(name, extra.name)) ? freeName(names, [...taken, ...rest]) : extra.name,
      hue: hues.includes(extra.hue) ? freeHue(hues) : extra.hue,
    });
  }

  return { people: cast, ties: ties.map((t) => ({ ...t, a: inPlaceOf.get(t.a) ?? t.a, b: inPlaceOf.get(t.b) ?? t.b, own: false })) };
}
