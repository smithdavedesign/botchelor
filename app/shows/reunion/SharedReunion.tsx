"use client";

import Link from "next/link";
import Avatar from "@/app/Avatar";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import { useAction } from "@/app/useAction";
import { useWeeklyWordsAt } from "@/app/weekly-time";
import { shortName } from "@/lib/names";
import { REUNION_QUESTIONS, reunionQuestionWords, type ReunionBoard, type ReunionFace } from "@/lib/shared-reunion-shared";

/** One side of the aisle: the face, the name (a link to their page) and the show they came from. */
const Seat = ({ f, from }: { f: ReunionFace; from: string }) => (
  <p className="tell-all-who">
    <Avatar seed={f.id} name={f.name} hue={f.hue} house={f.house} portraitSrc={f.portrait} size={56} decorative />
    <span>
      <Link href={`/characters/${f.id}`} data-track="shared-reunion-character">
        <strong>{f.name}</strong>
      </Link>
      <br />
      <span className="muted small">{from}</span>
    </span>
  </p>
);

/** The shared reunion (lib/shared-reunion.ts). Open: pick what each pair is asked. Aired: what the two of them said. */
export default function SharedReunion({ board }: { board: ReunionBoard }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const airs = useWeeklyWordsAt(board.airs_at);
  return (
    <>
      <p className="muted">{board.state === "open" ? t("You choose what each pair is asked. The vote closes {when}, then they both answer.", { when: airs }) : t("The audience asked. They answered.")}</p>
      <ul className="tell-all-seats">
        {board.pairs.map((p) => (
          <li key={p.key} className="card tell-all-seat shared-reunion-pair">
            <div className="shared-reunion-sides">
              <Seat f={p.botchelor} from={t("Botchelor")} />
              <Seat f={p.island} from={board.show.title} />
            </div>
            {p.answer ? (
              <>
                <p className="kicker">{reunionQuestionWords(t, p.answer.question)}</p>
                <p className="tell-all-comeback">
                  <strong>{shortName(p.botchelor.name)}:</strong> “{p.answer.botchelor}”
                </p>
                <p className="tell-all-comeback">
                  <strong>{shortName(p.island.name)}:</strong> “{p.answer.island}”
                </p>
              </>
            ) : (
              <p className="botchelor-ballot">
                {REUNION_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className={p.my_pick === q ? "primary small" : "button-ghost small"}
                    aria-pressed={p.my_pick === q}
                    disabled={busy}
                    data-track="shared-reunion-vote"
                    onClick={() => run(() => requestJson("/api/shared-reunion", { reunion: board.id, pair: p.key, pick: q }))}
                  >
                    {reunionQuestionWords(t, q)}
                  </button>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
