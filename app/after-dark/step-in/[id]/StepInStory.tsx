"use client";

import Link from "next/link";
import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { StepInSceneView } from "@/lib/adult/step-in-shared";
import type { StepInStory } from "@/lib/adult/step-in-story";
import { StoryEnding as StageEnding, StoryHere as StageHere, StoryLine as StageLine, useStoryReading as useStageReading, type StageKit } from "@/app/stage/Story";

/**
 * A roleplay's story on the scene's page (lib/adult/step-in-story.ts), from the stage kit the show's companion shares
 * (app/stage/Story.tsx, 2026-11-28: "so it isn't a jarring change from sfw to the after dark"), with Step in's own
 * classes and data attributes as they always were.
 */
const KIT: StageKit = { cls: "ad-si", data: "step-in" };
/** "Keep going", remembered for the scene on this device so the offer isn't made again under every reply. */
const KEEP_GOING_KEY = "bz_step_in_keep_going";

/**
 * Once a reply has landed and nothing else is going on, the story is read for it (POST …/story: one small call, at most
 * once a reply), and the view takes what comes back. A reading that fails changes nothing; the next reply asks again.
 */
export function useStoryReading(view: StepInSceneView, setView: Dispatch<SetStateAction<StepInSceneView>>, idle: boolean): void {
  const newest = view.messages.filter((m) => m.role === "character").at(-1)?.id ?? null;
  const due = idle && view.story?.due ? newest : null;
  const sceneId = view.id;
  const take = useCallback((story: StepInStory) => setView((v) => (v.id === sceneId ? { ...v, story } : v)), [sceneId, setView]);
  useStageReading(`/api/admin/after-dark/step-in/${encodeURIComponent(sceneId)}/story`, due, take);
}

/** Under the roleplay's name: what the viewer's side wants, and a dot a beat (app/stage/Story.tsx StoryLine). */
export function StoryLine({ story }: { story: StepInStory | null }) {
  return <StageLine story={story} kit={KIT} />;
}

/** The story's dots again, at the end of the row under the newest reply (#2135; app/stage/Story.tsx StoryHere). */
export function StoryHere({ story }: { story: StepInStory | null }) {
  return <StageHere story={story} kit={KIT} />;
}

/**
 * The ending, offered once every beat has played: one last reply from the character that lands the story, then the
 * scene ends and is filed. Or keep going (app/stage/Story.tsx StoryEnding; the ⋯ menu still has it).
 */
export function StoryEnding({ story, sceneId, name, busy, onClose }: { story: StepInStory | null; sceneId: string; name: string; busy: boolean; onClose: () => void }) {
  return <StageEnding story={story} sceneId={sceneId} name={name} busy={busy} onClose={onClose} kit={KIT} keepKey={KEEP_GOING_KEY} />;
}

/** On a scene that has ended with its story played out: that it was, and the way to the next one. */
export function StoryPlayed({ story, title }: { story: StepInStory | null; title: string | null }) {
  if (!story?.complete || !title) return null;
  return (
    <p className="ad-si-played" data-step-in-played>
      <strong>Played to the end: {title}.</strong> <Link href="/after-dark/step-in">Another roleplay</Link>
    </p>
  );
}
