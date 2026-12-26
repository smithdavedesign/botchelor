import { english, type T } from "@/lib/i18n/translate";
import { isUpset, type CrowdCall } from "@/lib/crowd-call";
import { endingLabel, ENDINGS, type Ending } from "@/lib/rules";

/**
 * The crowd's call on one date (lib/crowd-call.ts): each ending's share of everyone's picks, as three bars. Before the
 * date airs it's shown only to someone whose own pick is in (the page decides); once it has aired, `ending` is the real
 * one and the card says whether the crowd saw it coming. It never says the ending itself: that's the card beside it.
 */
export default function CrowdCallCard({ call, ending = null, myPick = null, dateNumber, inCard = false, t = english }: { call: CrowdCall; ending?: Ending | null; myPick?: Ending | null; dateNumber?: number | null; /** Already inside a card (the recap): no frame of its own. */ inCard?: boolean; t?: T }) {
  const top = call.top;
  const pick = top ? t(endingLabel(top, dateNumber)) : "";
  const share = top ? call.shares[top] : 0;
  const upset = isUpset(call, ending);

  const verdict = !ending
    ? t("How everyone has called it so far. It can still move until the date airs.")
    : !top
      ? t("The crowd was split on this one.")
      : upset
        ? t("An upset: {share}% of the crowd called it “{pick}”.", { share, pick })
        : top === ending
          ? t("The crowd saw it coming: {share}% called it “{pick}”.", { share, pick })
          : t("The crowd leaned toward “{pick}”, at {share}%.", { share, pick });

  return (
    <section className={inCard ? "crowd-call" : "card crowd-call"} data-crowd-call={ending ? (upset ? "upset" : "aired") : "open"}>
      {inCard ? <h3>{t("The crowd's call")}</h3> : <h2>{t("The crowd's call")}</h2>}
      <ul className="crowd-call-bars">
        {ENDINGS.map((e) => (
          <li key={e} className={e === myPick ? "mine" : undefined}>
            <span className="crowd-call-label">
              {t(endingLabel(e, dateNumber))}
              {e === myPick && <span className="chip">{t("Your pick")}</span>}
            </span>
            <span className="situation-bar">
              <span style={{ width: `${call.shares[e]}%` }} aria-hidden="true" />
              <em>
                {call.shares[e]}%<span className="sr-only"> {t("of picks")}</span>
              </em>
            </span>
          </li>
        ))}
      </ul>
      <p className={upset ? "notice" : "muted"}>{verdict}</p>
      <p className="muted small">{call.total === 1 ? t("From 1 pick.") : t("From {n} picks.", { n: call.total })}</p>
    </section>
  );
}
