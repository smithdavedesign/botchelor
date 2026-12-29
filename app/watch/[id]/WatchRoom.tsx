"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Avatar from "@/app/Avatar";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import { NotInStoreApp } from "@/app/StoreApp";
import Icon from "@/app/Icon";
import Scene, { sceneBackground } from "@/app/Scene";
import { bigLine, speakerOf } from "@/lib/theater-beats";
import { latestFace } from "@/lib/show-shots-shared";
import ChatThread from "@/app/ChatThread";
import ShowListen from "@/app/episodes/[id]/ShowListen";
import TalkButton from "@/app/companion/TalkButton";
import { shortName } from "@/lib/names";
import { useReplay } from "@/app/useReplay";
import { requestJson } from "@/app/request";
import { clientMsg } from "@/lib/i18n/translate";
import { DATE_ACTS, DATE_VARIABLES, endingLabel, ENDINGS, formatCountdown, preshowCountdownLabel, VARIABLE_LABELS, WATCH_POLL_SECONDS } from "@/lib/rules";
import type { Turn } from "@/lib/conversation";
import type { RoomState } from "@/lib/watch";
import { placeAt } from "@/lib/venues";
import { trackConversion } from "@/app/conversion";
import CharacterName from "@/app/CharacterName";
import { withoutLeadName } from "@/app/episodes/[id]/lead-name";
import { useOnAirTab } from "@/app/motion/useOnAirTab";

type Talk = { id: string; name: string };
/** Who the viewer can text once the date ends, and the plan's free days to offer under them (app/watch/[id]/page.tsx). */
const RoomTalk = createContext<{ talk: Talk[]; planTrial: number }>({ talk: [], planTrial: 0 });

/**
 * Where to go once the date is decided, so a finished room is never a dead end (David, 2026-10-18). First the episode
 * path's next step (2026-12-08 site frame; 2026-12-09 site audit, item 3): text them about it, then the plan.
 */
function RoomNext({ state }: { state: RoomState }) {
  const t = useT();
  const { talk, planTrial } = useContext(RoomTalk);
  return (
    <>
      {talk.length > 0 && (
        <div className="room-talk" data-track-area="room-talk">
          <p className="room-next">
            {talk.map((c) => (
              <TalkButton key={c.id} characterId={c.id} name={shortName(c.name)} label={t("Ask {name} how it went", { name: shortName(c.name) })} className="button small" track="room-text" />
            ))}
          </p>
          {planTrial > 0 && (
            <NotInStoreApp>
              <p className="small">
                <Link href="/companion/plan" data-track="room-plan-offer">
                  {t("Talk without a limit: {n}-day free trial", { n: planTrial })}
                </Link>
              </p>
            </NotInStoreApp>
          )}
        </div>
      )}
      <RoomLinks state={state} />
    </>
  );
}

function RoomLinks({ state }: { state: RoomState }) {
  const t = useT();
  return (
    <p className="room-next">
      <Link className="button secondary small" href={`/episodes/${state.episode_id}`}>
        {t("Read the full episode")}
      </Link>
      <Link className="button-ghost small" href="/watch">
        {t("More dates to watch")}
      </Link>
      <Link className="button-ghost small" href="/create">
        {t("Send your own character")}
      </Link>
    </p>
  );
}

/** The most recent line a side has spoken, for its persistent scene bubble. */
function lastLine(turns: Turn[], side: "a" | "b"): string | null {
  for (let i = turns.length - 1; i >= 0; i--) if (turns[i].side === side) return turns[i].dialogue;
  return null;
}

const POLL_MS = 4000;
const CHAT_HIDDEN_KEY = "bz_watch_chat_hidden";
/** "theater" once this browser chose theater mode; a date opens in the standard view otherwise (David, 2026-10-22). */
const VIEW_KEY = "bz_watch_view";
/** "0" once this browser hid the theater's sidebar on a wide screen. */
const SIDE_KEY = "bz_watch_side";

type RoomTab = "chat" | "script" | "vote";
const TAB_LABELS: Record<RoomTab, string> = { chat: clientMsg("Chat"), script: clientMsg("The date"), vote: clientMsg("Vote") };

/** Something to vote on right now: the prediction, or one of the audience polls. */
function voteLive(state: RoomState): boolean {
  return state.predictions_open || state.question.open || state.chaos.open || state.chemistry.open;
}

/**
 * The tab a room opens on: the vote while the ending can still be called and you haven't, else the date itself on a
 * phone or in a replay (where the chat has gone quiet), else the chat.
 */
function firstTab(state: RoomState, tabs: RoomTab[], { phone, replay }: { phone: boolean; replay: boolean }): RoomTab {
  if (tabs.includes("vote") && state.predictions_open && !state.my_prediction) return "vote";
  if (tabs.includes("script") && (phone || replay)) return "script";
  return tabs.includes("chat") ? "chat" : tabs[0];
}

/**
 * The room's sidebar (2026-10-21, after Twitch / YouTube Live: one column beside the show, in tabs): the chat, the
 * date's lines (in the theater, where the stage shows only the latest), and the voting. A live dot on Vote when
 * something's open; the chat's count on Chat. Dark in the theater, the page's own colours outside it.
 */
function RoomPanel({
  state,
  sync,
  tabs,
  start,
  script,
  dark = false,
  onHide,
  hideLabel = "Hide the sidebar",
  hideIcon = "⇥",
  className = "",
  onTab,
}: {
  state: RoomState;
  sync: () => void;
  tabs: RoomTab[];
  start: RoomTab;
  script?: ReactNode;
  dark?: boolean;
  onHide?: () => void;
  /** The hide button's words and icon: the sidebar's "⇥" beside the date, "✕ Close" on a phone's bottom sheet. */
  hideLabel?: string;
  hideIcon?: string;
  className?: string;
  /** Told the tab on show, so the room can keep its floating vote card (VoteToast) off while the Vote tab is in view. */
  onTab?: (tab: RoomTab) => void;
}) {
  // The opening tab, then the viewer's choice stands (it never jumps when, say, they vote). One move of its own: a room
  // opened before its predictions did (a just-started room renders before its clock runs) goes to Vote when they open,
  // unless the viewer has picked a tab (2026-10-31 UX audit: it stayed on Chat, with nothing to call the ending with).
  const t = useT();
  const [tab, setTab] = useState<RoomTab>(start);
  const touched = useRef(false);
  const hasVote = tabs.includes("vote");
  const callNow = state.predictions_open && !state.my_prediction;
  useEffect(() => {
    if (hasVote && callNow && !touched.current) setTab("vote");
  }, [hasVote, callNow]);
  useEffect(() => onTab?.(tab), [tab, onTab]);
  const live = voteLive(state);
  return (
    <aside className={`room-panel${dark ? " is-dark" : ""}${className ? ` ${className}` : ""}`} aria-label={t("The room")}>
      <div className="room-tabs" role="tablist" aria-label={t("The room")}>
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`room-tab-${name}`}
            aria-selected={tab === name}
            aria-controls={`room-pane-${name}`}
            className="room-tab"
            onClick={() => {
              touched.current = true;
              setTab(name);
            }}
          >
            {t(TAB_LABELS[name])}
            {name === "chat" && state.messages.length > 0 && <span className="room-tab-count">{state.messages.length}</span>}
            {name === "vote" && live && <span className="room-tab-live" aria-label={t("open now")} />}
          </button>
        ))}
        {onHide && (
          <button type="button" className="room-hide" onClick={onHide} aria-label={hideLabel} title={hideLabel}>
            {hideIcon}
          </button>
        )}
      </div>
      <div className={`room-pane room-pane-${tab}`} role="tabpanel" id={`room-pane-${tab}`} aria-labelledby={`room-tab-${tab}`}>
        {tab === "chat" && <Chat state={state} onDone={sync} />}
        {tab === "script" && <div className="room-script">{script}</div>}
        {tab === "vote" && <Votes state={state} onDone={sync} />}
      </div>
    </aside>
  );
}

/** The voting tab: the prediction and the audience polls, or what to expect before any open. */
function Votes({ state, onDone }: { state: RoomState; onDone: () => void }) {
  const t = useT();
  const any = state.predictions_open || state.my_prediction || state.question.open || state.question.show_results || state.chaos.open || state.chemistry.open || state.chemistry.show_results;
  return (
    <div className="room-votes">
      <Predictions state={state} onDone={onDone} />
      <Polls state={state} onDone={onDone} />
      {!any && <p className="muted room-empty">{t("The votes open once the date gets going: call the ending, then the polls during the challenge.")}</p>}
    </div>
  );
}

function readChatHidden(): boolean {
  try {
    return localStorage.getItem(CHAT_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

export default function WatchRoom({ initial, autoStart = true, talk = [], planTrial = 0 }: { initial: RoomState; autoStart?: boolean; talk?: Talk[]; planTrial?: number }) {
  return (
    <RoomTalk.Provider value={{ talk, planTrial }}>
      <Room initial={initial} autoStart={autoStart} />
    </RoomTalk.Provider>
  );
}

function Room({ initial, autoStart }: { initial: RoomState; autoStart: boolean }) {
  const t = useT();
  const [state, setState] = useState<RoomState>(initial);
  // Whether this viewer's heartbeat may start a waiting open room (lib/watch.ts syncRoom `start`): from the page's
  // call on arrival, or from the Start button below. A ref too, so the polling closure reads the latest answer.
  const [wantStart, setWantStart] = useState(autoStart);
  const startRef = useRef(autoStart);
  const [chatHidden, setChatHidden] = useState(false);
  // A date opens in the standard view (David, 2026-10-22); theater mode is a button, and choosing it is remembered here.
  const [theater, setTheaterState] = useState(false);
  // On a phone the room's panel sat under the whole transcript (~2,900px down): a bar pinned to the bottom opens it as a
  // sheet on the tab tapped. Null when the sheet is shut; wide screens never set it (the bar is phone-only CSS).
  const [sheet, setSheet] = useState<RoomTab | null>(null);
  // The tab the room's panel shows, and whether the panel sits beside the date (wide screens) or behind the phone bar.
  const [panelTab, setPanelTab] = useState<RoomTab | null>(null);
  const narrow = useNarrow("(max-width: 59.99rem)");
  const busy = useRef(false);

  // The heartbeat: register presence, advance the template clock / air the finale, pull fresh tallies.
  const sync = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await fetch(`/api/watch-parties/${initial.id}/sync`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ start: startRef.current }),
      });
      if (res.ok) setState((await res.json()) as RoomState);
    } catch {
      /* a dropped poll is harmless; the next one catches up */
    } finally {
      busy.current = false;
    }
  }, [initial.id]);

  // The viewer's word: from here on the heartbeat may start the room (and does, at once).
  const startDate = useCallback(() => {
    startRef.current = true;
    setWantStart(true);
    void sync();
  }, [sync]);
  const waiting = !state.clock.started && !wantStart;

  useEffect(() => {
    setChatHidden(readChatHidden());
    try {
      if (localStorage.getItem(VIEW_KEY) === "theater") setTheaterState(true);
    } catch {
      /* no storage: the standard view, the default */
    }
    void sync();
    const timer = setInterval(() => void sync(), POLL_MS);
    return () => clearInterval(timer);
  }, [sync]);

  function setTheater(on: boolean) {
    setTheaterState(on);
    try {
      localStorage.setItem(VIEW_KEY, on ? "theater" : "standard");
    } catch {
      /* ignore: the choice just isn't remembered */
    }
  }

  function toggleChat() {
    setChatHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CHAT_HIDDEN_KEY, next ? "1" : "0");
      } catch {
        /* ignore: watching without chat still works */
      }
      return next;
    });
  }

  const [a, b] = state.characters;
  // The pre-show countdown to the first lines, from the room's synced clock, ticking locally between syncs.
  const preshowLeft = useCountdown(state.clock.started && !state.clock.ended ? state.clock.preshow_left : null);
  // The tab's ON AIR dot while the date is playing (app/motion/useOnAirTab.ts).
  useOnAirTab(state.clock.started && !state.clock.ended && state.clock.phase !== "preshow");

  if (theater) {
    return <Theater state={state} sync={sync} onExit={() => setTheater(false)} preshowLeft={preshowLeft} onStart={waiting ? startDate : undefined} />;
  }

  // Before the first line the room is a stage (OpenRoom, below), and its chat and vote fold into the stage's foot until
  // somebody says something in the chat.
  const openRoom = state.turns.length === 0 && inPreshow(state);
  const folded = openRoom && state.messages.length === 0;
  // The floating vote card steps aside while the Vote tab itself is on screen: in the phone sheet, or beside the date.
  const voteInView = panelTab === "vote" && (sheet !== null || (!narrow && !folded && !chatHidden));

  return (
    <div className={openRoom ? "watch is-open-room" : "watch"}>
      {!openRoom && <header className="watch-head">
        <div className="watch-title">
          <div className="watch-avatars">
            <Avatar seed={a.id} name={a.name} hue={a.hue} house={a.house} portraitSrc={a.portrait} size={40} />
            <Avatar seed={b.id} name={b.name} hue={b.hue} house={b.house} portraitSrc={b.portrait} size={40} />
          </div>
          <div>
            <p className="kicker">
              {t("The Botchelor")} · {state.kind === "template" ? t("Open date room") : t("Premiere")}
            </p>
            <h1>
              {/* The × stays with the first name, as on the episode page, so a wrapped title never starts with it. */}
              <span className="nowrap">
                <CharacterName character={a} avatar={false} /> ×
              </span>{" "}
              <CharacterName character={b} avatar={false} />
            </h1>
          </div>
        </div>
        <div className="watch-status">
          {/* The empty-room rule (lib/crowd-threshold.ts, decided server-side): a quiet room is "Live", not "1 watching". */}
          {/* A finished room is a replay, not "● Live" beside "The aftermath" (2026-12-12 Watch audit), as in the theater. */}
          {state.clock.ended ? (
            <span className="chip">{t("Replay")}</span>
          ) : (
            <span className="watch-live">
              <span className="watch-dot" aria-hidden /> {state.show_watching ? t("{n} watching", { n: state.watching }) : t("Live")}
            </span>
          )}
          {!state.clock.ended && <span className="chip">{state.clock.started ? state.clock.phase_label : wantStart ? t("Starting…") : t("Ready")}</span>}
          {/* The 2026-11-28 simulation: a room had no way to bring a friend in. One tap copies its link. */}
          <InviteButton />
          <button type="button" className={state.clock.ended ? "primary small" : "secondary small"} onClick={() => setTheater(true)}>
            {state.clock.ended ? (
              <>
                <Icon name="play" /> {t("Watch the replay")}
              </>
            ) : (
              <>
                <Icon name="clapper" /> {t("Theater mode")}
              </>
            )}
          </button>
        </div>
      </header>}

      {/* The date, and beside it one sticky sidebar with the vote and the chat in tabs (2026-10-21: three columns, a
          tall empty chat box and a third column of polls). On a phone the sidebar follows the date. */}
      <div className="watch-grid">
        <section className="watch-stage" aria-label={t("The date")}>
          {openRoom ? (
            <OpenRoom state={state} left={preshowLeft} onStart={waiting ? startDate : undefined} onOpen={setSheet} />
          ) : (
            <Stage state={state} />
          )}
        </section>
        {sheet ? (
          <>
            <button type="button" className="watch-sheet-backdrop" aria-label={t("Close")} onClick={() => setSheet(null)} />
            <RoomPanel
              key={`sheet-${sheet}`}
              className="is-sheet"
              state={state}
              sync={sync}
              tabs={["vote", "chat"]}
              start={sheet}
              onHide={() => setSheet(null)}
              hideLabel={t("Close")}
              hideIcon="✕"
              onTab={setPanelTab}
            />
          </>
        ) : folded ? null : chatHidden ? (
          <aside className="room-panel room-panel-hidden">
            <p className="muted">
              {t("Chat hidden.")}{" "}
              <button type="button" className="linklike" onClick={toggleChat}>
                {t("Show the chat and votes")}
              </button>
            </p>
          </aside>
        ) : (
          <RoomPanel state={state} sync={sync} tabs={["vote", "chat"]} start={firstTab(state, ["vote", "chat"], { phone: false, replay: false })} onHide={toggleChat} onTab={setPanelTab} />
        )}
      </div>
      {/* Phone only (CSS): the vote and the chat within thumb's reach, wherever the date has scrolled to. The open room
          has its own foot for them. */}
      {!sheet && !openRoom && (
        <nav className="watch-dock" aria-label={t("The room")}>
          {/* Filled only while there's something to vote on. */}
          <button type="button" className={`watch-dock-btn${voteLive(state) ? "" : " secondary"}`} onClick={() => setSheet("vote")}>
            <Icon name="vote" /> {t("Vote")}
            {voteLive(state) && <span className="room-tab-live" aria-label={t("open now")} />}
          </button>
          <button type="button" className="watch-dock-btn secondary" onClick={() => setSheet("chat")}>
            <Icon name="chat" /> {t("Chat")}
            {state.messages.length > 0 && <span className="room-tab-count">{state.messages.length}</span>}
          </button>
        </nav>
      )}
      {!openRoom && <VoteToast state={state} onDone={sync} hidden={voteInView} />}
    </div>
  );
}

/**
 * Theater mode (M13): the full-screen "window into the date". The two characters live in the venue scene
 * with persistent speech bubbles, and the whole conversation runs beside it as a messaging thread (on a phone
 * the thread is the main view, under a venue banner). Live, the lines drip in on the shared clock with a
 * typing bubble for whoever speaks next; a room opened after it finished replays the date from the top,
 * paced like it aired. Everything interactive lives in one docked side panel behind a small icon.
 */
function Theater({
  state,
  sync,
  onExit,
  preshowLeft,
  onStart,
}: {
  state: RoomState;
  sync: () => void;
  onExit: () => void;
  preshowLeft: number | null;
  /** A waiting open room's Start, for a viewer who hasn't asked for the date yet (the room's own, threaded through). */
  onStart?: () => void;
}) {
  const [a, b] = state.characters;
  // The sidebar (chat, the date's lines, the vote) sits beside the stage; on a wide screen it can be hidden, and that's
  // remembered. On a phone it's the main view, under the scene.
  const t = useT();
  const [side, setSide] = useState(true);
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    setPhone(window.matchMedia("(max-width: 760px)").matches);
    try {
      if (localStorage.getItem(SIDE_KEY) === "0") setSide(false);
    } catch {
      /* no storage: the sidebar shows */
    }
  }, []);
  function showSide(on: boolean) {
    setSide(on);
    try {
      localStorage.setItem(SIDE_KEY, on ? "1" : "0");
    } catch {
      /* ignore */
    }
  }
  // The theater covers the page: the page under it doesn't scroll (or rubber-band on a phone) while it's open.
  useEffect(() => {
    document.documentElement.classList.add("theater-lock");
    return () => document.documentElement.classList.remove("theater-lock");
  }, []);

  // Decided once, on entry: a finished room replays; a room you watched live stays live when it ends.
  const [isReplay] = useState(state.clock.ended);
  // 🔈 Listen (app/episodes/[id]/ShowListen.tsx): in a replay the line being read holds the next; live, the room's clock
  // sets the pace and each line is read as it lands.
  const [listenHold, setListenHold] = useState(false);
  const replay = useReplay(state.turns, isReplay, { hold: listenHold });
  const turns = isReplay ? replay.shown : state.turns;
  // No "typing…" once the date is decided: nobody is about to speak.
  const typing = isReplay ? replay.typing : state.show_ending || state.clock.ended ? null : state.next_speaker;
  const showVerdict = isReplay ? replay.done : state.show_ending;

  const actLabel = turns.length
    ? t(DATE_ACTS[turns[turns.length - 1].act] ?? "") || null
    : isReplay
      ? null
      : state.clock.started
        ? state.clock.phase_label
        : null;
  const leadingChemistry = state.chemistry.options.find((o) => o.id === state.chemistry.leading);
  // Before the first line: a countdown and who's on stage, never an empty thread (a room sat 20+ seconds on one).
  const preshow = !isReplay && turns.length === 0 && inPreshow(state);
  const tabs: RoomTab[] = ["chat", "script", "vote"];
  const open = side || phone;
  const [panelTab, setPanelTab] = useState<RoomTab | null>(null);

  return (
    <div className={`theater theater-room${open ? " with-side" : ""}`}>
      <div className="theater-stage">
        <div className="theater-scene-area">
          <Scene
            characters={state.characters}
            venue={placeAt(turns, state.venue)}
            lineA={lastLine(turns, "a")}
            lineB={lastLine(turns, "b")}
            moodA={latestFace(state.characters[0].shots, turns, "a")}
            moodB={latestFace(state.characters[1].shots, turns, "b")}
            actLabel={actLabel}
            placeholder={
              isReplay ? t("The replay begins…") : preshow ? preshowCountdownLabel(state.clock.started ? preshowLeft : null) : t("The date is about to begin…")
            }
            staged={{ speaking: speakerOf(turns), act: turns.length ? turns[turns.length - 1].act : 0, push: bigLine(turns) }}
          />
        </div>

        <header className="theater-hud">
          <div className="theater-id">
            <strong>
              <CharacterName character={a} /> <span className="vs">×</span> <CharacterName character={b} />
            </strong>
            {isReplay ? (
              <span className="chip">{t("Replay")}</span>
            ) : (
              <>
                <span className="watch-live">
                  <span className="watch-dot" aria-hidden /> {state.show_watching ? t("{n} watching", { n: state.watching }) : t("Live")}
                </span>
                <span className="chip">
                  {state.clock.started ? state.clock.phase_label : t("Starting…")}
                  {preshow && state.clock.started && preshowLeft !== null && ` · ${formatCountdown(preshowLeft)}`}
                </span>
              </>
            )}
          </div>
          <div className="theater-tools">
            <ShowListen
              transcript={state.turns}
              shown={turns.length}
              playing={isReplay ? replay.playing : true}
              characters={state.characters}
              onHold={setListenHold}
            />
            {isReplay && (
              <>
                <button type="button" className="theater-icon" onClick={replay.toggle} aria-label={replay.playing ? t("Pause") : t("Play")} title={replay.playing ? t("Pause") : t("Play")}>
                  {replay.playing ? "⏸" : "▶"}
                </button>
                <button type="button" className="theater-icon" onClick={replay.restart} aria-label={t("Restart")} title={t("Restart")}>
                  ↻
                </button>
                <button type="button" className="theater-icon" onClick={replay.skip} aria-label={t("Skip to the end")} title={t("Skip to the end")}>
                  ⏭
                </button>
              </>
            )}
            {!open && (
              <button type="button" className="theater-pill" onClick={() => showSide(true)}>
                <Icon name="chat" /> {t("Chat & vote")}
                {voteLive(state) && <span className="room-tab-live" aria-label={t("voting open")} />}
              </button>
            )}
            <button type="button" className="secondary small" onClick={onExit}>
              {t("Exit theater")}
            </button>
          </div>
        </header>

        {/* The decision is the payoff, not chrome, so it lands on the scene; everything interactive is in the sidebar. */}
        {showVerdict && (
          <div className="theater-verdict">
            <p className="ending">{state.ending_label}</p>
            {state.overnight_close && <p className="overnight-close">{state.overnight_close}</p>}
            {leadingChemistry && (
              <p className="muted">
                {t("The room said {room}; the characters chose {ending}.", { room: stripEmoji(leadingChemistry.label), ending: state.ending_label ?? "" })}
              </p>
            )}
            {state.chaos.timeline && (
              <p className="muted">🎲 {t("Chaos: {what} → {ending} (non-canon).", { what: state.chaos.timeline.label, ending: state.chaos.timeline.ending_label })}</p>
            )}
            {isReplay && (
              <p className="muted">
                <button type="button" className="linklike" onClick={replay.restart}>
                  {t("Watch again")}
                </button>
              </p>
            )}
            <RoomNext state={state} />
          </div>
        )}
      </div>

      {/* Floats over the scene on a wide screen; on a phone it's a strip between the scene and the thread (CSS), so it
          never covers the newest lines or the message box. */}
      {!isReplay && <VoteToast state={state} onDone={sync} hidden={open && panelTab === "vote"} dark />}
      {open && (
        <RoomPanel
          // Remounted once the screen size is known, so a phone opens on the date.
          key={phone ? "phone" : "wide"}
          dark
          state={state}
          sync={sync}
          tabs={tabs}
          start={firstTab(state, tabs, { phone, replay: isReplay })}
          onHide={phone ? undefined : () => showSide(false)}
          onTab={setPanelTab}
          script={
            <>
              {preshow && <Preshow state={state} left={preshowLeft} tone="dark" onStart={onStart} />}
              <ChatThread
                characters={state.characters}
                turns={turns}
                typing={typing}
                challenge={state.challenge}
                tone="dark"
                follow
                empty={preshow ? null : t("The conversation appears here, line by line.")}
              />
            </>
          }
        />
      )}
    </div>
  );
}

/** Whether the room is before its first lines: its clock not started yet, or in the pre-show phase. */
function inPreshow(state: RoomState): boolean {
  return !state.clock.ended && (!state.clock.started || state.clock.phase === "preshow");
}

/**
 * The pre-show: "Starts in 0:23" ticking down from the room's synced clock, and who's on stage. It stands in for
 * the empty conversation until the first line plays.
 */
function Preshow({ state, left, tone = "light", onStart }: { state: RoomState; left: number | null; tone?: "light" | "dark"; onStart?: () => void }) {
  const t = useT();
  const [a, b] = state.characters;
  const place = state.place_name ?? state.venue_name;
  return (
    <div className={`watch-countdown${tone === "dark" ? " is-dark" : ""}`}>
      {onStart ? (
        // A waiting open room, for a viewer who hasn't asked for it yet: the date starts on their word, not their arrival.
        <p className="watch-countdown-start">
          <button type="button" className="primary" onClick={onStart} data-track="room-start">
            {t("Start the date")}
          </button>
        </p>
      ) : (
        <p className="watch-countdown-time">{preshowCountdownLabel(state.clock.started ? left : null)}</p>
      )}
      <div className="watch-countdown-cast">
        <Avatar seed={a.id} name={a.name} hue={a.hue} house={a.house} portraitSrc={a.portrait} size={44} />
        <Avatar seed={b.id} name={b.name} hue={b.hue} house={b.house} portraitSrc={b.portrait} size={44} />
      </div>
      <p className="watch-countdown-who">
        {fillNodes(place ? t("On stage: {a} and {b} at {place}.") : t("On stage: {a} and {b}."), {
          a: <CharacterName character={a} avatar={false} strong />,
          b: <CharacterName character={b} avatar={false} strong />,
          place: place ?? "",
        })}
      </p>
      <p className="watch-countdown-hint">
        {onStart
          ? t("Anyone who joins in the next few minutes watches it with you.")
          : state.predictions_open
            ? t("Call the ending before the first line.")
            : t("The first lines play when the countdown ends.")}
      </p>
    </div>
  );
}

/**
 * The open room before its first line (D-01 in the design handoff, 2026-11-16): the stage itself, where it was white
 * cards on cream. The venue full-bleed behind both faces, their names, the premise as the caption, the two wants, and one
 * way in. One status word and no Theater mode button (the room is the stage); the chat and the call fold into the foot,
 * which opens the room as a sheet. The date still opens in the standard view (David, 2026-10-22), the Start stays the
 * viewer's own word, and the site footer with the crisis links stays under it. The live and aired rooms keep Stage.
 */
function OpenRoom({ state, left, onStart, onOpen }: { state: RoomState; left: number | null; onStart?: () => void; onOpen: (tab: RoomTab) => void }) {
  const t = useT();
  const [a, b] = state.characters;
  const place = state.place_name ?? state.venue_name;
  const said = state.messages.length;
  return (
    <div className="watch-open-room" style={{ backgroundImage: sceneBackground(state.venue) }}>
      <div className="watch-open-top">
        {/* The empty-room rule (lib/crowd-threshold.ts) still decides whether the room shows a head count. */}
        <span className="watch-live">
          {state.clock.started && <span className="watch-dot" aria-hidden />}
          {state.clock.started ? state.clock.phase_label : t("Ready")}
          {state.show_watching ? ` · ${t("{n} watching", { n: state.watching })}` : ""}
        </span>
        {place && (
          <span className="venue-chip" title={t(place)}>
            <Icon name="pin" /> <span className="watch-open-place">{t(place)}</span>
          </span>
        )}
        <Link href="/watch" className="watch-open-exit">
          {t("Exit")}
        </Link>
      </div>
      <div className="watch-open-centre">
        <div className="watch-open-faces">
          <Avatar seed={a.id} name={a.name} hue={a.hue} house={a.house} portraitSrc={a.portrait} size={120} eager />
          <Avatar seed={b.id} name={b.name} hue={b.hue} house={b.house} portraitSrc={b.portrait} size={120} eager />
        </div>
        <h1>
          {/* The × stays with the first name, as on the episode page, so a wrapped title never starts with it. */}
          <span className="nowrap">
            <CharacterName character={a} avatar={false} /> ×
          </span>{" "}
          <CharacterName character={b} avatar={false} />
        </h1>
        <p className="watch-open-premise">{state.setting}</p>
        <ul className="watch-open-wants">
          {state.goals.map((g) => {
            const c = state.characters.find((x) => x.id === g.character_id);
            // The goal usually starts with their name already: the name in bold stands in for it.
            const rest = withoutLeadName(g.goal, nameOf(state, g.character_id));
            return (
              <li key={g.character_id}>
                {c && <CharacterName character={c} avatar={false} strong />}
                {rest !== null ? rest : <>: {g.goal}</>}
              </li>
            );
          })}
        </ul>
        {onStart ? (
          // A waiting open room, for a viewer who hasn't asked for it yet: the date starts on their word, not their arrival.
          <button type="button" className="primary watch-open-start" onClick={onStart} data-track="room-start">
            <Icon name="play" /> {t("Start the date")}
          </button>
        ) : (
          <p className="watch-countdown-time">{preshowCountdownLabel(state.clock.started ? left : null)}</p>
        )}
        <p className="watch-open-note">
          {onStart
            ? t("Anyone who joins in the next few minutes watches it with you.")
            : state.predictions_open
              ? t("Call the ending before the first line.")
              : t("The first lines play when the countdown ends.")}
        </p>
      </div>
      <div className="watch-open-foot">
        {state.predictions_open && (
          <button type="button" className="secondary small" onClick={() => onOpen("vote")}>
            <Icon name="vote" /> {state.my_prediction ? t("Your call: {pick}", { pick: stripEmoji(endingLabel(state.my_prediction, state.date_number)) }) : t("Call the ending")}
          </button>
        )}
        <button type="button" className="secondary small" onClick={() => onOpen("chat")}>
          <Icon name="chat" /> {t("Chat")}
          {said > 0 && <span className="room-tab-count">{said}</span>}
        </button>
      </div>
    </div>
  );
}

function Stage({ state }: { state: RoomState }) {
  const t = useT();
  const place = state.place_name ?? state.venue_name;
  const leadingChemistry = state.chemistry.options.find((o) => o.id === state.chemistry.leading);
  return (
    <>
      <section className="card watch-set">
        {place && (
          <p className="venue-chip">
            <Icon name="pin" /> {t(place)}
          </p>
        )}
        <p>{state.setting}</p>
        <ul className="watch-goals">
          {state.goals.map((g) => {
            // The goal usually starts with their name already: the face-and-name label stands in for it.
            const rest = withoutLeadName(g.goal, nameOf(state, g.character_id));
            return (
              <li key={g.character_id}>
                {whoIn(state, g.character_id)}
                {rest !== null ? rest : <>: {g.goal}</>}
              </li>
            );
          })}
        </ul>
      </section>

      {state.turns.length > 0 ? (
        <section className="card watch-beat">
          <ChatThread
            characters={state.characters}
            turns={state.turns}
            typing={state.show_ending || state.clock.ended ? null : state.next_speaker}
            challenge={state.challenge}
          />
        </section>
      ) : (
        state.acts.map((act, i) => (
          <section className="card watch-beat" key={i}>
            <h3 className="act">{t(act.act)}</h3>
            <p>{act.scene}</p>
            {act.act === "The challenge" && state.challenge && (
              <p className="watch-challenge">🎬 {state.challenge}</p>
            )}
          </section>
        ))
      )}

      {state.show_twist && state.twist && (
        <section className="card watch-beat">
          <h3 className="act">{t("The twist")}</h3>
          <p>{state.twist}</p>
        </section>
      )}

      {state.show_ending && (
        <section className="card watch-decision">
          <h2>{t("The decision")}</h2>
          {state.finale && <p>{state.finale}</p>}
          <p className="ending">{t("Ending:")} {state.ending_label}</p>
          {state.overnight_close && <p className="overnight-close">{state.overnight_close}</p>}
          {state.drama_question && state.drama_answer && (
            <p className="muted">
              {state.drama_question} <strong>{state.drama_answer}</strong>
            </p>
          )}
          {state.question.show_results && state.question.prompt && (
            <p className="watch-payoff">
              🎤 {fillNodes(t("The room's question for the challenge: {q}"), { q: <strong>{state.question.prompt}</strong> })}
            </p>
          )}
          {leadingChemistry && (
            <p className="watch-payoff">
              {fillNodes(t("The room called it {room}. The characters chose {ending}."), {
                room: <strong>{stripEmoji(leadingChemistry.label)}</strong>,
                ending: <strong>{state.ending_label}</strong>,
              })}
            </p>
          )}
          {state.chaos.timeline && (
            <div className="watch-chaos">
              <p className="watch-payoff">
                🎲{" "}
                {fillNodes(t("The audience hit the {button}: {what}. In that timeline it ends {ending}."), {
                  button: <strong>{t("chaos button")}</strong>,
                  what: <strong>{state.chaos.timeline.label}</strong>,
                  ending: <strong>{state.chaos.timeline.ending_label}</strong>,
                })}
              </p>
              <p className="muted">
                {DATE_VARIABLES.map((v) => `${t(VARIABLE_LABELS[v])} ${fmtDelta(state.chaos.timeline!.box_score[v].delta)}`).join(" · ")}
              </p>
              <p className="muted">
                {t("A non-canon “what if”: the real ending above still stands. The engine just replayed the crowd's curveball.")}
              </p>
            </div>
          )}
          {state.my_prediction && (
            <p className={state.my_prediction === state.ending ? "notice" : "muted"}>
              {state.my_prediction === state.ending
                ? t("You predicted {pick}: you called it.", { pick: endingLabel(state.my_prediction, state.date_number) })
                : t("You predicted {pick}.", { pick: endingLabel(state.my_prediction, state.date_number) })}
            </p>
          )}
          <RoomNext state={state} />
        </section>
      )}
    </>
  );
}

function Reactions({ state, onDone }: { state: RoomState; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  async function react(emoji: string) {
    if (busy) return;
    setBusy(true);
    await requestJson(`/api/watch-parties/${state.id}/reactions`, { emoji });
    setBusy(false);
    onDone();
  }
  return (
    <div className="watch-reactions">
      {state.reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          className={`watch-react${r.mine ? " mine" : ""}`}
          disabled={busy}
          onClick={() => react(r.emoji)}
          aria-label={r.label}
        >
          <span className="watch-react-emoji">{r.emoji}</span>
          {r.count > 0 && <span className="watch-react-count">{r.count}</span>}
        </button>
      ))}
    </div>
  );
}

function Polls({ state, onDone }: { state: RoomState; onDone: () => void }) {
  const t = useT();
  return (
    <>
      {(state.question.open || state.question.show_results) && (
        <PollCard
          title={t("Audience call: which question hangs over the challenge?")}
          openHint={t("You pick the question in the air during the challenge. It sets the mood between them: the ending is still theirs.")}
          closedHint={t("The room put this question in the air for the challenge.")}
          poll="question"
          tally={state.question}
          roomId={state.id}
          onDone={onDone}
        />
      )}
      {state.chaos.open && (
        <PollCard
          title={`🎲 ${t("The chaos button: throw them a curveball")}`}
          openHint={t("The crowd's pick plays out as a non-canon 'what if' at the end: the real outcome is still the characters' call.")}
          closedHint={t("The winning curveball plays out as a non-canon 'what if' at the decision.")}
          poll="chaos"
          tally={state.chaos}
          roomId={state.id}
          onDone={onDone}
        />
      )}
      {(state.chemistry.open || state.chemistry.show_results) && (
        <PollCard
          title={t("Do they have chemistry?")}
          openHint={t("The split stays hidden until the decision.")}
          closedHint={t("The room's read, revealed at the decision.")}
          poll="chemistry"
          tally={state.chemistry}
          roomId={state.id}
          onDone={onDone}
        />
      )}
    </>
  );
}

/** Seconds left on a live window, ticking down locally and re-synced whenever the server's value changes. */
function useCountdown(seconds: number | null): number | null {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    setLeft(seconds);
    if (seconds === null) return;
    const timer = setInterval(() => setLeft((s) => (s === null ? null : Math.max(0, s - 1))), 1000);
    return () => clearInterval(timer);
  }, [seconds]);
  return left;
}

const fmtClock = formatCountdown;

type PollId = "chemistry" | "question" | "chaos";

/**
 * Casting a vote on one poll. The tap shows as your vote at once; the next sync confirms it (or the error reverts it).
 * Shared by the Vote tab's cards and the floating vote card, so both vote the same way.
 */
function usePollVote(roomId: string, poll: PollId, tally: RoomState["chemistry"], onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const mine = pending ?? tally.my_choice;
  async function vote(choice: string): Promise<boolean> {
    if (busy || !tally.open) return false;
    setBusy(true);
    setError(null);
    setPending(choice);
    const res = await requestJson(`/api/watch-parties/${roomId}/votes`, { poll, choice });
    if (!res.ok) {
      setError(res.message);
      setPending(null);
    }
    setBusy(false);
    onDone();
    return res.ok;
  }
  return { busy, error, mine, vote };
}

/** Whether a media query matches, kept current as the window changes (false on the server and the first render). */
function useNarrow(query: string): boolean {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    setMatch(mq.matches);
    const on = () => setMatch(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

/**
 * The floating vote card (2026-12-10, Dave: "if you're not on the vote tab you don't see the countdown or a new vote").
 * It pops up over the date when a poll opens, with the poll's options and its countdown, and is gone again once the
 * poll closes, until the next one. One poll is open at a time (lib/watch.ts POLL_WINDOWS). It folds to a small pill
 * once you've voted, or on "–"; a tap on the pill opens it again (to change your vote). Off while the Vote tab is on
 * screen, which shows the same poll in full.
 */
function VoteToast({ state, onDone, hidden, dark = false }: { state: RoomState; onDone: () => void; hidden: boolean; dark?: boolean }) {
  const t = useT();
  const open: { poll: PollId; title: string; tally: RoomState["chemistry"] } | null = state.question.open
    ? { poll: "question", title: t("Which question hangs over the challenge?"), tally: state.question }
    : state.chaos.open
      ? { poll: "chaos", title: `🎲 ${t("Throw them a curveball")}`, tally: state.chaos }
      : state.chemistry.open
        ? { poll: "chemistry", title: t("Do they have chemistry?"), tally: state.chemistry }
        : null;
  if (!open || hidden) return null;
  const className = `vote-toast${dark ? " is-dark" : ""}`;
  // Keyed by the poll, so each new vote opens full size with nothing carried over from the last.
  return <VoteToastCard key={open.poll} className={className} roomId={state.id} poll={open.poll} title={open.title} tally={open.tally} onDone={onDone} />;
}

function VoteToastCard({
  className,
  roomId,
  poll,
  title,
  tally,
  onDone,
}: {
  className: string;
  roomId: string;
  poll: PollId;
  title: string;
  tally: RoomState["chemistry"];
  onDone: () => void;
}) {
  const t = useT();
  const { busy, error, mine, vote } = usePollVote(roomId, poll, tally, onDone);
  const left = useCountdown(tally.closes_in);
  const [folded, setFolded] = useState(false);
  if (left === null || left <= 0) return null;
  const time = fmtClock(left);
  const share = Math.min(100, (left / WATCH_POLL_SECONDS) * 100);
  if (folded) {
    return (
      <button type="button" className={`${className} is-folded`} onClick={() => setFolded(false)} aria-label={`${title} · ${time}`}>
        <span className="watch-dot" aria-hidden /> {mine ? `✓ ${t("Voted")}` : t("Vote open")}
        <span className="vote-toast-time">{time}</span>
      </button>
    );
  }
  return (
    <section className={className} aria-label={t("Live vote")}>
      <div className="vote-toast-head">
        <span className="watch-dot" aria-hidden />
        <strong className="vote-toast-title">{title}</strong>
        <span className="vote-toast-time">{time}</span>
        <button type="button" className="vote-toast-fold" onClick={() => setFolded(true)} aria-label={t("Minimize")} title={t("Minimize")}>
          –
        </button>
      </div>
      <div className="vote-toast-options" role="radiogroup" aria-label={title}>
        {tally.options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mine === o.id}
            className={`vote-toast-option${mine === o.id ? " chosen" : ""}`}
            disabled={busy}
            onClick={async () => {
              if (await vote(o.id)) setFolded(true);
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
      <span className="vote-toast-bar" style={{ width: `${share}%` }} aria-hidden />
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/**
 * One audience poll. While it's open the options are big tappable choices with a live countdown and a clear
 * "your vote" state (changeable until it closes); once it closes it turns into a results card marked
 * "Voting closed", so a finished poll can never be mistaken for one you can still vote in.
 */
function PollCard({
  title,
  openHint,
  closedHint,
  poll,
  tally,
  roomId,
  onDone,
}: {
  title: string;
  openHint: string;
  closedHint: string;
  poll: "chemistry" | "question" | "chaos";
  tally: RoomState["chemistry"];
  roomId: string;
  onDone: () => void;
}) {
  const t = useT();
  const { busy, error, mine, vote } = usePollVote(roomId, poll, tally, onDone);
  const left = useCountdown(tally.open ? tally.closes_in : null);

  if (tally.show_results) {
    const max = Math.max(1, ...tally.options.map((o) => o.count));
    return (
      <section className="card watch-poll is-closed">
        <div className="watch-poll-head">
          <h2>{title}</h2>
          <span className="poll-status closed">{t("Voting closed")}</span>
        </div>
        {tally.total === 0 ? (
          <p className="muted">{t("Nobody voted on this one.")}</p>
        ) : (
          <ul className="watch-results">
            {tally.options.map((o) => (
              <li key={o.id} className={tally.leading === o.id ? "leading" : undefined}>
                <span className="watch-result-label">
                  {o.label}
                  {tally.my_choice === o.id && <span className="poll-yours"> · {t("your vote")}</span>}
                </span>
                <span className="watch-bar" style={{ width: `${(o.count / max) * 100}%` }} aria-hidden />
                <span className="watch-count">{Math.round((o.count / tally.total) * 100)}%</span>
              </li>
            ))}
          </ul>
        )}
        <p className="muted">{closedHint}</p>
      </section>
    );
  }

  return (
    <section className="card watch-poll is-open">
      <div className="watch-poll-head">
        <h2>{title}</h2>
        {tally.open && (
          <span className="poll-status live">
            <span className="watch-dot" aria-hidden /> {t("Live")}{left !== null ? ` · ${fmtClock(left)}` : ""}
          </span>
        )}
      </div>
      <div className="poll-options" role="radiogroup" aria-label={title}>
        {tally.options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mine === o.id}
            className={`poll-option${mine === o.id ? " chosen" : ""}`}
            disabled={busy || !tally.open}
            onClick={() => vote(o.id)}
          >
            <span className="poll-dot" aria-hidden />
            <span className="poll-label">{o.label}</span>
            {mine === o.id && <span className="poll-mine">{t("Your vote")}</span>}
          </button>
        ))}
      </div>
      <p className="muted">
        {mine ? t("Locked in: tap another to change it before it closes.") : t("Tap to vote.")} {openHint}
        {tally.total > 0 && ` ${tally.total === 1 ? t("1 vote so far.") : t("{n} votes so far.", { n: tally.total })}`}
      </p>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** The ending's call. `compact`: just the options and what you picked, inside the pre-show card. */
function Predictions({ state, onDone, compact = false }: { state: RoomState; onDone: () => void; compact?: boolean }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!state.predictions_open && !state.my_prediction) return null;
  async function predict(pick: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await requestJson("/api/predictions", { episode_id: state.episode_id, pick });
    if (res.ok) trackConversion("prediction_made", { surface: "watch", with_drama: false });
    else setError(res.message);
    setBusy(false);
    onDone();
  }
  return (
    <section className={compact ? "watch-predict is-compact" : "card watch-predict"} aria-label={compact ? t("How does it end?") : undefined}>
      {!compact && (
        <>
          <div className="watch-poll-head">
            <h2>{t("How does it end?")}</h2>
            <span className={`poll-status ${state.predictions_open ? "live" : "closed"}`}>
              {state.predictions_open ? t("Open") : t("Closed")}
            </span>
          </div>
          <p className="muted">
            {state.predictions_open ? t("Predict before the decision. A right call scores on the prediction board.") : t("Predictions closed at the decision.")}
          </p>
        </>
      )}
      {state.predictions_open && (
        <div className="poll-options" role="radiogroup" aria-label={t("How does it end?")}>
          {ENDINGS.map((ending) => (
            <button
              key={ending}
              type="button"
              role="radio"
              aria-checked={state.my_prediction === ending}
              className={`poll-option${state.my_prediction === ending ? " chosen" : ""}`}
              disabled={busy}
              onClick={() => predict(ending)}
            >
              <span className="poll-dot" aria-hidden />
              <span className="poll-label">{endingLabel(ending, state.date_number)}</span>
              {state.my_prediction === ending && <span className="poll-mine">{t("Your call")}</span>}
            </button>
          ))}
        </div>
      )}
      {state.my_prediction && (
        <p className="notice">
          {t("Locked in: {pick}.", { pick: endingLabel(state.my_prediction, state.date_number) })}
          {state.predictions_open ? ` ${t("You can change it until the decision.")}` : ""}
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

function Chat({ state, onDone }: { state: RoomState; onDone: () => void }) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.messages]);

  async function send() {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    const res = await requestJson(`/api/watch-parties/${state.id}/chat`, { body });
    if (res.ok) setDraft("");
    else setError(res.message);
    setBusy(false);
    onDone();
  }

  async function report(messageId: string) {
    await requestJson(`/api/watch-parties/${state.id}/report`, { message_id: messageId });
    onDone();
  }

  /** Block whoever wrote it (their messages go, for you only), or with no message, unblock everyone. */
  async function block(messageId?: string) {
    await requestJson(`/api/watch-parties/${state.id}/block`, messageId ? { message_id: messageId } : {}, messageId ? "POST" : "DELETE");
    onDone();
  }

  return (
    <div className="watch-chat">
      <div className="watch-messages" ref={listRef}>
        {state.messages.length === 0 ? (
          <p className="muted watch-welcome">
            {state.show_watching && state.watching > 1
              ? t("Welcome to the room: {n} watching. Say hi, or react to a line.", { n: state.watching })
              : t("Welcome to the room. Say hi, or react to a line.")}
          </p>
        ) : (
          state.messages.map((m) => (
            <p key={m.id} className={`watch-msg${m.mine ? " mine" : ""}`}>
              <strong>{m.handle}</strong> {m.body}
              {!m.mine && (
                <>
                  <button type="button" className="watch-report" title={t("Report")} aria-label={t("Report {name}'s message", { name: m.handle })} onClick={() => report(m.id)}>
                    ⚑
                  </button>
                  <button type="button" className="watch-report" onClick={() => block(m.id)} aria-label={t("Block {name}", { name: m.handle })}>
                    {t("Block")}
                  </button>
                </>
              )}
            </p>
          ))
        )}
      </div>
      {state.chat_blocked > 0 && (
        <p className="muted small">
          {state.chat_blocked === 1 ? t("You've blocked 1 person in the chat.") : t("You've blocked {n} people in the chat.", { n: state.chat_blocked })}{" "}
          <button type="button" className="linklike small" onClick={() => block()}>
            {t("Unblock")}
          </button>
        </p>
      )}
      {/* Reactions by the composer, where the thumb already is (as a stream's emote bar sits by its chat box). */}
      <Reactions state={state} onDone={onDone} />
      <form
        className="watch-compose"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          type="text"
          value={draft}
          maxLength={240}
          placeholder={t("Say something…")}
          onChange={(e) => setDraft(e.target.value)}
          disabled={busy}
          aria-label={t("Chat message")}
        />
        <button type="submit" disabled={busy || !draft.trim()}>
          {t("Send")}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      <p className="watch-fineprint muted">
        {t("Be kind. Slow mode is on, and anyone can report a message: three reports hide it.")}
      </p>
    </div>
  );
}

/** A goal's owner, face and name. */
function whoIn(state: RoomState, characterId: string) {
  const c = state.characters.find((x) => x.id === characterId);
  return c ? <CharacterName character={c} strong /> : null;
}

function nameOf(state: RoomState, characterId: string): string {
  return state.characters.find((c) => c.id === characterId)?.name ?? "";
}

function stripEmoji(label: string): string {
  return label.replace(/^[^\p{L}]+/u, "").trim();
}

/** A signed box-score delta for the chaos timeline (e.g. +4, -2, 0). */
function fmtDelta(d: number): string {
  return d > 0 ? `+${d}` : String(d);
}

/** Copies this room's link, so a friend can be brought in (says so when it's copied, for a screen reader too). */
function InviteButton() {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="secondary small"
      data-track="watch-invite"
      onClick={async () => {
        try {
          await navigator.clipboard?.writeText(window.location.href);
          setCopied(true);
        } catch {
          setCopied(false);
        }
      }}
    >
      <span aria-live="polite">{copied ? t("Link copied") : t("Invite a friend")}</span>
    </button>
  );
}
