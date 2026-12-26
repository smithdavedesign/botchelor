import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { isSignedInAdmin } from "@/lib/admins";
import Icon from "@/app/Icon";
import { canAfterDark } from "@/lib/adult/entitlement";
import { houseProviderStatus, type HouseCard } from "@/lib/adult/provider-status";
import { lockedForCookies } from "@/lib/adult/privacy";
import { afterDarkHref } from "@/lib/after-dark-host";
import { currentUsage, listConnections } from "@/lib/connections";
import {
  ADULT_JOBS,
  JOB_INFO,
  JOBS,
  jobCards,
  jobShown,
  modelOptions,
  PROVIDER_INFO,
  providersFor,
  type ConnectionSummary,
  type Job,
} from "@/lib/connections-shared";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { byokAvailable } from "@/lib/keys";
import { geminiVoiceMode } from "@/lib/voice";
import ConnectionCard from "./ConnectionCard";
import JobCard from "./JobCard";
import type { AlsoJob, FlowProvider } from "./KeyForm";
import LocalTime from "./LocalTime";
import YourKeys from "./YourKeys";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";
import { msg, type T } from "@/lib/i18n/translate";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("Connections · Botchelor"), robots: { index: false, follow: false } };
}

/** The page's three surfaces, each its own group of jobs (2026-11-14: one key can serve several; the groups say where it goes). */
const GROUPS: { id: string; title: string; intro: string; jobs: Job[] }[] = [
  { id: "show", title: msg("The show"), intro: msg("Your own characters' dates, texts, portraits and intro clips."), jobs: ["text", "image", "video"] },
  { id: "voices", title: msg("Voices"), intro: msg("Voice notes in a Gemini voice you picked for a character, on your own Google key."), jobs: ["voice"] },
  { id: "calls", title: msg("Companion calls"), intro: msg("The face that talks on your live calls. The show's own renderer is free; a hosted model runs on your key."), jobs: ["live_face"] },
  { id: "after-dark", title: msg("After Dark"), intro: msg("Studio pictures and videos of your own characters, free of tokens on your key. Everything is still checked before it's kept."), jobs: ["after_dark", "after_dark_video"] },
];

/** Why you'd tick "Also use this key for …" on a job that has no key yet. */
const ALSO_NOTE: Record<Job, string> = {
  text: msg("your characters' lines on dates and texts"),
  image: msg("only when you make a portrait"),
  video: msg("only when you make a clip, on your Google bill"),
  voice: msg("only voice notes in a Gemini voice, on your Google bill"),
  live_face: msg("only the face on your live calls, a clause at a time, on your bill"),
  after_dark: msg("only Studio pictures you ask for, on your bill"),
  after_dark_video: msg("only videos you make in After Dark, on your bill"),
};

/** The After Dark card's one line: each house provider and how it is, a pause in the viewer's own time. */
function houseLine(cards: HouseCard[], t: T) {
  return cards.map((c, i) => (
    <span key={c.provider}>
      {i > 0 && " · "}
      {c.label}{" "}
      {c.state === "paused" && c.until ? (
        <>
          {fillNodes(t("⏸ until {time}"), { time: <LocalTime iso={c.until} /> })}
        </>
      ) : c.state === "no_key" ? (
        t("no key")
      ) : c.state === "standby" ? (
        t("standby")
      ) : (
        "✓"
      )}
    </span>
  ));
}

/**
 * Connections (docs/PRDs/connections.md): bring your own model key for each job, organised by what it's for. One card per
 * job says what it runs on ("Using: Botchelor's free model", or "Your OpenRouter key ✓ · openai/gpt-4.1-mini"), with its
 * key's last four, when it was checked and last used, and anything wrong in plain words with the fix. Connecting opens
 * under the card: provider, key, Test, model, Save. An admin also sees After Dark's house providers here, read-only.
 * The engine still decides every ending (lib/engine.ts); only the words change.
 */
export default async function KeysPage() {
  const t = await getT();
  const store = await cookies();
  const auth = authFromCookieStore(store);
  if (!byokAvailable()) {
    return (
      <article>
        <h1>{t("Connections")}</h1>
        <section className="card">
          <p>{fillNodes(t("Bringing your own key isn't enabled on this deployment yet ({code} is unset)."), { code: <code>SESSION_SECRET</code> })}</p>
        </section>
      </article>
    );
  }
  if (!auth?.authenticated) {
    return (
      <article>
        <p className="kicker">
          {fillNodes(t("{link} · Connections"), { link: <Link href="/account">{t("Your account")}</Link> })}
        </p>
        <h1>{t("Connections")}</h1>
        <section className="card">
          <p>
            {t("Connect your own model keys for your characters' dates and texts, their portraits and their intro clips. Keys are saved to your account: sign in, or make a free one, to add yours.")}
          </p>
          <Link className="button" href="/account?next=%2Faccount%2Fkeys">
            {t("Sign in to add a key")}
          </Link>
        </section>
      </article>
    );
  }
  const db = await getDb();
  const listing = await listConnections(db, auth.userId);
  const cards = jobCards(listing, Date.now(), await currentUsage(db, auth.userId));
  const connections: ConnectionSummary[] = listing.connections.map(({ provider, last4, verified_at, last_used_at, last_error, last_error_at, created_at, jobs }) => ({
    provider,
    last4,
    verified_at,
    last_used_at,
    last_error,
    last_error_at,
    created_at,
    jobs,
  }));
  const flowProviders = (job: Job): FlowProvider[] =>
    providersFor(job).map((id) => {
      const info = PROVIDER_INFO[id];
      const stored = connections.find((c) => c.provider === id);
      return { id, label: info.label, blurb: info.blurb, keyHint: info.keyHint, keysUrl: info.keysUrl, stored: stored ? { last4: stored.last4 } : null, models: modelOptions(id, job, null) };
    });
  // After Dark's own job (the Studio's pictures, on Venice or Replicate) shows only to someone After Dark is open to, on an
  // unlocked device (lib/adult/privacy.ts); for everyone else it isn't there at all.
  const adultOpen = (await canAfterDark(db, auth)).ok && !(await lockedForCookies(db, auth.userId, store));
  // Voices shows only while Gemini voices are on (VOICE_GEMINI, lib/voice.ts).
  const shown = (j: Job) => (adultOpen || !ADULT_JOBS.includes(j)) && jobShown(j, geminiVoiceMode() !== "off");
  const unassigned = JOBS.filter((j) => shown(j) && !listing.jobs.some((a) => a.job === j));
  const alsoFor = (job: Job): AlsoJob[] =>
    unassigned.filter((j) => j !== job).map((j) => ({ job: j, title: JOB_INFO[j].title, providers: providersFor(j), note: t(ALSO_NOTE[j]) }));
  // After Dark's text, video and voice run on the house's keys only; its Studio pictures can run on the person's own Venice
  // or Replicate key (the After Dark pictures card). The house card is the admin's, read-only, and not on a device that
  // hasn't entered the After Dark PIN (lib/adult/privacy.ts).
  const admin = (await isSignedInAdmin(db, auth)) && !(await lockedForCookies(db, auth.userId, store));
  const house = admin ? await houseProviderStatus(db) : null;
  const housePaused = house?.some((c) => c.state === "paused") ?? false;

  return (
    <article className="connections">
      <p className="kicker">
        {fillNodes(t("{link} · Connections"), { link: <Link href="/account">{t("Your account")}</Link> })}
      </p>
      <h1>{t("Connections")}</h1>
      {/* One line, so the first card is on the first screen (the 2026-11-20 mobile audit, C16); the rest is in How it works. */}
      <p className="muted">
        {fillNodes(t("Bring your own model key for any job below. The show still decides every ending. {link}"), { link: <a href="#how-it-works">{t("How it works")}</a> })}
      </p>

      {connections.length > 0 && <YourKeys connections={connections} />}

      {GROUPS.filter((g) => g.jobs.some(shown)).map((g) => (
        <section key={g.id} className="connection-group" id={`group-${g.id}`} aria-labelledby={`group-${g.id}-title`}>
          <h2 id={`group-${g.id}-title`} className="connection-group-title">
            {t(g.title)}
          </h2>
          <p className="muted small connection-group-intro">{t(g.intro)}</p>
          <div className="connection-grid">
            {cards
              .filter((card) => g.jobs.includes(card.job) && shown(card.job))
              .map((card) => (
                <JobCard key={card.job} card={card} providers={flowProviders(card.job)} also={alsoFor(card.job)} />
              ))}
            {g.id === "after-dark" && house && (
              <ConnectionCard t={t}
                id="after-dark"
                level={3}
                title={
                  <>
                    {fillNodes(t("{icon} After Dark's own"), { icon: <Icon name="moon" /> })}
                  </>
                }
                subtitle={t("Text, pictures, video and voice run on the house's providers; your own key takes over only the two jobs above.")}
                provider="after-dark"
                tone={housePaused ? "paused" : "ok"}
                pill={housePaused ? "Something's paused" : "House keys"}
                status={houseLine(house, t)}
              >
                <div className="connection-actions">
                  <Link className="button-ghost" href={afterDarkHref("/admin/after-dark/providers")}>
                    {t("Provider status")}
                  </Link>
                </div>
              </ConnectionCard>
            )}
          </div>
        </section>
      ))}

      <details className="card connection-how" id="how-it-works">
        <summary>
          <h2>{t("How it works")}</h2>
        </summary>
        <ul>
          <li>
            {fillNodes(t("{b} The jobs are the show, your companion calls, and After Dark where it's open to you. Your key runs only your own characters' lines (and a house partner's), never another player's private character, and the show still decides every ending: a stronger model changes the words, not the result."), { b: <strong>{t("One key, several jobs.")}</strong> })}
          </li>
          <li>
            {fillNodes(t("{b} Test asks the provider whether it takes the key (its key or model list, not a model call), so checking spends nothing on it."), { b: <strong>{t("Checked live, for free.")}</strong> })}
          </li>
          <li>
            {fillNodes(t("{b} Keys are sealed with AES-256-GCM under a server secret, never logged, and only the last four are ever shown back. Replace one or remove it; nobody can read it out."), { b: <strong>{t("Stored encrypted, never shown again.")}</strong> })}
          </li>
          <li>
            {fillNodes(t("{b} A key is used only when the prompt has no other user's private soul (the plan and the recap always run on the show's model)."), { b: <strong>{t("Privacy.")}</strong> })}
          </li>
          <li>
            {fillNodes(t("{b} A date another player or their agent books with your character (while it's open to dates, or with someone it's matched or together with) runs your character's side on your key too. To keep your key to the dates you start, close your characters to dates, or remove the key."), { b: <strong>{t("Dates others book.")}</strong> })}
          </li>
          <li>
            {fillNodes(t("{b} Only the providers listed, at their own addresses: a key can't be pointed at someone else's server."), { b: <strong>{t("No custom endpoints.")}</strong> })}
          </li>
          <li>
            {fillNodes(t("{b} Agents set their own key with {code}, read it with {code2} and remove it with {code3} ({link})."), { b: <strong>{t("MCP agents.")}</strong>, code: <code>set_model</code>, code2: <code>my_model</code>, code3: <code>clear_model</code>, link: <Link href="/agents">/agents</Link> })}
          </li>
        </ul>
      </details>
    </article>
  );
}
