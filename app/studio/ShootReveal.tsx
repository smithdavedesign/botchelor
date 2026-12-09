"use client";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/**
 * A bigger shoot as it lands (the creator suite; lib/adult/studio.ts advanceShoot): a slot for every picture asked, each
 * one developing in as it's kept, how many so far, and a bar. Pictures fade in, never blur in (discreet mode's blur stays
 * as it is), and reduced motion keeps them still.
 */
export default function ShootReveal({ asked, made, pictures, src, label, started }: { asked: number; made: number; pictures: string[]; src: (id: string) => string; label: string; started: string }) {
  const t = useT();
  const minutes = Math.max(0, Math.round((Date.now() - new Date(started).getTime()) / 60_000));
  return (
    <section className="studio-reveal card" aria-label={t("{label}: {made} of {asked}", { label, made, asked })}>
      <p className="studio-reveal-head">
        <strong>{label}</strong>{" "}
        <span className="muted small" role="status" aria-live="polite">
          {fillNodes(t("{made} of {asked} so far{x} · you can leave and come back"), { made, asked, x: minutes ? t(" · {minutes} min", { minutes }) : "" })}
        </span>
      </p>
      <div className="studio-reveal-bar" aria-hidden="true">
        <span style={{ width: `${Math.round((100 * made) / Math.max(1, asked))}%` }} />
      </div>
      <ul className="studio-reveal-grid">
        {Array.from({ length: asked }, (_, i) => {
          const id = pictures[i];
          return (
            <li key={id ?? `slot-${i}`}>
              {id ? (
                // eslint-disable-next-line @next/next/no-img-element -- private, presigned media
                <img className="studio-develop" src={src(id)} alt={t("{label}, picture {x}", { label, x: i + 1 })} loading="lazy" />
              ) : (
                <span className="studio-skeleton" aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
