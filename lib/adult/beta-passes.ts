/**
 * Admin: did the people given an After Dark beta pass use it? (David, 2026-12-08: "I approved someone to after dark
 * trial. Can I tell if they used it at all?") Each approved invite (lib/adult/invites.ts) with its pass dates and what it
 * was used for: nights and Step in conversations started and the last of each, and the monthly counts all time
 * (adult_usage). Plus who's still waiting for a decision. Counts and dates only, never anything anyone wrote.
 */
import type { Db } from "../db";

export type BetaPass = {
  user_id: string;
  email: string;
  approved: string | null;
  pass_ends: string | null;
  /** Whether the pass is open right now (active and before its end). */
  open: boolean;
  nights: number;
  last_night: string | null;
  step_ins: number;
  last_step_in: string | null;
  scene_steps: number;
  step_in_replies: number;
  pictures: number;
  clips: number;
  studio: number;
};

export type PendingInvite = { email: string; requested_at: string; source: string | null };

const num = (v: unknown) => Number(v ?? 0);

export async function betaPasses(db: Db, now: Date = new Date()): Promise<{ passes: BetaPass[]; pending: PendingInvite[] }> {
  const { rows } = await db.query<Record<string, unknown>>(
    `select i.user_id, i.email, i.decided_at as approved, e.period_end as pass_ends,
            (e.subscription_status = 'active' and e.provider = 'beta' and (e.period_end is null or e.period_end > $1)) as open,
            coalesce(s.n, 0) as nights, s.last as last_night,
            coalesce(t.n, 0) as step_ins, t.last as last_step_in,
            coalesce(u.writes, 0) as scene_steps, coalesce(u.step_in, 0) as step_in_replies,
            coalesce(u.pictures, 0) as pictures, coalesce(u.clips, 0) as clips, coalesce(u.studio, 0) as studio
       from adult_invites i
       left join adult_entitlements e on e.user_id = i.user_id
       left join (select owner_id, count(*) as n, max(updated_at) as last from adult_scenes group by owner_id) s on s.owner_id = i.user_id
       left join (select owner_id, count(*) as n, max(last_at) as last from adult_step_in_scenes group by owner_id) t on t.owner_id = i.user_id
       left join (select owner_id, sum(writes) as writes, sum(step_in) as step_in, sum(pictures) as pictures, sum(clips) as clips, sum(studio) as studio
                    from adult_usage group by owner_id) u on u.owner_id = i.user_id
      where i.status = 'approved'
      order by i.decided_at desc nulls last`,
    [now.toISOString()],
  );
  const iso = (v: unknown) => (v == null ? null : new Date(v as string | Date).toISOString());
  const passes = rows.map((r) => ({
    user_id: String(r.user_id),
    email: String(r.email),
    approved: iso(r.approved),
    pass_ends: iso(r.pass_ends),
    open: r.open === true,
    nights: num(r.nights),
    last_night: iso(r.last_night),
    step_ins: num(r.step_ins),
    last_step_in: iso(r.last_step_in),
    scene_steps: num(r.scene_steps),
    step_in_replies: num(r.step_in_replies),
    pictures: num(r.pictures),
    clips: num(r.clips),
    studio: num(r.studio),
  }));
  const pending = (
    await db.query<{ email: string; requested_at: string | Date; source: string | null }>(
      `select email, requested_at, source from adult_invites where status = 'pending' order by requested_at`,
    )
  ).rows.map((r) => ({ email: r.email, requested_at: new Date(r.requested_at).toISOString(), source: r.source }));
  return { passes, pending };
}

/** Whether a pass was used at all: any night or Step in started, or anything counted. */
export const usedAtAll = (p: BetaPass): boolean => p.nights + p.step_ins + p.scene_steps + p.step_in_replies + p.pictures + p.clips + p.studio > 0;
