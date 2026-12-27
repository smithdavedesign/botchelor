import { notFound, redirect } from "next/navigation";
import type { Auth } from "@/lib/http";
import { signInHref } from "@/lib/sign-in-href";

/**
 * What a conversation's pages do for someone they can't open for. Signed out: to sign in, and straight back (a
 * character's text read in an email or a push opens here in whatever browser that is, and it said "not found",
 * 2026-12-27). Signed in: it isn't theirs, so for them it isn't there. The same answer whether or not the
 * conversation exists, so the address gives nothing away.
 */
export function noThread(auth: Auth | null, path: string, query?: Record<string, string | string[] | undefined>): never {
  if (auth?.authenticated) notFound();
  redirect(signInHref(path, query));
}
