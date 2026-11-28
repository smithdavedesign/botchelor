import type { BondMark, StepInBond } from "@/lib/adult/step-in-bond";
import { BondChip as StageBondChip, BondReached as StageBondReached } from "@/app/stage/Bond";

/**
 * How well the viewer and this character know each other (lib/adult/step-in-bond.ts), in the scene's header: the shared
 * chip (app/stage/Bond.tsx), the same as the show's companion has, with Step in's own words (an evening a day, scenes
 * that can be deleted). Quiet on purpose: it sits with the place and the roleplay's line, it's never a banner.
 */
export function BondChip({ bond, name }: { bond: StepInBond; name: string }) {
  return <StageBondChip bond={bond} name={name} attr="step-in-bond" days="evenings" keptNote="Scenes you've since deleted still count." />;
}

/** Said once, under the reply that crossed into a level: one line, never a modal, gone with the next reply. */
export function BondReached({ bond, name }: { bond: StepInBond; name: string }) {
  return <StageBondReached bond={bond} name={name} attr="step-in-bond" className="ad-si-bond-up" />;
}

/** The small mark a list shows beside a character the viewer has stepped in with: the level's name. Nothing for strangers. */
export function BondMarkTag({ mark, className = "" }: { mark: BondMark | null | undefined; className?: string }) {
  if (!mark) return null;
  return (
    <span className={`ad-bond-mark ${className}`.trim()} data-bond-level={mark.level} title="How well you two know each other, from the time you've spent together">
      {mark.name}
    </span>
  );
}
