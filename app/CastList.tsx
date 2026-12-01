"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import Avatar from "@/app/Avatar";
import { useT } from "@/app/I18nProvider";
import { fold, shortName } from "@/lib/names";

/** One face in the list: who, and the tab they're under. */
export type CastListMember = { id: string; name: string; hue: number | null; portrait: string | null; house: boolean; group: string };

/** How many faces a tab shows before a search: the cast is hundreds, and a search finds any of them. */
const SHOWN = 48;

/**
 * Whose Studio to open, as faces under tabs and a search by any part of a name (accents aside): the After Dark Studio's
 * picker (app/after-dark/studio/StudioCastPicker.tsx) and the PG Studio's (app/studio/page.tsx). Each face links to
 * `${href}${id}`; `cls` names its parts (`${cls}-search`, `-tabs`, `-grid`, `-tile`, `-name`), so each side keeps its
 * own look. Tabs show only when there's more than one with anyone in it.
 */
export default function CastList({
  cast,
  groups: all,
  current,
  href,
  cls,
  tabsClass = "",
  searchRef,
  empty,
}: {
  cast: CastListMember[];
  groups: { id: string; label: string }[];
  current?: string;
  href: string;
  cls: string;
  tabsClass?: string;
  searchRef?: React.RefObject<HTMLInputElement | null>;
  empty: string;
}) {
  const t = useT();
  const groups = all.map((g) => ({ ...g, n: cast.filter((c) => c.group === g.id).length })).filter((g) => g.n > 0);
  // Open on the tab the character on screen is in, else the first with anyone in it.
  const [tab, setTab] = useState<string>(cast.find((c) => c.id === current)?.group ?? groups[0]?.id ?? "");
  const [q, setQ] = useState("");
  const query = fold(q.trim());
  // A search looks through everyone, whatever the tab; without one, the tab's faces.
  const found = useMemo(() => (query ? cast.filter((c) => fold(c.name).includes(query)) : cast.filter((c) => c.group === tab)), [cast, query, tab]);
  const shown = found.slice(0, SHOWN);
  if (!cast.length) return <p className="small muted">{empty}</p>;
  return (
    <>
      <input
        ref={searchRef}
        type="search"
        className={`${cls}-search`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        maxLength={64}
        placeholder={t("Search all {n} by name", { n: cast.length })}
        aria-label={t("Search the characters by name")}
      />
      {!query && groups.length > 1 && (
        <div className={`${tabsClass} ${cls}-tabs`.trim()} role="tablist" aria-label={t("Whose")}>
          {groups.map((g) => (
            <button key={g.id} type="button" role="tab" aria-selected={tab === g.id} className={tab === g.id ? "on" : undefined} onClick={() => setTab(g.id)} data-studio-group={g.id}>
              {g.label} <span className="ad-pp-count">{g.n}</span>
            </button>
          ))}
        </div>
      )}
      {shown.length ? (
        <ul className={`${cls}-grid`}>
          {shown.map((c) => (
            <li key={c.id}>
              <Link href={`${href}${encodeURIComponent(c.id)}`} className={`${cls}-tile`} aria-current={c.id === current ? "page" : undefined} data-studio-cast={c.id} title={c.name}>
                <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={72} decorative />
                <span className={`${cls}-name`}>{shortName(c.name)}</span>
                {query && <span className="small muted">{all.find((g) => g.id === c.group)?.label}</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted">{t("Nobody by that name.")}</p>
      )}
      {found.length > shown.length && <p className="small muted">{t("{n} more: search by name to find them.", { n: found.length - shown.length })}</p>}
    </>
  );
}
