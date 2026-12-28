import { notFound, redirect } from "next/navigation";
import { offerForPage } from "@/lib/account-claim";
import type { Db } from "@/lib/db";
import type { Auth } from "@/lib/http";
import { signInHref } from "@/lib/sign-in-href";

/**
 * What a conversation's pages do for someone they can't open for. Signed out: to sign in, and straight back (a
 * character's text read in an email or a push opens here in whatever browser that is, and it said "not found",
 * 2026-12-27). Signed in, with what this browser made before that still to bring in (lib/account-claim.ts): to that
 * offer, which comes back here, since the conversation may be part of it. Otherwise it isn't theirs, so for them it
 * isn't there. The same answer whether or not the conversation exists, so the address gives nothing away.
 */
export async function noThread(
  db: Db,
  auth: Auth | null,
  store: Parameters<typeof offerForPage>[2],
  path: string,
  query?: Record<string, string | string[] | undefined>,
): Promise<never> {
  if (!auth?.authenticated) redirect(signInHref(path, query));

  if (await offerForPage(db, auth, store)) redirect(`/account?${new URLSearchParams({ next: path })}`);
  notFound();
}
