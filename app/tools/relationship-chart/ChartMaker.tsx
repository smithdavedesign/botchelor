"use client";

import { useEffect, useState, type ReactNode } from "react";
import { queueEvent } from "@/app/engagement";
import { useWords } from "@/app/I18nProvider";
import type { T } from "@/lib/i18n/translate";
import { wordsOf } from "@/lib/relationship-chart/list";
import type { Hand } from "@/lib/relationship-chart/model";
import { FONT } from "@/lib/relationship-chart/sizes";
import styles from "./chart.module.css";
import Editor from "./Editor";
import { Maker } from "./maker";
import type { Leads } from "./NextCard";
import { Shelf } from "./shelf";

/** The page waits this long for its letters, and then measures with whatever it has. */
const LETTERS_MS = 2500;

/** Letters the site's own fonts are asked for before the first name is measured. */
const SAMPLE = "Aaéñ";

type Ruler = Hand & { /** Another font is there now, so nothing measured before holds. */ forget: () => void };

/** Measures and words as this page has them: its own fonts, on a canvas nobody sees. */
function rulerFor(t: T): Ruler {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const known = new Map<string, number>();
  // The site's own family and not what stands behind it: FONT says what comes next, so kana look the same on the page
  // and in the saved picture, whose canvas knows no language.
  const family = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).split(",")[0].trim();

  return {
    display: family("--font-display"),
    body: family("--font-body"),
    says: (tie) => wordsOf(tie, t),
    width(text, font) {
      const key = `${font}|${text}`;
      const measured = known.get(key);

      if (measured !== undefined) return measured;

      ctx.font = font;
      const { width } = ctx.measureText(text);
      known.set(key, width);

      return width;
    },
    forget: () => known.clear(),
  };
}

async function lettersHere(hand: Hand): Promise<void> {
  const fonts = [FONT.title(hand, 60), FONT.name(hand, 60), FONT.words(hand, 40)];

  await Promise.race([
    // One that can't be had is done without: the next font in the row is there.
    Promise.allSettled(fonts.map((font) => document.fonts.load(font, SAMPLE))),
    new Promise((go) => setTimeout(go, LETTERS_MS)),
  ]);
}

/** Lets the page draw a frame. One nobody looks at draws none, so it isn't waited for long. */
const breathe = (): Promise<void> =>
  new Promise((go) => {
    const late = setTimeout(go, 100);

    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(late);
        go();
      }),
    );
  });

/** Where this browser keeps things, or null where it gives a page nothing of the kind. */
function storeHere(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const isDark = (): boolean => {
  const { theme } = document.documentElement.dataset;

  return theme ? theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
};

const count = (event: string, props?: Readonly<Record<string, string | number>>) => queueEvent(event, props);

/** The page's frame while its letters arrive, and for a crawler: as big as what takes its place. */
function Waiting({ children }: { children: ReactNode }) {
  return (
    <div className={styles.maker} aria-busy="true">
      {children}
      <div className={styles.casts} />
      <div className={styles.stageArea}>
        <div className={styles.stage} />
        <p className={styles.hint} />
      </div>
      <div className={styles.side} />
    </div>
  );
}

/**
 * The relationship chart maker. Everything on it stays in the browser: what a chart holds is kept there (./shelf.ts), a
 * link carries it behind the `#`, which no server is sent, and the picture is drawn on the device.
 */
export default function ChartMaker({ leads, children }: { leads: Leads; children: ReactNode }) {
  const { t, locale } = useWords();
  const [made, setMade] = useState<{ maker: Maker; hand: Hand } | null>(null);

  useEffect(() => {
    let gone = false;
    let maker: Maker | null = null;
    const hand = rulerFor(t);
    const reader = { t, locale };

    const open = async () => {
      await lettersHere(hand);

      if (gone) return;

      hand.forget();

      maker = new Maker({
        hand,
        reader,
        shelf: new Shelf(storeHere(), reader),
        hash: window.location.hash,
        look: isDark() ? "night" : "light",
        breathe,
        count,
        leaveLink: () => window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search),
      });

      setMade({ maker, hand });
    };

    const remeasure = () => {
      hand.forget();
      maker?.desk.remeasure();
    };

    const visit = () => maker?.visit(window.location.hash);
    const keep = () => maker?.keepNow();

    const hide = () => {
      if (document.hidden) keep();
    };

    void open();
    document.fonts.addEventListener("loadingdone", remeasure);
    window.addEventListener("hashchange", visit);
    window.addEventListener("pagehide", keep);
    document.addEventListener("visibilitychange", hide);

    return () => {
      gone = true;
      maker?.stop();
      document.fonts.removeEventListener("loadingdone", remeasure);
      window.removeEventListener("hashchange", visit);
      window.removeEventListener("pagehide", keep);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [t, locale]);

  if (!made) return <Waiting>{children}</Waiting>;

  return (
    <Editor maker={made.maker} hand={made.hand} leads={leads} count={count}>
      {children}
    </Editor>
  );
}
