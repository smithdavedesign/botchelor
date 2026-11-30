"use client";

import { lazy, Suspense, type ComponentProps } from "react";

const Controls = lazy(() => import("./OwnerControls"));

/**
 * The owner's controls (./OwnerControls.tsx), loaded only where they're drawn: a server page that imports a client
 * component ships it to every visitor, owner or not, so the page imports this instead and the controls' code arrives
 * with the owner's page alone (still server-rendered for the owner, streamed in).
 */
export default function OwnerControlsLazy(props: ComponentProps<typeof Controls>) {
  return (
    <Suspense fallback={null}>
      <Controls {...props} />
    </Suspense>
  );
}
