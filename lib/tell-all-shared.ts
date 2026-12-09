/** The Suitors Tell All's shapes and its questions' words (lib/tell-all.ts), for the server and the browser alike. */
import { clientMsg, type T } from "./i18n/translate";
import type { NightFace } from "./ceremony-night";

export const tellAllOn = (env: Record<string, string | undefined> = process.env): boolean => env.TELL_ALL?.trim() !== "0";

export type QuestionKind = "saw_coming" | "take_back" | "differently" | "rivalry" | "hardest" | "knew" | "regret";
export type Question = { id: string; kind: QuestionKind; other?: string };

const WORDS: Record<QuestionKind, string> = {
  saw_coming: clientMsg("Did you see it coming?"),
  take_back: clientMsg("Would you take {lead} back?"),
  differently: clientMsg("What would you do differently?"),
  rivalry: clientMsg("What really happened with {other}?"),
  hardest: clientMsg("Which goodbye was the hardest?"),
  knew: clientMsg("When did you know who you'd pick?"),
  regret: clientMsg("Is there anyone you regret sending home?"),
};
export const questionWords = (t: T, q: { kind: QuestionKind }, names: { lead: string; other?: string }): string => t(WORDS[q.kind], { lead: names.lead, other: names.other ?? "" });

export type TellAllSeat = {
  face: NightFace;
  lead: boolean;
  questions: (Question & { other_name?: string })[];
  my_pick: string | null;
  answer: { question: Question & { other_name?: string }; text: string; comeback: { name: string; text: string } | null } | null;
};
export type TellAllBoard = {
  season_id: string;
  state: "open" | "aired";
  closes_at: string;
  lead: string;
  seats: TellAllSeat[];
  /** After the rose: the couple and where they stand now, on what has aired. Null until it airs, or if either went private. */
  couple: { faces: [NightFace, NightFace]; stage: string | null } | null;
};
