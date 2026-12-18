"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useT } from "@/app/I18nProvider";
import { msg } from "@/lib/i18n/translate";
import type { Look } from "@/lib/town-sprite";
import type { TownMe } from "./TownStreet";

type Art = typeof import("@/lib/town-sprite");

/**
 * Who each of the figures anyone can walk as is, in words, by its id (lib/town-sprite.ts VISITOR_LOOKS): a picture says
 * nothing to a screen reader, and "Look 7" says no more. Hair, clothes and skin, since those are what somebody picks one
 * by. tests/town-looks.test.ts keeps the words and the pictures in step.
 */
export const VISITOR_LOOK_NAMES: Readonly<Record<string, string>> = {
  coral: msg("Long brown hair, coral coat, light skin"),
  teal: msg("Dark tousled hair, teal jacket, tan skin"),
  violet: msg("Black braids, violet blazer, dark skin"),
  amber: msg("Red hair and beard, mustard jumper, light skin"),
  sky: msg("Blonde plait, blue sundress, light skin"),
  cobalt: msg("Short black hair, blue striped top, light skin"),
  denim: msg("Afro, denim jacket, dark skin"),
  clay: msg("Bald with a beard, cream jumper, dark skin"),
  jade: msg("Aqua hijab, plum coat, olive skin"),
  fern: msg("Brown hair and glasses, green hoodie, light skin"),
  cherry: msg("Black hair with a fringe, red dress, olive skin"),
  moss: msg("Locs and a goatee, green coat, brown skin"),
  pearl: msg("Silver bob and red glasses, pink cardigan, tan skin"),
  navy: msg("Silver hair, moustache and glasses, navy blazer, tan skin"),
  mint: msg("Hair in a puff, aqua sleeveless top, brown skin"),
  wheat: msg("Short dark hair and a goatee, white tee, tan skin"),
  lilac: msg("Silver curls, lilac cardigan, light skin"),
  ink: msg("Pink hair, black jacket, light skin"),
};

/**
 * What draws the town's small people (lib/town-sprite.ts), once it is here: the map's picture brings it along, so it is
 * never part of the page's own script. Null until then; false when it couldn't be fetched.
 */
function useTownArt(): Art | null | false {
  const [art, setArt] = useState<Art | null | false>(null);
  useEffect(() => {
    let gone = false;
    import("@/lib/town-sprite").then(
      (m) => !gone && setArt(m),
      () => !gone && setArt(false),
    );
    return () => {
      gone = true;
    };
  }, []);
  return art;
}

/** One small person, standing, or walking on the spot. Decorative: what it stands in is named in words. */
function Figure({ art, look, walks = false }: { art: Art; look: Look; walks?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = canvas.current?.getContext("2d");
    if (!g) return;
    const { SPRITE_W: w, SPRITE_H: h } = art;
    const sheet = art.drawSheet(look);
    const picture = new ImageData(new Uint8ClampedArray(sheet.data), sheet.w, sheet.h);
    const show = (frame: number) => g.putImageData(picture, -frame * w, 0, frame * w, 0, w, h);
    show(0);
    if (!walks || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let n = 0;
    const steps = setInterval(() => show(2 + (n++ % 4)), 150);
    return () => clearInterval(steps);
  }, [art, look, walks]);
  return <canvas ref={canvas} className="town-person" width={art.SPRITE_W} height={art.SPRITE_H} aria-hidden="true" />;
}

/** The small person somebody is on the map, where there is no painted picture of them to show (a local). */
export function TownPerson({ look }: { look: Look }) {
  const art = useTownArt();
  return art ? <Figure art={art} look={look} /> : null;
}

/**
 * The "Your figure" sheet's inside: the figures anyone can walk the town as, each drawn as it is on the map, then the
 * visitor's own characters. The one chosen walks on the spot.
 */
export default function TownLooks({ look, walkingAs, mine, signedIn, slug, onLook, onAs }: { look: string; walkingAs: string | null; mine: TownMe[]; signedIn: boolean; slug: string; onLook: (id: string) => void; onAs: (id: string) => void }) {
  const t = useT();
  const art = useTownArt();
  // A look kept from another visit that isn't offered any more is drawn as the first (TownWorldScene.ts).
  const chosen = art ? (art.VISITOR_LOOKS.find((v) => v.id === look) ?? art.VISITOR_LOOKS[0]).id : look;
  return (
    <div className="town-you-sheet">
      <p className="muted small">{t("Pick a look. Nothing to buy. Your look and where you stand are kept on this device only.")}</p>
      {art === false ? (
        <p role="alert">{t("That didn't load. Close this and open it again.")}</p>
      ) : (
        <div className={`town-looks${art ? "" : " is-waiting"}`}>
          {art &&
            art.VISITOR_LOOKS.map((v, i) => {
              const on = !walkingAs && chosen === v.id;
              // A look the art has and this list hasn't yet still has a name to press, if only a number.
              const name = VISITOR_LOOK_NAMES[v.id] ? t(VISITOR_LOOK_NAMES[v.id]) : t("Look {n}", { n: i + 1 });
              return (
                <button key={v.id} type="button" className={`town-look${on ? " is-on" : ""}`} onClick={() => onLook(v.id)} aria-pressed={on} aria-label={name}>
                  <Figure art={art} look={v.look} walks={on} />
                </button>
              );
            })}
        </div>
      )}
      {mine.length > 0 ? (
        <>
          <h3 className="kicker">{t("Or walk as one of your characters")}</h3>
          <div className="town-looks town-looks-mine">
            {mine.map((c) => {
              const on = walkingAs === c.id;
              return (
                <button key={c.id} type="button" className={`town-look${on ? " is-on" : ""}`} onClick={() => onAs(c.id)} aria-pressed={on}>
                  {art && <Figure art={art} look={c.look} walks={on} />}
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
          <p className="muted small">{t("The cast will know who you are, and say so if the two of you have dated on the show.")}</p>
        </>
      ) : (
        <p className="muted small">
          {signedIn ? t("Make a character and you can walk the town as them.") : t("With a free account you can walk the town as your own character.")}{" "}
          <Link href={signedIn ? "/create" : `/account?next=${encodeURIComponent(`/town/${slug}`)}`}>{signedIn ? t("Make a character") : t("Make a free account →")}</Link>
        </p>
      )}
    </div>
  );
}
