import { currentAddress } from "./call-address";
import type { Db } from "./db";
import { overLimit, SHARED_NETWORK_FACTOR } from "./limits";
import { keepOps } from "./ops-log";

type Limits = { perHour: number; perDay: number };

/** One person's part of what everybody shares: a tenth. */
const theirs = ({ perHour, perDay }: Limits): Limits => ({ perHour: perHour / 10, perDay: perDay / 10 });
const times = ({ perHour, perDay }: Limits, n: number): Limits => ({ perHour: perHour * n, perDay: perDay * n });

/**
 * Whether a model has been asked enough about people's words (a safety check's readers: lib/age-ask.ts, lib/step-in.ts
 * lineInCrisis). `person`'s own questions are counted first, then those from the address held for this request
 * (lib/call-address.ts), so nobody can use up the rest of the site's. Once everybody's are gone the check goes on
 * without its reader, and the servers' log says so, an hour at a time.
 */
export async function overSharedBudget(db: Db, bucket: string, person: string, everybody: Limits): Promise<boolean> {
  const own = theirs(everybody);

  if (await overLimit(db, `${bucket}:person`, person, own)) return true;
  const address = currentAddress();

  if (address && (await overLimit(db, `${bucket}:address`, address, times(own, SHARED_NETWORK_FACTOR)))) return true;

  if (!(await overLimit(db, bucket, "all", everybody))) return false;

  if (!(await overLimit(db, "budget_spent", bucket, { perHour: 1, perDay: 24 }))) {
    await keepOps("budget_spent", { where: bucket, reason: `${everybody.perHour} an hour, ${everybody.perDay} a day` }, db);
  }

  return true;
}
