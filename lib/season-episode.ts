/**
 * The week's episode (Dave, 2026-12-08: "Yes on show extras"): one lead season's week as one thing to press play on, at
 * /seasons/<slug>/week/<n>. Previously on, the lead's dates that week with their pictures and confessionals
 * (lib/date-film.ts), the cocktail party, the rose ceremony with its film (lib/ceremony-film.ts), and next week.
 *
 * Played in the browser from what's stored, so it costs nothing and is always as public as its parts: a date taken down
 * or someone gone private leaves the episode at once. The page says nothing of the result until play is pressed.
 */
import { ceremonyFilm } from "./ceremony-film-read";
import { revealSteps, type NightFace, type RevealStep } from "./ceremony-night";
import { dateFilm } from "./date-film-read";
import type { Db } from "./db";
import { STILL_PUBLIC } from "./home-clip";
import { houseScene } from "./house-scenes";
import { english, type T } from "./i18n/translate";
import { shortName } from "./names";
import { portraitPathSql } from "./portrait-sql";
import { REPORT_HIDE_THRESHOLD, type Ending } from "./rules";
import { seasonFormatNow } from "./season-format-store";
import { heldNights, type HeldNight } from "./season-nights";
import { ceremonyRecapLine } from "./season-story";

/**
 * One thing on screen: a picture or a clip (or the faces, over the place's photo when it has one), and the words.
 * A closed season's episode (lib/season-guide.ts) also asks the viewer to call a date's ending (`ask`, the date) on the
 * beat before the one that shows it (`reveal`).
 */
export type Beat = {
  kicker: string;
  lines: string[];
  image?: string | null;
  clip?: string | null;
  faces?: NightFace[];
  backdrop?: string | null;
  href?: string;
  ask?: string;
  reveal?: { id: string; ending: Ending };
};
export type SeasonEpisode = { show: string; week: number; finale: boolean; lead: NightFace; beats: Beat[]; weeks: number[] };

const DATES_MAX = 7;

/** The held weeks a season's episodes can be watched for, first week first. */
export async function episodeWeeks(db: Db, seasonId: string): Promise<{ week: number; finale: boolean }[]> {
  return (await db.query<{ week: number; finale: boolean }>(`select week, finale from ceremonies where season_id = $1 and held_at is not null and lines is not null order by held_on`, [seasonId])).rows;
}

function previously(n: HeldNight): string {
  const r = n.reveal;
  const faces = [r.voted_out, r.lead_out, r.final_rose].filter((f): f is NightFace => Boolean(f));
  return ceremonyRecapLine(
    { week: r.week, finale: r.finale, voted: r.voted_out?.id ?? null, lead: r.lead_out?.id ?? null, final_rose: r.final_rose?.id ?? null, remaining: r.kept.map((f) => f.id) },
    (id) => (id && shortName(faces.find((f) => f.id === id)?.name)) || "a suitor",
  );
}

/** SQL: one side of a date as a NightFace, for a query that joins its characters as `a` and `b`. */
export const faceSql = (x: "a" | "b") => `json_build_object('id', ${x}.id, 'name', ${x}.name, 'hue', ${x}.avatar_hue, 'portrait', ${portraitPathSql(x)}, 'house', ${x}.is_house)`;

/** The lead's public dates that aired between two ceremonies, in order, each opened by its pictures. */
async function dateBeats(db: Db, leadId: string, from: string, to: string, t: T): Promise<Beat[]> {
  const { rows } = await db.query<{ id: string; title: string | null; setting: string; a: string; b: string; faces: NightFace[] }>(
    `select e.id, e.title, e.setting, a.name as a, b.name as b,
            json_build_array(${faceSql("a")}, ${faceSql("b")}) as faces
       from episodes e join characters a on a.id = e.character_a join characters b on b.id = e.character_b
      where $2 in (e.character_a, e.character_b) and e.revealed_at > $3 and e.revealed_at <= $4
        and not coalesce((e.setup ->> 'after_dark')::boolean, false) and ${STILL_PUBLIC}
      order by e.revealed_at desc limit $5`,
    [REPORT_HIDE_THRESHOLD, leadId, from, to, DATES_MAX],
  );
  rows.reverse();
  const films = await Promise.all(rows.map((r) => dateFilm(db, r.id)));
  return rows.flatMap((r, i): Beat[] => {
    const kicker = t("The date: {a} and {b}", { a: shortName(r.a), b: shortName(r.b) });
    const href = `/episodes/${r.id}?play=1`;
    const [first, ...more] = films[i]?.scenes ?? [];
    return [
      { kicker, lines: [r.title?.trim() || r.setting], image: first?.src ?? null, faces: r.faces, href },
      ...more.slice(0, 1).map((s) => ({ kicker, lines: s.caption ? [s.caption] : [], image: s.src, href })),
      ...(films[i]?.confessionals ?? []).map((c) => ({ kicker: t("To camera"), lines: [`“${c.line}”`], image: c.poster, clip: c.src, href })),
    ];
  });
}

async function partyBeats(db: Db, heldOn: string, t: T): Promise<Beat[]> {
  const row = (await db.query<{ id: string }>(`select id from house_scenes where day = $1 and place = 'cocktail' limit 1`, [heldOn])).rows[0];
  const scene = row ? await houseScene(db, row.id) : null;
  return (scene?.lines ?? []).map((l) => ({ kicker: t("The cocktail party"), lines: [`“${l.text}”`], faces: [{ id: l.id, name: l.name, hue: l.hue, portrait: l.portrait, house: l.house }] }));
}

async function nightBeats(db: Db, n: HeldNight, t: T): Promise<Beat[]> {
  const film = await ceremonyFilm(db, n.held_on);
  const ceremony = n.finale ? t("The final rose") : t("The rose ceremony");
  return revealSteps(n.reveal).map((s: RevealStep): Beat => {
    switch (s.kind) {
      case "open":
        return { kicker: ceremony, lines: [s.line], image: film.open?.scene ?? n.rose, clip: film.open?.clip, faces: [n.lead] };
      case "safe":
        return { kicker: ceremony, lines: [s.line ?? t("{name} is safe tonight.", { name: s.face.name })], faces: [s.face] };
      case "rose":
        return { kicker: ceremony, lines: [t("{name} gets a rose.", { name: s.face.name })], faces: [s.face] };
      case "last_rose":
        return { kicker: ceremony, lines: [s.line], image: s.faces.length === 2 ? film.last_two?.scene : null, faces: s.faces };
      case "goes_to":
        return { kicker: ceremony, lines: [s.line ?? t("The last rose goes to {name}.", { name: s.face.name })], image: film.rose?.scene, clip: film.rose?.clip, faces: [s.face] };
      case "vote":
      case "home":
        return { kicker: ceremony, lines: [s.line ?? t("{name} goes home.", { name: s.face.name })], faces: [s.face] };
      case "limo": {
        const f = film[`limo:${s.face.id}`];
        return { kicker: t("In the limo: {name}", { name: s.face.name }), lines: s.lines.map((l) => `“${l}”`), image: f?.scene, clip: f?.clip, faces: [s.face] };
      }
      case "close":
        return { kicker: n.finale ? ceremony : t("Next week"), lines: [s.line] };
    }
  });
}

/** One held week as an episode; null when that week's ceremony hasn't been held, or its lead isn't public any more. */
export async function seasonEpisode(db: Db, seasonId: string, week: number, t: T = english): Promise<SeasonEpisode | null> {
  const nights = await heldNights(db, seasonId);
  const at = nights.findIndex((n) => n.week === week);
  const n = nights[at];
  if (!n || n.hidden.has(n.lead.id)) return null;
  const before = nights[at - 1] ?? null;
  const [def, dates, party, night] = await Promise.all([
    seasonFormatNow(db, new Date(n.held_at)),
    dateBeats(db, n.lead.id, before?.held_at ?? `${seasonId}T00:00:00Z`, n.held_at, t),
    partyBeats(db, n.held_on, t),
    nightBeats(db, n, t),
  ]);
  const opens: Beat[] = before ? [{ kicker: t("Previously on {show}", { show: def.title }), lines: [previously(before)], faces: [n.lead] }] : [];
  return { show: def.title, week, finale: n.finale, lead: n.lead, beats: [...opens, ...dates, ...party, ...night], weeks: nights.map((x) => x.week) };
}
