import Link from "next/link";
import { alternativePath, type Alternative } from "@/lib/alternatives";
import { ALTERNATIVE_APPS_CHECKED, checkedDay, FACT_LABELS, NAMES_NOTE, pageForApp, shownFacts, type AlternativeApp, type AppFact } from "@/lib/alternative-apps";
import { fillNodes } from "@/app/fillNodes";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { english, type T } from "@/lib/i18n/translate";

/**
 * A quiet link to the page that says something: ours in the site, another app's in a new tab and never followed. A
 * fact that rests on two pages has "source" and "source 2".
 */
function Source({ app, href, what, second = false, t = english }: { app: AlternativeApp; href: string; what: string; second?: boolean; t?: T }) {
  const label = (
    <>
      {second ? t("source 2") : t("source")}
      <span className="sr-only">{`: ${app.name}, ${what}`}</span>
    </>
  );
  return app.self ? (
    <Link className="muted small" href={href}>
      {label}
    </Link>
  ) : (
    <a className="muted small" href={href} rel="nofollow noopener" target="_blank">
      {label}
    </a>
  );
}

/**
 * The apps people use instead of the page's own (lib/alternative-apps.ts), under the hero: alphabetical, each a block
 * of facts from its own site with a link to where it says so, and no pictures, marks, scores or verdicts. Blocks stack
 * at every width; each app's facts use the press page's list, one column on a phone. Its links are quiet: the page's
 * one loud button stays "Bring your character". `now` decides which dated facts still show (lib/alternative-apps.ts).
 */
export default function AlternativeApps({ alt, apps, now = new Date(), t = english, locale = DEFAULT_LOCALE }: { alt: Alternative; apps: readonly AlternativeApp[]; now?: Date; t?: T; locale?: Locale }) {
  return (
    <section className="card alt-apps" aria-labelledby="alt-apps-title">
      <h2 id="alt-apps-title">{t("{length} apps people use instead of {name}", { length: apps.length, name: alt.name })}</h2>
      <p className="muted small">
        {fillNodes(t("In alphabetical order. Each fact links to the page it's from, the app's own or a court's record, and was checked on {time} unless it gives its own date. Prices and rules change, so check there before you pay."), { time: <time dateTime={ALTERNATIVE_APPS_CHECKED}>{checkedDay(ALTERNATIVE_APPS_CHECKED, locale)}</time> })}
      </p>
      <ul className="alt-apps-list">
        {apps.map((app) => {
          const page = app.self ? undefined : pageForApp(app.id);
          const facts = shownFacts(app, now);
          return (
            <li key={app.id} className="alt-app">
              <h3>
                {app.self ? (
                  <Link href={app.home}>{app.name}</Link>
                ) : (
                  <a href={app.home} rel="nofollow noopener" target="_blank">
                    {app.name}
                  </a>
                )}
                {app.self && <span className="muted small"> {t("(this site)")}</span>}
              </h3>
              <p>
                {app.about} <Source t={t} app={app} href={app.aboutSource ?? app.home} what="what it is" />
              </p>
              {facts.length > 0 && (
                <dl className="press-facts">
                  {facts.map((f) => (
                    <FactRow t={t} key={`${f.kind}-${f.source}-${f.value}`} app={app} label={FACT_LABELS[f.kind]} fact={f} />
                  ))}
                </dl>
              )}
              {page && (
                <p className="muted small">
                  <Link href={alternativePath(page)}>{t("Moving from {name}", { name: app.name })}</Link>
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="muted small">{NAMES_NOTE}</p>
    </section>
  );
}

function FactRow({ app, label, fact, t }: { app: AlternativeApp; label: string; fact: AppFact; t: T }) {
  const what = label.toLowerCase();
  return (
    <>
      <dt>{label}</dt>
      <dd>
        {fact.value} <Source t={t} app={app} href={fact.source} what={what} />
        {fact.also && (
          <>
            <span className="muted small"> · </span>
            <Source t={t} app={app} href={fact.also} what={what} second />
          </>
        )}
      </dd>
    </>
  );
}
