import type { Metadata } from "next";
import type { ReactNode } from "react";
import { afterDarkMetadata } from "@/lib/adult/discreet";
import AfterDarkFrame from "./Frame";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { tasteLeft } from "@/lib/adult/taste";
import { ageCheckOffer } from "@/lib/adult/age-check";
import Unavailable from "./Unavailable";
import VerifyAge from "./VerifyAge";
import { currentHere, currentView } from "./view";
import Threshold from "@/app/Threshold";
import { adRollout } from "@/lib/adult/door";
import { rolloutOn } from "@/lib/adult/rollout";
import { afterDarkOnly } from "@/lib/after-dark-host";
import { afterDarkDoors } from "@/lib/adult/doors";
import { NO_AD_DOORS } from "@/lib/adult/door-links";
import AdSubNav from "./AdSubNav";
// After Dark's look and the shared sheets its pages use, here rather than in app/layout.tsx so a first visit to the show
// doesn't wait on them; in the order app/layout.tsx used to load them, before discreet mode's own sheet.
import "@/app/ux/after-dark.css";
import "@/app/ux/studio-media.css";
import "@/app/ux/showcase.css";
import "@/app/ux/companion.css";
import "@/app/ux/theater-stage.css";
import "@/app/ux/theater-show.css";
import "./discreet.css";

/**
 * Every After Dark page is labelled adult (lib/adult/rating.ts), and while discreet mode's neutral title is on, every tab
 * under it reads "Botchelor" (lib/adult/discreet.ts). Google Analytics stays off here (lib/ga-guard.ts).
 */
export async function generateMetadata(): Promise<Metadata> {
  return afterDarkMetadata((await currentView()).neutralTitle);
}

/**
 * The PIN prompt for a locked device, else the pages inside discreet mode's blur hook (app/after-dark/Frame.tsx). Where
 * After Dark isn't offered (lib/jurisdiction.ts) every page under it is the same notice instead, for everyone but admins;
 * where it's text only, a line says so above the page.
 */
export default async function AfterDarkLayout({ children }: { children: ReactNode }) {
  const here = await currentHere();
  // Where it isn't offered, everyone is told why (2026-11-28: the footer's waitlist link says After Dark exists, so a bare
  // not-found read as a broken link).
  // Where an age check would open it (lib/adult/age-check.ts, off until Didit is set up), the notice offers one, also to
  // a signed-in person who isn't in yet but could start a taste, ask for an invite or subscribe once it opens.
  const closed = here.entitled.why === "under_18";
  const verify = here.mode === "open" || closed ? null : await ageCheckOffer(await getDb(), here);
  if (here.mode === "blocked") {
    return <Unavailable reason={here.reason} verify={verify} closed={closed} />;
  }
  // A free taste (lib/adult/taste.ts) says what's left of it on every page, and where to carry on.
  const taste = here.entitled.ok && here.entitled.why === "taste" && here.userId ? await tasteLeft(await getDb(), here.userId) : null;
  // The arrival screen, once a session (app/Threshold.tsx): admins while the public door is on admins only, then everyone.
  const threshold = rolloutOn(await adRollout(), "public_door", here.admin);
  // Where the header is the show's, After Dark's own doors ride under it (on its own host the header is them).
  // Only for someone who's in: its doors lead to pages a visitor who isn't would get a not-found from (2026-11-28 run).
  const subNav = afterDarkOnly() || !here.entitled.ok ? null : here.userId ? await afterDarkDoors(await getDb(), here.userId).catch(() => NO_AD_DOORS) : NO_AD_DOORS;
  return (
    <AfterDarkFrame view={await currentView()}>
      {threshold && <Threshold side="after-dark" />}
      {subNav && <AdSubNav doors={subNav} />}
      {taste && (
        <p className="muted small ad-text-only" data-taste-notice>
          Free taste: {taste.steps} scene step{taste.steps === 1 ? "" : "s"} left, until{" "}
          {taste.ends.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" })}.
          Pictures, video and voice come with the <Link href="/after-dark/subscribe">subscription</Link>.
        </p>
      )}
      {here.mode === "text_only" && (
        <p className="muted small ad-text-only" data-text-only-notice>
          {here.reason}
        </p>
      )}
      {here.mode === "text_only" && verify && <VerifyAge failed={verify === "failed"} opens="media" />}
      {children}
    </AfterDarkFrame>
  );
}
