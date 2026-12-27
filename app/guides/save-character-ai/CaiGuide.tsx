import Link from "next/link";
import JsonLd from "@/app/JsonLd";
import SetHero from "@/app/SetHero";
import {
  CAI_EXPORT_APP,
  CAI_EXPORT_WEB,
  CAI_GUIDE_CHECKED_DAY,
  CAI_GUIDE_PATH,
  CAI_QUOTES,
  CAI_SALE_CHECKED_DAY,
  CAI_SOURCES,
  caiGuideFaq,
  caiSaleShown,
} from "@/lib/cai-guide";
import { listedApps } from "@/lib/alternative-apps";
import { CAI_EXPORT_TOOL_PATH, CHARACTER_AI_ALTERNATIVE_PATH, IMPORT_CAI_PATH, IMPORT_PATH } from "@/lib/import-paths";
import { breadcrumbJsonLd } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

/** A quote in Character.AI's own words, then a quiet link to the page that says it (never followed). */
function Quote({ words, href, source }: { words: string; href: string; source: string }) {
  return (
    <>
      “{words}” (
      <a href={href} rel="nofollow noopener" target="_blank">
        {source}
      </a>
      )
    </>
  );
}

const Menu = ({ path }: { path: readonly string[] }) => (
  <>
    {path.map((step, i) => (
      <span key={step}>
        {i > 0 && " → "}
        <em>{step}</em>
      </span>
    ))}
  </>
);

/**
 * The guide itself (app/guides/save-character-ai/page.tsx; the words and sources in lib/cai-guide.ts): the hero with
 * the one loud button (bring a character over), four numbered steps, the dated sale box while it's current, the FAQ
 * and its structured data, and the trademark line. `now` and `history` are for tests.
 */
export default function CaiGuide({ now = new Date(), history, t = english }: { now?: Date; history: boolean; t?: T }) {
  const base = siteUrl();
  const faq = caiGuideFaq(history);
  const sale = caiSaleShown(now);
  // The Character.AI page's list, counted as it is (ALTERNATIVES_LIST=0 takes it off: the link then says less).
  const apps = listedApps("character-ai");
  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Botchelor", path: "/" },
            { name: "Bring your character", path: IMPORT_PATH },
            { name: "Save your Character.AI characters and chats", path: CAI_GUIDE_PATH },
          ], base),
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            url: `${base}${CAI_GUIDE_PATH}`,
            mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          },
        ]}
      />
      {/* A short lede and no media, so on a phone the first step starts on the first screen or just under it. */}
      <SetHero
        set="booth"
        kicker={t("Character.AI")}
        title={t("Save your Character.AI characters and chats")}
        lede={t("Request your data, copy what you wrote, keep the chats you care about, then take your characters anywhere.")}
      >
        <p>
          <Link className="button" href={IMPORT_CAI_PATH} data-track="alternative-import" data-track-src="guide">
            {t("Bring a character over")}
          </Link>
        </p>
        <p className="muted small">{fillNodes(t("Checked against Character.AI's own pages on {n}."), { n: CAI_GUIDE_CHECKED_DAY })}</p>
      </SetHero>

      <section className="card" aria-labelledby="cai-steps-title">
        <h2 id="cai-steps-title">{t("Four steps")}</h2>
        <ol className="import-how-list cai-guide-steps">
          <li>
            <strong>{t("Request your data export today.")}</strong>{" "}{fillNodes(t("On the website: {web}. In the app: {app}. Its help page says {time}. The download link goes to your account's email, and {link}. Character.AI doesn't say what the export holds, so do step 2 too."), {
              web: <Menu path={CAI_EXPORT_WEB} />,
              app: <Menu path={CAI_EXPORT_APP} />,
              time: <Quote words={CAI_QUOTES.exportTime} href={CAI_SOURCES.export} source="How do I download my data" />,
              link: <Quote words={CAI_QUOTES.exportLink} href={CAI_SOURCES.export} source="the same page" />,
            })}
            <p>
              {fillNodes(t("Got the file? {open}: read, search and save your chats. Nothing is uploaded."), { open: <Link href={CAI_EXPORT_TOOL_PATH}>{t("Open your export in your browser")}</Link> })}
            </p>
            <p className="muted small">
              {fillNodes(t("Its privacy policy also covers a request {quote}: send it through its {link} or by email to the privacy address its policy gives."), { quote: <Quote words={CAI_QUOTES.privacyRequest} href={CAI_SOURCES.privacy} source="Privacy Policy" />, link: <a href={CAI_SOURCES.privacyRequest} rel="nofollow noopener" target="_blank">
                {t("request form")}
              </a> })}
              {/* Never an email address in a sentence: Cloudflare's email obfuscation rewrites it and hydration fails (#418, docs/company.md). */}
            </p>
          </li>
          <li>
            <strong>{t("Copy each character you made.")}</strong>{" "}{fillNodes(t("Open its edit page and copy each field with its label in front: {name}, {tagline}, {description}, {greeting} and {definition}. For the Definition its help center gives {specs}. Paste them into a document you keep. Characters other people made may not show a Definition:"), {
              // i18n-ok: Character.AI's own field labels, which the importer reads in English
              name: <code>Name:</code>, tagline: <code>Tagline:</code>, description: <code>Description:</code>, greeting: <code>Greeting:</code>, definition: <code>Definition:</code>, // i18n-ok
              specs: <Quote words={CAI_QUOTES.definitionSpecs} href={CAI_SOURCES.definition} source="Character Definition" />,
            })}{" "}
            <Quote words={CAI_QUOTES.fieldsVisible} href={CAI_SOURCES.fields} source="Character fields" />
          </li>
          <li>
            <strong>{t("Save the chats you care about.")}</strong>{" "}{fillNodes(t("Only you have them: {quote} Select the text and copy it into a document."), { quote: <Quote words={CAI_QUOTES.chatsPrivate} href={CAI_SOURCES.chats} source="Character.AI help center" /> })}
            <p className="muted small">
              {t("Some people use browser extensions to save chats. They aren't made by Character.AI or by us, and they ask for access to your account, so read what they ask for before installing one.")}
            </p>
          </li>
          <li>
            <strong>{t("Bring them somewhere.")}</strong>{" "}{fillNodes(history ? t("What you copied is plain text: you can paste it into any app that imports characters. Here, paste it at {link} and the builder opens with them filled in; paste a chat in the second box so they remember it.") : t("What you copied is plain text: you can paste it into any app that imports characters. Here, paste it at {link} and the builder opens with them filled in."), { link: <Link href={IMPORT_CAI_PATH}>{t("Bring your character")}</Link> })}
            <p className="muted small">
              {fillNodes(t("Looking around first? {link}."), { link: <Link href={CHARACTER_AI_ALTERNATIVE_PATH}>{apps ? t("{length} apps, with what each costs", { length: apps.length }) : t("Moving your characters from Character.AI")}</Link> })}
            </p>
          </li>
        </ol>
      </section>

      {sale && (
        <section className="card alt-note" aria-labelledby="cai-sale-title">
          <h2 id="cai-sale-title">{t("What happens to your old chats")}</h2>
          <p className="muted small">{t("Character.AI is being sold. This is from the court's order and Character.AI's own pages, read on {n}.", { n: CAI_SALE_CHECKED_DAY })}</p>
          <ul className="import-how-list">
            <li>
              {fillNodes(t("{b} Chats you turn down, or make no choice about within 36 months, are deleted. In the words of the court's order: “{yes}” And: {deleted}"), {
                b: <strong>{t("Your old chats need a yes from you.")}</strong>,
                yes: CAI_QUOTES.chatsNeedYes,
                deleted: <Quote words={CAI_QUOTES.chatsDeleted} href={CAI_SOURCES.order} source={t("the court's order of December 22, docket 405")} />,
              })}
            </li>
            <li>
              {t("By the same order, an account that hasn't been used since January 1, 2023 isn't moved over at all. One that hasn't been used since November 25, 2025 opens again only after the new owner's age check, and its data is deleted if that isn't done within 36 months.")}
            </li>
            <li>
              {fillNodes(t("On December 17, 2026, after a court approved its sale, it said most people keep their account: {quote}"), { quote: <Quote words={CAI_QUOTES.accountsKept} href={CAI_SOURCES.approval} source={t("its post of December 17")} /> })}
            </li>
            <li>
              {fillNodes(t("The sale should close around the end of December: {quote}"), { quote: <Quote words={CAI_QUOTES.closing} href={CAI_SOURCES.closing} source={t("its post of December 2")} /> })}
            </li>
            <li>
              {fillNodes(t("Characters that present as a doctor, a lawyer or another licensed professional won't stay: “{gone}” {which}"), { gone: CAI_QUOTES.licensedGone, which: <Quote words={CAI_QUOTES.licensed} href={CAI_SOURCES.buyer} source={t("the buyer's answers, December 22")} /> })}
            </li>
          </ul>
          <p>
            {t("So say yes when you're asked, if you want your chats there. If an email asks, open Character.AI yourself rather than following the link in it. A copy of your own depends on none of this: ask for it now, because an export takes 3–4 weeks by its own page.")}
          </p>
        </section>
      )}

      <section className="card">
        <h2>{t("Questions")}</h2>
        <dl className="import-faq">
          {faq.map(({ q, a }) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
        <p className="meta">
          {t("Character.AI is a trademark of its owner. Botchelor isn't affiliated with or endorsed by Character.AI.")}
        </p>
      </section>
    </>
  );
}
