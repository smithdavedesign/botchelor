"use client";

import SheetFold from "@/app/stage/SheetFold";
import type { StepInSceneView } from "@/lib/adult/step-in-shared";
import { TRACKER_FIELDS, trackerLabels } from "@/lib/adult/step-in-tracker";
import type { CrisisResources } from "@/lib/crisis";

/**
 * The scene's continuity sheet (lib/adult/step-in-tracker.ts), in the scene's ⋯ menu: where the two of them are, what
 * each has on and what's within reach, as it's kept after every reply so nothing in the scene appears or changes
 * without the story saying so. Each line is the viewer's to correct, and the next reply is told the corrected one.
 * Asked for each time the fold is opened (it changes with every reply), never before. The fold is the stage kit's,
 * shared with the show's companion (app/stage/SheetFold.tsx), with Step in's own lines and classes.
 *
 * `live`: the scene can still be written; otherwise the sheet is only read.
 *
 * No <form> in here: the menu sits inside the composer's own form (./StepInScene.tsx), and a form inside a form isn't
 * one. Save is a plain button, and Enter in a line's box is that line's, never the composer's.
 */
export default function StepInTracker({
  sceneId,
  name,
  live,
  onCrisis,
  onScene,
}: {
  sceneId: string;
  name: string;
  live: boolean;
  onCrisis?: (c: CrisisResources) => void;
  /** The scene as it stands, when a correction was refused in a way that changed it (the self-harm protocol pauses it). */
  onScene?: (scene: StepInSceneView) => void;
}) {
  return (
    <SheetFold
      kit={{ cls: "ad-si", data: "step-in" }}
      path={`/api/admin/after-dark/step-in/${encodeURIComponent(sceneId)}/tracker`}
      fields={TRACKER_FIELDS}
      labels={trackerLabels(name)}
      live={live}
      onCrisis={onCrisis}
      onBody={(d) => {
        if (d.scene) onScene?.(d.scene as StepInSceneView);
      }}
    />
  );
}
