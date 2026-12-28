import type { Metadata } from "next";
import { adultNarratedOpen } from "@/lib/adult/narrate-scene";
import Icon from "@/app/Icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { writerOptions } from "@/lib/adult/writer";
import { isAdmin } from "@/lib/admins";
import { listMedia } from "@/lib/adult/media";
import { facesFor, steerSummary } from "@/lib/adult/steering";
import { listReels } from "@/lib/adult/reels";
import { hiveNotice } from "@/lib/adult/hive-limit";
import { listNights, openScene } from "@/lib/adult/scenes";
import { readerMedia } from "@/lib/adult/reader-media";
import { mediaAllowedFor } from "@/lib/adult/place";
import { pairReadiness } from "@/lib/adult/readiness";
import { includedPrice } from "@/lib/adult/pricing";
import { getAdultSettings } from "@/lib/adult/settings";
import { rolloutOn } from "@/lib/adult/rollout";
import { hasJobKey } from "@/lib/connections";
import { mineScenes, sceneCatalog } from "@/lib/adult/scene-catalog";
import { asRoleplay, getLibrary } from "@/lib/studio/library";
import { studioAccess, withSetupOffers } from "@/lib/adult/studio";
import { getDb } from "@/lib/db";
import { getPublicCharacter, type CharacterRef, type PublicCharacter } from "@/lib/game";
import Reader from "./Reader";
import SceneWriter from "./SceneWriter";
import ShortsPanel from "./ShortsPanel";
import TwoSidesPanel from "./TwoSidesPanel";
import ReportLink from "../../ReportLink";
import { housePair } from "@/lib/adult/shorts";
import { keptPairs, pairAbsence } from "@/lib/adult/characters";
import { seasonMonth } from "@/lib/season-cast";
import { shortName } from "@/lib/names";
import { pairKey } from "@/lib/relationships";
import CharacterName from "@/app/CharacterName";
import { currentHere, currentViewer } from "../../view";
import { SET_SCENE_TOKEN_COST } from "@/lib/allowance";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "After dark · Botchelor", robots: { index: false, follow: false } };

// `?play=1` links still work: the page opens on the theater either way. `?view=reader&chapter=<id|now>` is the chapter
// reader (Reader.tsx), where it's on for the viewer (lib/adult/rollout.ts reader); anywhere else it's the theater.
type Props = { params: Promise<{ a: string; b: string }>; searchParams?: Promise<{ play?: string; view?: string; chapter?: string }> };

const refOf = (id: string, name: string, c: PublicCharacter | null): CharacterRef => ({
  id,
  name,
  house: c?.house ?? false,
  hue: c?.hue ?? null,
  portrait: c?.portrait_asset_id ? `/api/assets/${c.portrait_asset_id}` : null,
});

/**
 * Two of After Dark's cast, or a pair kept from an earlier one (#1132). Not found for anyone After Dark isn't
 * open to; a pair they can't have says why (pairAbsence) when it's theirs to know.
 */
export default async function AfterDarkScenePage({ params, searchParams }: Props) {
  const { a, b } = await params;
  const sp = (await searchParams) ?? {};
  const db = await getDb();
  const admin = await currentViewer();
  if (!admin) notFound();
  const here = await currentHere();
  // Where only the scenes are allowed (lib/jurisdiction.ts) there are no pictures to set them up for.
  const textOnlyHere = here.mode === "text_only";
  const scene = await openScene(db, admin, a, b);
  if (!scene) {
    // #1132 (David, 2026-11-01: "keep them playable … no bare 404"): a pair kept from an earlier cast opens as usual
    // (lib/adult/characters.ts keptPairs). One they can't have, with a house character who has left the cast or one of
    // their own switched out, says so instead of a bare 404. Anything else (another person's character) stays not found.
    const absent = await pairAbsence(db, admin, a, b);
    if (!absent) notFound();
    const out = [...absent.left, ...absent.off];
    return (
      <div className="after-dark-mode">
        <article className="after-dark" data-pair-absent="true">
          <p className="kicker">
            <Link href="/after-dark">
            ← <Icon name="moon" /> After Dark
          </Link>
          </p>
          <h1>{out.length > 1 ? "They aren't in your After Dark" : `${shortName(out[0].name)} isn't in your After Dark`}</h1>
          {absent.left.map((c) => (
            <p key={c.id}>
              {c.season
                ? `${c.name} left the cast with ${seasonMonth(c.season)}'s season.`
                : `${c.name} isn't on this season's cast.`}{" "}
              A night already under way with them stays with whoever had it; a new one is with this season&apos;s cast.
            </p>
          ))}
          {absent.off.map((c) => (
            <p key={c.id}>{c.name} is switched out of your After Dark. Switch them in under <Link href="/after-dark/studio#ad-whos-in">Who&apos;s in</Link> to play this pair.</p>
          ))}
          <p>
            <Link className="button primary" href="/after-dark">
              {absent.left.length ? "Pick from this season's cast" : "Back to After Dark"}
            </Link>
          </p>
        </article>
      </div>
    );
  }
  // The viewer's own venues and roleplays (lib/studio/library.ts), beside the show's in Scene & roleplay.
  const library = await getLibrary(db, admin).catch(() => ({ prompts: [], places: [], roleplays: [] }));
  const drawnSets = (await db.query<{ label: string }>(`select label from place_sets where status = 'ready' order by updated_at desc limit 300`)).rows.map((r) => r.label);
  // A pair kept from an earlier cast (#1132) says so, as on the hub.
  const earlier = (await keptPairs(db, admin, { pair: pairKey(scene.a.id, scene.b.id) }))[0] ?? null;
  const characters = [refOf(scene.a.id, scene.a.name, await getPublicCharacter(db, scene.a.id, admin)), refOf(scene.b.id, scene.b.name, await getPublicCharacter(db, scene.b.id, admin))] as [CharacterRef, CharacterRef];
  // This viewer's prices, read once (the kit's price rule: every button that spends says what it costs).
  const adSettings = await getAdultSettings(db);
  const viewerAdmin = await isAdmin(db, admin);
  const ownVideoKey = await hasJobKey(db, admin, "after_dark_video");
  const chapterPrice = await includedPrice(db, admin, adSettings.chapter_tokens);
  // Not open yet (lib/adult/rollout.ts): Make more and the phone's ⋯ sheet, admins only until they're switched on.
  const makeMore = rolloutOn(adSettings.rollout, "make_more", viewerAdmin);
  const phoneSheet = rolloutOn(adSettings.rollout, "phone_sheet", viewerAdmin);
  const reader = rolloutOn(adSettings.rollout, "reader", viewerAdmin);
  const base = `/after-dark/${encodeURIComponent(a)}/${encodeURIComponent(b)}`;
  const reading = reader && sp.view === "reader";
  const saved = reading ? await listNights(db, admin, scene.a.id, scene.b.id) : [];
  const studios: { id: string; name: string }[] = [];
  for (const c of [scene.a, scene.b]) if ((await studioAccess(db, admin, c.id)).ok) studios.push(c);
  // The night's heading: on top of the theater, beside the chapters in the reader (Reader.tsx).
  const head = (
    <>
        <p className="kicker">
          <Link href="/after-dark">
              ← <Icon name="moon" /> After Dark
            </Link>
        </p>
        <h1>
          <CharacterName character={characters[0]} link={false} size={34} /> × <CharacterName character={characters[1]} link={false} size={34} />
        </h1>
        <p className="muted">
          {/* #1048 (the 2026-10-30 prod loop: "says Picking up from … an ice rink while the scene is Now: a museum"): once the
              night has moved on, where it started is said as where it started. */}
          {scene.date
            ? scene.place && scene.place.toLowerCase() !== (scene.date.setting ?? "").toLowerCase()
              ? `Now: ${scene.place}. It started from their latest date: ${scene.date.setting ?? "a date"}.`
              : `Picking up from their latest date: ${scene.date.setting ?? "a date"}.`
            : scene.lines.length || scene.chapter > 1
              ? "Their own night: they haven't been on a show date."
              : "They haven't been on a date yet: this is how they meet."}
        </p>
        {earlier && (
          <p className="muted small" data-earlier-cast="true">
            🗓 {earlier.label}: {earlier.gone.map((id) => shortName(id === scene.a.id ? scene.a.name : scene.b.name)).join(" and ")}{" "}
            {earlier.gone.length > 1 ? "have" : "has"} left the cast since, and this pair stays yours to play.
          </p>
        )}
    </>
  );
  return (
    // The reader takes the wide page (.ad-reader-wide): the heading and the chapters side by side, the chapter across it.
    <div className={reading ? "after-dark-mode ad-reader-wide" : "after-dark-mode"}>
    <article className="after-dark">
      {!reading && head}
      {/* The Studio (lib/adult/studio.ts) for whichever of the two it's the viewer's to use on. Here even with Make more
          on, which lists it too (David, 2026-11-15: "shouldn't we have an easier way to get to the studio?"): one tap from
          the night, not a menu's sixth item. */}
      {!reading && (studios.length > 0 || reader) && (
        <p className="ad-studio-links">
          {studios.map((c) => (
            <Link key={c.id} className="button-ghost small" href={`/after-dark/studio/${c.id}`}>
              🎨 {c.name.split(/\s+/)[0]}&apos;s Studio
            </Link>
          ))}
          {/* The chapter reader (Reader.tsx), once it's on for this viewer. */}
          {reader && (
            <Link className="button-ghost small" href={`${base}?view=reader`} data-read-it>
              📖 Read it
            </Link>
          )}
        </p>
      )}
      {reading ? (
        <Reader
          names={{ a: scene.a.name, b: scene.b.name }}
          base={base}
          now={{ chapter: scene.chapter, lines: scene.lines, place: scene.place }}
          saved={saved}
          pick={sp.chapter ?? null}
          head={head}
          // What the night made, under its lines; none where pictures and video aren't open to the viewer (lib/adult/place.ts).
          media={!textOnlyHere && (await mediaAllowedFor(db, admin)) ? await readerMedia(db, admin, scene.a.id, scene.b.id, saved, { chapter: scene.chapter }) : {}}
          story={(await adultNarratedOpen(db, admin)) ? { a: scene.a.id, b: scene.b.id, price: viewerAdmin ? "free" : "included" } : null}
        />
      ) : (
      <SceneWriter
        initial={scene}
        gallery={await listMedia(db, [scene.a.id, scene.b.id], admin, { withArchived: true })}
        characters={characters}
        scenes={[...mineScenes(library.places, drawnSets), ...sceneCatalog(drawnSets)]}
        myRoleplays={library.roleplays.map(asRoleplay)}
        nights={await listNights(db, admin, scene.a.id, scene.b.id)}
        reels={await listReels(db, admin, scene.a.id, scene.b.id)}
        // On their own key (Connections, After Dark videos) a video costs no tokens (lib/adult/reels.ts reelMedia), nor for
        // an admin (lib/adult/reels.ts filmReel): the buttons say "on your key" or "free" (SceneWriter videoFree).
        reelTokens={viewerAdmin || ownVideoKey ? 0 : adSettings.reel_tokens}
        // With "Set up for pictures" on each of theirs not ready yet (#1207), where the Studio is theirs to use.
        readiness={textOnlyHere ? [] : await withSetupOffers(db, admin, await pairReadiness(db, admin, scene.a.id, scene.b.id))}
        // The gallery's priced buttons (the kit's rule: every button that spends says what): Redraw at a menu picture's
        // price (included with a subscription), 👕 SFW twin (admins free), 🩹 Fix a shot (free on their key or for an admin).
        prices={{
          redraw: await includedPrice(db, admin, adSettings.menu_picture_tokens),
          sfwTwin: viewerAdmin ? 0 : adSettings.studio.prices.sfw_twin,
          move: viewerAdmin ? 0 : SET_SCENE_TOKEN_COST,
          refilm: viewerAdmin || ownVideoKey ? null : { clip_tokens: adSettings.clip_tokens, reel_tokens: adSettings.reel_tokens, free_fix: adSettings.studio.free_redo },
        }}
        // A chapter's price for this viewer: free for an admin, included with a subscription (#1005, lib/adult/pricing.ts).
        chapterTokens={chapterPrice.tokens}
        chapterIncluded={chapterPrice.included}
        hive={await hiveNotice(db)}
        faces={await facesFor(db, admin, [scene.a.id, scene.b.id])}
        steer={await steerSummary(db, admin, [scene.a.id, scene.b.id])}
        textOnly={here.mode === "text_only" ? here.reason : null}
        writer={await writerOptions(db, admin)}
        admin={viewerAdmin}
        // The Two sides tab (lib/adult/monologues.ts): each one's inner monologue of one of the viewer's whole nights.
        twoSides={<TwoSidesPanel flat a={scene.a} b={scene.b} />}
        makeMore={makeMore}
        phoneSheet={phoneSheet}
        studios={studios}
        adminTools={
          (await isAdmin(db, admin)) ? (
            <>
              {/* The writer's private notes on every line (why it was said, the memory it drew on): admins only, never on stage. */}
              <p className="muted small">
                🛠 Admin ·{" "}
                <a href={`/api/admin/after-dark/why?a=${encodeURIComponent(scene.a.id)}&b=${encodeURIComponent(scene.b.id)}`} target="_blank" rel="noreferrer">
                  Why each line was written (JSON)
                </a>
              </p>
              {/* Publish a night as a Short (lib/adult/shorts.ts): two of the season's house cast only. */}
              {(await housePair(db, scene.a.id, scene.b.id)) && <ShortsPanel a={scene.a} b={scene.b} />}
            </>
          ) : null
        }
      />
      )}
      <ReportLink path={base} label="Report this night" />
    </article>
    </div>
  );
}
