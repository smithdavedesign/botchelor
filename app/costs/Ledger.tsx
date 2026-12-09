import CountUp from "@/app/motion/CountUp";
import type { PublicCosts } from "@/lib/public-costs";
import { CATEGORY_LABEL } from "@/lib/spend-shared";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** The /costs ledger: the total since the first entry, then each recent month by provider (lib/public-costs.ts). */
export default function Ledger({ costs, t = english }: { costs: PublicCosts | null; t?: T }) {
  if (!costs) return <p className="muted">{t("The ledger couldn't be read just now. Try again in a minute.")}</p>;
  if (!costs.months.length || !costs.firstMonth) return <p className="muted">{t("Nothing recorded yet.")}</p>;
  return (
    <>
      <p>
        {fillNodes(t("Since {monthName}: {b} in all."), { monthName: monthName(costs.firstMonth), b: <strong>
          <CountUp value={costs.sinceStart} decimals={2} prefix="$" />
        </strong> })}
      </p>
      {costs.months.map((m, i) => (
        <details key={m.month} className="costs-month" open={i < 2}>
          <summary>
            <strong>{monthName(m.month)}</strong> <span>{usd(m.total)}</span>
            {i === 0 && <span className="muted small"> {t("so far")}</span>}
          </summary>
          <p className="muted small">
            {(Object.keys(CATEGORY_LABEL) as (keyof typeof CATEGORY_LABEL)[])
              .filter((c) => m.byCategory[c])
              .map((c) => `${CATEGORY_LABEL[c]} ${usd(m.byCategory[c])}`)
              .join(" · ") || t("Nothing this month.")}
          </p>
          {m.byProvider.length > 0 && (
            <table className="costs-table">
              <caption className="sr-only">{t("Costs in {monthName} by provider", { monthName: monthName(m.month) })}</caption>
              <tbody>
                {m.byProvider.map((p) => (
                  <tr key={p.provider}>
                    <th scope="row">{p.provider}</th>
                    <td>{usd(p.usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
      ))}
    </>
  );
}
