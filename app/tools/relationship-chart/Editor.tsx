"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import type { Desk } from "@/lib/relationship-chart/desk";
import type { Look } from "@/lib/relationship-chart/draw";
import type { Hand } from "@/lib/relationship-chart/model";
import { faultsIn, sceneOf } from "@/lib/relationship-chart/scene";
import { classes, useDesk, useRoom } from "./Bits";
import Casts from "./Casts";
import styles from "./chart.module.css";
import { pictureIn } from "./crop";
import Dock from "./Dock";
import FaceDock from "./FaceDock";
import { useFaces } from "./faces";
import Feelings from "./Feelings";
import { idsIn, nextStandIn, personOf, TITLE, type Maker, type Open, type Room } from "./maker";
import NextCard, { type Leads } from "./NextCard";
import PairDock from "./PairDock";
import PasteList from "./PasteList";
import { reveal, useKeyboard } from "./reveal";
import { copied, savePicture } from "./save";
import { CropDock, PickDock, SavedDock } from "./SmallDocks";
import Stage from "./Stage";
import type { StageView } from "./stage-view";

const LOOKS: readonly Look[] = ["light", "night"];

/** The tools' signs, on a 24 × 24 grid. */
const TOOLS = {
  character: "M10 13a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM2.5 20.5c.6-3.6 3.6-5.6 7.5-5.6 1.5 0 2.9.3 4 .9M18.5 14.5v6M15.5 17.5h6",
  feeling: "M5 19 18 6M9.5 5.5H18.5V14.5",
  undo: "M8.5 13.5 4 9l4.5-4.5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  tidy: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18",
} as const;

function Tool({ sign, label, name, disabled, onClick }: { sign: keyof typeof TOOLS; label: string; name?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={classes(styles.plain, styles.tool)} aria-label={name} disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={TOOLS[sign]} />
      </svg>
      <span>{label}</span>
    </button>
  );
}

/** One line under the chart: what can be done right now. */
function Hint({ room, desk }: { room: Room; desk: Desk }) {
  const t = useT();
  const { guest, eye, carried, naming } = room;
  const { chart, M, ways } = desk;

  if (guest) {
    const followed = eye && personOf(chart, eye);

    return followed ? t("Only what has to do with {name}. Pick them again for everybody.", { name: followed.name }) : t("Pick a face to follow one character.");
  }

  if (carried) return t("Let go to put them there, or on a face to link them.");

  if (naming?.id === TITLE) return t("Type the title, then Enter.");

  if (naming) return nextStandIn(chart, naming.id) ? t("Type a name, then Enter for the next one.") : t("Type a name, then Enter.");

  // Only where faces were moved by hand can the lines be all over each other.
  const crossed = chart.hand && chart.ties.length > 5 ? faultsIn(sceneOf(chart, M, ways)).crossed : 0;

  return crossed > 3 ? t("Lines all over each other? Tidy up finds everybody a better place.") : t("Drag a face to move it, or onto another to link them.");
}

/** Which panel this is, so another one is a new one: it gets the focus, and the last one gives it back. */
const keyOf = (open: Open): string => `${open.type} ${idsIn(open).join(" ")}${open.type === "crop" ? open.image.src : ""}`;

/** Scrolls so that what's being worked on can be seen: with a panel open, and with a phone's keyboard up. */
function useInSight(view: { current: StageView | null }, { open, naming }: Room, tight: boolean, bar: { current: HTMLElement | null }) {
  const ids = naming ? [naming.id] : open ? idsIn(open) : [];
  const key = naming ? `name ${naming.id}` : open ? keyOf(open) : "";
  const latest = useRef(ids);
  latest.current = ids;
  const before = useRef(`${key}${tight}`);

  useEffect(() => {
    const now = `${key}${tight}`;

    // The picture that was just made is the whole of what's to be seen.
    if (before.current === now || key.startsWith("saved")) return;

    before.current = now;

    const timer = setTimeout(() => {
      const stage = view.current;

      if (stage) reveal(stage.placeOf([]), stage.placeOf(latest.current), { dock: document.querySelector("[data-chart-dock]"), tools: bar.current });
    }, 60);

    return () => clearTimeout(timer);
  }, [view, bar, key, tight]);
}

/** The chart, and everything to change it with. `children`: the page's heading, from the server. */
export default function Editor({ maker, hand, leads, count, children }: { maker: Maker; hand: Hand; leads: Leads; count: (event: string, props?: Readonly<Record<string, string | number>>) => void; children: ReactNode }) {
  const t = useT();
  const room = useRoom(maker);
  const desk = useDesk(maker);
  const { open, guest, look, toast } = room;
  const { chart, pictures, busy } = desk;
  const faces = useFaces(pictures);
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const view = useRef<StageView | null>(null);
  const files = useRef<HTMLInputElement>(null);
  /** Whose picture the file that's being picked is. */
  const whose = useRef<string | null>(null);
  /** The address of the last picture made or picked, let go of when the next one comes. */
  const last = useRef<string | null>(null);
  const [typing, setTyping] = useState(false);
  const tight = useKeyboard(root);
  const wasOpen = useRef(false);
  const size = { people: chart.people.length, feelings: chart.ties.length };
  useInSight(view, room, tight, bar);

  useEffect(() => {
    wasOpen.current = open !== null;
  }, [open]);

  // A phone's toast stands right over the tools, wherever they are; at the foot when they're out of sight.
  useLayoutEffect(() => {
    if (!toast || !bar.current) return;

    const { top } = bar.current.getBoundingClientRect();
    root.current?.style.setProperty("--over", `${top > 0 ? Math.max(0, window.innerHeight - top) : 0}px`);
  }, [toast]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typed = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

      if (typed || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== "z") return;

      e.preventDefault();
      maker.undo();
    };

    window.addEventListener("keydown", key);

    return () => window.removeEventListener("keydown", key);
  }, [maker]);

  const keep = (url: string) => {
    if (last.current) URL.revokeObjectURL(last.current);

    last.current = url;
  };

  const pickPicture = (id: string) => {
    whose.current = id;
    files.current?.click();
  };

  const picked = async (e: ChangeEvent<HTMLInputElement>) => {
    const { files: chosen } = e.currentTarget;
    const [file] = chosen ?? [];
    const id = whose.current;
    // The same file again is a choice too.
    e.currentTarget.value = "";

    if (!file || !id) return;

    const found = await pictureIn(file);

    if (!found) return maker.tell(t("This browser can't open that file as a picture. Try a JPG or a PNG."));

    keep(found.image.src);
    maker.setPicture(id, found.first);
    maker.open({ type: "crop", id, image: found.image });
  };

  const save = async () => {
    maker.commitName();
    const made = await savePicture(maker.desk.get(), hand, look, faces);
    keep(made.url);
    maker.open({ type: "saved", ...made });
    count("chart_saved", { how: made.how, look, ...size });
  };

  const copyLink = async () => {
    const link = `${window.location.origin}${window.location.pathname}${maker.toLink()}`;

    if (!(await copied(link))) return maker.tell(t("This browser wouldn't copy the link."));

    maker.tell(Object.keys(pictures).length ? t("Link copied. The pictures stay here, so it shows initials.") : t("Link copied."));
    count("chart_link", size);
  };

  const nameOf = (id: string | null) => (id ? personOf(chart, id)?.name : undefined) ?? "";

  const labelOf = (what: Open): string => {
    switch (what.type) {
      case "face":
        return nameOf(what.id);
      case "pair":
        return t("{one} and {other}", { one: nameOf(what.a), other: nameOf(what.b) });
      case "pick":
        return t("Add a feeling");
      case "crop":
        return t("{name}'s picture", { name: nameOf(what.id) });
      case "saved":
        return t("Your picture");
    }
  };

  const contents = (what: Open): ReactNode => {
    switch (what.type) {
      case "face":
        return <FaceDock maker={maker} id={what.id} onPicture={pickPicture} />;
      case "pair":
        return <PairDock maker={maker} a={what.a} b={what.b} back={what.back} onTyping={setTyping} />;
      case "pick":
        return <PickDock who={what.from && nameOf(what.from)} onCancel={() => maker.open(null)} />;
      case "crop":
        return <CropDock maker={maker} id={what.id} image={what.image} name={nameOf(what.id)} onOther={() => pickPicture(what.id)} />;
      case "saved":
        return <SavedDock url={what.url} name={what.name} how={what.how} title={chart.title} onCopyLink={() => void copyLink()} onDone={() => maker.open(null)} />;
    }
  };

  return (
    // Names and feelings are somebody's story: nothing in here is counted by its label (app/engagement.ts).
    <div ref={root} className={styles.maker} data-private="">
      {children}
      {guest ? (
        <div className={styles.guest}>
          <p>
            <strong>{t("A chart somebody sent you.")}</strong> {t("Changing it makes a copy for you.")}
          </p>
          <div className={classes(styles.row, styles.wrap)}>
            <button type="button" onClick={() => maker.takeOver()}>
              {t("Change it")}
            </button>
            <button type="button" className="secondary" onClick={() => maker.goHome()}>
              {room.mine ? t("Back to mine") : t("Make my own")}
            </button>
          </div>
        </div>
      ) : (
        <Casts chosen={desk.cast} onChoose={(id) => void maker.startFrom(id)} />
      )}

      <div className={styles.stageArea}>
        <Stage maker={maker} hand={hand} room={room} desk={desk} faces={faces} view={view} />
        <p className={styles.hint}>
          <Hint room={room} desk={desk} />
        </p>
      </div>

      <div className={styles.side}>
        <div ref={bar} className={styles.bar} role="group" aria-label={t("Chart tools")}>
          {!guest && (
            <>
              {/* At once, so a phone's keyboard comes up for the new name. */}
              <Tool sign="character" label={t("Character")} name={t("Add a character")} onClick={() => flushSync(() => maker.add())} />
              <Tool sign="feeling" label={t("Feeling")} name={t("Add a feeling")} disabled={chart.people.length < 2} onClick={() => maker.open({ type: "pick", from: null })} />
              <Tool sign="undo" label={t("Undo")} disabled={!desk.canUndo} onClick={() => maker.undo()} />
              <Tool sign="tidy" label={t("Tidy up")} disabled={busy} onClick={() => void maker.tidyUp()} />
            </>
          )}
          <button type="button" className={styles.save} data-chart-save="" onClick={() => void save()}>
            <span className={styles.short}>{t("Save")}</span>
            <span className={styles.long}>{t("Save picture")}</span>
          </button>
        </div>

        <div className={styles.under}>
          <div className={styles.looks} role="group" aria-label={t("The picture's colours")}>
            {LOOKS.map((one) => (
              <button key={one} type="button" className={styles.plain} aria-pressed={look === one} onClick={() => maker.setLook(one)}>
                {one === "light" ? t("Light") : t("Night")}
              </button>
            ))}
          </div>
          <button type="button" className="link-button" onClick={() => void copyLink()}>
            {t("Copy link")}
          </button>
          {!guest && (
            <button type="button" className="link-button" onClick={() => void maker.startAgain()}>
              {t("Start again")}
            </button>
          )}
        </div>
        {!guest && room.aside && (
          <p className="muted small">
            {fillNodes(t("Your chart from before is kept. {back}"), {
              back: (
                <button type="button" className="link-button" onClick={() => maker.swap()}>
                  {t("Open that one")}
                </button>
              ),
            })}
          </p>
        )}

        {open && (
          <Dock key={keyOf(open)} label={labelOf(open)} still={wasOpen.current} typing={typing && tight} onClose={() => maker.open(null)}>
            {contents(open)}
          </Dock>
        )}

        {!guest && <NextCard chart={chart} leads={leads} onLeave={(to) => count("chart_next", { to })} />}
        <Feelings maker={maker} chart={chart} guest={guest} />
        {!guest && (
          <PasteList
            maker={maker}
            onDrawn={() => {
              const stage = view.current?.placeOf([]);

              if (stage) reveal(stage, stage, { dock: null, tools: bar.current });
            }}
          />
        )}
      </div>

      <div className={classes(styles.toast, open !== null && styles.high)} role="status">
        {toast && (
          <div>
            <p>{toast.text}</p>
            {toast.undo && (
              <button type="button" className={styles.plain} onClick={() => maker.undo()}>
                {t("Undo")}
              </button>
            )}
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {room.said}
      </p>
      <input ref={files} type="file" accept="image/*" hidden onChange={(e) => void picked(e)} />
    </div>
  );
}
