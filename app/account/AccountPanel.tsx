"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { trackConversion } from "../conversion";
import { requestJson } from "../request";
import EmailLink from "./EmailLink";
import EmailNotifications from "./EmailNotifications";
import FirstPassword from "./FirstPassword";
import ForgotPassword from "./ForgotPassword";
import MlConsent from "./MlConsent";
import PasswordSettings from "./PasswordSettings";
import YourDates from "./YourDates";
import { DELETE_ACCOUNT_ID } from "./DeleteAccount";
import { fillNodes } from "@/app/fillNodes";
import Avatar from "../Avatar";
import CharacterName from "../CharacterName";
import Icon from "../Icon";
import { useT } from "../I18nProvider";
import { msg } from "@/lib/i18n/translate";
import { COMPANION_FREE_PER_DAY } from "@/lib/companion-shared";
import { shortName } from "@/lib/names";

/** `name`: what to call it back to its owner, its handle or else its address, masked (lib/auth.ts accountName). */
type Account = { handle: string | null; name: string | null; has_password: boolean; has_google: boolean };

type Me = {
  points: number;
  authenticated: boolean;
  account: Account | null;
  accounts_available: boolean;
  google_available: boolean;
  /** "Email me a link" can be asked for here (app/api/auth/email-link). */
  email_link_available?: boolean;
};
type Character = { id: string; name: string; hue?: number | null; portrait?: string | null; unfinished?: true };

/**
 * One of your characters as a tile (2026-11-13 design lift: each was a row of four identical underlined links): the face,
 * the name, one main thing to do (send them on a date) and the rest as quiet links. Your own: its page is open to you
 * even when it's private, so everything links.
 */
export function AccountCharacterTile({ c }: { c: Character }) {
  const t = useT();
  const id = encodeURIComponent(c.id);
  const go = c.unfinished
    ? { href: `/characters/${c.id}/edit`, label: t("Finish {name}'s profile", { name: shortName(c.name) }) }
    : { href: `/create?character=${id}`, label: t("Send on a date") };

  return (
    <li className="account-character card">
      <Link href={`/characters/${c.id}`} className="account-character-face" aria-label={t("{name}'s page", { name: c.name })}>
        <Avatar seed={c.id} name={c.name} hue={c.hue ?? null} portraitSrc={c.portrait ?? null} size={56} decorative />
      </Link>
      <div className="account-character-body">
        <CharacterName character={c} avatar={false} strong className="account-character-name" />
        <span className="account-character-links">
          <Link href={`/matches?character=${id}`}>
            <Icon name="chat" /> {t("Matches")}
          </Link>
          <Link href={`/swipe?character=${id}`}>
            <Icon name="heart" /> {t("Swipe")}
          </Link>
          <Link href={`/characters/${c.id}/edit`}>{t("Edit")}</Link>
        </span>
      </div>
      <Link href={go.href} className="button small account-character-go">
        {go.label}
      </Link>
    </li>
  );
}

/**
 * Which tab the sign-in card opens on: the last one used in this browser, so someone coming back lands on Sign in
 * (2026-10-31 UX audit: everyone landed on Create an account, and signing in was a small link under the form).
 */
const AUTH_MODE_KEY = "bz_auth_mode";

/** A job card's one line, from /api/me/connections (lib/connections-shared.ts jobCards). */
type ConnectionLine = { job: string; title: string; status: string; state: "unset" | "connected" | "error"; error: { message: string } | null };

/**
 * The account page. Anonymous by default: an account is optional and only ADDS things (your characters and
 * dates follow you across devices, private dates, a key you bring). Signing out returns to anonymous play.
 * Your characters and dates show either way — they belong to this browser's session.
 */
/** The signed-in account page's jump links, in the page's order (app/account/page.tsx renders Appearance and Scenes). */
export function accountJumps({ characters, password, persona }: { characters: number; password: boolean; persona: boolean }): { id: string; label: string }[] {
  return [
    { id: "signed-in", label: msg("Account") },
    { id: "your-characters", label: msg("Characters") },
    ...(characters > 0 ? [{ id: "your-dates", label: msg("Dates") }] : []),
    ...(password ? [{ id: "password", label: msg("Password") }] : []),
    { id: "model-key", label: msg("Connections") },
    { id: "appearance", label: msg("Appearance") },
    ...(persona ? [{ id: "persona", label: msg("You in scenes") }] : []),
  ];
}

export default function AccountPanel({
  next = null,
  signIn = false,
  emailConfirmed = null,
  persona = false,
}: {
  next?: string | null;
  /** Sent here by a page only its owner can open (lib/sign-in-href.ts): they have an account, so the card opens on Sign in. */
  signIn?: boolean;
  emailConfirmed?: "confirmed" | "invalid" | null;
  /** "Who you are in scenes" is on the page (app/account/PersonaCard.tsx): a jump link to it. */
  persona?: boolean;
}) {
  const router = useRouter();
  const t = useT();
  // Sent here by a companion conversation (its guest wall or a voice note's "with a free account"), to come back to it.
  // A character's Text button at the guest wall comes back to their page (?text=1, app/companion/TalkButton.tsx).
  const fromCompanion = Boolean(next && (/^\/companion\/(?!plan\b)[^/?#]+/.test(next) || /^\/characters\/[^/?#]+\?text=1$/.test(next)));
  const [me, setMe] = useState<Me | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [connections, setConnections] = useState<ConnectionLine[]>([]);
  const [mode, setModeState] = useState<"login" | "register">(signIn ? "login" : "register");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // "Forgot your password?" in place of the sign-in form (lib/account-recovery.ts).
  const [forgot, setForgot] = useState(false);
  // "Email me a link" in its place (lib/link-sign-in.ts): the way in without a password.
  const [byEmail, setByEmail] = useState(false);
  const setMode = (m: "login" | "register") => {
    setModeState(m);
    setError(null);
    setForgot(false);
    setByEmail(false);
    try {
      localStorage.setItem(AUTH_MODE_KEY, m);
    } catch {
      /* storage blocked (a private window): not remembered */
    }
  };
  useEffect(() => {
    try {
      if (localStorage.getItem(AUTH_MODE_KEY) === "login") setModeState("login");
    } catch {
      /* storage blocked (a private window): not remembered */
    }
  }, []);

  const load = useCallback(async () => {
    const [m, c] = await Promise.all([
      fetch("/api/me").then((r) => r.json()),
      fetch("/api/me/characters").then((r) => r.json()),
    ]);
    setMe(m as Me);
    setCharacters((c.characters ?? []) as Character[]);
    if ((m as Me).authenticated) {
      const k = await fetch("/api/me/connections").then((r) => r.json()).catch(() => ({}));
      setConnections((k.cards ?? []) as ConnectionLine[]);
    } else {
      setConnections([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const body =
      mode === "register"
        ? { handle: String(form.get("handle") ?? ""), email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), attest: form.get("attest") === "on" }
        : { handle: String(form.get("handle") ?? ""), password: String(form.get("password") ?? "") };
    const { ok, message } = await requestJson(`/api/auth/${mode}`, body).catch(() => ({ ok: false, message: t("Network error.") }));
    setBusy(false);
    if (ok) {
      // Whoever has an account signs in next time.
      try {
        localStorage.setItem(AUTH_MODE_KEY, "login");
      } catch {
        /* storage blocked (a private window): not remembered */
      }
    }
    if (ok && mode === "register") trackConversion("sign_up", { method: "password" });
    if (ok && next) window.location.assign(next); // back where they were going (the shop, to buy)
    else if (ok) {
      await load();
      // #1034 (the 2026-10-30 prod loop: "After Dark was missing from the nav on /account right after sign-in"): the nav and
      // its meter are drawn on the server for who was signed in before, so they're drawn again.
      router.refresh();
    } else setError(message);
  }

  // Everywhere: every device and browser this account is signed in on, not just this one (app/api/auth/logout).
  async function signOut(everywhere = false) {
    setBusy(true);
    await requestJson("/api/auth/logout", everywhere ? { everywhere: true } : {}).catch(() => {});
    setBusy(false);
    await load();
    router.refresh();
  }

  // Holds the panel's room while it loads, so the page doesn't jump by ~1,000px when it arrives (a layout shift of 0.61).
  if (!me) return <p className="muted account-loading" aria-busy="true">{t("Loading…")}</p>;

  const authCard =
    me.authenticated && me.account ? (
      <section className="card" id="signed-in">
        <h2>{me.account.name ? t("Signed in as {handle}", { handle: me.account.name }) : t("Signed in")}</h2>
        <p className="muted">
          {t("Your characters and dates follow you across devices.")} {me.points === 1 ? t("1 point so far.") : t("{n} points so far.", { n: me.points })}
        </p>
        <div className="account-actions">
          <a href="/api/me/export" className="button-ghost">
            {t("Download your data")}
          </a>
          <button type="button" className="button-ghost" onClick={() => signOut()} disabled={busy}>
            {t("Sign out")}
          </button>
          <button type="button" className="button-ghost" onClick={() => signOut(true)} disabled={busy}>
            {t("Sign out everywhere")}
          </button>
        </div>
        <p className="muted small">
          {t("Signing out returns you to anonymous play. Sign out everywhere does it on every device you've signed in on. To delete your account and all its data, use")}{" "}
          <a href={`#${DELETE_ACCOUNT_ID}`}>{t("Delete my account")}</a> {t("at the foot of this page.")}
        </p>
      </section>
    ) : !me.accounts_available ? (
      <section className="card">
        <h2>{t("Accounts")}</h2>
        <p className="notice">{t("You're playing anonymously, which is all you need. Accounts aren't enabled on this deployment yet.")}</p>
      </section>
    ) : (
      <section className="card account-auth">
        <h2 className="sr-only">{t("Your account")}</h2>
        <div
          className="segmented auth-tabs"
          role="tablist"
          aria-label={t("Sign in or create an account")}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            const other = mode === "login" ? "register" : "login";
            setMode(other);
            document.getElementById(`auth-tab-${other}`)?.focus();
          }}
        >
          {(
            [
              ["login", msg("Sign in")],
              ["register", msg("Create account")],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              id={`auth-tab-${m}`}
              type="button"
              role="tab"
              className="segmented-tab"
              aria-selected={mode === m}
              aria-controls="auth-panel"
              tabIndex={mode === m ? 0 : -1}
              onClick={() => setMode(m)}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <div id="auth-panel" role="tabpanel" aria-labelledby={`auth-tab-${mode}`} className="auth-panel">
        {next === "/shop" && (
          <p className="notice">{t("Sign in or create an account to buy. Your characters and dates come with you, and you'll go straight back to the shop.")}</p>
        )}
        {signIn && next && mode === "login" && <p className="notice">{t("Sign in to open that page. You'll go straight back to it.")}</p>}
        {fromCompanion && !(signIn && mode === "login") && (
          // From a companion's "Keep talking" (2026-12-08 checkout walk): the general "Optional. Anonymous play already
          // works" line answered a question nobody coming from a conversation was asking.
          <p className="notice">
            {t("A free account keeps this conversation going: {n} free replies a day across every companion, and they remember everything you've said.", { n: COMPANION_FREE_PER_DAY })}
          </p>
        )}
        <p className="muted" hidden={next === "/shop" || fromCompanion || mode === "login"}>
          {/* Not "keep dates private": anyone can, signed in or not (2026-11-22 audit). */}
          {t("An account keeps your characters across devices and lets you bring your own model key. We'll send a link to confirm your email.")}
        </p>
        {forgot && mode === "login" ? (
          <ForgotPassword onBack={() => setForgot(false)} />
        ) : byEmail && mode === "login" ? (
          <EmailLink next={next} onBack={() => setByEmail(false)} />
        ) : (
          <>
            {me.google_available && (
              <a className="button-google" href={next ? `/api/auth/google/start?next=${encodeURIComponent(next)}` : "/api/auth/google/start"}>
                {t("Continue with Google")}
              </a>
            )}
            {/* The one way in for an account a chat's link made, and a way in without the password for the rest. */}
            {mode === "login" && me.email_link_available && (
              <button type="button" className="button-google auth-by-email" onClick={() => setByEmail(true)} data-track="account-email-link">
                {t("Email me a link")}
              </button>
            )}
            {(me.google_available || (mode === "login" && me.email_link_available)) && <p className="muted small or-divider">{t("or use a handle")}</p>}
            <form onSubmit={submit}>
              <label>
                {t("Handle")}
                <input type="text" name="handle" required minLength={3} maxLength={20} autoComplete="username" placeholder={t("3-20 letters, numbers or _")} />
              </label>
              {mode === "register" && (
                // Asked at sign-up (David, 2026-12-08): the confirmation link goes to it (app/api/auth/register).
                <label>
                  {t("Email")}
                  <input type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" />
                </label>
              )}
              <label>
                {t("Password")}
                <input type="password" name="password" required minLength={8} maxLength={200} autoComplete={mode === "register" ? "new-password" : "current-password"} />
              </label>
              {mode === "register" && (
                <label className="check">
                  <input type="checkbox" name="attest" required />
                  <span>{t("I'm 18 or older.")}</span>
                </label>
              )}
              <button type="submit" disabled={busy}>
                {busy ? "…" : mode === "register" ? t("Create account") : t("Sign in")}
              </button>
              {mode === "register" && (
                <p className="muted small">
                  {fillNodes(t("Creating an account means you agree to the {terms} and the {privacy}."), { terms: <Link href="/terms">{t("terms")}</Link>, privacy: <Link href="/privacy">{t("privacy notice")}</Link> })}
                </p>
              )}
            </form>
            {error && <p className="error">{error}</p>}
            {mode === "login" && (
              <p>
                <button type="button" className="link-button" onClick={() => setForgot(true)}>
                  {t("Forgot your password?")}
                </button>
              </p>
            )}
          </>
        )}
        </div>
      </section>
    );

  // An account an email's link made, which signs in with a link and nothing else (lib/link-sign-in.ts).
  const byLink = me.account !== null && !me.account.has_password && !me.account.has_google;

  // Jump links for a signed-in account (the 2026-11-20 mobile audit, C15): the page runs about five phone screens of
  // separate cards, so finding Appearance or Sign out again meant scrolling. Only to cards that are always there for
  // them (email and training cards hide themselves when unavailable, so they're reached through their neighbours).
  const jumps = me.authenticated
    ? accountJumps({ characters: characters.length, password: Boolean(me.account?.has_password) || byLink, persona })
    : [];

  return (
    <>
      {jumps.length > 0 && (
        <nav className="account-jumps scroll-row" aria-label={t("On this page")}>
          {jumps.map((j) => (
            <a key={j.id} className="chip" href={`#${j.id}`}>
              {t(j.label)}
            </a>
          ))}
        </nav>
      )}
      {authCard}

      {/* With no characters there are no dates either: one line, not two empty cards (2026-10-31 UX audit). */}
      <section className="card" id="your-characters">
        <h2>{t("Your characters")}</h2>
        {characters.length === 0 ? (
          <p className="muted">
            {t("No characters or dates yet.")} <Link href="/create">{t("Make your character")}</Link>
            {t(": it's yours to edit any time.")}
          </p>
        ) : (
          <ul className="account-characters">
            {characters.map((c) => (
              <AccountCharacterTile key={c.id} c={c} />
            ))}
          </ul>
        )}
      </section>

      {characters.length > 0 && <YourDates />}

      {/* The settings below what's theirs (2026-10-31 UX audit, D8: a signed-in page opened on email and training). */}
      {me.authenticated && me.account?.has_password && <PasswordSettings handle={me.account.handle} />}
      {me.authenticated && byLink && <FirstPassword onChosen={load} />}
      {me.authenticated && <EmailNotifications confirmed={emailConfirmed} />}
      {me.authenticated && <MlConsent />}

      {me.authenticated && (
        <section className="card" id="model-key">
          <h2>{t("Connections (optional)")}</h2>
          <p className="muted small">
            {t("Your own model keys, by what they're for: your characters' dates and texts, their portraits, their intro clips. Stored encrypted; only the last four are ever shown.")}
          </p>
          {connections.length > 0 && (
            <ul className="account-connections">
              {connections.map((c) => (
                <li key={c.job} className={c.state === "error" ? "is-error" : undefined}>
                  <strong>{c.title}:</strong> <span className="muted">{c.error ? c.error.message : c.status}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="account-actions">
            <Link href="/account/keys" className="button-ghost">
              {t("Manage connections")}
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
