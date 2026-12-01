"use client";

import { useState } from "react";
import { useT } from "./I18nProvider";

/**
 * A directory's badge on the home page (LaunchNest, Toolradar): their image, from their own site. If that site is slow
 * or down the link disappears instead of leaving a broken-image box on the home page (the 2026-11-27 UX pass, before
 * Product Hunt). Their listings check for the embed, so the markup stays theirs: a link around a plain img.
 */
export default function HomeBadge({
  href,
  src,
  alt,
  site,
  width,
  height,
}: {
  href: string;
  src: string;
  /** Its words, or `site` for "Botchelor on <site>" in the viewer's language (a page with no translator of its own: /agents). */
  alt?: string;
  site?: string;
  width: number;
  height: number;
}) {
  const t = useT();
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const words = alt ?? t("Botchelor on {site}", { site: site ?? "" });
  return (
    <a href={href} target="_blank" rel="noopener">
      {/* eslint-disable-next-line @next/next/no-img-element -- a third-party badge, served by the directory itself */}
      <img src={src} alt={words} width={width} height={height} loading="lazy" onError={() => setFailed(true)} />
    </a>
  );
}
