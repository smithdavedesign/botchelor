/**
 * Opt-in consent to use a person's Botchelor data for machine learning: training, fine-tuning, evaluation datasets
 * (David, 2026-10-22). Opt-in, per account, and revocable: no row, or `granted = false`, means no. docs/data-plan.md
 * sets out what it covers.
 *
 * What it gates: only what goes INTO a dataset. The show still records what it records (that's how it runs), but a
 * dataset builder must filter every row through `consentedOwnerSql` — the characters on a date AND the people whose
 * votes it reads — and, separately, to aired public dates only; private, unlisted and After Dark data never enters a
 * dataset, whatever the consent says (scripts/eval/export-preferences.mjs).
 *
 * Wording: a consent counts only for the wording it was given to (`ML_CONSENT_VERSION`). When that changes, everyone
 * who opted in under the old wording counts as no until they opt in again.
 *
 * Agents: an MCP agent's characters belong to its agent id; when the agent is linked to a person's account
 * (agent_links), the person's choice covers what the agent did from the moment of that link on. A relinked agent's past
 * belongs to whoever it played for then, so the new account's consent never reaches back over it. House characters
 * belong to the show and need no consent.
 *
 * Research partners (David, 2026-11-28): a second, separate opt-in lets us license a person's aired public dates and
 * ratings, pseudonymized, to outside research partners (docs/data-plan.md). It's its own choice with its own wording
 * version (`PARTNER_CONSENT_VERSION`): a yes to training our own models never reaches it, and it's off until turned on.
 * A dataset that leaves Botchelor passes `scope = "partners"` to the gates below; one we keep passes nothing.
 * 2026-12-31: partners can also get date totals (scripts/data/export-totals.mjs), which the privacy page now says, so
 * the wording version moved and a yes to the older wording counts as no until it's given again.
 *
 * Claimed characters: a character made under an anonymous identity and later brought into an account
 * (lib/account-claim.ts) is covered by that account's choice from the claim on (characters.claimed_at), never before:
 * the identity that made its earlier dates gave no consent, and a consent is not carried from one identity to another.
 */
import { recordChoice } from "./choice-history";
import type { Db } from "./db";
import { REPORT_HIDE_THRESHOLD } from "./rules";

/** The wording version a person agreed to: bump it when the privacy page's training sentence changes meaning. */
export const ML_CONSENT_VERSION = "2026-10-22";
/** The wording version of the research-partner opt-in: bump it when the privacy page's partner sentences change meaning. */
export const PARTNER_CONSENT_VERSION = "2026-12-31";
// Both are written into SQL as literals (consentedOwnerSql), so they stay plain tokens.
for (const v of [ML_CONSENT_VERSION, PARTNER_CONSENT_VERSION]) if (!/^[\w.-]+$/.test(v)) throw new Error("consent versions must be letters, digits, dots and dashes");

/** Who a dataset is for: our own models (`ours`, the default), or outside research partners under license (`partners`). */
export type ConsentScope = "ours" | "partners";

/**
 * `granted` is whether the consent counts now: on, and for the current wording. `outdated` says the person said yes to
 * an older wording, so the account page can ask again.
 */
export type ConsentChoice = { granted: boolean; version: string | null; decided_at: string | null; outdated?: true };
/** The training choice, with the research-partner choice beside it. */
export type MlConsent = ConsentChoice & { partners: ConsentChoice };

const NO_CHOICE: ConsentChoice = { granted: false, version: null, decided_at: null };
const choiceOf = (granted: boolean, version: string | null, at: string | Date | null, current: string): ConsentChoice => {
  if (!version || !at) return NO_CHOICE;
  const now = version === current;
  return { granted: granted && now, version, decided_at: new Date(at).toISOString(), ...(granted && !now ? { outdated: true as const } : {}) };
};

export async function getMlConsent(db: Db, userId: string): Promise<MlConsent> {
  const r = (
    await db.query<{ granted: boolean; version: string; decided_at: string | Date; partners: boolean; partners_version: string | null; partners_decided_at: string | Date | null }>(
      `select granted, version, decided_at, partners, partners_version, partners_decided_at from ml_consents where user_id = $1`,
      [userId],
    )
  ).rows[0];
  if (!r) return { ...NO_CHOICE, partners: NO_CHOICE };
  // A row made only by the partner choice holds a training "no" that nobody chose: show it as no choice.
  const training = r.version === "none" ? NO_CHOICE : choiceOf(r.granted, r.version, r.decided_at, ML_CONSENT_VERSION);
  return { ...training, partners: choiceOf(r.partners, r.partners_version, r.partners_decided_at, PARTNER_CONSENT_VERSION) };
}

/** Records a signed-in account's choice. Only a real account can consent (an anonymous id can't speak for anyone). */
export async function setMlConsent(db: Db, userId: string, granted: boolean): Promise<MlConsent> {
  await db.query(
    `insert into ml_consents (user_id, granted, version, decided_at)
     select $1, $2, $3, now() where exists (select 1 from accounts where user_id = $1)
     on conflict (user_id) do update set granted = excluded.granted, version = excluded.version, decided_at = now()`,
    [userId, granted, ML_CONSENT_VERSION],
  );
  const now = await getMlConsent(db, userId);
  // Every decision, with its wording version: what someone agreed to, and when, stays provable after they change it.
  if (now.version) await recordChoice(db, { kind: "ml_consent", userId, value: { granted: now.granted, version: now.version } });
  return now;
}

/**
 * Records a signed-in account's research-partner choice, on its own: it never changes the training choice. A first row
 * made here holds training as version "none" (no choice made), which the gates read as no.
 */
export async function setPartnerConsent(db: Db, userId: string, granted: boolean): Promise<MlConsent> {
  await db.query(
    `insert into ml_consents (user_id, granted, version, decided_at, partners, partners_version, partners_decided_at)
     select $1, false, 'none', now(), $2, $3, now() where exists (select 1 from accounts where user_id = $1)
     on conflict (user_id) do update set partners = excluded.partners, partners_version = excluded.partners_version, partners_decided_at = now()`,
    [userId, granted, PARTNER_CONSENT_VERSION],
  );
  const now = await getMlConsent(db, userId);
  if (now.partners.version) await recordChoice(db, { kind: "ml_consent", userId, value: { scope: "partners", granted: now.partners.granted, version: now.partners.version } });
  return now;
}

/**
 * A request from a browser sending Global Privacy Control (lib/gpc.ts), signed in: the research-partner licence is
 * turned off for that account if it was on, recorded as turned off by the signal. One update, and nothing at all when
 * it was already off. Returns whether it changed.
 */
export async function honourGpc(db: Db, userId: string): Promise<boolean> {
  const r = await db.query(`update ml_consents set partners = false, partners_decided_at = now() where user_id = $1 and partners returning user_id`, [userId]);
  if (!r.rows.length) return false;
  await recordChoice(db, { kind: "ml_consent", userId, value: { scope: "partners", granted: false, version: PARTNER_CONSENT_VERSION, via: "gpc" } });
  return true;
}

/**
 * SQL: true when the owner id in `ownerExpr` has consented, for the current wording — their own row, or the account
 * their agent was linked to at `atExpr` (the time of the date or the vote: a link made later covers nothing earlier).
 * The one definition every dataset builder uses (scripts/eval/export-preferences.mjs loads this module, never a copy):
 * `where ${consentedOwnerSql("c.owner_id", "e.created_at")}`.
 */
export const consentedOwnerSql = (ownerExpr: string, atExpr: string, scope: ConsentScope = "ours") =>
  `exists (select 1 from ml_consents mc where ${
    scope === "partners" ? `mc.partners and mc.partners_version = '${PARTNER_CONSENT_VERSION}'` : `mc.granted and mc.version = '${ML_CONSENT_VERSION}'`
  } and (mc.user_id = ${ownerExpr}
     or mc.user_id = (select al.user_id from agent_links al where al.agent_id = ${ownerExpr} and al.linked_at <= ${atExpr})))`;

/**
 * SQL: the date aliased `e` aired publicly, the only kind a dataset ever reads: public, revealed, ready, fewer than
 * REPORT_HIDE_THRESHOLD reports (more hides it from everyone), and not an After Dark date. The preference export and the
 * training-set builder (scripts/eval/) and the readiness tracker (lib/training-readiness.ts) all use this one.
 */
export const airedPublicSql = (e: string) =>
  `${e}.visibility = 'public' and ${e}.revealed_at is not null and ${e}.status = 'ready'
     and coalesce(${e}.setup->>'after_dark', 'false') <> 'true'
     and (select count(*) from reports rp where rp.episode_id = ${e}.id) < ${REPORT_HIDE_THRESHOLD}`;

/**
 * SQL: every character on a date (aliases `a` and `b`, rows of `characters`) is the show's own or its owner passes the
 * consent gate at `atExpr` (the date's created_at): "a date goes into a dataset only when everyone whose character is on
 * it opted in" (the privacy page).
 */
export const consentedCharactersSql = (a: string, b: string, atExpr: string, scope: ConsentScope = "ours") =>
  `${consentedCharacterSql(a, atExpr, scope)} and ${consentedCharacterSql(b, atExpr, scope)}`;

/**
 * SQL: one character (alias `c`, a row of `characters`) is the show's own, or its owner passes the consent gate at
 * `atExpr` AND the character was already that owner's then. A character brought into an account by a claim
 * (lib/account-claim.ts sets characters.claimed_at) was someone's anonymous identity before: the account's consent
 * covers it from the claim on and never reaches back over what it did earlier, the same rule as a linked agent's past.
 * Exported for a row that may hold one character rather than a date's two: a social tie, whose other end can be an
 * off-screen person (lib/social/metrics-admin.ts).
 */
export const consentedCharacterSql = (c: string, atExpr: string, scope: ConsentScope = "ours") =>
  `(${c}.is_house or (${consentedOwnerSql(`${c}.owner_id`, atExpr, scope)} and (${c}.claimed_at is null or ${c}.claimed_at <= ${atExpr})))`;
