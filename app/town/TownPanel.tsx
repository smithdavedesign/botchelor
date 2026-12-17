"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { useT } from "@/app/I18nProvider";
import Sheet from "@/app/Sheet";
import { useOverlay } from "@/app/useOverlay";

type Props = {
  open: boolean;
  /**
   * The panel stands beside the map, for a screen that had room there when the conversation opened; without it, the
   * bottom sheet. Not to be changed while it is open: the two are different elements, so whatever is inside would start
   * again, with what was being typed, and any notice it was showing, gone.
   */
  docked: boolean;
  onClose: () => void;
  title: ReactNode;
  /** How much of the window the panel covers, in CSS pixels, each time that changes: 0 once it is gone. */
  onWidth: (px: number) => void;
  children: ReactNode;
};

/**
 * Talking to someone you walked up to (docs/PRDs/walkable-heartsease.md), in the place the screen has room for. On a
 * wide screen the conversation stands beside the map, down the right-hand side: the town stays in view and undimmed,
 * you can go on walking while you talk, and the camera keeps you in the middle of what is left (`onWidth` says how
 * much the panel took). On a narrower screen there is no beside, so it is the bottom sheet every other panel of the
 * town is (app/Sheet.tsx). Which of the two is settled as a conversation opens, and a tablet turned or a window resized
 * in the middle of one leaves it where it is.
 */
export default function TownPanel({ open, docked, onClose, title, onWidth, children }: Props) {
  if (!docked) {
    return (
      <Sheet open={open} onClose={onClose} title={title}>
        {children}
      </Sheet>
    );
  }
  if (!open) return null;
  return (
    <Beside onClose={onClose} title={title} onWidth={onWidth}>
      {children}
    </Beside>
  );
}

/**
 * The panel beside the map: a <dialog> that is open but not modal (`show()`, never `showModal()`), so nothing behind it
 * goes inert and the arrow keys still walk while focus is on the map. app/useOverlay.ts gives it what a modal gets from
 * the browser: focus moves in when it opens, and Escape closes it from wherever focus is (unless a sheet is open on top,
 * which takes the key first).
 */
function Beside({ onClose, title, onWidth, children }: Omit<Props, "open" | "docked">) {
  const t = useT();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const tell = useRef(onWidth);
  tell.current = onWidth;

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (!el.open) el.show();
    // Its width follows the window's (app/ux/town.css), so it is measured, and measured again.
    const measure = () => tell.current(el.offsetWidth);
    measure();
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    watch?.observe(el);
    return () => {
      watch?.disconnect();
      tell.current(0);
      el.close();
    };
  }, []);
  useOverlay(true, { root: dialog, onClose, outside: false, modal: false });

  return (
    <dialog ref={dialog} className="town-panel" aria-labelledby={`${id}-title`}>
      <div className="sheet-body">
        <div className="sheet-head">
          <h2 id={`${id}-title`}>{title}</h2>
          <button type="button" className="sheet-x" aria-label={t("Close")} onClick={onClose}>
            ×
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
