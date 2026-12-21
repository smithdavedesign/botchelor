"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { trackConversion } from "@/app/conversion";
import type { Post } from "@/lib/showcase";
import { shortName } from "@/lib/names";
import { showcasePaths } from "@/lib/showcase-paths";
import LikeButton from "../LikeButton";
import MadeWith from "../MadeWith";
import { playClip, useSound } from "../sound";
import { feedOf, loads, motionOf, type ReelCard } from "./reel-shared";
import styles from "./reels.module.css";
import { okJson } from "@/lib/ok-json";
import { useT } from "@/app/I18nProvider";
import { useStoreApp } from "@/app/StoreApp";

type Props = {
  initial: Post[];
  more: boolean;
  locked: Record<string, number>;
  /** The filters, as a query string (no page), for the next pages and the side tabs. */
  query: string;
  side: "pg" | "after_dark";
  /** Whether this viewer may see After Dark (the side tabs). */
  explicit: boolean;
  start: string | null;
  /** When the feed began: its every page orders what was seen before then last (lib/showcase.ts seenBefore). */
  asOf: string;
  back: string;
  /** Whose reels: the show's, or After Dark's own (/after-dark/showcase/reels), whose links stay on After Dark. */
  place?: "show" | "after_dark";
  /** After Dark's: who a night can start with for this viewer (their After Dark cast), whose button opens their page there. */
  nights?: string[];
  /** After Dark takes an invite for now (no payment set up, lib/adult/billing.ts billingOn): its teaser says so. */
  inviteOnly?: boolean;
};

/** The show's own media route: always works, one redirect more than `p.media` for a file After Dark keeps. */
const route = (p: Post) => `/api/showcase/${p.id}/media`;
const withSize = (url: string, size: "tile" | "screen") => `${url}${url.includes("?") ? "&" : "?"}size=${size}`;
const isClip = (x: ReturnType<typeof feedOf<Post>>[number] | undefined) => x?.kind === "post" && x.post.mime.startsWith("video/");
const cta = (name: "date" | "see_all" | "after_dark" | "create" | "night") => () => trackConversion("reel_cta", { cta: name });

/**
 * The showcase as reels (David, 2026-10-29: "an infinite reel / video, scroll-swipe, like candy.ai, Instagram, TikTok"):
 * one post a screen, swiped or scrolled (↑ ↓, j k), the next page loading while the last few are watched.
 *
 * - A clip plays while it's on screen, muted until 🔇 on the rail turns sound on, then every clip after it has sound, as on
 *   TikTok (David, 2026-11-09; ../sound.ts, shared with the grid). A still moves slowly, a different
 *   way each time (a "living photo"): the safe picture of someone, animated, at no cost. Reduced motion: nothing moves or plays by itself.
 * - Each post asks one thing first: 💘 date them (their page, where a date is booked), then see all of them (on this side), and, for
 *   someone After Dark isn't open to, how many more of them are after dark (the subscription; its waitlist until it
 *   opens). Every few posts a card: make your own character (the first dates free), or After Dark. No countdowns, no
 *   streaks, nothing locked that's on the showcase already.
 * - After Dark's side (whoever may see it): blurred until a tap says to show it.
 * - Loading (reel-shared.ts loads): the clip on screen and the next one, then, once the one on screen can play through,
 *   the next AHEAD, whole clips rather than just their headers, so a swipe plays at once; the one before is kept,
 *   anything further let go. Each from where its file is (Post.media: After Dark's host straight away, not via the show's
 *   redirect), back to the show's route if that fails (a grant outlived by a long-open feed).
 * - A post on screen a moment is seen: this browser's next feed has it at the back (lib/showcase.ts markSeen).
 */
export default function ReelFeed(props: Props) {
  const router = useRouter();
  const storeApp = useStoreApp();
  const [posts, setPosts] = useState(props.initial);
  const [locked, setLocked] = useState(props.locked);
  const [more, setMore] = useState(props.more);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(props.side !== "after_dark");
  const [info, setInfo] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reduced, setReduced] = useState(false);
  // The screen whose clip can play through: only then does the next one start loading, so the one watched comes first.
  const [ready, setReady] = useState(-1);
  const [sound, setSound] = useSound();
  const scroller = useRef<HTMLDivElement>(null);
  const place = props.place ?? "show";
  const feed = useMemo(() => feedOf(posts, { afterDarkCard: !props.explicit && props.side === "pg" && !storeApp, place }), [posts, props.explicit, props.side, place, storeApp]);
  const nights = useMemo(() => new Set(props.nights ?? []), [props.nights]);
  const total = feed.length + (more ? 0 : 1);

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(m.matches);
    // The page under the reels stays put while they scroll.
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  // Which screen is in view: the one that fills most of it.
  useEffect(() => {
    const root = scroller.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting && e.intersectionRatio >= 0.6) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { root, threshold: [0.6] },
    );
    root.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [total]);

  // Opened at a post ("▶ Watch full screen from here"): the page puts it first. Only on arrival.
  const scrollToStart = useEffectEvent(() => {
    if (!props.start) return;
    const i = feed.findIndex((x) => x.kind === "post" && x.post.id === props.start);
    if (i > 0) scroller.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "start" });
  });
  useEffect(() => scrollToStart(), []);

  // On screen a moment: seen (once a feed), so a reload or a return starts on what's new to them.
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const x = feed[active];
    if (x?.kind !== "post" || seen.current.has(x.post.id)) return;
    const id = x.post.id;
    const t = window.setTimeout(() => {
      seen.current.add(id);
      void fetch("/api/showcase/reels/seen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ post_id: id }), keepalive: true }).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(t);
  }, [active, feed]);

  // The next page, while the last few are watched.
  useEffect(() => {
    if (!more || loading || active < feed.length - 3) return;
    setLoading(true);
    fetch(`/api/showcase/reels?${props.query}${props.query ? "&" : ""}page=${page + 1}&as_of=${encodeURIComponent(props.asOf)}`)
      .then(okJson)
      .then((d: { posts: Post[]; more: boolean; locked: Record<string, number> } | null) => {
        if (!d) return setMore(false);
        setPosts((now) => {
          const seen = new Set(now.map((p) => p.id));
          return [...now, ...d.posts.filter((p) => !seen.has(p.id))];
        });
        setLocked((l) => ({ ...l, ...d.locked }));
        setMore(Boolean(d.more) && d.posts.length > 0);
        setPage((n) => n + 1);
      })
      .catch(() => setMore(false))
      .finally(() => setLoading(false));
  }, [active, feed.length, more, loading, page, props.query, props.asOf]);

  // The clip on screen plays; the rest wait at their start.
  useEffect(() => {
    scroller.current?.querySelectorAll<HTMLVideoElement>("video[data-v]").forEach((v) => {
      // Loaded already (it was the next one, or came back to): ready now, since it won't say so again.
      if (Number(v.dataset.v) === active && v.readyState >= 4) setReady(active);
      if (Number(v.dataset.v) === active && shown && !reduced) void playClip(v);
      else {
        v.pause();
        if (Number(v.dataset.v) !== active) v.currentTime = 0;
      }
    });
  }, [active, shown, reduced, total, sound]);

  const go = (to: number) => scroller.current?.querySelector(`[data-i="${Math.max(0, Math.min(total - 1, to))}"]`)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      if (["ArrowDown", "PageDown", "j"].includes(e.key)) {
        e.preventDefault();
        go(active + 1);
      } else if (["ArrowUp", "PageUp", "k"].includes(e.key)) {
        e.preventDefault();
        go(active - 1);
      } else if (e.key === "Escape") {
        if (info) setInfo(null);
        else router.push(props.back);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function share(p: Post) {
    const url = `${window.location.origin}/showcase/reels?start=${encodeURIComponent(p.id)}${p.rating === "nsfw" ? "&side=after_dark" : ""}`;
    try {
      if (navigator.share) await navigator.share({ url, title: `${p.character.name} on Botchelor` });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied.");
      }
    } catch {
      /* they closed the share sheet */
    }
  }

  const sideHref = (side: "pg" | "after_dark") => {
    const q = new URLSearchParams(props.query);
    q.delete("side");
    for (const k of ["act", "place", "character", "partner", "medium", "from", "pov", "shape"]) q.delete(k);
    if (side === "after_dark") q.set("side", "after_dark");
    const s = q.toString();
    return s ? `/showcase/reels?${s}` : "/showcase/reels";
  };

  return (
    // .page-full, as the showcase's loading screen has it: main keeps the whole width, so nothing under the feed moves
    // when the feed replaces that screen (2026-11-22: a layout shift of 0.2 on every desktop load).
    <div className={`${styles.reels} page-full`}>
      {/* The page's heading, for a screen reader: the feed itself is all pictures (audit 2026-11-22: no h1). */}
      <h1 className="sr-only">{place === "after_dark" ? "After Dark reels" : "Showcase reels"}</h1>
      <div className={styles.top}>
        <Link href={props.back} className={styles.topLink} aria-label="Back to the showcase">
          ← Showcase
        </Link>
        {props.explicit && (
          <span className={styles.sides} role="group" aria-label="Which side">
            <Link href={sideHref("pg")} className={props.side === "pg" ? styles.sideOn : undefined} aria-current={props.side === "pg" ? "true" : undefined}>
              <span className={styles.long}>Safe for work</span>
              <span className={styles.short}>SFW</span>
            </Link>
            <Link href={sideHref("after_dark")} className={props.side === "after_dark" ? styles.sideOn : undefined} aria-current={props.side === "after_dark" ? "true" : undefined}>
              🌙 After Dark
            </Link>
          </span>
        )}
      </div>
      <div className={styles.feed} ref={scroller} role="feed" aria-busy={loading} aria-label="Reels">
        {feed.length === 0 && (
          <section className={`${styles.slide} ${styles.card}`} data-i={0} role="article" aria-label="Nothing here yet">
            <div className={styles.cardBody}>
              <h2>Nothing here yet</h2>
              <p>Creators publish from their Studio: 📣 on any picture or clip.</p>
              <Link href={props.back} className={styles.cta}>
                Back to the showcase
              </Link>
            </div>
          </section>
        )}
        {feed.map((x, i) =>
          x.kind === "card" ? (
            <Card key={`card-${x.n}`} i={i} card={x.card} active={i === active} onNext={() => go(i + 1)} />
          ) : (
            <Slide
              key={x.post.id}
              i={i}
              post={x.post}
              active={i === active}
              near={loads(i, active, ready === active || !isClip(feed[active]))}
              moving={i === active && shown && !reduced}
              veiled={!shown}
              locked={props.explicit ? 0 : (locked[x.post.character.id] ?? 0)}
              inviteOnly={props.inviteOnly ?? false}
              side={props.side}
              place={place}
              nights={nights}
              onShare={() => void share(x.post)}
              onInfo={() => setInfo(x.post.id)}
              onReady={() => setReady(i)}
              sound={sound}
              onSound={() => setSound(!sound)}
            />
          ),
        )}
        {!more && feed.length > 0 && (
          <section className={`${styles.slide} ${styles.card}`} data-i={feed.length} role="article" aria-label="The end, for now" aria-current={active === feed.length ? "true" : undefined}>
            <div className={styles.cardBody}>
              <h2>That&apos;s everything here, for now</h2>
              <p>New pictures and clips land as their creators publish them.</p>
              <button type="button" className={styles.cta} onClick={() => go(0)}>
                Start again from the top
              </button>
              {place === "after_dark" ? (
                <Link href={NIGHT_HREF} className={styles.ctaGhost} onClick={cta("night")}>
                  Start a night of your own
                </Link>
              ) : (
                <Link href="/create" className={styles.ctaGhost} onClick={cta("create")}>
                  Make your own character
                </Link>
              )}
            </div>
          </section>
        )}
      </div>
      {/* Nothing to veil when the feed is empty: the veil drew over "Nothing here yet" (2026-11-20 mobile audit, C12). */}
      {!shown && feed.length > 0 && (
        <div className={styles.veil} role="dialog" aria-label="After Dark">
          <p>🌙 After Dark: explicit pictures and clips of fictional adults.</p>
          <button type="button" className={styles.cta} onClick={() => setShown(true)}>
            Show them
          </button>
          <Link href={sideHref("pg")} className={styles.ctaGhost}>
            Safe for work instead
          </Link>
        </div>
      )}
      {info && (
        <div className={styles.sheet} role="dialog" aria-label="How it was made">
          <MadeWith postId={info} />
          <button type="button" className={styles.ctaGhost} onClick={() => setInfo(null)}>
            Close
          </button>
        </div>
      )}
      {note && (
        <p className={styles.toast} role="status" onAnimationEnd={() => setNote(null)}>
          {note}
        </p>
      )}
    </div>
  );
}

function Slide({
  i,
  post: p,
  active,
  near,
  moving,
  veiled,
  locked,
  inviteOnly,
  side,
  place,
  nights,
  onShare,
  onInfo,
  onReady,
  sound,
  onSound,
}: {
  i: number;
  post: Post;
  active: boolean;
  near: boolean;
  moving: boolean;
  veiled: boolean;
  locked: number;
  inviteOnly: boolean;
  /** The side being watched: "See all of" opens the same one. */
  side: "pg" | "after_dark";
  /** Whose reels: on After Dark's, its links stay on After Dark (lib/showcase-paths.ts). */
  place: "show" | "after_dark";
  /** After Dark's: who a night can start with (their names and button open their After Dark page). */
  nights: ReadonlySet<string>;
  onShare: () => void;
  onInfo: () => void;
  onReady: () => void;
  /** Whether clips play with sound (../sound.ts), and its switch. */
  sound: boolean;
  onSound: () => void;
}) {
  const t = useT();
  const storeApp = useStoreApp();
  const video = p.mime.startsWith("video/");
  // Where the file comes from; the show's own route once that fails.
  const [fallback, setFallback] = useState(false);
  const file = fallback || !p.media ? route(p) : p.media;
  const still = (size: "tile" | "screen") => withSize(file, size);
  const failed = fallback || !p.media || p.media === route(p) ? undefined : () => setFallback(true);
  const first = shortName(p.character.name);
  const who = `${p.character.name}${p.partner ? ` and ${p.partner.name}` : ""}, by @${p.creator.handle}`;
  // On After Dark's reels every link stays there (audit 2026-11-22: "Date {name}" opened the show's character page): a
  // name opens their After Dark page when a night can start with them, else their posts on After Dark's showcase.
  const ad = place === "after_dark";
  const paths = showcasePaths(place);
  const nightHref = (id: string) => `/after-dark/characters/${encodeURIComponent(id)}`;
  const nameHref = (id: string) => (ad ? (nights.has(id) ? nightHref(id) : paths.character(id)) : `/characters/${id}`);
  const night = ad && nights.has(p.character.id);
  return (
    <section className={styles.slide} data-i={i} role="article" aria-label={who} aria-current={active ? "true" : undefined}>
      {/* The same picture, blurred, filling a wide screen's sides. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- served by the showcase's own gate, decorative backdrop */}
      {!video && near && <img className={styles.backdrop} src={still("tile")} alt="" aria-hidden="true" onError={failed} />}
      <div className={`${styles.frame}${veiled ? ` ${styles.veiled}` : ""}`}>
        {video ? (
          // Its first frame shows while it loads (the picture it was filmed from, when there is one).
          <video
            data-v={i}
            data-sound
            src={near ? file : undefined}
            poster={near && p.poster ? still("screen") : undefined}
            muted
            loop
            playsInline
            preload={near ? "auto" : "none"}
            onError={failed}
            onCanPlayThrough={active ? onReady : undefined}
            aria-label={who}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- served by the showcase's own gate, not next/image
          <img src={still("screen")} alt={who} loading={near ? "eager" : "lazy"} className={moving ? styles[motionOf(i)] : undefined} onError={failed} />
        )}
        <div className={styles.shade} aria-hidden="true" />
        <div className={styles.info}>
          <p className={styles.who}>
            {p.art ? <span>{p.character.name}</span> : <Link href={nameHref(p.character.id)}>{p.character.name}</Link>}
            {p.partner && (
              <>
                {" & "}
                <Link href={nameHref(p.partner.id)}>{p.partner.name}</Link>
              </>
            )}
            {p.rating === "suggestive" && <span className={styles.tag}>Suggestive</span>}
          </p>
          <p className={styles.by}>
            <Link href={paths.creator(p.creator.handle)}>@{p.creator.handle}</Link>
          </p>
          {p.caption && <p className={styles.caption}>{p.caption}</p>}
          {/* Original art (lib/showcase-art.ts): nobody to date or meet, only more of it. */}
          {p.art ? (
            <p className={styles.ctas}>
              {!ad && (
                <Link href={`/create?art=${encodeURIComponent(p.media_id)}`} className={styles.cta} onClick={cta("create")}>
                  {t("Make them yours")}
                </Link>
              )}
              <Link href={`/showcase?whose=art`} className={styles.ctaGhost} onClick={cta("see_all")}>
                {t("More original art")}
              </Link>
            </p>
          ) : (
          <p className={styles.ctas}>
            {/* A date when they can be asked by name; else their page, to meet them (lib/showcase.ts dateable). On After Dark's
                reels, a night with them, from their After Dark page, when they're in this viewer's After Dark. */}
            {ad ? (
              night && (
                <Link href={nightHref(p.character.id)} className={styles.cta} onClick={cta("night")}>
                  A night with {first}
                </Link>
              )
            ) : (
              <Link href={`/characters/${p.character.id}`} className={styles.cta} onClick={cta("date")}>
                {p.dateable === false ? `Meet ${first}` : `💘 Date ${first}`}
              </Link>
            )}
            {/* On the side being watched: from After Dark's reels, their After Dark shots (David, 2026-11-08), on After Dark's showcase. */}
            <Link
              href={ad ? paths.character(p.character.id) : `/showcase?character=${encodeURIComponent(p.character.id)}${side === "after_dark" ? "&side=after_dark" : ""}`}
              className={night || !ad ? styles.ctaGhost : styles.cta}
              onClick={cta("see_all")}
            >
              See all of {first}
            </Link>
          </p>
          )}
          {locked > 0 && !storeApp && (
            <Link href="/after-dark/subscribe" className={styles.lock} onClick={cta("after_dark")}>
              🌙 {locked} more of {first} after dark{inviteOnly ? " · invite only" : ""}
            </Link>
          )}
        </div>
        <div className={styles.rail}>
          {/* Only on a clip with sound (lib/showcase-audio.ts): on a silent one it would do nothing. */}
          {video && !p.silent && (
            <button type="button" onClick={onSound} aria-pressed={sound} aria-label={sound ? "Mute" : "Turn sound on"}>
              {sound ? "🔊" : "🔇"}
              <span>{sound ? "Sound" : "Muted"}</span>
            </button>
          )}
          <LikeButton postId={p.id} likes={p.likes} liked={p.liked} />
          <button type="button" onClick={onShare} aria-label="Share" data-share="reel">
            ↗<span>Share</span>
          </button>
          <button type="button" onClick={onInfo} aria-label="How it was made">
            ⓘ<span>Made with</span>
          </button>
        </div>
      </div>
    </section>
  );
}

/** After Dark's hub, at its picker: where a night of their own starts. */
const NIGHT_HREF = "/after-dark#scenes";

const CARDS: Record<ReelCard, { title: string; body: string; cta: string; href: string; track: "create" | "after_dark" | "night" }> = {
  create: {
    title: "Make your own character",
    body: "Two minutes: a name, a look, what they're after. Then send them on dates and watch what happens. Your first dates are free.",
    cta: "Make a character",
    href: "/create",
    track: "create",
  },
  after_dark: {
    title: "🌙 After Dark",
    body: "The private side of the season, for adults: what happens after the cameras stop, and the pictures and clips that go with it.",
    cta: "See what's in it",
    href: "/after-dark/subscribe",
    track: "after_dark",
  },
  // After Dark's own reels: a night of their own, in place of the show's create card (audit 2026-11-22).
  night: {
    title: "🌙 A night of your own",
    body: "Pick two of the cast and start their night. You steer it; they play it out in their own voices.",
    cta: "Pick a pair",
    href: NIGHT_HREF,
    track: "night",
  },
};

function Card({ i, card, active, onNext }: { i: number; card: ReelCard; active: boolean; onNext: () => void }) {
  const c = CARDS[card];
  return (
    <section className={`${styles.slide} ${styles.card}`} data-i={i} role="article" aria-label={c.title} aria-current={active ? "true" : undefined}>
      <div className={styles.cardBody}>
        <h2>{c.title}</h2>
        <p>{c.body}</p>
        <Link href={c.href} className={styles.cta} onClick={cta(c.track)}>
          {c.cta}
        </Link>
        <button type="button" className={styles.ctaGhost} onClick={onNext}>
          Keep watching ↓
        </button>
      </div>
    </section>
  );
}
