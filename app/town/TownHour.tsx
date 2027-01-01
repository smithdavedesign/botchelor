"use client";

import { useEffect, useState, type ReactNode } from "react";
import { townPhase, type TownPhase } from "@/lib/town-shared";

/**
 * Which time of day the town's front page shows. The page is sent who is out on each street at all four times of day
 * (app/town/page.tsx) with the server's own hour showing, since the server can't know the visitor's; once the page is
 * up it shows the list for the visitor's clock, as a street does (app/town/TownStreet.tsx). The lists are the page's:
 * this only says which one shows (app/ux/town.css, `.town-hour`).
 */
export default function TownHour({ first, children }: { first: TownPhase; children: ReactNode }) {
  const [hour, setHour] = useState(first);

  useEffect(() => {
    setHour(townPhase(new Date().getHours()));
  }, []);

  return (
    <div className="town-streets" data-hour={hour}>
      {children}
    </div>
  );
}
