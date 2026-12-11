"use client";

import { useRef } from "react";
import { queueEvent } from "@/app/engagement";

/** An episode's player: the browser's own controls, nothing fetched until play. The first play is counted once. */
export default function PodPlayer({ src, week, label }: { src: string; week: string; label: string }) {
  const played = useRef(false);
  return (
    <audio
      className="pod-player"
      controls
      preload="none"
      src={src}
      aria-label={label}
      onPlay={() => {
        if (played.current) return;
        played.current = true;
        queueEvent("pod_play", { week });
      }}
    />
  );
}
