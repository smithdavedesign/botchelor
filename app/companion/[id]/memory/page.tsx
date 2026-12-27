import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { getThread } from "@/lib/companion";
import { companionAccessFromCookies } from "@/lib/companion-access";
import { listFacts } from "@/lib/companion-memory";
import { listLedger } from "@/lib/companion-ledger";
import { followUpTextsOn } from "@/lib/follow-up-texts";
import CompanionMemory from "./CompanionMemory";
import LedgerMemory from "./LedgerMemory";
import { firstNameOf } from "@/lib/filmed-as";
import HeldImport from "./HeldImport";
import { getMetaT } from "@/lib/i18n/server";
import { companionMemoryHref } from "@/lib/companion-shared";
import { noThread } from "../noThread";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("What they know · Botchelor"), robots: { index: false, follow: false } };
}

/** What a companion knows about you (lib/companion-memory.ts): every fact, yours to edit, pin, delete or wipe. */
export default async function CompanionMemoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await cookies();
  const db = await getDb();
  const auth = authFromCookieStore(store);
  const access = await companionAccessFromCookies(db, auth, store);
  const r = access && (await getThread(db, access.userId, id));
  if (!access || !r?.ok) noThread(auth, companionMemoryHref(id));
  return (
    <>
      {/* Lines an import kept for this character and couldn't write yet (lib/import-history.ts): only your own character's. */}
      {r.view.character.yours && <HeldImport characterId={r.view.character.id} first={r.view.character.name.split(/\s+/)[0] || r.view.character.name} />}
      <CompanionMemory threadId={id} character={r.view.character} initial={await listFacts(db, id)} />
      <LedgerMemory threadId={id} first={firstNameOf(r.view.character.name) || r.view.character.name} initial={await listLedger(db, id)} asks={!access.guest && followUpTextsOn() ? r.view.texts && r.view.follow_ups?.on === true : null} />
    </>
  );
}
