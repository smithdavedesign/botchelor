import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { lockedDoors } from "@/lib/adult/locked-picture";
import { ADULT_COOKIE } from "@/lib/age";
import { getDb } from "@/lib/db";
import { authFromCookieStore, endedVisitorFromCookieStore } from "@/lib/http";
import { getThread } from "@/lib/companion";
import { companionAccessFromCookies } from "@/lib/companion-access";
import { companionAllowance } from "@/lib/companion-plan";
import { companionIdeasOn } from "@/lib/companion-ideas";
import { companionMessageDelete, companionThreadHref, OPENED_ELSEWHERE_MESSAGE } from "@/lib/companion-shared";
import { markCharacterTextsRead } from "@/lib/notifications";
import { extrasState } from "@/lib/companion-extras";
import { followUpTextsOn } from "@/lib/follow-up-texts";
import { pushKeys } from "@/lib/push";
import { liveCallsOn } from "@/lib/companion-live";
import { liveFaceOffer } from "@/lib/live-face";
import { callVoiceOn } from "@/lib/companion-call-voice";
import { faceKitOf } from "@/lib/face-kit";
import { leadAndSuitors } from "@/lib/season-cast";
import { isAdmin } from "@/lib/admins";
import { pausedHelp } from "@/lib/crisis";
import { discordAppOn, discordLinkEnd } from "@/lib/discord-app";
import { telegramOn } from "@/lib/telegram";
import { getLocale, getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { googleConfigured } from "@/lib/auth";
import { signInHref } from "@/lib/sign-in-href";
import { openedElsewhere } from "@/lib/way-back";
import type { CharacterExtras } from "@/lib/extras";
import { castIn } from "@/lib/cast-words";
import { thisWeek, type StoredThisWeek } from "@/lib/life";
import CompanionChat, { type CompanionAbout } from "./CompanionChat";
import { getMetaT } from "@/lib/i18n/server";
import { noThread } from "./noThread";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("Companion · Botchelor"), robots: { index: false, follow: false } };
}

/** Who they are, beside the thread (2026-11-13 design lift): their job, the first line of their bio, and their week on the show. */
async function aboutCharacter(db: Awaited<ReturnType<typeof getDb>>, characterId: string, t: T): Promise<CompanionAbout> {
  const { rows } = await db.query<{ bio: string | null; extras: CharacterExtras | null; this_week: StoredThisWeek | null; brought_at: string | null }>(
    "select bio, extras, this_week, brought_at from characters where id = $1",
    [characterId],
  );
  const r = rows[0];
  const said = castIn(t, { id: characterId, bio: r?.bio, extras: r?.extras });
  // A sentence ends at its stop and the space after it, or at Japanese's own, which has none.
  const first = (said.bio ?? "").trim().split(/(?<=[.!?])\s+|(?<=[。！？])/)[0] ?? "";
  const week = r ? thisWeek(characterId, r.this_week, new Date(), r.brought_at) : null;

  return {
    job: said.extras?.occupation?.trim() || null,
    hook: first ? (first.length > 160 ? `${first.slice(0, 157).trimEnd()}…` : first) : null,
    week: week && t(week),
  };
}

/** Your thread with a companion (lib/companion.ts), live. */
export default async function CompanionThreadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const store = await cookies();
  const db = await getDb();
  // Signed in, or a guest trying a companion before making an account (lib/companion-access.ts).
  const signedIn = authFromCookieStore(store);
  const access = await companionAccessFromCookies(db, signedIn, store);
  const r = access && (await getThread(db, access.userId, id));

  if (!access || !r?.ok) {
    // The browser this chat began in, once its email's button was pressed in another (lib/way-back.ts): it's told where
    // the chat went and how to carry on here, in place of the sign-in page or "not found". No notification toggle on this
    // page: asking for one would give the browser a new identity, and the ended one is what says the chat was theirs.
    // The session that ended, or one this app hasn't heard has ended (its id has an account now: lib/companion-access.ts).
    const visitor = endedVisitorFromCookieStore(store) ?? (signedIn && !signedIn.authenticated ? signedIn.userId : null);

    if (await openedElsewhere(db, visitor, id)) {
      const t = await getT();

      return (
        <article className="legal-page" data-opened-elsewhere>
          <h1>{t("This chat moved")}</h1>
          <p className="notice" role="status">
            {t(OPENED_ELSEWHERE_MESSAGE)}
          </p>
          <p className="cta-row">
            {/* A full load, so the nav is drawn for whoever signs in. */}
            <a className="button" href={signInHref(companionThreadHref(id))}>
              {t("Get a link")}
            </a>
          </p>
        </article>
      );
    }

    return noThread(db, signedIn, store, companionThreadHref(id), await searchParams);
  }
  // The locked pictures in this thread (lib/locked-picture.ts), by the date each is about.
  const lockedDates = r.view.messages.flatMap((m) => (m.locked ? [{ episodeId: m.locked.episode }] : []));
  const [allowance, extras, admin, faceKit, doors] = await Promise.all([
    companionAllowance(db, access.userId, new Date(), process.env, { guest: access.guest }),
    // What voice notes cost this person (lib/companion-extras.ts); a guest gets none and is asked to sign in.
    access.guest ? null : extrasState(db, access.userId),
    access.guest ? false : isAdmin(db, access.userId),
    // Their face for a call (lib/face-kit.ts), when they have one.
    faceKitOf(db, r.view.character.id),
    // What each locked tile is for this viewer, here, now (lib/adult/locked-picture.ts: After Dark's own rules; nothing
    // for a guest, without the 18+ answer, or where its pictures aren't allowed), and the note the texts' job reads.
    // ?preview=visitor: an admin sees the tile as someone After Dark isn't open to.
    access.guest
      ? {}
      : Promise.all([headers(), searchParams]).then(([h, q]) =>
          lockedDoors(db, signedIn, new Headers(h), store, store.get(ADULT_COOKIE)?.value === "1", lockedDates, { remember: true, asVisitor: q.preview === "visitor" }),
        ),
    // What the character texted them first is read once the thread is open (Chat's unread count and the home phone's
    // "New text" dot go by this): anyone's, since a cast member texts too.
    markCharacterTextsRead(db, access.userId, companionThreadHref(id)),
  ]);
  // Live calls (P6, lib/companion-live.ts): on with a Deepgram key, for accounts; otherwise a call takes turns (v1).
  const live = liveCallsOn(process.env, { admin, guest: access.guest });
  // Their moving face on a live call (lib/live-face): theirs (admins; with `:plan`, Companion Plan members too), or the
  // plan's to offer; only for a character whose face kit has its portrait. Theirs: the worker starts booting when the
  // call sheet opens (the live route's "warm"), never for a look at the thread (it rents a GPU).
  const faceWho = { admin, plan: allowance.unlimited && !access.guest };
  const liveFace = live && faceKit?.stills.portrait ? liveFaceOffer(process.env, faceWho) : null;
  return (
    <CompanionChat
      initial={r.view}
      about={await aboutCharacter(db, r.view.character.id, await getT())}
      initialCrisis={r.view.paused && !r.view.adults_only ? pausedHelp(r.view.paused_again) : null}
      initialAllowance={allowance}
      initialExtras={extras}
      signedIn={!access.guest}
      liveCalls={live}
      liveFace={liveFace}
      callVoice={callVoiceOn(process.env)}
      faceKit={faceKit}
      messageDelete={companionMessageDelete()}
      lockedDoors={doors}
      ideas={companionIdeasOn()}
      // A plan member texting the season's lead may let the lead quote them on the show, unsigned (lib/viewer-quotes.ts).
      quoteOffer={!access.guest && allowance.unlimited && leadAndSuitors()?.lead === r.view.character.id}
      telegram={!access.guest && telegramOn()}
      followUps={!access.guest && followUpTextsOn()}
      // A guest's too: the line under a chat offers this device's notifications as a place for the text they asked for.
      pushKey={pushKeys()?.publicKey ?? null}
      visitor={access.guest}
      google={access.guest && googleConfigured() ? `/api/auth/google/start?next=${encodeURIComponent(companionThreadHref(id))}` : null}
      discord={!access.guest && discordAppOn() ? { back: discordLinkEnd((await searchParams).discord) } : null}
      locale={await getLocale()}
    />
  );
}
