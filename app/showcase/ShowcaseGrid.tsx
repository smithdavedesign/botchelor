"use client";

import RemixButton from "./RemixButton";
import ReportPost from "./ReportPost";
import LikeButton from "./LikeButton";
import MadeWith from "./MadeWith";
import AdminSide from "./AdminSide";
import { playClip, soleSound, setSound, useSound } from "./sound";
import Link from "next/link";
import { useT } from "@/app/I18nProvider";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Post } from "@/lib/showcase";
import { actLabel, placeLabel, SHOW_HANDLE } from "@/lib/showcase-labels";
import { madeInPhrase, madeLabel } from "@/lib/made-in";
import { showcasePaths, type ShowcasePlace } from "@/lib/showcase-paths";
import { AUTOPLAY_ATTR, autoplaying, useHidden, useInViewAutoplay } from "@/app/useInViewAutoplay";

const route = (p: Post) => `/api/showcase/${p.id}/media`;
/** Where its file is (Post.media: After Dark's host straight away when the file is there), else the show's route. */
const src = (p: Post) => p.media ?? route(p);
const sized = (url: string) => `${url}${url.includes("?") ? "&" : "?"}size=tile`;
/** A tile's picture: a smaller copy (lib/showcase-thumbs.ts); the viewer gets the original. */
const tileSrc = (p: Post) => sized(src(p));
/** Once, back to the show's own route when the direct link fails (its grant outlived by a page left open). */
const fallBack = (p: Post, tile: boolean) => (e: { currentTarget: HTMLImageElement | HTMLVideoElement }) => {
  const el = e.currentTarget;
  if (el.dataset.fb || !p.media || p.media === route(p)) return;
  el.dataset.fb = "1";
  el.src = tile ? sized(route(p)) : route(p);
};

/**
 * The showcase's grid and its viewer (lib/showcase.ts): a masonry of pictures and clips in their own shapes (clips play
 * looping by themselves while mostly on screen, on every screen (app/useInViewAutoplay.ts; David, 2026-11-18: "play on
 * hover or automatically preferably"), and at once on hover or focus; never while still blurred; muted until 🔇 on a
 * tile or the viewer's own control turns sound on for every clip, ./sound.ts), and a tap
 * opens one large with who made it, who's in it, what it shows, how it was made (the model
 * and prompt, MadeWith), and the ones either side
 * (← → and Esc). On the show an explicit one (admins only for now) stays blurred until it's tapped; on After Dark's own
 * showcase (`place`, lib/showcase-paths.ts) After Dark's privacy blur does that, as on its every page, and the links
 * stay there. A clip's tile shows the picture it was filmed from, or its first frame, never an empty box. `reels`: the
 * filters as a query, so "Watch full screen from here" opens the reels at this post with the same filters.
 */
export default function ShowcaseGrid({
  posts,
  admin = false,
  reels = "",
  credits = {},
  place = "show",
}: {
  posts: Post[];
  admin?: boolean;
  reels?: string;
  /** By character id: the most telling thing it has been in (lib/profile/credits.ts creditLine). */
  credits?: Record<string, string>;
  place?: ShowcasePlace;
}) {
  const t = useT();
  const paths = showcasePaths(place);
  const [open, setOpen] = useState<number | null>(null);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const close = useCallback(() => setOpen(null), []);
  // Each tile's clip, to play on hover (David, 2026-10-29: "if unblurred on hover have the video start"): never one still
  // hidden, by this grid's veil or the page's (After Dark's blur, told by its frame).
  const clips = useRef(new Map<string, HTMLVideoElement>());
  const hidden = useHidden();
  const play = (id: string) => {
    const v = clips.current.get(id);
    if (v && !hidden(v)) void playClip(v);
  };
  const [sound] = useSound();
  // 🔇 on a tile: the switch for every clip, heard (or not) at once on this one, which a tap may start with sound.
  const toggleSound = (id: string) => {
    setSound(!sound);
    play(id);
  };
  // The viewer's clip plays as it opens or changes, with sound when the switch is on.
  const bigRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (open !== null && bigRef.current) void playClip(bigRef.current);
  }, [open]);
  // A hover or focus ending stops its clip, but not one playing because it's on screen.
  const stop = (id: string) => {
    const v = clips.current.get(id);
    if (!v || autoplaying(v)) return;
    v.pause();
    v.currentTime = 0;
  };
  // Every clip on screen plays by itself (app/useInViewAutoplay.ts), but not behind the viewer.
  const [grid, setGrid] = useState<HTMLUListElement | null>(null);
  useInViewAutoplay(grid, open === null);
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : Math.min(posts.length - 1, i + 1)));
      if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, posts.length, close]);
  const media = (p: Post, big = false, veiled = false) =>
    p.mime.startsWith("video/") ? (
      <video
        ref={big ? bigRef : (el) => void (el ? clips.current.set(p.id, el) : clips.current.delete(p.id))}
        data-veiled={veiled ? "1" : undefined}
        {...(big ? {} : { [AUTOPLAY_ATTR]: "" })}
        data-sound
        // A tile with no still of its own shows its first frame (a media fragment: browsers draw that frame on load).
        src={big || p.poster ? src(p) : `${src(p)}#t=0.1`}
        poster={!big && p.poster ? tileSrc(p) : undefined}
        muted
        loop
        playsInline
        // A tile with its still loads nothing of the clip until it plays (on screen, or hovered): a page of 36 clips made
        // about 108 range requests and 36 redirects before anyone watched one (the 2026-11-22 audit).
        preload={!big && p.poster ? "none" : "metadata"}
        controls={big}
        // Its own control's mute button is the same switch.
        onVolumeChange={
          big
            ? (e) => {
                const v = e.currentTarget;
                setSound(!v.muted);
                soleSound(v);
              }
            : undefined
        }
        onError={fallBack(p, false)}
        aria-label={describe(p)}
      />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element -- served by the showcase's own gate, not next/image
      <img src={big ? src(p) : tileSrc(p)} alt={describe(p)} loading="lazy" onError={fallBack(p, !big)} />
    );
  const p = open === null ? null : posts[open];
  // Where it was made and what it is, in the galleries' words (lib/made-in.ts): "Night clip", "Studio picture". When every
  // tile would say the same (a creator's page of nothing but Studio clips), it tells one tile from no other, so it goes
  // (visual audit 2026-11-20: every tile on /creators/botchelor was captioned "Studio clip").
  const made = (x: Post) => madeLabel(x.from_date ? "night" : "studio", x.medium, place);
  const oneKind = posts.length > 1 && new Set(posts.map(made)).size === 1;
  return (
    <>
      <ul className="showcase-grid" ref={setGrid}>
        {posts.map((x, i) => {
          // After Dark's own blur covers its showcase (app/after-dark/discreet.css): no second veil there.
          const veiled = place === "show" && x.rating === "nsfw" && !shown.has(x.id);
          const meta = [oneKind ? "" : made(x), x.place ? placeLabel(x.place) : ""].filter(Boolean).join(" · ");
          const by = x.creator.handle !== SHOW_HANDLE;
          return (
            <li key={x.id} className={`showcase-tile${veiled ? " veiled" : ""}`}>
              {/* Hover on the picture and its 🔇 together: reaching for 🔇 doesn't stop the clip. */}
              <div className="showcase-media" onPointerEnter={(e) => !veiled && e.pointerType === "mouse" && play(x.id)} onPointerLeave={() => stop(x.id)}>
                <button
                  type="button"
                  className="showcase-open"
                  style={{ aspectRatio: (x.aspect ?? "3:4").replace(":", " / ") }}
                  onClick={() => (veiled ? setShown((s) => new Set(s).add(x.id)) : setOpen(i))}
                  onFocus={() => !veiled && play(x.id)}
                  onBlur={() => stop(x.id)}
                  aria-label={veiled ? "Show this explicit post" : `Open: ${describe(x)}`}
                >
                  {media(x, false, veiled)}
                  {x.medium !== "picture" && <span className="showcase-badge" aria-hidden="true">{x.medium === "boomerang" ? "↔" : x.medium === "loop" ? "∞" : "▶"}</span>}
                  {/* Suggestive (signed-in people only, lib/content-rating.ts): said on the tile, like the PG Studio's. */}
                  {x.rating === "suggestive" && <span className="showcase-rating">Suggestive</span>}
                  {/* Ours, said on the tile (David, 2026-12-09): the show's art and the Botchelor originals. */}
                  {(x.art || x.original) && <span className={`showcase-origin${x.art ? " art" : ""}`}>{x.art ? t("Original art") : t("Botchelor original")}</span>}
                  {veiled && <span className="showcase-veil">After Dark · tap to show</span>}
                </button>
                {x.mime.startsWith("video/") && !x.silent && !veiled && (
                  <button type="button" className="showcase-sound" onClick={() => toggleSound(x.id)} aria-pressed={sound} aria-label={sound ? "Mute clips" : "Turn sound on for clips"}>
                    {sound ? "🔊" : "🔇"}
                  </button>
                )}
              </div>
              {/* Two lines, as the design system captions a reel (all-screens board, 2026-11-11): who's in it, then
                  what it is, where, and whose. */}
              <p className="showcase-by small">
                <LikeButton postId={x.id} likes={x.likes} liked={x.liked} />{" "}
                <strong>
                  {x.character.name}
                  {x.partner ? ` × ${x.partner.name}` : ""}
                </strong>
                {credits[x.character.id] && <span className="showcase-credit muted" title={credits[x.character.id]}>{credits[x.character.id]}</span>}
              </p>
              {(meta || by) && (
                <p className="showcase-meta small muted">
                  {meta}
                  {by && (
                    <>
                      {meta ? " · by " : "by "}
                      <Link href={paths.creator(x.creator.handle)}>@{x.creator.handle}</Link>
                    </>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {p && (
        <div className="showcase-viewer" role="dialog" aria-modal="true" aria-label={describe(p)} onClick={close}>
          <div className="showcase-viewer-inner" onClick={(e) => e.stopPropagation()}>
            <div className="showcase-viewer-media">{media(p, true)}</div>
            <div className="showcase-viewer-side">
              <p>
                <Link href={paths.creator(p.creator.handle)}><strong>{p.creator.display_name}</strong> @{p.creator.handle}</Link>
                {(p.art || p.original) && <span className={`showcase-origin inline${p.art ? " art" : ""}`}>{p.art ? t("Original art") : t("Botchelor original")}</span>}
              </p>
              <p className="small">
                {p.art ? <span>{p.character.name}</span> : <Link href={paths.character(p.character.id)}>{p.character.name}</Link>}
                {p.partner && (
                  <>
                    {" & "}
                    <Link href={paths.character(p.partner.id)}>{p.partner.name}</Link>
                  </>
                )}
              </p>
              {/* Original art nobody has made theirs yet (lib/showcase-art.ts): it can be their new character's face. */}
              {p.art && place === "show" && (
                <p>
                  <Link href={`/create?art=${encodeURIComponent(p.media_id)}`} className="button small">
                    {t("Make them yours")}
                  </Link>
                </p>
              )}
              {p.caption && <p>{p.caption}</p>}
              <p>
                <LikeButton key={p.id} postId={p.id} likes={p.likes} liked={p.liked} />
              </p>
              <p className="muted small">{[p.act ? actLabel(p.act) : "", p.place ? placeLabel(p.place) : "", p.pov ? "First person" : "", p.art ? "" : madeInPhrase(p.from_date ? "night" : "studio", place)].filter(Boolean).join(" · ")}</p>
              <MadeWith postId={p.id} />
              <p className="small">
                <Link href={`${paths.reels}?start=${encodeURIComponent(p.id)}${reels ? `&${reels}` : place === "show" && p.rating === "nsfw" ? "&side=after_dark" : ""}`}>▶ Watch full screen from here</Link>
              </p>
              {admin && <AdminSide key={`side-${p.id}`} post={p} />}
              <RemixButton key={`remix-${p.id}`} post={p} />
              <p className="muted small">Made with AI. Every character is a fictional adult.</p>
              <ReportPost key={`report-${p.id}`} postId={p.id} />
              <p className="showcase-viewer-nav">
                <button type="button" className="button-ghost small" disabled={open === 0} onClick={() => setOpen((i) => (i ?? 1) - 1)} aria-label="The one before">←</button>
                <button type="button" className="button-ghost small" onClick={close}>Close</button>
                <button type="button" className="button-ghost small" disabled={open === posts.length - 1} onClick={() => setOpen((i) => (i ?? -1) + 1)} aria-label="The one after">→</button>
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** A post in words, for its alt text: who's in it and what it shows. */
function describe(p: Post): string {
  return [`${p.character.name}${p.partner ? ` and ${p.partner.name}` : ""}`, p.act ? actLabel(p.act) : "", p.place ? placeLabel(p.place) : "", `by @${p.creator.handle}`].filter(Boolean).join(", ");
}
