import Link from "next/link";
import type { ReactNode } from "react";
import Icon from "@/app/Icon";
import StoryButton from "@/app/StoryButton";
import TrimmedVideo from "@/app/after-dark/TrimmedVideo";
import type { ReaderAsset, ReaderMedia } from "@/lib/adult/reader-media";
import { byFiling, groupNights, nightNumbers } from "@/lib/adult/nights";
import type { AdultNight, SceneLine } from "@/lib/adult/scenes";
import { splitLine } from "@/lib/adult/narrate-scene";
import { shortName } from "@/lib/names";

/** Tonight's chapter as the reader shows it: what's been written of it so far. */
export type ReaderNow = { chapter: number; lines: readonly SceneLine[]; place: string | null };

type Chapter = { key: string; night: number; chapter: number | null; lines: readonly SceneLine[]; place: string | null; now: boolean };

/**
 * The night as a chapter reader (lib/adult/rollout.ts reader; the design kit's ✎ NightReader, admins only until it's
 * opened): every chapter of the pair's nights, the one picked at reading size, a quiet way to read one again. The
 * theater stays the page: carrying on and Make more are there, a link away. `?view=reader&chapter=<id|now>`.
 * Laid out (David, 2026-12-01): the night page's heading and the chapters side by side, half each, then the chapter
 * across the page, with the pictures and videos the night made under the lines they belong to (lib/adult/reader-media.ts).
 */
export default function Reader({
  names,
  base,
  now,
  saved,
  pick,
  story = null,
  head = null,
  media = {},
}: {
  names: { a: string; b: string };
  /** The night page's own path (/after-dark/<a>/<b>). */
  base: string;
  now: ReaderNow | null;
  saved: readonly AdultNight[];
  /** The chapter to show: a saved chapter's id, "now" for tonight's, or null for the newest there is. */
  pick: string | null;
  /** Read it as a story (lib/stories.ts): the pair, and what the first press costs; null where it isn't open (admins only). */
  story?: { a: string; b: string; price: string } | null;
  /** The night page's own heading (the two of them, where the night picked up), beside the chapters. */
  head?: ReactNode;
  /** Each chapter's pictures and video shots, by chapter key (lib/adult/reader-media.ts); none where media isn't open. */
  media?: ReaderMedia;
}) {
  const running = now && (now.lines.length > 0 || now.chapter > 1) ? now : null;
  const groups = groupNights(byFiling(saved), running ? { chapter: running.chapter } : null);
  const numbers = nightNumbers(groups);
  // Newest night first, its chapters in order: the reader's list, like the 📖 menu.
  const chapters: Chapter[] = groups.flatMap((g) =>
    g.rows.map((r) => ({ key: r.id, night: numbers.byRow.get(r.id) ?? 1, chapter: r.chapter, lines: r.lines, place: r.set_place ?? r.place, now: false })),
  );
  if (running?.lines.length) chapters.push({ key: "now", night: numbers.now, chapter: running.chapter, lines: running.lines, place: running.place, now: true });
  const nights = [...new Set(chapters.map((c) => c.night))].sort((x, y) => y - x);
  const shown = chapters.find((c) => c.key === pick) ?? chapters.at(-1) ?? null;
  const first = (who: "a" | "b") => shortName(who === "a" ? names.a : names.b);
  const href = (key: string) => `${base}?view=reader&chapter=${encodeURIComponent(key)}`;
  const title = (c: Chapter) => (c.chapter ? `Chapter ${c.chapter}` : "A night");
  // Chapter by chapter, in the order they were written (the next one may be the next night's first).
  const at = shown ? chapters.indexOf(shown) : -1;
  const [prev, next] = [chapters[at - 1] ?? null, at >= 0 ? (chapters[at + 1] ?? null) : null];
  const stepLabel = (c: Chapter) => (shown && c.night !== shown.night ? `Night ${c.night} · ${title(c)}` : title(c));
  const step = (where: string) =>
    prev || next ? (
      <nav className="ad-reader-step" aria-label={`Chapter by chapter (${where})`}>
        {prev ? <Link href={href(prev.key)}>← {stepLabel(prev)}</Link> : <span />}
        {next && <Link href={href(next.key)}>{stepLabel(next)} →</Link>}
      </nav>
    ) : null;
  const shownMedia = shown ? (media[shown.key] ?? []) : [];
  const atLine = (i: number) => shownMedia.filter((m) => m.line === i);
  // A picture with no line of its own (or one past the lines read so far) closes the chapter.
  const closing = shown ? shownMedia.filter((m) => m.line === null || m.line < 0 || m.line >= shown.lines.length) : [];
  const counts = (c: Chapter) => {
    const list = media[c.key] ?? [];
    const pictures = list.filter((m) => m.kind === "picture").length;
    const videos = list.length - pictures;
    return [pictures ? `${pictures} ${pictures === 1 ? "picture" : "pictures"}` : "", videos ? `${videos} ${videos === 1 ? "video" : "videos"}` : ""].filter(Boolean);
  };
  return (
    <section className="ad-reader-page" data-reader>
      <div className="ad-reader-top">
        <header className="ad-reader-intro">
          {head}
          <p className="ad-reader-back">
            <Link className="button-ghost small" href={base}>
              <Icon name="play" /> Back to the theater
            </Link>
          </p>
        </header>
        <nav className="card ad-reader-chapters" aria-label="Chapters">
          <h2>Chapters</h2>
          {nights.length ? (
            <div className="ad-reader-list">
              {nights.map((n) => (
                <div key={n}>
                  <p className="kicker">Night {n}{n === numbers.now && running ? " · tonight" : ""}</p>
                  <ol>
                    {chapters
                      .filter((c) => c.night === n)
                      .map((c) => (
                        <li key={c.key}>
                          <Link href={href(c.key)} aria-current={shown?.key === c.key ? "page" : undefined}>
                            <span className="ad-reader-n" aria-hidden="true">
                              {c.chapter ?? "·"}
                            </span>
                            <span className="ad-reader-title">
                              <strong>{title(c)}</strong>{" "}
                              <span className="muted small">{[c.now ? `so far · ${c.lines.length} lines` : `${c.lines.length} lines`, ...counts(c)].join(" · ")}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                  </ol>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">Nothing written yet: their night starts in the theater.</p>
          )}
        </nav>
      </div>
      <article className="card ad-reader" aria-label={shown ? `${title(shown)}, night ${shown.night}` : "No chapter yet"}>
        {shown ? (
          <>
            <header className="ad-reader-head">
              <p className="kicker">
                Night {shown.night} · {title(shown)}
                {shown.place ? ` · ${shown.place}` : ""}
              </p>
              {step("top")}
            </header>
            <div className="ad-reader-text">
              {shown.lines.map((l, i) => (
                <LineWithMedia key={i} media={atLine(i)}>
                  {l.beat && (l.beat.before || l.beat.after) ? (
                    // The narrated style (lib/narration.ts): the prose and the words as one paragraph, the action in the prose.
                    <p className="ad-reader-line ad-reader-narrated">
                      {l.beat.before && <span className="ad-reader-beat">{l.beat.before} </span>}
                      {spokenOf(l.text) && <span className="ad-reader-said">“{spokenOf(l.text)}”</span>}
                      {l.beat.after && <span className="ad-reader-beat"> {l.beat.after}</span>}
                    </p>
                  ) : (
                    <p className="ad-reader-line">
                      <strong>{first(l.who)}</strong> {withActions(l.text)}
                    </p>
                  )}
                </LineWithMedia>
              ))}
              {closing.length > 0 && <Shots items={closing} />}
            </div>
            {shown.now && <p className="muted small">The rest of this chapter is written in the theater, as it plays.</p>}
            {story && shown.lines.length > 0 && (
              <StoryButton key={shown.key} endpoint="/api/admin/after-dark/story" body={{ a: story.a, b: story.b, chapter: shown.key }} price={story.price} className="ad-story" />
            )}
            {step("end")}
          </>
        ) : (
          <p className="muted">No chapter to read yet.</p>
        )}
      </article>
      <p className="ad-reader-actions">
        <Link className="button primary" href={base}>
          ▶ Carry on in the theater
        </Link>{" "}
        <Link className="button-ghost" href={`${base}?tab=gallery`}>
          🖼 Their gallery
        </Link>
      </p>
      <p className="muted small">Both characters are fictional adults; the lines are AI-generated.</p>
    </section>
  );
}

const mediaUrl = (id: string) => `/api/admin/after-dark/media/${encodeURIComponent(id)}`;

/** A line, then what the night made at it. */
function LineWithMedia({ media, children }: { media: readonly ReaderAsset[]; children: ReactNode }) {
  return (
    <>
      {children}
      {media.length > 0 && <Shots items={media} />}
    </>
  );
}

/** The night's pictures and video shots at one point in the chapter: a picture opens full size, a video plays its trim. */
function Shots({ items }: { items: readonly ReaderAsset[] }) {
  return (
    <div className={`ad-reader-media${items.length > 1 ? " ad-reader-media-many" : ""}`} data-reader-media={items.length}>
      {items.map((m) =>
        m.kind === "video" ? (
          <TrimmedVideo
            key={`v${m.id}`}
            className="ad-reader-shot"
            src={mediaUrl(m.id)}
            poster={m.poster ? `${mediaUrl(m.poster)}?w=960` : undefined}
            trim={m.trim ?? null}
            controls
            playsInline
            preload="none"
            aria-label="A video of this moment"
          />
        ) : (
          <a key={`p${m.id}`} className="ad-reader-shot" href={mediaUrl(m.id)} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element -- an After Dark picture, served behind its owner's check */}
            <img src={`${mediaUrl(m.id)}?w=960`} alt="A picture of this moment" loading="lazy" decoding="async" />
          </a>
        ),
      )}
    </div>
  );
}

/** What a line says, its *actions* out (a narrated line's prose tells them). */
function spokenOf(text: string): string {
  const said = splitLine(text).dialogue.replace(/^["“]+|["”]+$/g, "");
  return said;
}

/** A line's *actions* as stage directions, the words as said. */
function withActions(text: string): ReactNode[] {
  return text.split(/(\*[^*]+\*)/g).map((part, i) =>
    part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
      <em key={i} className="ad-reader-action">
        {part.slice(1, -1)}
      </em>
    ) : (
      part
    ),
  );
}
