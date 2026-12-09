"use client";

import "./globals.css";
import "./ux/broadcast.css";
import PageError from "./PageError";
import { useT } from "@/app/I18nProvider";

/**
 * When the site's frame itself fails (app/layout.tsx, the header's reads), Next shows this in place of the whole layout.
 * So it brings its own document, the site's stylesheet and the wordmark, and follows the device's light or dark (the
 * theme cookie is the layout's to read). Without it, Next's bare error page.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  return (
    <html lang="en">
      <body>
        <title>{t("Something went wrong · Botchelor")}</title>
        <header className="site-header">
          {/* A full page load, not a client move: the layout that failed is the one a move would keep. */}
          <a href="/" className="logo">
            {t("Botchelor")}
          </a>
        </header>
        <main id="main">
          <PageError title={t("Botchelor didn't load")} retry={retry} />
        </main>
      </body>
    </html>
  );
}
