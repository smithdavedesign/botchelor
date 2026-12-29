"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "@/app/I18nProvider";
import { classes, vars } from "./Bits";
import styles from "./chart.module.css";
import { CLOSEST, cutOut, firstCut, heldTo, sideOf, type Cut } from "./crop";
import { KEYS, type Maker, type Open } from "./maker";
import { download } from "./save";

/** "Add a feeling": whose, then about whom. The faces on the chart are the answer. */
export function PickDock({ who, onCancel }: { who: string | null; onCancel: () => void }) {
  const t = useT();

  return (
    <div className={styles.row}>
      <p className={styles.grow} role="status">
        <strong>{who ? t("{name} feels something about…", { name: who }) : t("Who feels something?")}</strong> {who ? t("Pick another face.") : t("Pick a face.")}
      </p>
      <button type="button" className="secondary small" onClick={onCancel}>
        {t("Cancel")}
      </button>
    </div>
  );
}

/** The picture under a round window, moved and brought closer until the face is in it. The chart follows. */
export function CropDock({ maker, id, image, name, onOther }: { maker: Maker; id: string; image: HTMLImageElement; name: string; onOther: () => void }) {
  const t = useT();
  const [cut, setCut] = useState(() => firstCut(image));
  const grip = useRef<{ x: number; y: number; from: Cut } | null>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);

  const change = (next: Partial<Cut>) => {
    const now = heldTo(image, { ...cut, ...next });
    setCut(now);
    clearTimeout(waiting.current);
    // Once the moving stops, and also when the panel closes before that.
    waiting.current = setTimeout(() => maker.setPicture(id, cutOut(image, now)), 120);
  };

  const side = sideOf(image, cut);

  const place = vars({
    "--w": `${(image.naturalWidth / side) * 100}%`,
    "--x": `${50 - (cut.x / side) * 100}%`,
    "--y": `${50 - (cut.y / side) * 100}%`,
  });

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (!grip.current) return;

    const { x, y, from } = grip.current;
    const scale = side / e.currentTarget.clientWidth;
    change({ x: from.x - (e.clientX - x) * scale, y: from.y - (e.clientY - y) * scale });
  };

  const letGo = () => {
    grip.current = null;
  };

  const nudge = (e: KeyboardEvent) => {
    const step = KEYS.get(e.key);

    if (!step) return;

    e.preventDefault();
    change({ x: cut.x + step[0] * side * 0.05, y: cut.y + step[1] * side * 0.05 });
  };

  return (
    <>
      <div className={styles.crop}>
        <div
          className={styles.window}
          role="img"
          aria-label={t("{name}'s picture. The arrow keys move it.", { name })}
          tabIndex={0}
          onPointerDown={(e) => {
            grip.current = { x: e.clientX, y: e.clientY, from: cut };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={drag}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onKeyDown={nudge}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture from this device, never uploaded */}
          <img src={image.src} alt="" style={place} draggable={false} />
        </div>
        <div className={styles.grow}>
          <p>{t("Drag it so the face is in the middle.")}</p>
          <label>
            {t("Closer")}
            <input type="range" min={1} max={CLOSEST} step={0.02} value={cut.zoom} onChange={(e) => change({ zoom: Number(e.currentTarget.value) })} />
          </label>
          <div className={styles.row}>
            <button type="button" className="small" onClick={() => maker.open(null)}>
              {t("That's it")}
            </button>
            <button type="button" className="link-button" onClick={onOther}>
              {t("Another")}
            </button>
          </div>
        </div>
      </div>
      <p className={styles.note}>{t("A picture stays on this device. It's never uploaded, and never in the link.")}</p>
    </>
  );
}

/** The picture, made: to look at, to save again, or to press and hold where a browser won't save it by itself. */
export function SavedDock({ url, name, how, title, onCopyLink, onDone }: Pick<Extract<Open, { type: "saved" }>, "url" | "name" | "how"> & { title: string; onCopyLink: () => void; onDone: () => void }) {
  const t = useT();

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- made on this device a moment ago */}
      <img className={styles.shot} src={url} alt={title ? t("The picture of {title}", { title }) : t("The picture of your chart")} width={1600} height={2000} />
      <p className={styles.note}>
        {how === "saved" ? t("Your picture is in your downloads. If it isn't, press and hold this one to save it.") : t("You can also press and hold the picture to save it.")}
      </p>
      <div className={styles.foot}>
        <button type="button" className="secondary small" onClick={() => download(url, name)}>
          {t("Save again")}
        </button>
        <button type="button" className="link-button" onClick={onCopyLink}>
          {t("Copy the link")}
        </button>
        <button type="button" className={classes("small", styles.last)} onClick={onDone}>
          {t("Done")}
        </button>
      </div>
    </>
  );
}
