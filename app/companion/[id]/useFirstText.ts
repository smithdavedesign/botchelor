"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { requestJson } from "@/app/request";
import type { CompanionThreadView } from "@/lib/companion-shared";

/** Between one ask and the next, while another page of theirs draws it or the connection drops; and how many before the page stops waiting. */
const ASK_AGAIN_MS = 3000;
const ASK_TIMES = 25;
/** Signed out, closed to them, deleted: asking again changes nothing. */
const REFUSED = new Set([401, 403, 404]);

/** The day where they are, YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("en-CA");

/**
 * Asks for the first text of a character they brought here to text with (lib/brought-hello.ts), for as long as the
 * thread owes one, and says whether it's on its way (the typing dots). Its own request, so the box stays free: when
 * they write before it comes, theirs is answered instead and this one is dropped. `take` gets the thread with it in.
 */
export function useFirstText(view: Pick<CompanionThreadView, "id" | "hello">, take: (view: CompanionThreadView) => void): boolean {
  const [stopped, setStopped] = useState(false);
  const owed = Boolean(view.hello);
  const onView = useEffectEvent(take);

  useEffect(() => {
    if (!owed) return;
    let over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async (left: number) => {
      const r = await requestJson(`/api/companion/${view.id}`, { action: "hello", today: today() }).catch(() => null);
      if (over) return;
      if (r?.data.view) onView(r.data.view as CompanionThreadView);
      if (left <= 1 || (r && REFUSED.has(r.status))) return setStopped(true);
      timer = setTimeout(() => void ask(left - 1), ASK_AGAIN_MS);
    };
    void ask(ASK_TIMES);

    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [owed, view.id]);

  return owed && !stopped;
}
