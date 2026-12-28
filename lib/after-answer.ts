import { after } from "next/server";
import { logSoft } from "./soft";

/**
 * Work an answer doesn't wait for: an email that goes once the answer has, so neither what it says nor how long it takes
 * tells anybody whether an address is known here. Outside a request (a test calling the route) it runs first. An error
 * goes to the run log as `label`, never to the person.
 */
export async function afterAnswer(label: string, work: () => Promise<void>): Promise<void> {
  const run = async () => {
    try {
      await work();
    } catch (err) {
      logSoft(label, err);
    }
  };

  try {
    after(run);
  } catch {
    await run();
  }
}
