import type { Metadata } from "next";
import Link from "next/link";
import { CAI_TRADEMARK, caiGuideOn } from "@/lib/cai-guide";
import { companionGuestReplies } from "@/lib/companion-shared";
import { bringOn } from "@/lib/bring";
import type { T } from "@/lib/i18n/translate";
import { pageMetadata } from "@/lib/seo";
import { importDoor } from "@/lib/import-events";
import { HISTORY_ITEMS_MAX, importMemoriesOn } from "@/lib/import-history";
import { BUILDER_SOURCES, CAI_DOORS, CAI_EXPORT_TOOL_PATH, CHARACTER_AI_ALTERNATIVE_PATH, IMPORT_PATH } from "@/lib/import-paths";
import { WRITE_TIME_SPEED } from "@/lib/rules";
import FaceRibbon from "@/app/FaceRibbon";
import { fillNodes } from "@/app/fillNodes";
import SetHero from "@/app/SetHero";
import BringForm from "./BringForm";
import CaiGuideLine from "./CaiGuideLine";
import HandedOver from "./Handed";
import ImportForm from "./ImportForm";
import PasteFirst from "./PasteFirst";
import PasteInstead from "./PasteInstead";
import { getMetaT, urlMetaT } from "@/lib/i18n/server";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The Character.AI door has its own title (2026-11-14); the same address is canonical, so search engines see one page. */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { lang, t } = await urlMetaT();
  const cai = CAI_DOORS.has(importDoor((await searchParams).from));
  const title = cai ? t("Bring your Character.AI character to Botchelor") : t("Bring your character from another app · Botchelor");
  const description = !bringOn()
    ? t("Paste a character you made in Character.AI, SillyTavern or another chat app, or its card's JSON or PNG, and it opens in Botchelor's builder, filled in. Free, 18+ characters.")
    : cai
      ? t("Leaving Character.AI? Say who they are and where you two left off, and they text you first, in a chat that opens right there. Free to start, no phone number. 18+.")
      : t("Say who your character is and where you two left off, and they text you first, in a chat that opens right there. Or paste a card or a whole chat. Free to start, 18+.");

  return pageMetadata({ title, description, path: IMPORT_PATH, lang, locale: lang });
}

/** What Character.AI calls the parts of a character, as they have to be typed for the importer to know them. */
const label = (name: string) => <code>{name}:</code>;

/** Copying a character off Character.AI by hand. */
function CaiSteps({ t }: { t: T }) {
  return (
    <ol className="import-how-list import-cai-steps" aria-label={t("Three steps")}>
      <li>
        {fillNodes(t("{open} and go to its page: tap its name at the top of the chat, then {edit} (your own) or {view}."), {
          open: <strong>{t("Open your character on Character.AI")}</strong>,
          edit: <em>Edit character</em>,
          view: <em>View character</em>,
        })}
      </li>
      <li>
        {fillNodes(t("{copy} {name}, {description} and {greeting}, plus {tagline} and {definition} if you wrote them. A line like {age} or {likes} inside the definition is read too."), {
          copy: <strong>{t("Copy each field with its label in front:")}</strong>,
          name: label("Name"),
          description: label("Description"),
          greeting: label("Greeting"),
          tagline: label("Tagline"),
          definition: label("Definition"),
          age: <code>Age: 27</code>,
          likes: <code>Likes: tea, storms</code>,
        })}
      </li>
      <li>
        {fillNodes(t("{paste} When everything a date needs is there, the builder opens on Review: tick the box, press Create, and they're on a speed date with this month's cast: six lines, {time}. Free, no sign-up."), {
          paste: <strong>{t("Paste it all below and press “{button}”.", { button: t("Bring them in") })}</strong>,
          time: t(WRITE_TIME_SPEED),
        })}
      </li>
    </ol>
  );
}

function ExportLine({ t }: { t: T }) {
  return <p>{fillNodes(t("Already have your data export? {open} and pick who to bring."), { open: <Link href={CAI_EXPORT_TOOL_PATH}>{t("Open the ZIP here")}</Link> })}</p>;
}

function WhatToPaste({ t, history }: { t: T; history: boolean }) {
  return (
    <>
      <h2>{t("What to paste")}</h2>
      <ul className="import-how-list">
        <li>
          <strong>{t("From a creator page:")}</strong>{" "}
          {fillNodes(t("copy the fields with their labels: {labels}. Lines inside the definition like {age}, {likes} or W++ are read too."), {
            labels: <code>Name: Tagline: Description: Greeting: Definition:</code>,
            age: <code>Age: 27</code>,
            likes: <code>Likes: tea, storms</code>,
          })}
        </li>
        <li>
          <strong>{t("A character card:")}</strong>{" "}
          {fillNodes(t("the JSON or the PNG that SillyTavern, TavernAI and the apps that share their format export (V1, V2 or V3: {fields}). Only the text inside a PNG is read; the picture isn't uploaded."), {
            fields: <code>name, description, personality, first_mes, mes_example</code>,
          })}
        </li>
        <li>
          <strong>{t("Just a description?")}</strong> {t("Paste it as it is. Text with no labels is read once by the show's free model, to find the name, traits and the rest.")}
        </li>
        {history && (
          <li>
            <strong>{t("Their history, in the second box:")}</strong>{" "}
            {fillNodes(
              t("a chat log, a lorebook, a scenario, example dialogue (a card's own {fields} are read with it). The show's paid model reads it once into at most {n} short lines, and you tick and reword what stays: what's true of them, what happened between the two of you (they know it as your {companion}), and how they talk.", {
                n: HISTORY_ITEMS_MAX,
              }),
              { companion: <Link href="/companion">{t("Companion")}</Link>, fields: <code>scenario, mes_example, character_book</code> },
            )}
          </li>
        )}
      </ul>
      <p className="muted small">
        {history
          ? t("What you paste is sent once to the show's AI model to be read. We never store or log it, and only the lines you keep are saved, where you can edit or delete them later. The show is PG, so a setup written for adult chat doesn't come along.")
          : fillNodes(t("The scenario, chat history and long backstory stay behind: here your character goes on dates on a show, and talks one to one as a {companion}, so they need who they are, not a roleplay setup."), {
              companion: <Link href="/companion">{t("Companion")}</Link>,
            })}{" "}
        {t("Nothing you paste here is saved until you press Create in the builder.")}
      </p>
    </>
  );
}

/** Whose characters may come, and whose page this isn't. */
function Rules({ t, cai }: { t: T; cai: boolean }) {
  return (
    <section className="card">
      <h2>{t("Original characters, fictional adults")}</h2>
      <p>{t("Bring characters you made yourself. Everyone on Botchelor is a fictional adult: a character under 18 stops here, and so does a chat where either of you is, or a real person's name.")}</p>
      <p className="muted small">
        {cai && t("Botchelor isn't connected to Character.AI: you bring what you wrote, and nothing is fetched from your account there.")}{" "}
        {fillNodes(t("Moving from a chat app? {link}."), { link: <Link href={CHARACTER_AI_ALTERNATIVE_PATH}>{t("What Botchelor is, for someone moving their characters")}</Link> })}
      </p>
      {!cai && caiGuideOn() && <CaiGuideLine />}
      <p className="muted small">{t(CAI_TRADEMARK)}</p>
    </section>
  );
}

/**
 * "Bring your character": from another app to here, two ways.
 *
 * The short form (app/import/BringForm.tsx, lib/bring.ts; 2026-12-28): who they are, where the two of them left off, and
 * the character texts first, in a chat that opens at once. For somebody who misses a character, which is who comes here:
 * until it was built the only way on was the whole builder, and two of thirty-nine visitors in a month got to its end.
 *
 * A paste box leads it (app/import/PasteFirst.tsx, lib/import-paste.ts; 2027-01-02): a card, a description or a whole
 * chat fills the short form's boxes, read on the page.
 *
 * The builder's paste box (app/import/ImportForm.tsx, lib/import-character.ts): a paste or a character card in, the
 * /create builder out, filled in, and a date with the cast. Read in the browser; only unlabelled free text goes to the
 * show's free model. With a second, optional box for "their history" (lib/import-history.ts, IMPORT_MEMORIES;
 * 2026-11-15). It's folded under the short form, or the whole page for somebody who came for the builder, or where the
 * short form is off.
 *
 * ?from=cai (the home hero, the Character.AI landing, the posts in docs/launch-kit.md): the same page, with the three
 * steps to copy a Character.AI character above the paste box.
 */
export default async function ImportPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getMetaT();
  const from = importDoor((await searchParams).from);
  const cai = CAI_DOORS.has(from);
  const history = importMemoriesOn();
  const steps = cai && (
    <>
      <CaiSteps t={t} />
      {caiGuideOn() && <CaiGuideLine />}
    </>
  );

  if (bringOn() && !BUILDER_SOURCES.has(from)) {
    return (
      <HandedOver>
        <section className="card import-tool">
          <p className="kicker">{cai ? t("Leaving Character.AI?") : t("Bring your character")}</p>
          <h1 id="bring-title">{t("Pick up where you two left off")}</h1>
          {/* The page leads with a paste box (David, 2027-01-02: "Lead with it"): whatever somebody has in hand fills
              the boxes of the short form under it, read on the page. The outcome is the short form's: they text first.
              The paste box that opens the whole builder stays folded further down; when it was this page's only way
              in, one of seventeen visitors got through it. */}
          <PasteFirst />
          <BringForm from={from} />
          <p className="muted small">{t("An AI plays them, in a chat that opens right here. No phone number, and no account for your first {n} replies.", { n: companionGuestReplies() })}</p>
        </section>

        <section className="card">
          <h2>{t("What happens then")}</h2>
          <ul className="import-how-list">
            <li>
              <strong>{t("They text you first.")}</strong> {t("About where you two left off, in character. All they know of it is what you wrote, so tell them the rest as you go.")}
            </li>
            <li>
              <strong>{t("They're yours alone.")}</strong> {t("Nobody else can open their page, and they're on no list until you put them on the show.")}
            </li>
            <li>
              <strong>{t("What they know is yours too.")}</strong> {t("Read it, change it or delete it from the chat whenever you like.")}
            </li>
          </ul>
          <ExportLine t={t} />
        </section>

        <PasteInstead
          title={t("Or open them in the builder, for a date on the show")}
          from={from}
          history={history}
          above={
            <>
              <p>{t("They open in the builder, filled in from what you paste, and go on a speed date with the cast.")}</p>
              {steps}
            </>
          }
        >
          <WhatToPaste t={t} history={history} />
        </PasteInstead>

        <Rules t={t} cai={cai} />
      </HandedOver>
    );
  }

  return (
    <HandedOver>
      {/* The heading on the booth set (the visual pop audit, 2026-11-20), the tool right under it. The show's clip stood
          beside the heading until the 2026-11-22 audit: on a phone it and a 60-word lede put the paste box on the second
          screen, and a visitor from /alternatives/* has already seen it there. */}
      <SetHero
        set="booth"
        kicker={cai ? t("Leaving Character.AI?") : t("Bring your character")}
        title={cai ? t("Bring your Character.AI character to Botchelor") : t("Bring a character you made in another app")}
        lede={
          cai ? (
            <>
              {t("Copy what you wrote, paste it below, and they open in the builder with their name, bio, traits, voice and hello already in. Then a speed date with the cast, right away.")}
              {history && ` ${t("Months of chats behind you? Paste them in the second box and choose what they remember.")}`}
            </>
          ) : (
            <>
              {t("Paste what you have from Character.AI, SillyTavern or other apps, and they open in the builder, filled in.")}
              {history && ` ${t("Their history can come too, in the second box.")}`}
            </>
          )
        }
      />
      <section className="card import-tool">
        {steps}
        {cai && <ExportLine t={t} />}
        <ImportForm from={from} history={history} />
      </section>
      {/* The cast they'll date, after the tool rather than before it: the paste box stays as near the top as it was. */}
      <FaceRibbon t={t} title={t("Who they'll meet")} />
      <section className="card">
        <WhatToPaste t={t} history={history} />
      </section>
      <Rules t={t} cai={cai} />
    </HandedOver>
  );
}
