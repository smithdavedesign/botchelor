import { cookies, headers } from "next/headers";
import Link from "next/link";
import Icon from "@/app/Icon";
import { accessHere } from "@/lib/adult/place";
import { fillerLines, teasersFor } from "@/lib/adult/teaser";
import { afterDarkHref } from "@/lib/after-dark-host";
import { detectBot } from "@/lib/bots";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { shortName } from "@/lib/names";
import CharacterName from "@/app/CharacterName";
import type { Db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

/**
 * After Dark's small door on home (app/ThreeWays.tsx): only to a person, never a bot, and nowhere it isn't offered
 * (lib/jurisdiction.ts): there, not even that it exists. The teaser's own rule, below.
 */
export async function afterDarkDoor(db: Db): Promise<boolean> {
  const h = await headers();
  if (detectBot(h.get("user-agent"), h.get("signature-agent"))) return false;
  const here = await accessHere(db, authFromCookieStore(await cookies()), h).catch(() => null);
  return here !== null && here.mode !== "blocked";
}

/**
 * The After Dark teaser card (lib/adult/teaser.ts): a pair's scene, blurred, and "Subscribe to unlock"; or, for
 * someone it's open to, the way in. Never shown to bots (search engines index the show, not After Dark), and the
 * blurred text is filler, never the scene.
 */
export default async function AfterDarkTeaser({ pair, character }: { pair?: [string, string]; character?: string }) {
  const t = await getT();
  const h = await headers();
  if (detectBot(h.get("user-agent"), h.get("signature-agent"))) return null;
  const db = await getDb();
  const teasers = await teasersFor(db, { pair, character }).catch(() => []);
  if (!teasers.length) return null;
  // Where After Dark isn't offered (lib/jurisdiction.ts), no teaser either: not even that it exists.
  const here = await accessHere(db, authFromCookieStore(await cookies()), h);
  if (here.mode === "blocked") return null;
  const open = here.entitled.ok;
  return (
    <section className="card ad-teaser" aria-label={t("After Dark")}>
      <h2>
        {fillNodes(t("{icon} After Dark"), { icon: <Icon name="moon" /> })}
      </h2>
      {teasers.map((s) => (
        <div key={s.path} className="ad-teaser-scene">
          <p className="ad-teaser-title">
            <CharacterName character={s.a} label={shortName(s.a.name)} /> × <CharacterName character={s.b} label={shortName(s.b.name)} /> · {t("{n} lines, after the cameras stop", { n: s.lines })}
          </p>
          {open ? (
            <Link className="button small" href={afterDarkHref(s.path)}>
              {t("Open in After Dark")}
            </Link>
          ) : (
            <div className="ad-blur" aria-hidden="true">
              {fillerLines(3, s.path).map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </div>
          )}
        </div>
      ))}
      {!open && (
        <p>
          {/* David, 2026-10-22: no way to subscribe yet (no adult processor), so no button that leads nowhere. Plain "Coming soon" since 2026-11-16 (his call: the pun sat on public PG pages). */}
          <span className="badge ad-teaser-soon">{t("Coming soon")}</span> <span className="muted small">{t("Adults only: the private side of this season.")}</span>
        </p>
      )}
    </section>
  );
}
