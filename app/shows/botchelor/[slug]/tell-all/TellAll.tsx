"use client";

import Link from "next/link";
import { useState } from "react";
import Avatar from "@/app/Avatar";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import { useAction } from "@/app/useAction";
import { useWeeklyWordsAt } from "@/app/weekly-time";
import type { NightFace } from "@/lib/ceremony-night";
import { showSetBackground } from "@/lib/show-sets";
import { questionWords, type TellAllBoard, type TellAllSeat } from "@/lib/tell-all-shared";

const Face = ({ f, size = 56 }: { f: NightFace; size?: number }) => <Avatar seed={f.id} name={f.name} hue={f.hue} house={f.house} portraitSrc={f.portrait} size={size} decorative />;

/** The couch, behind a button: who is on it says who won. Open: pick each one's question. Aired: what they said. */
export default function TellAll({ board }: { board: TellAllBoard }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [shown, setShown] = useState(false);
  const closes = useWeeklyWordsAt(board.closes_at);
  const ask = (q: TellAllSeat["questions"][number]) => questionWords(t, q, { lead: board.lead, other: q.other_name });
  if (!shown)
    return (
      <div className="week-screen is-cover" style={{ backgroundImage: showSetBackground("stage", 0.45) }}>
        <p>{t("This gives away how the season ended.")}</p>
        <button type="button" className="primary" onClick={() => setShown(true)} data-track="tell-all-open">
          {t("I've seen the finale")}
        </button>
      </div>
    );
  return (
    <>
      <p className="muted">{board.state === "open" ? t("You choose what each of them is asked. The vote closes {when}, then they answer.", { when: closes }) : t("The audience asked. They answered.")}</p>
      <ul className="tell-all-seats">
        {board.seats.map((s) => (
          <li key={s.face.id} className="card tell-all-seat">
            <p className="tell-all-who">
              <Face f={s.face} />
              <Link href={`/characters/${s.face.id}`}>
                <strong>{s.face.name}</strong>
              </Link>
              {s.lead && <span className="muted small">{t("The lead")}</span>}
            </p>
            {s.answer ? (
              <>
                <p className="kicker">{ask(s.answer.question)}</p>
                <blockquote>“{s.answer.text}”</blockquote>
                {s.answer.comeback && (
                  <p className="tell-all-comeback">
                    <strong>{s.answer.comeback.name}:</strong> “{s.answer.comeback.text}”
                  </p>
                )}
              </>
            ) : (
              <p className="botchelor-ballot">
                {s.questions.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className={s.my_pick === q.id ? "primary small" : "button-ghost small"}
                    aria-pressed={s.my_pick === q.id}
                    disabled={busy}
                    data-track="tell-all-vote"
                    onClick={() => run(() => requestJson("/api/tell-all", { season: board.season_id, seat: s.face.id, pick: q.id }))}
                  >
                    {ask(q)}
                  </button>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
      {board.couple && (
        <section className="card tell-all-couple" aria-labelledby="after-the-rose">
          <h2 id="after-the-rose">{t("After the rose")}</h2>
          <p className="tell-all-who">
            {board.couple.faces.map((f) => (
              <Face key={f.id} f={f} size={72} />
            ))}
          </p>
          <p>
            <strong>{t("{a} and {b}", { a: board.couple.faces[0].name, b: board.couple.faces[1].name })}</strong>
            {board.couple.stage && <> · {t(board.couple.stage)}</>}
          </p>
        </section>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
