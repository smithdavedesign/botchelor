import Link from "next/link";
import Avatar from "./Avatar";
import { rightSide } from "./chat-sides";
import ReportScene from "./house/ReportScene";
import type { HouseSceneView } from "@/lib/house-scenes";
import { houseCamTime, houseRoomBackground } from "@/lib/house-rooms";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

const dayWords = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One scene from the show's house (lib/house-scenes.ts), as a transcript with the cast's faces: where it is, who is
 * in it, which aired date they are talking about, and the lines. Only ever about what has aired. A confrontation or
 * a challenge (lib/house-conflict.ts) is headed by who is in it and closes on its result. `lead`: today's
 * scene on /house, with the page's h1 above it, so its heading is an h2 either way; an earlier scene is quieter.
 */
export default function HouseScene({ scene, lead = false, report = true, t = english }: { scene: HouseSceneView; lead?: boolean; report?: boolean; t?: T }) {
  const headId = `scene-head-${scene.id}`;
  // A back-and-forth, each voice on its own side (app/chat-sides.ts).
  const right = rightSide(scene.lines.map((l) => l.id));
  return (
    <section id={`scene-${scene.id}`} className={`card house-scene${lead ? " house-scene-lead" : ""}`} aria-labelledby={headId} data-track-area="house-scene">
      <p className="kicker">
        {scene.code ? `${scene.code.replace("S", "Season ").replace(" · ", ", ")} · ` : ""}
        {dayWords(scene.day)}
      </p>
      <h2 id={headId}>
        {scene.result?.kind === "confrontation"
          ? t("{a} and {b} have it out", { a: scene.result.a, b: scene.result.b })
          : scene.result?.kind === "challenge"
            ? scene.result.title
            : capital(scene.place.label)}
      </h2>
      <p className="muted small house-scene-about">
        {scene.result ? `${capital(scene.place.at)}, ${scene.place.when}.` : `${capital(scene.place.when)}.`}{" "}
        {scene.about.length > 0 && (
          <>
            {t("On the table:")}{" "}
            {scene.about.map((d, i) => (
              <span key={d.episode_id}>
                {i > 0 && t(" and ")}
                <Link href={`/episodes/${d.episode_id}`} data-track="house-scene" data-track-where="date">
                  {fillNodes(t("{x} and {x2}'s date"), { x: d.a.split(/\s+/)[0], x2: d.b.split(/\s+/)[0] })}
                </Link>
              </span>
            ))}
            .
          </>
        )}
      </p>
      {/* The scene runs over its room (lib/house-rooms.ts), the house camera rolling: a REC light and its clock, set
          dressing kept from screen readers. The room pushes in slowly (motion only adds; reduced motion keeps it still). */}
      <div className={`house-room${lead ? " is-lead" : ""}`} data-rec={`REC · ${houseCamTime(scene.place.id, scene.id)}`}>
        <span className="house-room-art" aria-hidden="true" style={{ backgroundImage: houseRoomBackground(scene.place.id, lead ? 0.35 : 0.45) }} />
        <ol className="cast-chat-thread cast-chat-sides house-lines">
          {scene.lines.map((l, i) => (
            <li key={l.n} className={`cast-chat-line${right[i] ? " is-right" : ""}`}>
              <Link href={`/characters/${l.id}`} className="cast-chat-face" data-track="house-scene" data-track-where="face" aria-label={l.name}>
                <Avatar seed={l.id} name={l.name} hue={l.hue} house={l.house} size={lead ? 44 : 36} portraitSrc={l.portrait} decorative />
              </Link>
              <div className="cast-chat-bubble">
                <span className="cast-chat-name">{l.name}</span>
                <span>{l.text}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
      {/* How it came out (lib/house-conflict.ts): decided by the show's rules before a line was written, never by a vote. */}
      {scene.result?.kind === "confrontation" && (
        <p className="house-result">
          <strong>{t("How it ended:")}</strong> {scene.result.label.charAt(0).toLowerCase() + scene.result.label.slice(1)}.
        </p>
      )}
      {scene.result?.kind === "challenge" && (
        <p className="house-result">
          {fillNodes(t("{span} {link} won. {b} {prize}."), { span: <span aria-hidden="true">🏆</span>, link: <Link href={`/characters/${scene.result.winner.id}`}>{scene.result.winner.name}</Link>, b: <strong>{t("The prize:")}</strong>, prize: scene.result.prize })}
        </p>
      )}
      {report && <ReportScene sceneId={scene.id} lines={scene.lines.map((l) => ({ n: l.n, name: l.name, text: l.text }))} />}
    </section>
  );
}
