/** The shared reunion's shapes and its questions' words (lib/shared-reunion.ts), for the server and the browser alike. */
import { clientMsg, type T } from "./i18n/translate";

export const sharedReunionOn = (env: Record<string, string | undefined> = process.env): boolean => env.SHARED_REUNION?.trim() !== "0";

/** Where the reunion lives: its ballot while the vote is open, then what was said. */
export const REUNION_PATH = "/shows/reunion";

/** What a pair can be asked, in ballot order: nobody voted, the first. */
export const REUNION_QUESTIONS = ["swap", "harder", "advice"] as const;
export type ReunionQuestion = (typeof REUNION_QUESTIONS)[number];

const WORDS: Record<ReunionQuestion, string> = {
  swap: clientMsg("Would you last a week on each other's show?"),
  harder: clientMsg("Which is harder: a rose ceremony or a recoupling?"),
  advice: clientMsg("What would you tell each other about dating in Heartsease?"),
};
export const reunionQuestionWords = (t: T, q: ReunionQuestion): string => t(WORDS[q]);
export const isReunionQuestion = (s: string): s is ReunionQuestion => (REUNION_QUESTIONS as readonly string[]).includes(s);

export type ReunionFace = { id: string; name: string; house: boolean; hue: number | null; portrait: string | null };

/** Two people across the aisle: one from Botchelor's cast, one from the villa. */
export type ReunionPair = {
  key: string;
  botchelor: ReunionFace;
  island: ReunionFace;
  my_pick: ReunionQuestion | null;
  /** What they were asked and what each said, once it has aired. */
  answer: { question: ReunionQuestion; botchelor: string; island: string } | null;
};

export type ReunionBoard = {
  /** The other show's season this reunion is with ("bot-island-s1"). */
  id: string;
  state: "open" | "aired";
  airs_at: string;
  /** The other show's title ("Bot Island") and its page. */
  show: { title: string; path: string };
  pairs: ReunionPair[];
};
