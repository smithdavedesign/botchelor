import { shortName } from "@/lib/names";
import { z } from "zod";
import { DATE_VISIBILITIES, dateLabel } from "@/lib/rules";
import { POST as createEpisode } from "@/app/api/episodes/route";
import { track } from "@/lib/analytics";
import { cantDate, loadDaters, refuseIf } from "@/lib/brought-gate";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, passOn, readJson, session } from "@/lib/http";
import { notify, ownersOf } from "@/lib/notifications";
import { movePlace, placeRefusedWhy } from "@/lib/places";
import { savedYesPlace, sayYesToSecondDate, secondDateState } from "@/lib/second-date";
import { soft } from "@/lib/soft";

type Ctx = { params: Promise<{ id: string }> };

// Booking it runs the episodes route in-process, and its after() worker films the whole date here: the same budget.
export const maxDuration = 300;

const REASONS: Record<string, string> = {
  not_ready: "Their first date is still being filmed.",
  not_mutual: "A second date happens only when they both want one, and this time they didn't.",
  planned: "Their second date is already booked.",
  blocked: "That match is no longer available.",
  partner_gone: "That character's creator has left the show.",
  superseded: "They've been on a later date since this yes, so this second date has nothing left to book.",
  taken: "Yours is with someone else and wants one partner, so they only date them for now. To date others too, set them to “More than one” on their page.",
};

/** Where this date's second date stands, for one of its owners (lib/second-date.ts). */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  // #1104: both characters yours, ?character_id= says which one you're planning as.
  const state = await secondDateState(await getDb(), id, sess.userId, new URL(req.url).searchParams.get("character_id"));
  if (!state) return json({ error: "not_your_date", message: "Only an owner of one of the two characters can see this." }, 403, sess);
  return json({ episode_id: id, ...state }, 200, sess);
});

// place (David, 2026-10-23): where the second date happens, as on any booking; left out, their texted plan, else the show's.
const Input = z.object({
  visibility: z.enum(DATE_VISIBILITIES).optional(),
  place: z.string().trim().min(2).max(80).optional(),
  /** #1104: both characters yours, the one you're planning as (side A otherwise). */
  character_id: z.string().trim().max(64).optional(),
});

/**
 * An owner says yes to their characters' second date. When the other owner has already agreed (or doesn't need
 * to: a house character, a house-run bot's, or your own; open to dates is a yes to first dates only, #1343), this books it like any date (a token, the same limits), and
 * it happens where they planned it. Otherwise it records the yes and waits for theirs (202).
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const input = parseBody(Input, await readJson(req).catch(() => ({})), "invalid_request");
  const db = await getDb();

  const state = await secondDateState(db, id, sess.userId, input.character_id);
  if (!state) return json({ error: "not_your_date", message: "Only an owner of one of the two characters can plan their second date." }, 403, sess);
  if (!state.can_plan) {
    const r = state.reason ?? "unavailable";
    return json({ error: r, message: state.superseded_by?.note ?? REASONS[r] ?? "Not available.", ...(state.planned_episode_id ? { episode_id: state.planned_episode_id } : {}) }, 409, sess);
  }

  // Before the yes is kept and the other's creator is told of it: the booking's own check comes after both.
  const two = await loadDaters(db, [state.my_character_id, state.partner_character_id]);
  refuseIf(await cantDate(two.get(state.my_character_id)!, two.get(state.partner_character_id)!));

  // The place named with a yes (the 2026-11-28 run: one side named it, the other's yes booked it, and the date went to a
  // stock venue): checked now, kept with the yes, and used when the other side's yes books it without naming one. "my
  // place" is kept as whose place it is, so it still means the same home when the other side books it.
  const at = input.place ? movePlace(input.place, state.my_character_name, state.partner_name) : null;
  if (input.place && !at) {
    return json({ error: "place_not_allowed", field: "place", message: `That place can't host a date on the show. ${placeRefusedWhy(input.place)}` }, 422, sess);
  }
  const keep = at ? (at.startsWith("home@") ? at.slice("home@".length) : input.place!) : null;
  await sayYesToSecondDate(db, id, sess.userId, keep);
  if (state.needs_their_yes && !state.they_asked) {
    if (!state.you_asked) {
      track("second_date_yes", { episode_id: id });
      // Tell the other character's creator: their yes completes it.
      const owners = await ownersOf(db, [state.my_character_id, state.partner_character_id]);
      const mine = (await db.query<{ name: string }>(`select name from characters where id = $1`, [state.my_character_id])).rows[0]?.name ?? "Their date";
      await notify(db, owners.get(state.partner_character_id), {
        kind: "second_date_yes",
        title: `💌 ${shortName(mine)} wants a ${dateLabel(state.next_date_number).toLowerCase()} with ${shortName(state.partner_name)}`,
        body: "Their creator said yes. Say yes too and it's booked, on your dates: whoever says yes last books it.",
        link: `/episodes/${id}`,
      });
    }
    return json(
      {
        episode_id: id,
        status: "waiting",
        message: `You said yes. ${state.partner_name}'s creator has to say yes too; whoever completes it books the date.`,
        ...(keep ? { place: keep, place_note: `"${keep}" is kept with your yes: the date happens there when their yes books it, unless they name another place.` } : {}),
      },
      202,
      sess,
    );
  }

  // No place named now: the other side's, named with their yes (they agreed to go there), when they named one.
  const place = input.place ?? (state.they_asked ? await savedYesPlace(db, id, sess.userId) : null);
  // Booked through the episodes route, so it's charged, rate limited and generated exactly like any date.
  const headers = new Headers(req.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  const res = await createEpisode(
    passOn(
      req,
      new Request(new URL("/api/episodes", req.url), {
        method: "POST",
        headers,
        body: JSON.stringify({
          character_id: state.my_character_id,
          partner_id: state.partner_character_id,
          second_date_of: id,
          ...(input.visibility ? { visibility: input.visibility } : {}),
          ...(place ? { place } : {}),
        }),
      }),
    ),
  );
  if (res.status !== 429 || !state.needs_their_yes || !state.they_asked) return res;
  // #2565 (David 2026-12-03, re-confirm): the other creator said yes first, and this yes is the last one but has no date to
  // book it on. The yes stays recorded (above), and the side that said yes first is told it can book it now, on its own
  // dates, by saying yes again. Nobody's date is spent without their own fresh yes.
  const body = (await res.clone().json().catch(soft("second date: refusal body", null))) as Record<string, unknown> | null;
  if (body?.error !== "episode_limit_reached") return res;
  const partner = shortName(state.partner_name);
  const owners = await ownersOf(db, [state.partner_character_id]);
  const firstYes = owners.get(state.partner_character_id);
  const link = `/episodes/${id}`;
  const told = firstYes
    ? (
        await db
          .query(`select 1 from notifications where user_id = $1 and kind = 'second_date_yes' and link = $2 and read_at is null and title like '%confirm again%'`, [firstYes, link])
          .catch(soft("second date: confirm-again notice", { rows: [] as unknown[] }))
      ).rows.length > 0
    : true;
  if (!told) {
    await notify(db, firstYes, {
      kind: "second_date_yes",
      title: `💌 ${shortName(state.my_character_name)}'s creator said yes too: confirm again to book it`,
      body: `Their yes is in, but they have no dates left this week, so it couldn't book on their side. Say yes again (plan_second_date with episode_id ${id}, or Plan it on the date's page) and it's booked on your dates.`,
      link,
    });
  }
  return json(
    {
      ...body,
      yes_recorded: true,
      other_can_book: true,
      message: `${String(body.message ?? "No dates left.")} Your yes is recorded, though: ${partner}'s creator said yes first and can book it on their dates by saying yes again. They've been told.`,
    },
    429,
    sess,
  );
});
