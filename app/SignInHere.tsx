import Link from "next/link";
import { fillNodes } from "./fillNodes";
import { signInHref } from "@/lib/sign-in-href";
import type { T } from "@/lib/i18n/translate";

/** "Have an account? Sign in.": under an inbox that's empty because nobody is signed in, coming back to `path` after. */
export default function SignInHere({ t, path }: { t: T; path: string }) {
  return <> {fillNodes(t("Have an account? {link}."), { link: <Link href={signInHref(path)}>{t("Sign in")}</Link> })}</>;
}
