"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import Avatar from "@/app/Avatar";
import { AI_FICTION, AiFiction } from "@/app/AiLabel";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import PhoneFrame from "@/app/PhoneFrame";
import type { CrisisResources } from "@/lib/crisis";
import type { CharacterRef } from "@/lib/game";
import { shortName } from "@/lib/names";
import type { End } from "@/lib/relationships";
import { isText, type ChainItem, type ChainPage } from "@/lib/text-chain-shared";
import Thread from "./Thread";
import ThreadMenu from "./ThreadMenu";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

type Props = {
  /** The pair, lower id first: the texts route's path. */
  pair: [string, string];
  characters: Record<End, CharacterRef>;
  /** Whose phone it is: the end the viewer owns. Its texts sit on the right. */
  mine: End;
  /** The viewer owns both, so they can switch phones. */
  canFlip: boolean;
  stageLabel: string | null;
  initial: ChainPage;
  /** Today (UTC) from the server, so the day labels print the same on the server and in the browser. */
  today: string;
  /** The viewer has their own model key, so their character can text whenever they like (lib/texting.ts). */
  ownKey: boolean;
  /** The line under the heading, when it's not the usual (a swipe-deck match before its first date). */
  intro?: string;
  /**
   * The thread-only page (/messages): just the phone, filling the screen. One header row: ‹ back to the matches list,
   * who it's with, then on the right the switch to another of this character's chats, the one thing to do next (book,
   * watch) and ⋯ (app/couples/[a]/[b]/ThreadMenu.tsx) for the rest: their story (the couple page) when they have one,
   * the other phone when the viewer owns both, then `more` (a double date, Unmatch).
   */
  page?: { back: string; info: string | null; switcher?: ReactNode; action?: ReactNode; more?: ReactNode };
};

/** Within this of the newest text, the reader is "at the newest" and stays there as the phone resizes. */
const PINNED_PX = 48;
/** Scrolled up past this, a button offers the way back to the newest text. */
const AWAY_PX = 280;
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** While the phone is open it checks for new texts (an agent texting back): soon at first, then less often. */
const POLL_FIRST_MS = 20_000;
const POLL_MAX_MS = 300_000;
const HINT_MAX = 140;

/**
 * A couple's text chain on a phone (lib/text-chain.ts; David, 2026-10-17): every date as a marker, its photo and the
 * morning-after texts right after it, then their texts between dates and the small gifts (app/couples/[a]/[b]/Thread.tsx). It opens on the newest text and scrolls up through the whole
 * history, a page at a time. Full screen fills the screen: the browser's own full screen where it allows it (desktop,
 * Android), a fixed overlay elsewhere (iPhone Safari). The characters' owners only.
 */
export default function TextPhone({ pair, characters, mine, canFlip, stageLabel, initial, today, ownKey, intro, page }: Props) {
  const t = useT();
  const [lo, hi] = pair;
  const [items, setItems] = useState<ChainItem[]>(initial.items);
  const [hint, setHint] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [crisis, setCrisis] = useState<CrisisResources | null>(null);
  const latest = useRef(initial.items);
  latest.current = items;
  const [cursor, setCursor] = useState(initial.cursor);
  const [hasMore, setHasMore] = useState(initial.has_more);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [me, setMe] = useState<End>(mine);
  const [full, setFull] = useState(false);
  const [away, setAway] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const pinned = useRef(true);
  const anchor = useRef<number | null>(null);
  const busy = useRef(false);

  const them: End = me === "lo" ? "hi" : "lo";
  const self = characters[me];
  const other = characters[them];
  const names = `${shortName(characters.lo.name)} and ${shortName(characters.hi.name)}`;

  // Open on the newest text, the way a phone does.
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  // Older texts went in above: keep the reader where they were instead of jumping. New ones came in below: follow them
  // if the reader was at the newest.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (anchor.current !== null) {
      el.scrollTop += el.scrollHeight - anchor.current;
      anchor.current = null;
    } else if (pinned.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [items, sending]);

  /** Adds texts at the newest end, skipping any already shown. */
  const append = useCallback((more: ChainItem[]) => {
    setItems((shown) => {
      const have = new Set(shown.map((i) => i.id));
      const fresh = more.filter((i) => !have.has(i.id));
      return fresh.length ? [...shown, ...fresh] : shown;
    });
  }, []);

  // While the page is open, new texts appear on their own (an agent texting back, the daily text): checked soon after a
  // change, then less and less often while nothing happens, and never while the tab is hidden.
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    let wait = POLL_FIRST_MS;
    let timer = 0;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      const newest = latest.current.at(-1)?.id;
      if (document.visibilityState === "visible" && newest) {
        try {
          const res = await fetch(`/api/couples/${lo}/${hi}/texts?after=${encodeURIComponent(newest)}`, { headers: { accept: "application/json" } });
          const page = res.ok ? ((await res.json()) as ChainPage) : null;
          if (page?.items.length) {
            append(page.items);
            wait = POLL_FIRST_MS;
          } else {
            wait = Math.min(POLL_MAX_MS, wait * 2);
          }
        } catch {
          wait = Math.min(POLL_MAX_MS, wait * 2);
        }
      }
      if (!stopped) timer = window.setTimeout(tick, wait);
    };
    wake.current = () => {
      wait = POLL_FIRST_MS;
      window.clearTimeout(timer);
      timer = window.setTimeout(tick, wait);
    };
    timer = window.setTimeout(tick, wait);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [lo, hi, append]);

  /** The owner's character texts, on their own model key; a house character texts back on it too. */
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setStatus(null);
    pinned.current = true;
    try {
      const res = await fetch(`/api/couples/${lo}/${hi}/texts`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ character_id: self.id, ...(hint.trim() ? { hint: hint.trim() } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      // The owner's own nudge read as wanting to hurt themselves (lib/crisis.ts): the help, whether or not it sent.
      setCrisis(crisisFrom(data));
      if (!res.ok) {
        setStatus({ text: typeof data.message === "string" ? data.message : t("That didn't send. Try again."), error: true });
      } else {
        append(data.items as ChainItem[]);
        setHint("");
        if (typeof data.note === "string") setStatus({ text: data.note });
        wake.current();
      }
    } catch {
      setStatus({ text: t("Network error. Try again."), error: true });
    } finally {
      setSending(false);
    }
  };

  // Whether the reader is at the newest text. Resizing (full screen, turning the phone) keeps them there if so.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onScroll = () => {
      const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
      pinned.current = gap < PINNED_PX;
      setAway(gap > AWAY_PX);
    };
    const resized = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });
    el.addEventListener("scroll", onScroll, { passive: true });
    resized.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      resized.disconnect();
    };
  }, []);

  const loadEarlier = useCallback(async () => {
    if (busy.current || !cursor) return;
    busy.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/couples/${lo}/${hi}/texts?before=${encodeURIComponent(cursor)}`, { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const page = (await res.json()) as ChainPage;
      anchor.current = box.current?.scrollHeight ?? null;
      setItems((shown) => {
        const have = new Set(shown.map((i) => i.id));
        return [...page.items.filter((i) => !have.has(i.id)), ...shown];
      });
      setCursor(page.cursor);
      setHasMore(page.has_more);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [cursor, lo, hi]);

  // Scrolling to the top brings in the texts before it, like any messaging app. A failed load waits for a tap.
  useEffect(() => {
    const el = top.current;
    const root = box.current;
    if (!el || !root || !hasMore || failed) return;
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadEarlier();
      },
      { root, rootMargin: "160px 0px 0px 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [hasMore, failed, loadEarlier]);

  const enter = () => {
    setFull(true);
    const el = stage.current;
    if (el && document.fullscreenEnabled && !document.fullscreenElement) el.requestFullscreen().catch(() => {});
  };
  const leave = useCallback(() => {
    setFull(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);

  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    const back = opener.current;
    root.classList.add("phone-open");
    done.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
    };
    // Leaving the browser's full screen (Esc, a gesture) leaves ours too.
    const onChange = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      root.classList.remove("phone-open");
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onChange);
      back?.focus();
    };
  }, [full, leave]);

  // In full screen, Tab stays inside the phone.
  const trap = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !stage.current) return;
    const els = [...stage.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!els.length) return;
    const first = els[0];
    const last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const toNewest = () => {
    const el = box.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: still ? "auto" : "smooth" });
  };

  const anyTexts = items.some(isText);

  const phone = (
    <div
      ref={stage}
      className={`phone-stage${full ? " is-full" : ""}${page ? " is-page" : ""}`}
      role={full ? "dialog" : undefined}
      aria-modal={full ? true : undefined}
      aria-label={full ? t("Texts between {names}", { names }) : undefined}
      onKeyDown={full ? trap : undefined}
    >
      <PhoneFrame chrome={!full && !page}>
        {page ? (
          <header className="phone-header is-page">
            <Link className="phone-back" href={page.back} aria-label={t("Back to {shortName}'s matches", { shortName: shortName(self.name) })}>
              ‹
            </Link>
            <Link className="phone-contact" href={`/characters/${other.id}`}>
              <Avatar seed={other.id} name={other.name} hue={other.hue} house={other.house} portraitSrc={other.portrait} size={38} />
              <span className="phone-contact-text">
                <span className="phone-contact-name">{shortName(other.name)}</span>
                {stageLabel && <span className="phone-contact-stage">{stageLabel}</span>}
              </span>
            </Link>
            {page.switcher}
            <span className="phone-head-actions">{page.action}</span>
            {(page.info || canFlip || page.more) && (
              <ThreadMenu label={t("More for {shortName} and {shortName2}", { shortName: shortName(self.name), shortName2: shortName(other.name) })}>
                {page.info && (
                  <Link role="menuitem" className="thread-menu-item" href={page.info} data-close>
                    {fillNodes(t("{span} Their dates and story"), { span: <span aria-hidden="true">ⓘ</span> })}
                  </Link>
                )}
                {canFlip && (
                  <button type="button" role="menuitem" className="thread-menu-item" data-close onClick={() => setMe(them)}>
                    {fillNodes(t("{span} See it on {shortName}'s phone"), { span: <span aria-hidden="true">⇄</span>, shortName: shortName(other.name) })}
                  </button>
                )}
                {page.more}
              </ThreadMenu>
            )}
          </header>
        ) : (
          <header className="phone-header">
            <Link
              className="phone-back"
              href={`/characters/${self.id}/relationships`}
              aria-label={t("Back to {shortName}'s relationships", { shortName: shortName(self.name) })}
            >
              ‹
            </Link>
            <Link className="phone-contact" href={`/characters/${other.id}`}>
              <Avatar seed={other.id} name={other.name} hue={other.hue} house={other.house} portraitSrc={other.portrait} size={38} />
              <span className="phone-contact-name">{shortName(other.name)}</span>
              {stageLabel && <span className="phone-contact-stage">{stageLabel}</span>}
            </Link>
            {full ? (
              <button ref={done} type="button" className="phone-head-btn" onClick={leave}>
                {t("Done")}
              </button>
            ) : canFlip ? (
              <button type="button" className="phone-head-btn" onClick={() => setMe(them)} aria-label={t("See it on {shortName}'s phone", { shortName: shortName(other.name) })} title={t("See it on {shortName}'s phone", { shortName: shortName(other.name) })}>
                ⇄
              </button>
            ) : (
              <span aria-hidden="true" />
            )}
          </header>
        )}
        <div ref={box} className="phone-messages" role="region" aria-label={t("Texts between {names}", { names })} tabIndex={0}>
          {hasMore ? (
            <div ref={top} className="phone-earlier">
              <button type="button" className="phone-earlier-btn" onClick={() => void loadEarlier()} disabled={loading}>
                {loading ? t("Loading…") : failed ? t("Couldn't load them. Try again") : t("Load earlier texts")}
              </button>
            </div>
          ) : (
            anyTexts && <p className="phone-start">{t("The start of their texts")}</p>
          )}
          <Thread items={items} me={me} characters={characters} today={today} />
          {!anyTexts && !sending && (
            <p className="phone-note phone-empty">
              {t("No texts yet. The morning after a date they text each other, and couples on good terms keep texting between dates.")}
            </p>
          )}
          {sending && (
            <div className="phone-msg phone-msg-me starts ends" role="status" aria-label={t("{shortName} is typing", { shortName: shortName(self.name) })}>
              <p className="phone-bubble chat-typing" aria-hidden="true">
                <span />
                <span />
                <span />
              </p>
            </div>
          )}
        </div>
        {away && (
          <button type="button" className="phone-jump" onClick={toNewest} aria-label={t("Jump to the newest text")}>
            ↓
          </button>
        )}
        {status && (
          <p className={`phone-status-line${status.error ? " is-error" : ""}`} role={status.error ? "alert" : "status"}>
            {status.text}
          </p>
        )}
        {crisis && <CrisisNotice resources={crisis} onClose={() => setCrisis(null)} />}
        {/* Always there, quietly: who's texting (New York's and California's companion laws: tell people it's AI). */}
        <AiFiction text={t(AI_FICTION)} className="phone-ai-line" />
        {ownKey ? (
          <form className="phone-compose phone-compose-form" onSubmit={send}>
            <input
              className="phone-compose-input"
              value={hint}
              onChange={(e) => setHint(e.target.value.slice(0, HINT_MAX))}
              placeholder={t("What should {shortName} say? (optional)", { shortName: shortName(self.name) })}
              aria-label={t("A nudge for {shortName}'s next text (optional)", { shortName: shortName(self.name) })}
              disabled={sending}
            />
            <button type="submit" className="phone-send" disabled={sending} aria-label={t("{shortName} texts {shortName2}", { shortName: shortName(self.name), shortName2: shortName(other.name) })} title={t("Send")}>
              ↑
            </button>
          </form>
        ) : (
          <p className="phone-compose">{fillNodes(t("💬 Only {names} can text here"), { names })}</p>
        )}
      </PhoneFrame>
    </div>
  );

  if (page) {
    return (
      <section className="thread-page" id="texts" aria-label={t("Texts between {names}", { names })}>
        {phone}
      </section>
    );
  }

  return (
    <section className="card phone-card" id="texts" aria-labelledby="texts-title">
      <div className="section-head">
        <h2 id="texts-title">{t("Their texts")}</h2>
        <button ref={opener} type="button" className="button-ghost small" onClick={enter}>
          {t("⤢ Full screen")}
        </button>
      </div>
      <p className="muted small">
        {intro ?? t("Every text since their first date: the morning after each date, then their texts between dates. Only the characters' owners see this.")}
      </p>
      {phone}
      {!ownKey && (
        <p className="muted small phone-key-hint">
          {fillNodes(t("Want more than the daily text? {link} and {shortName} texts {shortName2} whenever you like, as much as you like, on your model."), { link: <Link href="/account/keys#dates">{t("Connect your own model key")}</Link>, shortName: shortName(self.name), shortName2: shortName(other.name) })}
        </p>
      )}
    </section>
  );
}
