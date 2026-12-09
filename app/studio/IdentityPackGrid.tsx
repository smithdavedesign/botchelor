"use client";

import { useState, type ReactNode } from "react";
import { IDENTITY_VIEWS, type IdentityViewId } from "@/lib/studio/identity-views";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

type Pack = Partial<Record<IdentityViewId, { id: string; stale: boolean }>>;

/**
 * The identity pack (the creator suite; lib/studio/identity-views.ts), the same in both Studios: their eight views, each
 * drawn from the face they keep. Draw them all, the missing ones, or the ones picked (a tap on a view), each for its
 * share of the price. A view drawn from an earlier face says so and isn't used until it's drawn again.
 */
export default function IdentityPackGrid({
  pack,
  name,
  price,
  src,
  busy,
  onDraw,
  uses,
}: {
  pack: Pack;
  name: string;
  /** What drawing `views` of them costs, as words ("2 tokens", "free for admins"). */
  price: (views: number) => ReactNode;
  src: (id: string) => string;
  busy: boolean;
  onDraw: (views: IdentityViewId[]) => void;
  /** What the pack is for, in this Studio. */
  uses: string;
}) {
  const t = useT();
  const [picked, setPicked] = useState<IdentityViewId[]>([]);
  const missing = IDENTITY_VIEWS.filter((v) => !pack[v.id] || pack[v.id]!.stale).map((v) => v.id);
  const have = IDENTITY_VIEWS.length - missing.length;
  const toggle = (v: IdentityViewId) => setPicked((x) => (x.includes(v) ? x.filter((y) => y !== v) : [...x, v]));
  const draw = (views: IdentityViewId[]) => {
    setPicked([]);
    onDraw(views);
  };
  return (
    <section className="studio-identity-pack" aria-label={t("{name}'s identity pack", { name })}>
      <p className="studio-identity-head">
        <strong>{t("Identity pack")}</strong> <span className="muted small">{have ? t("{have} of {length} views", { have, length: IDENTITY_VIEWS.length }) : t("Not drawn yet")}</span>
      </p>
      <p className="muted small">{uses}</p>
      <ul className="studio-identity-grid">
        {IDENTITY_VIEWS.map((v) => {
          const view = pack[v.id];
          const on = picked.includes(v.id);
          return (
            <li key={v.id} className={`studio-identity-view${view?.stale ? " stale" : ""}${on ? " picked" : ""}`}>
              <button type="button" className="studio-identity-pick" aria-pressed={on} disabled={busy} onClick={() => toggle(v.id)} title={on ? t("Not this one") : t("Pick it to redraw")}>
                {view ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private, presigned media
                  <img src={src(view.id)} alt={`${name}, ${v.label.toLowerCase()}`} loading="lazy" />
                ) : (
                  <span className="studio-identity-empty" aria-hidden="true">
                    ＋
                  </span>
                )}
                <span className="studio-identity-label small">
                  {on ? "✓ " : ""}
                  {v.label}
                </span>
                {view?.stale && <span className="studio-identity-note small">{t("earlier face")}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="studio-identity-actions">
        {picked.length > 0 ? (
          <button type="button" className="primary small" disabled={busy} onClick={() => draw(picked)}>
            {fillNodes(t("Redraw {length} · {price}"), { length: picked.length, price: price(picked.length) })}
          </button>
        ) : missing.length === IDENTITY_VIEWS.length ? (
          <button type="button" className="primary small" disabled={busy} onClick={() => draw(missing)}>
            {fillNodes(t("Draw all {length} · {price}"), { length: IDENTITY_VIEWS.length, price: price(IDENTITY_VIEWS.length) })}
          </button>
        ) : missing.length > 0 ? (
          <button type="button" className="primary small" disabled={busy} onClick={() => draw(missing)}>
            {fillNodes(t("Draw the {x} still to do · {price}"), { x: missing.length === 1 ? t("one") : missing.length, price: price(missing.length) })}
          </button>
        ) : (
          <span className="muted small">{fillNodes(t("All {length} drawn. Tap a view to redraw it."), { length: IDENTITY_VIEWS.length })}</span>
        )}
        {busy && <span className="muted small">{t("Drawing… a minute or two.")}</span>}
      </div>
    </section>
  );
}
