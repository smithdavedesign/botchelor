"use client";

import Link from "next/link";
import TestCard from "./TestCard";
import { useT } from "@/app/I18nProvider";
import { msg } from "@/lib/i18n/translate";

type Props = {
  /** What didn't load: "This page didn't load". */
  title: string;
  /** Next's retry (an error boundary's prop): fetches the page afresh and renders it again. */
  retry: () => void;
  /** Where the way back goes: the show, or After Dark's own home. */
  home?: { href: string; label: string };
};

/**
 * What a page shows when it fails to render (each error.tsx): a way to try again and a way back, laid out like the 404
 * (app/not-found.tsx) and inside the site's layout, so the nav stays. Never the error's message: in production Next
 * strips it, and in development it can carry what a visitor shouldn't see. Since 2026-11-28 it's the show's test card:
 * colour bars and "Please stand by", the way a channel says something broke.
 */
export default function PageError({ title, retry, home = { href: "/", label: msg("Back to the show") } }: Props) {
  const t = useT();
  return (
    <article className="not-found page-error">
      {/* The channel's colour bars (app/TestCard.tsx): a failed page as television says it, not a bare error. */}
      <TestCard />
      <p className="kicker">{t("Technical difficulties")}</p>
      <h1>{title}</h1>
      <p className="muted">{t("It's on our side, not anything you did. Trying again usually works.")}</p>
      <p className="cta-row">
        <button type="button" className="button" onClick={() => retry()}>
          {t("Try again")}
        </button>
        <Link className="button secondary" href={home.href}>
          {t(home.label)}
        </Link>
      </p>
    </article>
  );
}
