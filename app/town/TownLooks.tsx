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

/** Rows of the picture under a standing figure's feet, for its shadow on the ground and the ring round the one chosen. */
const UNDER = 4;
/** The ground's own marks in the picture's colours: a figure's contact shadow, and the ring round whoever is in reach on the map. */
const SHADE = "hsl(264 50% 8% / 0.42)";
const RING = "hsl(326 90% 62%)";

/**
 * Every pixel of an ellipse round a figure's feet (the art's own pixels, a figure `w` wide whose soles are on row
 * `feet`), or of its outline only.
 */
function ellipse(w: number, feet: number, rx: number, ry: number, outline: boolean): [number, number][] {
  const cx = w / 2;
  const cy = feet + 0.5;
  const inside = (x: number, y: number, a: number, b: number) => ((x + 0.5 - cx) / a) ** 2 + ((y + 0.5 - cy) / b) ** 2 <= 1;
  const dots: [number, number][] = [];
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = 0; x < w; x++) if (inside(x, y, rx, ry) && !(outline && inside(x, y, rx - 1.2, ry - 1.2))) dots.push([x, y]);
  return dots;
}

/**
 * One small person, standing, or walking on the spot. Decorative: what it stands in is named in words. `ground`: on the
 * ground, as the sheet draws them, with their shadow under them and, round the one chosen (`ring`), the pink ring the
 * map draws round whoever you reach; it is UNDER of the picture's pixels taller for it.
 */
function Figure({ art, look, walks = false, ground = false, ring = false }: { art: Art; look: Look; walks?: boolean; ground?: boolean; ring?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const h = art.SPRITE_H + (ground ? UNDER : 0);
  useEffect(() => {
    const g = canvas.current?.getContext("2d");
    if (!g) return;
    const { SPRITE_W: w, SPRITE_H: tall } = art;
    const sheet = art.drawSheet(look);
    // Drawn once off the page, then each frame over the ground: putting the picture's pixels straight in would rub the
    // shadow out from under the figure.
    const picture = document.createElement("canvas");
    picture.width = sheet.w;
    picture.height = sheet.h;
    picture.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(sheet.data), sheet.w, sheet.h), 0, 0);
    // The soles are the picture's last row but one (lib/town-sprite.ts, the shoe at 37 and 38).
    const feet = tall - 2;
    const marks = ground ? [...ellipse(w, feet, 8, 2, false).map((d) => [...d, SHADE] as const), ...(ring ? ellipse(w, feet, w / 2 - 0.5, 3.6, true).map((d) => [...d, RING] as const) : [])] : [];
    const show = (frame: number) => {
      g.clearRect(0, 0, w, tall + (ground ? UNDER : 0));
      for (const [x, y, colour] of marks) {
        g.fillStyle = colour;
        g.fillRect(x, y, 1, 1);
      }
      g.drawImage(picture, frame * w, 0, w, tall, 0, 0, w, tall);
    };
    show(0);
    if (!walks || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let n = 0;
    const steps = setInterval(() => show(2 + (n++ % 4)), 150);
    return () => clearInterval(steps);
  }, [art, look, walks, ground, ring]);
  return <canvas ref={canvas} className={ground ? "town-person is-standing" : "town-person"} width={art.SPRITE_W} height={h} aria-hidden="true" />;
}

/** The small person somebody is on the map, where there is no painted picture of them to show (a local). */
export function TownPerson({ look }: { look: Look }) {
  const art = useTownArt();
  return art ? <Figure art={art} look={look} /> : null;
}

/**
 * The "Your figure" sheet's inside: the visitor's own characters first, the reason to have an account (or, without any,
 * the one line that says how to have one, straight under the title), then the figures anyone can walk the town as, each
 * drawn as it is on the map, standing on the town's paving. The one chosen walks on the spot, ringed as whoever you reach
 * on the map is.
 */
export default function TownLooks({ look, walkingAs, mine, signedIn, slug, onLook, onAs }: { look: string; walkingAs: string | null; mine: TownMe[]; signedIn: boolean; slug: string; onLook: (id: string) => void; onAs: (id: string) => void }) {
  const t = useT();
  const art = useTownArt();
  // A look kept from another visit that isn't offered any more is drawn as the first (TownWorldScene.ts).
  const chosen = art ? (art.VISITOR_LOOKS.find((v) => v.id === look) ?? art.VISITOR_LOOKS[0]).id : look;
  return (
    <div className="town-you-sheet">
      {mine.length > 0 ? (
        <>
          <h3 className="kicker">{t("Walk as one of your characters")}</h3>
          <div className="town-looks town-looks-mine">
            {mine.map((c) => {
              const on = walkingAs === c.id;
              return (
                <button key={c.id} type="button" className={`town-look${on ? " is-on" : ""}`} onClick={() => onAs(c.id)} aria-pressed={on}>
                  {art && <Figure art={art} look={c.look} walks={on} ground ring={on} />}
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
          <p className="muted small">{t("The cast will know who you are, and say so if the two of you have dated on the show.")}</p>
          <h3 className="kicker">{t("Or pick a look")}</h3>
        </>
      ) : (
        <p className="town-you-offer">
          {signedIn ? t("Make a character and you can walk the town as them.") : t("With a free account you can walk the town as your own character.")}{" "}
          <Link href={signedIn ? "/create" : `/account?next=${encodeURIComponent(`/town/${slug}`)}`}>{signedIn ? t("Make a character") : t("Make a free account →")}</Link>
        </p>
      )}
      <p className="muted small">{t("Pick a look. Nothing to buy. Your look and where you stand are remembered on this device. A conversation you start keeps where you met and who you walked as.")}</p>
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
                  <Figure art={art} look={v.look} walks={on} ground ring={on} />
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
