"use client";

import { useEffect, useState } from "react";

/**
 * A time in the viewer's own clock, written once the page is in their browser: the server renders in UTC, so a time
 * formatted there and again here differs, and React stops hydrating (error #418; 2026-10-25). Until then, nothing.
 */
export default function LocalTime({ iso, format }: { iso: string; format: Intl.DateTimeFormatOptions & { time?: boolean | "auto" } }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const { time, ...opts } = format;
    const d = new Date(iso);
    // "auto": the time alone today, the day with it otherwise (2026-12-10 walk: a Studio of several days read "12:23 AM"
    // above "11:55 PM" above "04:36 PM", with no way to tell which day each was).
    if (time === "auto" && d.toDateString() !== new Date().toDateString()) {
      setText(d.toLocaleString([], { month: "short", day: "numeric", ...opts }));
      return;
    }
    setText(time ? d.toLocaleTimeString([], opts) : d.toLocaleDateString(undefined, opts));
  }, [iso, format]);
  return <time dateTime={iso}>{text}</time>;
}
