"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";

/** Drawn when it's opened. Its script, with the reader and the show's word lists, comes with the page: ./page.tsx has a view of just the box. */
const ImportForm = dynamic(() => import("./ImportForm"));

/** The longer way in, folded under the short form: `above` and `children` are the words around the paste box. */
export default function PasteInstead({ title, from, history, above, children }: { title: string; from: string | null; history: boolean; above?: ReactNode; children?: ReactNode }) {
  const [opened, setOpened] = useState(false);

  return (
    <details className="card ux-fold import-tool" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>{title}</summary>
      {above}
      {opened && <ImportForm from={from} history={history} />}
      {children}
    </details>
  );
}
