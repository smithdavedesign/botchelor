"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { okJson } from "@/lib/ok-json";
import type { SceneStory } from "@/lib/scene-story";

/**
 * A roleplay's story on a scene's page (lib/scene-story.ts): the goal and a dot a beat, the dots again under the newest
 * reply, and the ending once every beat has played. The same pieces in the show's companion and in After Dark's Step
 * in, so a person crossing from one to the other finds them where they left them (David, 2026-11-24). Each page names
 * its own classes and data attributes (`kit`: Step in's are `ad-si-…` and `data-step-in-…`, as they were before the
 * show had them) and themes them through its own tokens. Its words are the site's language on the show (docs/i18n.md)
 * and English on After Dark's host, where useT is English.
 */
export type StageKit = { cls: string; data: string };

const mark = (kit: StageKit, name: string, value: string | number | boolean) => ({ [`data-${kit.data}-${name}`]: value }) as Record<`data-${string}`, string | number | boolean>;

/** How long after a reply lands the story is read for it: reading the reply comes first. */
const READ_AFTER_MS = 900;

/**
 * Once a reply has landed and nothing else is going on, the story is read for it (POST `url`: one small call, at most
 * once a reply), and `onStory` takes what comes back. `due`: the newest reply's id while its reading is due, else null.
 * A reading that fails changes nothing; the next reply asks again.
 */
export function useStoryReading(url: string, due: string | null, onStory: (story: SceneStory) => void): void {
  const asked = useRef<string | null>(null);
  const take = useRef(onStory);
  useEffect(() => {
    take.current = onStory;
  });
  useEffect(() => {
    if (!due || asked.current === due) return;
    const stop = new AbortController();
    const t = setTimeout(() => {
      asked.current = due;
      void fetch(url, { method: "POST", signal: stop.signal })
        .then(okJson)
        .then((d: { story?: SceneStory | null } | null) => {
          if (d?.story) take.current(d.story);
        })
        .catch(() => {});
    }, READ_AFTER_MS);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [due, url]);
}

/** How the story stands, in words: what a screen reader is told and what pressing the dots says. */
function storySaid(t: ReturnType<typeof useT>, story: SceneStory): string {
  return story.complete ? t("The story has played its last beat") : t("{done} of {beats} of the story's beats played", { done: story.done, beats: story.beats });
}

/**
 * Under the roleplay's name: what the person's side of it wants ("You want …": the card's own words, told to them), and
 * how far the story has got as dots, one a beat. The beats themselves are never shown: they'd give the story away.
 */
export function StoryLine({ story, kit }: { story: SceneStory | null; kit: StageKit }) {
  const t = useT();
  if (!story) return null;
  const said = storySaid(t, story);
  return (
    <p className={`muted small ${kit.cls}-story`} {...mark(kit, "story", story.complete ? "complete" : "playing")} {...mark(kit, "story-done", story.done)}>
      <span className={`${kit.cls}-story-goal`}>{story.goal}</span>
      <span className={`${kit.cls}-story-beats`} role="img" aria-label={said} title={said}>
        {Array.from({ length: story.beats }, (_, i) => (
          <span key={i} className={i < story.done ? "on" : undefined} />
        ))}
      </span>
    </p>
  );
}

/** How long a dot that has just been filled is marked as new. */
const FRESH_MS = 5000;

/**
 * The story where the person is reading: its dots again, at the end of the row under the newest reply. The goal is a
 * screen or more up by the third reply, and a beat is ticked a moment after a reply lands: without this the story moved
 * on out of sight, and the first anyone knew of it was the ending (Step in, #2135). A dot that has just been filled is
 * marked for a few seconds (the words beside it never change, so nothing in the row moves); pressing it says what
 * they're playing for again, and how far it's got, in words.
 */
export function StoryHere({ story, kit }: { story: SceneStory | null; kit: StageKit }) {
  const t = useT();
  const done = story?.done ?? 0;
  const [open, setOpen] = useState(false);
  // The beats this row has already shown filled: one more than that is news for a few seconds.
  const [seen, setSeen] = useState(done);
  useEffect(() => {
    if (done <= seen) return;
    const timer = setTimeout(() => setSeen(done), FRESH_MS);
    return () => clearTimeout(timer);
  }, [done, seen]);
  if (!story) return null;
  const fresh = done > seen;
  const said = storySaid(t, story);
  return (
    <>
      <button type="button" className={`link-button ${kit.cls}-story-here`} aria-expanded={open} onClick={() => setOpen((was) => !was)} {...mark(kit, "story-here", fresh ? "fresh" : "still")} {...mark(kit, "story-done", story.done)}>
        <span>{t("The story")}</span>
        <span className={`${kit.cls}-story-beats`} role="img" aria-label={said}>
          {Array.from({ length: story.beats }, (_, i) => (
            <span key={i} className={i < story.done ? (i >= seen ? "on new" : "on") : undefined} />
          ))}
        </span>
      </button>
      {/* Said aloud to a screen reader when a beat is ticked: the dots filling is otherwise silent. */}
      <span className="sr-only" role="status">
        {fresh ? said : ""}
      </span>
      {open && (
        <span className={`muted small ${kit.cls}-story-said`} {...mark(kit, "story-said", true)}>
          {story.goal} {said}.
        </span>
      )}
    </>
  );
}

/**
 * The ending, offered once every beat has played: one last reply from the character that lands the story. Or keep
 * going, for as long as they like: it's an offer, never a stop, and once it's turned down it isn't made again in this
 * scene on this device (`keepKey`: where that's remembered, with the scene's id after it).
 */
export function StoryEnding({ story, sceneId, name, busy, onClose, kit, keepKey }: { story: SceneStory | null; sceneId: string; name: string; busy: boolean; onClose: () => void; kit: StageKit; keepKey: string }) {
  const t = useT();
  const [later, setLater] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(`${keepKey}:${sceneId}`) === "1") setLater(true);
    } catch {
      /* storage blocked (a private window): the offer is simply made again */
    }
  }, [keepKey, sceneId]);
  if (!story?.complete || later) return null;
  return (
    <div className={`card ${kit.cls}-ending`} role="status" {...mark(kit, "ending", true)}>
      <p>
        <strong>{t("The story has played its last beat.")}</strong>{" "}
        {/* On a phone the card is the line above and the two buttons (the buttons say the rest): this sentence made it
            tall enough, with "Where things stand" open, to leave the conversation a strip (app/ux/stage.css). */}
        <span className={`${kit.cls}-ending-more`}>{t("{name} can bring it to a close with one last line, or you can keep going for as long as you like.", { name })}</span>
      </p>
      <p className={`${kit.cls}-ending-go`}>
        <button type="button" className="button small" disabled={busy} onClick={onClose} {...mark(kit, "close", true)}>
          {t("Bring it to a close")}
        </button>
        <button
          type="button"
          className="button-ghost small"
          onClick={() => {
            setLater(true);
            try {
              sessionStorage.setItem(`${keepKey}:${sceneId}`, "1");
            } catch {
              /* not remembered */
            }
          }}
          {...mark(kit, "keep-going", true)}
        >
          {t("Keep going")}
        </button>
      </p>
    </div>
  );
}
