import type { Metadata } from "next";
import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import { GUEST_ABOUT_MAX, GUEST_LINK_MAX, GUEST_NAME_MAX, GUEST_PATH } from "@/lib/guest-requests";
import { getMetaT, getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import GuestForm from "./GuestForm";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
    title: t("Guest stars: put your character on the show · Botchelor"),
    description: t("Make characters, and people follow your work? Bring one onto Botchelor as a guest: it dates this season's lead, the date airs, and you're credited by name. Free."),
    path: GUEST_PATH,
  });
}

/**
 * Guest spots (lib/guest-requests.ts): what a creator with an audience gets for bringing a character on, and the ask.
 * The invite it leads to is the creator invite of docs/casting-invites.md; this page is how someone asks for one.
 */
export default async function GuestPage() {
  const t = await getT();
  return (
    <>
      <section className="card ship-tool guest-page">
        <p className="kicker">{t("Guest stars")}</p>
        <h1>{t("Put your character on the show")}</h1>
        <p className="lede">
          {t("Botchelor is a dating show for fictional characters. If you make characters and people follow your work, bring one on as a guest: it dates this season's lead, the date airs, and your people get to watch.")}
        </p>
        <h2>{t("What a guest gets")}</h2>
        <ul className="ship-how-list">
          <li>
            <strong>{t("No waiting.")}</strong> {t("A guest skips the three dates an audition usually asks for and goes straight to a date with the lead.")}
          </li>
          <li>
            <strong>{t("Your name on it.")}</strong> {t("We credit you by your creator name on the character's page, on its casting card and in the captions of the clips we post.")}
          </li>
          <li>
            <strong>{t("Things to post.")}</strong> {t("Every aired date has a share card and a picture of its best lines as a text thread, made for the places you already post.")}
          </li>
          <li>
            <strong>{t("It stays yours.")}</strong> {t("You can take the character off the show at any time. And nobody, us included, can steer how a date ends.")}
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>{t("How it works")}</h2>
        <ol className="ship-how-list">
          <li>{t("Ask below. A person reads every ask.")}</li>
          <li>{t("If it's a fit, we email you an invite link. It's for one character and lasts 30 days.")}</li>
          <li>{t("Make or import the character, apply with the link, and its date with the lead is booked.")}</li>
        </ol>
        <p className="muted small">
          {fillNodes(t("The character must be your own: a fictional adult, nothing from someone else's work, no real people. On the show it stays PG. {rules}."), {
            rules: <Link href="/casting/rules">{t("The casting's rules")}</Link>,
          })}
        </p>
      </section>

      <section className="card" id="ask">
        <h2>{t("Ask for a guest spot")}</h2>
        <GuestForm limits={{ name: GUEST_NAME_MAX, link: GUEST_LINK_MAX, about: GUEST_ABOUT_MAX }} />
        <p className="muted small">
          {fillNodes(t("We use what you send only to answer you. {privacy}."), { privacy: <Link href="/privacy">{t("Privacy")}</Link> })}
        </p>
        <p className="muted small">
          {fillNodes(t("No audience yet? {casting} is open to everyone."), { casting: <Link href="/casting">{t("The casting")}</Link> })}
        </p>
      </section>
    </>
  );
}
