"use client";

import { useEffect, useState } from "react";
import type { DoorNumbers, FrontDoor, FrontDoorArrival } from "@/lib/front-door";
import type { AdminFetch } from "./ProductTab";
import SortableTable, { type Column } from "./SortableTable";

/** Below this, the dealt split is too lopsided for a coin toss: something deals or counts one door more than the other. */
const UNEVEN_P = 0.01;

const num = (n: number) => n.toLocaleString("en-US");
const share = (n: number, of: number) => (of ? `${num(n)} (${Math.round((n / of) * 100)}%)` : num(n));

type Step = { key: string; label: string; title?: string; cell: (d: DoorNumbers) => number; show: (d: DoorNumbers) => string };

const STEPS: Step[] = [
  { key: "dealt", label: "Dealt this door", title: "Visits dealt it just now, before any consent: numbers only, our own visits in too", cell: (d) => d.dealt, show: (d) => num(d.dealt) },
  { key: "again", label: "Back with it", title: "Visits back through /meet with the door they were dealt", cell: (d) => d.again, show: (d) => num(d.again) },
  { key: "visitors", label: "Visitors (allowed analytics)", title: "Browsers whose first visit through this door was in these days", cell: (d) => d.visitors, show: (d) => num(d.visitors) },
  { key: "new_visitors", label: "New to the site", title: "Of those, never on the site before; every row below counts these", cell: (d) => d.new_visitors, show: (d) => num(d.new_visitors) },
  { key: "first_message", label: "Sent a first message", cell: (d) => d.first_message, show: (d) => share(d.first_message, d.new_visitors) },
  { key: "five_messages", label: "Sent 5 or more", cell: (d) => d.five_messages, show: (d) => share(d.five_messages, d.new_visitors) },
  { key: "email", label: "Gave an email", title: "Made an account with an email since arriving", cell: (d) => d.email, show: (d) => share(d.email, d.new_visitors) },
  { key: "back_7d", label: "Back within 7 days", title: "Back on a later day within their first 7, of those whose 7 days are over", cell: (d) => d.back_7d, show: (d) => `${share(d.back_7d, d.back_window)} of ${num(d.back_window)}` },
  { key: "plan_offer", label: "Saw the plan offer", cell: (d) => d.plan_offer, show: (d) => share(d.plan_offer, d.new_visitors) },
];

const arrivalColumns: Column<FrontDoorArrival>[] = [
  { key: "source", label: "Channel", value: (r) => r.source },
  { key: "door", label: "Door", value: (r) => (r.door === "out" ? "kept out" : r.door === "off" ? "town closed" : r.door) },
  { key: "state", label: "Visit", value: (r) => (r.state === "new" ? "dealt" : r.state === "again" ? "back" : "—") },
  { key: "who", label: "Address", value: (r) => (r.who ? `/meet/${r.who}` : "/meet"), title: "Whose address: a house character's, other for anyone else's" },
  { key: "n", label: "Visits", value: (r) => r.n, numeric: true },
];

/**
 * The /meet front-door test (lib/front-door.ts), for the page's date range and our-traffic choice: the two doors side by
 * side, from the visits dealt each one to what their new visitors did. English only, like the rest of /admin.
 */
export default function FrontDoorTest({ from, to, includeOurs, adminFetch }: { from: string; to: string; includeOurs: boolean; adminFetch: AdminFetch }) {
  const [data, setData] = useState<FrontDoor | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    adminFetch(`/api/admin/front-door?from=${from}&to=${to}${includeOurs ? "&include_ours=1" : ""}`)
      .then(async (res) => {
        if (!live) return;

        if (res.ok) {
          setData(await res.json());
          setError(null);
        } else setError(`The front-door test didn't load (${res.status}).`);
      })
      .catch((err: unknown) => live && setError(`The front-door test didn't load (${err instanceof Error ? err.message : "network error"}).`));

    return () => {
      live = false;
    };
  }, [adminFetch, from, to, includeOurs]);

  const [town, text] = data?.doors ?? [];
  const uneven = data?.split_p != null && data.split_p < UNEVEN_P;

  return (
    <section aria-labelledby="front-door-test" data-front-door>
      <h2 id="front-door-test">Front-door test</h2>
      <p className="muted small">
        botchelor.com/meet and /meet/&lt;who&gt;, where the daily clips send people, deal each new visitor one of two doors at random and keep it for 60 days:
        the walkable street, walking up to the person, or the plain page that opens on their texts. Visits are counted before any consent, numbers only;
        everything from &ldquo;Visitors&rdquo; down is from browsers that allowed analytics, glances left out, our own left out unless included above.
      </p>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && town && text && (
        <>
          {uneven && (
            <p className="error" role="status">
              The split is lopsided ({num(town.dealt)} town to {num(text.dealt)} plain, p = {data.split_p!.toPrecision(2)}): a fair coin rarely does that. Check what
              deals or counts one door more than the other before reading the rest.
            </p>
          )}
          <SortableTable
            caption="The two doors"
            csvName="front-door-test"
            rows={STEPS}
            rowKey={(s) => s.key}
            columns={[
              { key: "label", label: "Step", value: (s) => s.label, render: (s) => <span title={s.title}>{s.label}</span>, title: "Hover a step for what it counts" },
              { key: "town", label: "Town", value: (s) => s.cell(town), render: (s) => s.show(town), numeric: true },
              { key: "text", label: "Plain page", value: (s) => s.cell(text), render: (s) => s.show(text), numeric: true },
            ]}
          />
          <p className="muted small">
            Dealt: {num(town.dealt)} town, {num(text.dealt)} plain
            {data.split_p == null ? "" : ` (half and half would be this lopsided or more ${Math.round(data.split_p * 100)}% of the time)`}. Kept out of the test (no one to find or
            text, or a read that failed): {num(data.out)}. While the town was closed: {num(data.off)}.
          </p>
          {data.arrivals.length > 0 && (
            <SortableTable caption="Visits by channel and address (before consent)" csvName="front-door-visits" rows={data.arrivals} rowKey={(r) => `${r.source} ${r.door} ${r.state} ${r.who}`} columns={arrivalColumns} limit={15} />
          )}
        </>
      )}
    </section>
  );
}
