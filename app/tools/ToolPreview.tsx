import type { CSSProperties } from "react";
import CountUp from "@/app/motion/CountUp";
import { CHEMISTRY_EXAMPLE, chemistryTest } from "@/lib/chemistry-test";
import { IN_ENGLISH, type Words } from "@/lib/i18n/words";
import { OC_NAMES_PATH, ocNames } from "@/lib/oc-names";
import { OC_QUESTIONS, OC_QUESTIONS_PATH } from "@/lib/oc-questions";
import { PLACE_NAMES_PATH, placeNames } from "@/lib/place-names";
import { TROPES_PATH, tropes } from "@/lib/relationship-tropes";
import { characterPortrait, portraitAt } from "@/lib/portraits";
import { EXAMPLE_SIZE, examplePicture } from "@/lib/relationship-chart/example";
import { firstName, randomShip } from "@/lib/random-ship";
import { ENDING_LABELS } from "@/lib/rules";
import { shipNames } from "@/lib/ship-names";
import { RELATIONSHIP_CHART_PATH } from "@/lib/tool-paths";
import { CHEMISTRY_TOOL_PATH, RANDOM_OC_TOOL_PATH, RANDOM_SHIP_TOOL_PATH, SHIP_TOOL_PATH } from "@/lib/tools";

/** The three house faces the random generator's preview fans out (reviewed PG portraits). */
const FAN = ["house-juniper", "house-dex", "house-nell"];

/** How many ship names the ship preview turns through. */
const SHIP_TURNS = 4;

/**
 * What each free tool makes, shown on its own card on /tools (pass 2 of the 2026-11-20 visual pop audit): a fanned hand
 * of characters, a few names, a few places, a question, ship names turning over, a random pair's ship, a few tropes, a finished
 * chart, the example chemistry score filling. Every one is the tool's real output for a fixed input (the tools are deterministic: lib/tools.ts), never
 * made up for the picture. Decorative beside the card's words, so hidden from screen readers; complete at rest, and
 * still under reduced motion. Names are names in every language; a question, a trope and the ending are in `words`.
 */
export default function ToolPreview({ path, words: { t, locale } = IN_ENGLISH }: { path: string; words?: Words }) {
  if (path === RANDOM_OC_TOOL_PATH) {
    return (
      <div className="tool-preview tool-fan" aria-hidden="true">
        {FAN.map((id) => {
          const src = portraitAt(characterPortrait(id), 72);

          // eslint-disable-next-line @next/next/no-img-element -- a static public asset, reviewed and committed
          return src ? <img key={id} src={src} alt="" width={72} height={96} loading="lazy" decoding="async" /> : null;
        })}
      </div>
    );
  }

  if (path === OC_NAMES_PATH) {
    return (
      <ul className="tool-preview tool-names" aria-hidden="true">
        {ocNames({ style: null }).slice(0, 3).map((n) => (
          <li key={n.name}>{n.name}</li>
        ))}
      </ul>
    );
  }

  if (path === PLACE_NAMES_PATH) {
    return (
      <ul className="tool-preview tool-names" aria-hidden="true">
        {placeNames({ style: null }).slice(0, 3).map((p) => (
          <li key={p.name}>{p.name}</li>
        ))}
      </ul>
    );
  }

  if (path === TROPES_PATH) {
    return (
      <ul className="tool-preview tool-names" aria-hidden="true">
        {tropes({}).slice(0, 3).map((tr) => (
          <li key={tr.id}>{t(tr.name)}</li>
        ))}
      </ul>
    );
  }

  if (path === OC_QUESTIONS_PATH) {
    return (
      <p className="tool-preview tool-question" aria-hidden="true">
        {t(OC_QUESTIONS[0].text)}
      </p>
    );
  }

  if (path === SHIP_TOOL_PATH) {
    const names = shipNames("juniper", "dex").slice(0, SHIP_TURNS).map((n) => n.name);

    if (!names.length) return null;

    // The reel's turns are written for SHIP_TURNS names (globals.css tool-ship-turn); fewer, and the best one stands still.
    if (names.length < SHIP_TURNS) names.splice(1);

    return (
      <div className="tool-preview tool-ship" aria-hidden="true">
        {/* i18n-ok: two names */}
        <span className="tool-ship-pair">Juniper × Dex</span>
        <span className="tool-ship-window">
          <span className={names.length > 1 ? "tool-ship-reel" : undefined} style={{ "--turns": names.length } as CSSProperties}>
            {(names.length > 1 ? [...names, names[0]] : names).map((n, i) => (
              <span key={`${n}-${i}`}>{n}</span>
            ))}
          </span>
        </span>
      </div>
    );
  }

  if (path === RANDOM_SHIP_TOOL_PATH) {
    // The first pair the tool makes from its own characters alone (lib/random-ship.ts; the page adds the show's cast).
    const ship = randomShip(1);
    const [a, b] = [ship.a, ship.b].map((s) => firstName(s.kind === "cast" ? s.cast.name : s.oc.name));
    const top = ship.ships[0]?.name;

    return (
      <div className="tool-preview tool-ship" aria-hidden="true">
        <span className="tool-ship-pair">{`${a} × ${b}`}</span>
        {top && <span className="tool-ship-window">{top}</span>}
        <span className="tool-chem-track">
          <span className="fill-in" style={{ width: `${ship.chemistry.score}%` }} />
        </span>
      </div>
    );
  }

  if (path === RELATIONSHIP_CHART_PATH) {
    return (
      <div className="tool-preview tool-chart" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static public asset, drawn by the maker and committed */}
        <img src={examplePicture(locale)} alt="" {...EXAMPLE_SIZE} loading="lazy" decoding="async" />
      </div>
    );
  }

  if (path === CHEMISTRY_TOOL_PATH) {
    const result = chemistryTest(...CHEMISTRY_EXAMPLE);

    return (
      <div className="tool-preview tool-chem" aria-hidden="true">
        {/* i18n-ok: two names */}
        <span className="tool-chem-pair">Juniper × Dex</span>
        <strong className="tool-chem-score">
          <CountUp value={result.score} />
          <small>/100</small>
        </strong>
        <span className="tool-chem-track">
          <span className="fill-in" style={{ width: `${result.score}%` }} />
        </span>
        <span className="tool-chem-ending">{t(ENDING_LABELS[result.ending])}</span>
      </div>
    );
  }

  return null;
}
