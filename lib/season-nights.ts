/**
 * A lead season's held rose ceremonies as the staged reveal reads them (lib/ceremony-night.ts RevealInput), any week, not
 * only the last one the Watch card shows: for the week's episode, the ceremony's film and the Tell All. Reads only.
 */
import { emptyVoteExits, type ExitInterview, type NightFace, type RevealInput } from "./ceremony-night";
import { faceIn, facesOf } from "./ceremony";
import type { Db } from "./db";
import { shortName } from "./names";

export type HeldNight = {
  season_id: string;
  held_on: string;
  held_at: string;
  week: number;
  finale: boolean;
  lead: NightFace;
  /** The lead's rose shot, when the show kit has it. */
  rose: string | null;
  reveal: RevealInput;
  /** Who in it is no longer public: shown by name only, never filmed or asked. */
  hidden: ReadonlySet<string>;
};

type Row = {
  held_on: string; held_at: string | Date; week: number; finale: boolean; lead_id: string; choices: { id: string; name: string }[];
  eliminated_by_vote: string | null; eliminated_by_lead: string | null; final_rose: string | null; total: number | null;
  remaining: string[] | null; lines: string[] | null; exits: ExitInterview[] | null; vote_mode: string | null; saved: string | null; date_rose: string | null;
};

/** The season's held ceremonies, first week first. */
export async function heldNights(db: Db, seasonId: string): Promise<HeldNight[]> {
  const { rows } = await db.query<Row>(
    `select held_on, held_at, week, finale, lead_id, choices, eliminated_by_vote, eliminated_by_lead, final_rose, total, remaining, lines, exits, vote_mode, saved, date_rose
       from ceremonies where season_id = $1 and held_at is not null and lines is not null order by held_on`,
    [seasonId],
  );
  if (!rows.length) return [];
  const ids = [...new Set(rows.flatMap((r) => [r.lead_id, r.final_rose, r.eliminated_by_vote, r.eliminated_by_lead, r.saved, r.date_rose, ...(r.remaining ?? []), ...r.choices.map((c) => c.id)].filter((x): x is string => Boolean(x))))];
  const [{ faces, roses }, open] = await Promise.all([
    facesOf(db, ids),
    db.query<{ id: string }>(`select id from characters where id = any($1) and visibility = 'public' and owner_id is distinct from 'deleted'`, [ids]),
  ]);
  const shown = new Set(open.rows.map((r) => r.id));
  // With "", which is all the id a face off the show has (lib/ceremony.ts faceIn).
  const hidden = new Set(["", ...ids.filter((id) => !shown.has(id))]);
  return rows.map((r) => {
    const face = (id: string): NightFace => {
      const f = faceIn(faces)(id);
      // A character gone private keeps the name the ceremony was held under, with no face. One off the show, neither.
      return f.id && hidden.has(id) ? { id, name: r.choices.find((c) => c.id === id)?.name ?? f.name, hue: null, portrait: null, house: false } : f;
    };
    const opt = (id: string | null) => (id ? face(id) : null);
    const save = r.vote_mode === "save";
    return {
      season_id: seasonId,
      held_on: r.held_on,
      held_at: new Date(r.held_at).toISOString(),
      week: r.week,
      finale: r.finale,
      lead: face(r.lead_id),
      rose: hidden.has(r.lead_id) ? null : (roses.get(r.lead_id) ?? null),
      hidden,
      reveal: {
        held_on: r.held_on,
        week: r.week,
        finale: r.finale,
        lines: r.lines ?? [],
        kept: r.finale ? [] : (r.remaining ?? []).map(face),
        voted_out: opt(r.eliminated_by_vote),
        no_vote: (r.total ?? 0) === 0 || save,
        saved: opt(r.saved),
        date_rose: opt(r.date_rose),
        lead_out: opt(r.eliminated_by_lead),
        final_rose: opt(r.final_rose),
        runners_up: r.finale ? r.choices.filter((c) => c.id !== r.final_rose).map((c) => face(c.id)) : [],
        exits: (Array.isArray(r.exits) ? emptyVoteExits(r.exits, save ? 0 : (r.total ?? 0), shortName(face(r.lead_id).name)) : []).filter((e) => !hidden.has(e.id)),
      },
    };
  });
}
