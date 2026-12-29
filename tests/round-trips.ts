import type { Db } from "@/lib/db";

/**
 * A database as far away as prod's, and how many of its round trips a run waits on one after another (the 2026-11-04
 * performance audit). Every query is held for LATENCY_MS and counted as one round trip deeper than the deepest that had
 * finished when it started, or when it got a free connection: queries sent together share one, and a query sent after
 * another's answer, or after waiting for a connection, is one more. Counted like this, neither the run's own work nor a
 * busy machine moves the number (time over latency did, three times in November).
 */

/** Long enough that queries sent together have all started before the first answer comes back. */
export const LATENCY_MS = 100;

/** Prod's pool (lib/db.ts POOL_SIZE): more queries at once than this wait for a free connection. */
const POOL = 10;

/** A query: the round trip it starts in, what it asks, and the two nearest lines of ours that asked it. */
export type Asked = { at: number; sql: string; from: string };

const OURS = /\/(app|lib)\/([^:]+):(\d+)/;

const askedBy = () =>
  (new Error().stack ?? "")
    .split("\n")
    .flatMap((line) => {
      const at = OURS.exec(line);

      return at ? [`${at[1]}/${at[2]}:${at[3]}`] : [];
    })
    .slice(0, 2)
    .join(" < ");

export function farAway(near: Db) {
  let run = 0;
  let finished = 0;
  let asked: Asked[] = [];
  let busy = 0;
  const waiting: (() => void)[] = [];

  const far: Db = {
    async query<T>(sql: string, params?: unknown[]) {
      const from = askedBy();

      if (busy >= POOL) await new Promise<void>((free) => waiting.push(free));
      busy++;
      const mine = run;
      const at = finished + 1;
      asked.push({ at, sql: sql.replace(/\s+/g, " ").trim(), from });

      try {
        await new Promise((sent) => setTimeout(sent, LATENCY_MS));

        return await near.query<T>(sql, params);
      } finally {
        if (mine === run) finished = Math.max(finished, at);
        busy--;
        waiting.shift()?.();
      }
    },
    exec: (sql) => near.exec(sql),
  };

  return {
    db: far,
    /** A new run: whatever an earlier one didn't wait for no longer counts. */
    start() {
      run++;
      finished = 0;
      asked = [];
    },
    /** The round trips waited on in a row so far. */
    depth: () => finished,
    /** Every query so far, in the order they went out. */
    asked: (): readonly Asked[] => asked,
  };
}
