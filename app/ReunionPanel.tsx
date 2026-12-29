import Link from "next/link";
import Avatar from "@/app/Avatar";
import AwardCard, { AgentMark } from "@/app/AwardCard";
import { showCrowd } from "@/lib/crowd-threshold";
import type { Reunion, ReunionChar } from "@/lib/reunion";
import { datesCount, endingLabel, yesesTail } from "@/lib/rules";
import { midSentence } from "@/lib/sentence-case";
import CharacterName from "@/app/CharacterName";
import Pager from "@/app/Pager";
import StageLegend from "@/app/StageLegend";
import { pageOf } from "@/lib/paging";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

export { AgentMark };

/** "Where they stand": this many couples a page. */
const COUPLES_PAGE = 10;
/** Shown before "Show all" (UX audit 2026-10-23: all 13 pairings were ~2,200px on a phone): couples, then confessionals. */
const COUPLES_SHOWN = 5;
const CONFESSIONALS_SHOWN = 3;

function Face({ c, size = 34 }: { c: ReunionChar; size?: number }) {
  return (
    <Link href={`/characters/${c.id}`} className="reunion-face">
      <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={size} />
    </Link>
  );
}

/**
 * The reunion special, on /reunion (Watch links it from one card): the season's awards, the couples board and
 * the shared confessional reel. Renders nothing until there's aired history to assemble, so an empty season
 * stays quiet. Data comes from lib/reunion.ts (getReunion).
 */
export default function ReunionPanel({
  reunion,
  heading = "h2",
  couplesPage = 1,
  couplesHref,
  hidden,
  season,
  insider = false,
  t = english,
}: {
  reunion: Reunion;
  /** The season it's for ("Season 2 · November 2026"), in the kicker; the Reunion is this season's (lib/reunion.ts). */
  season?: string;
  heading?: "h1" | "h2";
  /** The couples board's page, and where each page is (?couples=N on /reunion); without an href, it isn't paged. */
  couplesPage?: number;
  couplesHref?: (page: number) => string;
  /** The private characters among them (lib/directory.ts privateAmong): their names only, never linked. */
  hidden?: Set<string>;
  /** The viewer has a character (lib/crowd-threshold.ts): an award's vote count shows from 1; a stranger sees it for a crowd. */
  insider?: boolean;
  t?: T;
}) {
  const named = (c: ReunionChar) => ({ ...c, private: hidden?.has(c.id) ?? false });
  const Title = heading;
  const hasContent = reunion.couples.length > 0 || reunion.confessionals.length > 0 || reunion.awards.length > 0;
  if (!hasContent) return null;
  const couples = couplesHref ? pageOf(reunion.couples, couplesPage, COUPLES_PAGE) : { items: reunion.couples, page: 1, pages: 1 };
  // A row opens the couple's page with a tap anywhere on it (2026-10-31 UX audit: it only linked the two characters),
  // unless one of them is private: then it names them, unlinked, as before.
  const coupleRow = (couple: Reunion["couples"][number]) => {
    const open = !hidden?.has(couple.a.id) && !hidden?.has(couple.b.id);
    const [lo, hi] = couple.a.id < couple.b.id ? [couple.a, couple.b] : [couple.b, couple.a];
    return (
    <li key={`${couple.a.id}-${couple.b.id}`} className={`card reunion-couple${open ? " tap-card" : ""}`}>
      <span className="pair-faces" aria-hidden={open || undefined}>
        {open ? (
          <>
            <Avatar seed={couple.a.id} name={couple.a.name} hue={couple.a.hue} house={couple.a.house} portraitSrc={couple.a.portrait} size={34} decorative />
            <Avatar seed={couple.b.id} name={couple.b.name} hue={couple.b.hue} house={couple.b.house} portraitSrc={couple.b.portrait} size={34} decorative />
          </>
        ) : (
          <>
            <Face c={couple.a} />
            <Face c={couple.b} />
          </>
        )}
      </span>
      <div className="meta">
        <strong>
          {open ? (
            <Link className="stretch" href={`/couples/${lo.id}/${hi.id}`}>
              {couple.a.name} × {couple.b.name}
            </Link>
          ) : (
            <>
              <CharacterName character={named(couple.a)} avatar={false} /> × <CharacterName character={named(couple.b)} avatar={false} />
            </>
          )}
        </strong>{" "}
        {couple.stage && <span className="badge">{couple.stage}</span>} <AgentMark chars={[couple.a, couple.b]} t={t} />
        <p className="muted">
          {datesCount(couple.dates)}
          {yesesTail(couple.dates, couple.second_dates)}
          {/* Mid-sentence, so lower-case: "· last: a tenth date", not "A tenth date" (the 2026-11-22 audit). */}
          {couple.last_ending && t(" · last: {midSentence}", { midSentence: midSentence(endingLabel(couple.last_ending, couple.dates)) })}
        </p>
      </div>
      {open && (
        <span className="reunion-chevron" aria-hidden="true">
          ›
        </span>
      )}
    </li>
    );
  };
  const confessionalRow = (c: Reunion["confessionals"][number], i: number) => (
    <li key={`${c.episode_id}-${i}`} className="card reunion-confessional">
      <Face c={c.character} />
      <div>
        <p className="confessional">“{c.line}”</p>
        <p className="muted">
          <CharacterName character={named(c.character)} avatar={false} strong /> <AgentMark chars={[c.character]} t={t} /> · <Link href={`/episodes/${c.episode_id}`}>{t("see the date")}</Link>
        </p>
      </div>
    </li>
  );

  return (
    <section className="reunion-panel">
      <p className="kicker">{season ?? t("Season special")}</p>
      {/* A running season's page is "so far" (2026-11-16: "The Reunion" on night 16 read as if it were over). */}
      <Title>{season ? t("The season so far") : t("The Reunion")}</Title>
      <p className="muted reunion-stats">
        {season ? t("Awards, couples and confessionals as they stand") : t("The cast back under the lights")}. <strong>{reunion.stats.aired}</strong>{" "}{t("dates aired ·")}{" "}
        <strong>{reunion.stats.couples}</strong> {reunion.stats.couples === 1 ? t("pairing") : t("pairings")} ·{" "}
        <strong>{reunion.stats.second_dates}</strong>{" "}{t("ended in a yes to another")}
      </p>

      {reunion.awards.length > 0 && (
        <div className="boards">
          {reunion.awards.map((award) => (
            // "7 viewers called them…" only when the number is a crowd (or to an insider); else the countless words.
            <AwardCard key={award.title} award={award} line={award.count !== undefined && award.count_line && showCrowd(award.count, { insider }) ? award.count_line : award.detail} />
          ))}
        </div>
      )}

      {reunion.couples.length > 0 && (
        <>
          <h3 className="section" id="couples">
            {t("Where they stand")}
          </h3>
          <ul className="list">{couples.items.slice(0, COUPLES_SHOWN).map(coupleRow)}</ul>
          {couples.items.length > COUPLES_SHOWN && (
            // Later pages (?couples=N) open it: someone paging through wants them all.
            <details className="show-more ux-fold" open={couples.page > 1}>
              <summary>{fillNodes(t("Show {x} more"), { x: reunion.couples.length - COUPLES_SHOWN })}</summary>
              <ul className="list">{couples.items.slice(COUPLES_SHOWN).map(coupleRow)}</ul>
              {couplesHref && <Pager page={couples.page} pages={couples.pages} label={t("Couples pages")} href={couplesHref} scroll={false} />}
            </details>
          )}
          {couples.items.length <= COUPLES_SHOWN && couplesHref && <Pager page={couples.page} pages={couples.pages} label={t("Couples pages")} href={couplesHref} scroll={false} />}
          <StageLegend t={t} />
        </>
      )}

      {reunion.confessionals.length > 0 && (
        <>
          <h3 className="section">{t("The confessional reel")}</h3>
          <p className="muted">{t("The private reflections their creators chose to share.")}</p>
          <ul className="list">{reunion.confessionals.slice(0, CONFESSIONALS_SHOWN).map(confessionalRow)}</ul>
          {reunion.confessionals.length > CONFESSIONALS_SHOWN && (
            <details className="show-more ux-fold">
              <summary>{fillNodes(t("Show {x} more"), { x: reunion.confessionals.length - CONFESSIONALS_SHOWN })}</summary>
              <ul className="list">{reunion.confessionals.slice(CONFESSIONALS_SHOWN).map((c, i) => confessionalRow(c, i + CONFESSIONALS_SHOWN))}</ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
