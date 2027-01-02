"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { IMPORT_PASTE_ID } from "@/lib/import-paths";

/** Drawn when it's opened. Its script, with the reader and the show's word lists, comes with the page: ./page.tsx has a view of just the box. */
const ImportForm = dynamic(() => import("./ImportForm"));

/** The longer way in, folded under the short form: `above` and `children` are the words around the paste box. */
export default function PasteInstead({ title, from, history, above, children }: { title: string; from: string | null; history: boolean; above?: ReactNode; children?: ReactNode }) {
  const [opened, setOpened] = useState(false);
  const fold = useRef<HTMLDetailsElement>(null);

  // The line at the top of the page points here (#paste): arriving by it, or pressing it, opens the fold.
  useEffect(() => {
    const open = () => {
      if (window.location.hash !== `#${IMPORT_PASTE_ID}` || !fold.current) return;
      fold.current.open = true;
      setOpened(true);
      fold.current.scrollIntoView({ block: "start" });
    };

    open();
    window.addEventListener("hashchange", open);

    return () => window.removeEventListener("hashchange", open);
  }, []);

  return (
    <details ref={fold} id={IMPORT_PASTE_ID} className="card ux-fold import-tool" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>{title}</summary>
      {above}
      {opened && <ImportForm from={from} history={history} />}
      {children}
    </details>
  );
}
