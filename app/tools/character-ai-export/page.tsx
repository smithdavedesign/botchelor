import type { Metadata } from "next";
import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import JsonLd from "@/app/JsonLd";
import { caiExportFaq } from "@/lib/cai-export-faq";
import { CAI_EXPORT_APP, CAI_EXPORT_WEB, CAI_GUIDE_PATH, CAI_QUOTES, CAI_SOURCES, caiGuideOn } from "@/lib/cai-guide";
import { localizedPath } from "@/lib/i18n/paths";
import { getMetaT, urlLocale, urlMetaT } from "@/lib/i18n/server";
import { CAI_EXPORT_TOOL_PATH, IMPORT_CAI_PATH } from "@/lib/import-paths";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { TOOLS_PATH } from "@/lib/tools";
import ExportReader from "./ExportReader";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await urlMetaT();

  return pageMetadata({
    title: t("Open your Character.AI export and read your chats · Botchelor"),
    description: t("Character.AI's data export comes as a locked ZIP. Open it in your browser: read, search and save your chats. Nothing is uploaded. Free, no sign-up."),
    path: CAI_EXPORT_TOOL_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });
}

/**
 * Opens a Character.AI data export (2026-12-27): people leaving get a locked ZIP that some computers won't open, holding
 * their characters and every chat as raw data. This reads it on their own device (lib/cai-export.ts), as chats, and
 * anyone in it can be brought to /import from there. Not one of the generators on /tools (lib/tools.ts): those give the
 * same answer to everyone on a link to share, and nothing here is ever to be shared.
 */
export default async function CharacterAiExportPage() {
  const t = await getMetaT();
  const base = siteUrl();
  const path = localizedPath(await urlLocale(), CAI_EXPORT_TOOL_PATH);
  const faq = caiExportFaq(t);

  return (
    <>
      <section className="card ship-tool export-tool">
        <p className="kicker">{t("Free, no sign-up")}</p>
        <h1>{t("Open your Character.AI export")}</h1>
        <p className="lede">{t("Your export is a locked ZIP, and some computers won't open it. This page does: read your chats, search them, save them, or bring someone from them here.")}</p>
        <ExportReader />
        <p className="muted small">{t("Your file isn't uploaded: your browser reads it on this device, and this page forgets it when you close it. The ZIP, and any text you save, stay where they are.")}</p>
      </section>

      <section className="card">
        <h2>{t("Don't have it yet?")}</h2>
        <p>
          {fillNodes(t("Ask Character.AI for it. On the website: {web}. In the app: {app}. Its help page says {time}."), {
            web: <em>{CAI_EXPORT_WEB.join(" → ")}</em>,
            app: <em>{CAI_EXPORT_APP.join(" → ")}</em>,
            time: (
              <>
                “{CAI_QUOTES.exportTime}” (
                <a href={CAI_SOURCES.export} rel="nofollow noopener" target="_blank">
                  {/* i18n-ok: the title of Character.AI's own page */}
                  How do I download my data
                </a>
                )
              </>
            ),
          })}
        </p>
        <p>
          {fillNodes(t("Don't want to wait? {link} from what you remember of them."), { link: <Link href={IMPORT_CAI_PATH}>{t("Bring them here")}</Link> })}{" "}
          {caiGuideOn() && <Link href={CAI_GUIDE_PATH}>{t("How to save your characters and chats by hand")}</Link>}
        </p>
      </section>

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
        <p className="meta">{t("Character.AI is a trademark of its owner. Botchelor isn't affiliated with or endorsed by Character.AI.")}</p>
      </section>

      <JsonLd
        data={[
          breadcrumbJsonLd(
            [
              { name: "Botchelor", path: "/" },
              { name: t("Free OC tools"), path: TOOLS_PATH },
              { name: t("Open your Character.AI export"), path },
            ],
            base,
          ),
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            url: `${base}${path}`,
            mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          },
        ]}
      />
    </>
  );
}
