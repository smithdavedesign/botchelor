import type { T } from "@/lib/i18n/translate";
import s from "./memory-map.module.css";

/**
 * What a character remembers, and where each part comes from (2026-12-01, after #2451–#2457): the PG show on one side,
 * After Dark on the other, and the three things that cross the wall between them. Drawn by hand as an inline SVG, in
 * the page's own colours. Shown on /making-of (translated) and in the privacy notice's After Dark section (English).
 *
 * Keep it true to the code: lib/companion.ts (what a companion thread reads), lib/adult/memory.ts (the one PG line a
 * night leaves, per viewer), lib/adult/episodes.ts (After Dark's own room, per viewer), lib/adult/scenes.ts and
 * lib/adult/step-in.ts (what nights and Step in read).
 */
export default function MemoryMap({ t, id = "memory-map" }: { t: T; id?: string }) {
  const arrow = `${id}-a`;
  const cross = `${id}-c`;
  return (
    <figure className={s.figure}>
      <div className={s.legend} aria-hidden="true">
        <span>
          <i className={s.keyPlace} />
          {t("Where a character talks")}
        </span>
        <span>
          <i className={s.keyStore} />
          {t("What it remembers")}
        </span>
        <span>
          <i className={s.keyCross} />
          {t("Crosses between the show and After Dark")}
        </span>
      </div>
      <p className={s.swipeHint} aria-hidden="true">
        {t("Swipe the map sideways to see After Dark →")}
      </p>
      <div className={s.scroll}>
        <svg
          className={s.map}
          viewBox="0 0 960 520"
          fontSize="13"
          role="img"
          aria-label={t(
            "A character's memory, with the PG show on one side and After Dark on the other. Its life on the show goes into show dates, companion chats, After Dark nights and Step in. What you told it in your chats goes into Step in. After a night, one short PG line comes back to the show, into your own dates, texts and chats. What your nights leave a character stays in After Dark, for you alone.",
          )}
        >
          <defs>
            <marker id={arrow} className={s.markN} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" />
            </marker>
            <marker id={cross} className={s.markC} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" />
            </marker>
          </defs>

          {/* The two sides, and the wall between them. */}
          <rect className={s.zoneShow} x="0" y="0" width="480" height="520" />
          <rect className={s.zoneAdult} x="480" y="0" width="480" height="520" />
          <line className={s.wall} x1="480" y1="14" x2="480" y2="506" />
          <text className={s.zoneLabel} x="24" y="32">
            {t("ON THE SHOW · PG")}
          </text>
          <text className={s.zoneLabel} x="936" y="32" textAnchor="end">
            {t("AFTER DARK · 18+")}
          </text>

          {/* The show's side. */}
          <g className={s.place}>
            <rect x="24" y="60" width="210" height="60" rx="10" />
            <text className={s.title} fontSize="15" x="129" y="95" textAnchor="middle">
              {t("Dates & texts")}
            </text>
          </g>
          <g className={s.store}>
            <rect x="24" y="232" width="210" height="60" rx="10" />
            <text className={s.title} fontSize="15" x="129" y="267" textAnchor="middle">
              {t("Its life on the show")}
            </text>
          </g>
          <g className={s.place}>
            <rect x="24" y="404" width="210" height="60" rx="10" />
            <text className={s.title} fontSize="15" x="129" y="439" textAnchor="middle">
              {t("Companion chats")}
            </text>
          </g>

          {/* After Dark's side. */}
          <g className={s.place}>
            <rect x="726" y="60" width="210" height="60" rx="10" />
            <text className={s.title} fontSize="15" x="831" y="95" textAnchor="middle">
              {t("Nights")}
            </text>
          </g>
          <g className={s.store}>
            <rect x="726" y="232" width="210" height="60" rx="10" />
            <text className={s.title} fontSize="15" x="831" y="267" textAnchor="middle">
              {t("Your nights with it")}
            </text>
          </g>
          <g className={s.place}>
            <rect x="726" y="404" width="210" height="60" rx="10" />
            <text className={s.title} fontSize="15" x="831" y="439" textAnchor="middle">
              {t("Step in")}
            </text>
          </g>

          {/* On the wall: the one thing that comes back. */}
          <g className={s.straddle}>
            <rect x="380" y="60" width="200" height="60" rx="10" />
            <text className={s.title} fontSize="15" x="480" y="95" textAnchor="middle">
              {t("One PG line")}
            </text>
          </g>

          {/* Each side reads its own memory. */}
          <line className={s.edge} x1="129" y1="232" x2="129" y2="122" markerEnd={`url(#${arrow})`} />
          <text className={s.label} x="139" y="180">
            {t("reads")}
          </text>
          <line className={s.edge} x1="129" y1="292" x2="129" y2="402" markerEnd={`url(#${arrow})`} />
          <text className={s.label} x="139" y="352">
            {t("reads")}
          </text>
          <line className={s.edge} x1="831" y1="232" x2="831" y2="122" markerStart={`url(#${arrow})`} markerEnd={`url(#${arrow})`} />
          <text className={s.label} x="841" y="180">
            {t("reads + writes")}
          </text>
          <line className={s.edge} x1="831" y1="292" x2="831" y2="402" markerStart={`url(#${arrow})`} markerEnd={`url(#${arrow})`} />
          <text className={s.label} x="841" y="352">
            {t("reads + writes")}
          </text>

          {/* After a night: one PG line, back to the viewer's own show. */}
          <line className={s.edgeCross} x1="726" y1="90" x2="582" y2="90" markerEnd={`url(#${cross})`} />
          <text className={s.labelCross} x="654" y="80" textAnchor="middle">
            {t("after a night")}
          </text>
          <line className={s.edgeCross} x1="380" y1="90" x2="236" y2="90" markerEnd={`url(#${cross})`} />
          <text className={s.labelCross} x="308" y="80" textAnchor="middle">
            {t("your dates & chats")}
          </text>
          <polyline className={s.edgeCross} points="420,120 420,380 270,380 236,412" markerEnd={`url(#${cross})`} />

          {/* The show's life, into After Dark. */}
          <polyline className={s.edgeCross} points="234,262 680,262 680,104 724,104" markerEnd={`url(#${cross})`} />
          <polyline className={s.edgeCross} points="680,262 680,420 724,420" markerEnd={`url(#${cross})`} />
          <text className={s.labelCross} x="560" y="252" textAnchor="middle">
            {t("its life on the show")}
          </text>

          {/* What they told it in their chats, into a scene they step into. */}
          <line className={s.edgeCross} x1="234" y1="448" x2="724" y2="448" markerEnd={`url(#${cross})`} />
          <text className={s.labelCross} x="560" y="470" textAnchor="middle">
            {t("what you've told it")}
          </text>
        </svg>
      </div>
      <figcaption className={s.caption}>
        <ul className={s.crossings}>
          <li>
            <strong>{t("From the show into After Dark:")}</strong>{" "}
            {t(
              "a character's life on the show (its aired dates, or your own, and what it remembers of them), and, in a scene you step into, what you've told it in your chats.",
            )}
          </li>
          <li>
            <strong>{t("From After Dark back to the show:")}</strong>{" "}
            {t(
              "one short PG line after a night, like \"you spent the night together\". It shows in your own dates, texts and chats, and a night the character's maker runs becomes its line for everyone. Never the scene, its pictures or anything explicit.",
            )}
          </li>
          <li>
            <strong>{t("Inside After Dark:")}</strong>{" "}
            {t("what your nights leave a character (their recaps, the facts it noted, the scenes you stepped into) is yours alone, and is deleted with your account.")}
          </li>
        </ul>
      </figcaption>
    </figure>
  );
}
