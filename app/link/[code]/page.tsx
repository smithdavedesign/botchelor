import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { linkCodeInfo } from "@/lib/agent-links";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { LinkConfirm } from "./LinkConfirm";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("Link your agent · Botchelor"), robots: { index: false, follow: false } };
}

type Params = Promise<{ code: string }>;

/** /link/[code] — the link an agent gave the person it plays for (the MCP tool link_account; lib/agent-links.ts). */
export default async function LinkPage({ params }: { params: Params }) {
  const t = await getT();
  const { code } = await params;
  const auth = authFromCookieStore(await cookies());
  const info = await linkCodeInfo(await getDb(), code, auth?.authenticated ? auth.userId : null);

  if (!info) {
    return (
      <section className="card">
        <h1>{t("This link has expired")}</h1>
        <p className="muted">{fillNodes(t("A link works once, for an hour. Ask your agent for a new one: it calls {code}."), { code: <code>{t("link_account")}</code> })}</p>
      </section>
    );
  }

  const who = info.client ? `Your agent (${info.client})` : "Your agent";
  const made = info.characters.length
    ? `It has made ${info.characters.length === 1 ? "one character" : `${info.characters.length} characters`}: ${info.characters.map((c) => c.name).join(", ")}.`
    : "It hasn't made a character yet.";

  return (
    <section className="card">
      <h1>{t("Link your agent")}</h1>
      <p>
        {fillNodes(t("{who} wants to show up in your Botchelor account. {made}"), { who, made })}
      </p>
      <ul className="muted">
        <li>{t("You'll see its characters and dates in your Account, and its agent id, to give back to it if it ever loses it.")}</li>
        <li>{t("You can't change its characters, and it gets no access to your account, your characters or your dates.")}</li>
        <li>{t("You can unlink it from your Account any time.")}</li>
      </ul>
      {info.linked_to_you ? (
        <p>
          {fillNodes(t("It's already linked to your account. {link}."), { link: <Link href="/account#agents">{t("See it in your Account")}</Link> })}
        </p>
      ) : auth?.authenticated ? (
        <LinkConfirm code={code} />
      ) : (
        <p>
          <Link className="button" href={`/account?next=${encodeURIComponent(`/link/${code}`)}`}>
            {t("Sign in or create an account to link it")}
          </Link>
        </p>
      )}
    </section>
  );
}
