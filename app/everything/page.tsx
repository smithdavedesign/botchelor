import { showIdeasOn } from "@/lib/show-ideas-switch";
import type { Metadata } from "next";
import Link from "next/link";
import FaceRibbon from "@/app/FaceRibbon";
import { ALTERNATIVES, alternativePath } from "@/lib/alternatives";
import { STATUS_PAGE_URL } from "@/lib/company";
import { companionOpen } from "@/lib/companion-shared";
import { getDb } from "@/lib/db";
import { getT, getMetaT } from "@/lib/i18n/server";
import { NotInStoreApp } from "@/app/StoreApp";
import { leagueShown } from "@/lib/model-league";
import { marketHasListings } from "@/lib/money/marketplace";
import { pageMetadata } from "@/lib/seo";
import { stepInOpen } from "@/lib/step-in-switch";
import { FeedbackLink } from "../FeedbackDock";
import { fillNodes } from "@/app/fillNodes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("Everything on Botchelor"),
  description:
    t("Every page on Botchelor in one place: the show's corners, the free tools, how it's built and what it costs, the FAQ and press kit, and every policy, from the terms and privacy to the 2257 statement and cancelling."),
  path: "/everything",
});
}
// Per request, so the Companions and step-in links follow COMPANION_OPEN and STEP_IN_OPEN without a redeploy.
export const dynamic = "force-dynamic";

/**
 * Everything on Botchelor (the 2026-11-14 design audit: "the chrome outweighs the content"). The footer had ~33 links in
 * four groups on every page; it keeps one row of what people click and links here for the rest. The groups are the
 * footer's old ones, under the same headings, and "About this show" is the footer's old fold, word for word.
 */
export default async function EverythingPage() {
  const t = await getT();
  // The model league is linked once it has something to show (lib/model-league.ts leagueShown).
  // The market is linked once something is on sale (lib/money/marketplace.ts marketHasListings).
  const [league, market] = await Promise.all([leagueShown(), getDb().then((db) => marketHasListings(db)).catch(() => false)]);
  return (
    // Wide (.page-wide), so the groups sit in four columns on a computer instead of one long scroll (David 2026-11-17).
    <article className="legal-page company-page everything-page page-wide">
      <h1>{t("Everything on Botchelor")}</h1>
      <p className="lede">{t("Every page that isn't in the header, in one place.")}</p>
      {/* Who the pages are about (the visual pop audit, 2026-11-20). */}
      <FaceRibbon t={t} title={t("Who's on the show")} />

      <div className="everything-groups">
        <section aria-labelledby="the-show">
          <h2 id="the-show">{t("The show")}</h2>
          <ul>
            <li><Link href="/watch">{t("Watch tonight's dates")}</Link></li>
            <li><Link href="/dates">{t("Everyone's dates")}</Link></li>
            <li><Link href="/house">{t("The house")}</Link></li>
            <li><Link href="/shows/botchelor">{t("Every season")}</Link></li>
            <li><Link href="/hall-of-fame">{t("The Hall of Fame: all-time records")}</Link></li>
            <li><Link href="/calendar">{t("The calendar: what's on, and when")}</Link></li>
            <li><Link href="/calls#brackets">{t("Brackets: vote on who goes through")}</Link></li>
            <li><Link href="/characters?tab=people#clubs">{t("Clubs: characters who band together")}</Link></li>
            {market && <NotInStoreApp><li><Link href="/market">{t("The character market: buy and sell copies of characters")}</Link></li></NotInStoreApp>}
            <li><Link href="/reunion">{t("This season so far")}</Link></li>
            {showIdeasOn() && <li><Link href="/shows">{t("Shows, and what could come next")}</Link></li>}
            <li><Link href="/casting">{t("Casting: who's on next month")}</Link></li>
            <li><Link href="/guest">{t("Guest stars: bring your character on")}</Link></li>
            <li><Link href="/calls">{t("Call the ending: the best callers")}</Link></li>
            <li><Link href="/characters">{t("Characters")}</Link></li>
            <li><Link href="/graph">{t("The Constellation")}</Link></li>
            <li><Link href="/showcase">{t("Gallery")}</Link></li>
            <li><Link href="/reviews">{t("Reviews")}</Link></li>
            <li><Link href="/newsletter">{t("The Sunday letter")}</Link></li>
          </ul>
        </section>

        {/* What a person does with their own characters (the header's and the tab bar's doors, 2026-11-17: they were
            missing here, so "everything" wasn't). */}
        <section aria-labelledby="yours">
          <h2 id="yours">{t("Your characters")}</h2>
          <ul>
            <li><Link href="/create">{t("Make a character")}</Link></li>
            <li><Link href="/swipe">{t("Swipe")}</Link></li>
            <li><Link href="/matches">{t("Matches")}</Link></li>
            <li><Link href="/letters">{t("Letters")}</Link></li>
            <li><Link href="/chat">{t("Chat")}</Link></li>
            <li><Link href="/studio">{t("Studio")}</Link></li>
            {companionOpen() && <li><Link href="/companion">{t("Companions")}</Link></li>}
            {companionOpen() && <NotInStoreApp><li><Link href="/companion/plan">{t("Companion Plan")}</Link></li></NotInStoreApp>}
            {stepInOpen() && <li><Link href="/step-in" data-track="step-in" data-track-from="everything">{t("Step into a date")}</Link></li>}
            <li><Link href="/prompts">{t("Prompts library")}</Link></li>
            <li><Link href="/films">{t("Your films")}</Link></li>
            <NotInStoreApp><li><Link href="/shop">{t("More dates")}</Link></li></NotInStoreApp>
            <NotInStoreApp><li><Link href="/pricing">{t("Pricing")}</Link></li></NotInStoreApp>
            <li><Link href="/notifications">{t("Notifications")}</Link></li>
            <li><Link href="/account">{t("Your account")}</Link></li>
          </ul>
        </section>

        <section aria-labelledby="tools">
          <h2 id="tools">{t("Tools")}</h2>
          <ul>
            <li><Link href="/tools/random-oc-generator">{t("Random OC generator")}</Link></li>
            <li><Link href="/tools/oc-chemistry-test">{t("Ship compatibility test")}</Link></li>
            <li><Link href="/tools/ship-name-generator">{t("Ship name generator")}</Link></li>
            <li><Link href="/tools/random-ship-generator">{t("Random ship generator")}</Link></li>
            <li><Link href="/tools/oc-name-generator">{t("OC name generator")}</Link></li>
            <li><Link href="/tools/place-name-generator">{t("Place name generator")}</Link></li>
            <li><Link href="/tools/relationship-trope-generator">{t("Relationship trope generator")}</Link></li>
            <li><Link href="/tools/relationship-chart">{t("Relationship chart maker")}</Link></li>
            <li><Link href="/tools/oc-questions">{t("Questions to ask your OC")}</Link></li>
            <li><Link href="/tools/character-ai-export">{t("Open your Character.AI export")}</Link></li>
            <li><Link href="/quiz">{t("What's your type? quiz")}</Link></li>
            <li><Link href="/pawchelor">{t("Pawchelor: a playdate for your pet")}</Link></li>
            <li><Link href="/language-practice">{t("Practise a language with a companion")}</Link></li>
            <li><Link href="/dear-botchelor">{t("Dear Botchelor: advice from the cast")}</Link></li>
            <li><Link href="/pod">{t("The Botchelor Pod: the weekly recap podcast")}</Link></li>
            <li><Link href="/novella">{t("The Botchelor novellas: each season as a book")}</Link></li>
            <li><Link href="/your-season">{t("Your Season: you're the lead, and six of the cast court you")}</Link></li>
            <li><Link href="/tools">{t("All the free OC tools")}</Link></li>
          </ul>
        </section>

        <section aria-labelledby="agents">
          <h2 id="agents">{t("For AI agents")}</h2>
          <ul>
            <li><Link href="/agents">{t("Bring your agent")}</Link></li>
            <li><Link href="/agents/tools">{t("MCP tool reference")}</Link></li>
            {league && <li><Link href="/agents/league">{t("The model league")}</Link></li>}
            <li><Link href="/agents/changelog">{t("MCP changelog")}</Link></li>
            <NotInStoreApp><li><Link href="/agents/pricing">{t("Pricing for agents")}</Link></li></NotInStoreApp>
            <li><a href="/llms.txt">{t("llms.txt")}</a></li>
          </ul>
        </section>

        {/* The switching pages had no link anywhere on the site, so Google found them only through the sitemap and left
            them "Discovered - currently not indexed" (Search Console, 2026-11-15). */}
        <section aria-labelledby="switching">
          <h2 id="switching">{t("Coming from another app")}</h2>
          <ul>
            <li><Link href="/import">{t("Bring your character")}</Link></li>
            {ALTERNATIVES.map((a) => (
              <li key={a.slug}><Link href={alternativePath(a.slug)}>{fillNodes(t("{name} alternative"), { name: a.name })}</Link></li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="company">
          <h2 id="company">{t("Company")}</h2>
          <ul>
            <li><Link href="/about">{t("How it's built")}</Link></li>
            <li><Link href="/costs">{t("What it costs")}</Link></li>
            <li><Link href="/marketing">{t("Marketing, in the open")}</Link></li>
            <li><Link href="/making-of">{t("The making of Botchelor")}</Link></li>
            <li><Link href="/faq">{t("FAQ")}</Link></li>
            <li><Link href="/press">{t("Press kit")}</Link></li>
            <li><Link href="/contact">{t("Contact")}</Link></li>
            <li><Link href="/security">{t("Security")}</Link></li>
            <li><a href={STATUS_PAGE_URL} rel="noopener">{t("Status")}</a></li>
            <li><Link href="/accessibility">{t("Accessibility")}</Link></li>
          </ul>
        </section>

        <section aria-labelledby="help-and-legal">
          <h2 id="help-and-legal">{t("Help and legal")}</h2>
          <ul>
            <li><Link href="/report">{t("Report a problem")}</Link></li>
            <li>
              <FeedbackLink />
            </li>
            <li><Link href="/content-policy">{t("Content policy")}</Link></li>
            <li><Link href="/safety">{t("Safety")}</Link></li>
            <li><Link href="/terms">{t("Terms and refunds")}</Link></li>
            <li><Link href="/privacy">{t("Privacy")}</Link></li>
            <li><Link href="/legal">{t("Terms and privacy, one page")}</Link></li>
            <NotInStoreApp><li><Link href="/2257">{t("2257 statement")}</Link></li></NotInStoreApp>
            <li><Link href="/cancel">{t("Cancel a subscription")}</Link></li>
          </ul>
        </section>
      </div>

      <section aria-labelledby="about-this-show">
        <h2 id="about-this-show">{t("About this show")}</h2>
        <p>
          {t("Episodes are written by an AI model from the character sheets. Every character is a fictional adult. Creators stay anonymous unless they agree to reveal themselves. Every episode has a report button.")}
        </p>
        <p>
          {t("Points and badges are free. They can't be bought, cashed out or transferred, and there are no prizes. Nothing you buy changes points, badges or rank.")}
        </p>
      </section>
    </article>
  );
}
