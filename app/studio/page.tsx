import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import Icon from "@/app/Icon";
import RememberCharacter from "@/app/RememberCharacter";
import SwitchCharacter from "@/app/SwitchCharacter";
import PgStudio from "@/app/characters/[id]/studio/PgStudio";
import { ADULT_COOKIE } from "@/lib/age";
import { studioDoorFor } from "@/lib/adult/studio-door";
import { pickCharacter, rememberedCharacter } from "@/lib/current-character";
import { listMyDatingProfiles } from "@/lib/dating";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { siteUrl } from "@/lib/site";
import { pgShowCast, pgState } from "@/lib/studio/pg";
import { shortName } from "@/lib/names";
import { shared } from "@/lib/shared-cache";
import { soft } from "@/lib/soft";
import { sameCharacterProof } from "@/lib/showcase";
import ShowCastPicker from "./ShowCastPicker";
import { getLocale, getMetaT, getT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("My studio · Botchelor"), robots: { index: false, follow: false } };
}

type Props = { searchParams?: Promise<{ character?: string | string[] }> };

/**
 * My studio (lib/studio/pg.ts; David, 2026-11-16): the Studio as a place of its own, beside the Gallery, instead of a
 * page under each character. It is about one character at a time: the one in the address (?character=), else the one
 * they were working with (the header's face, lib/current-character.ts), else their newest. Someone with several
 * switches with the header's face, or its name in the heading, which opens that picker.
 *
 * The Studio's own rule decides who may use it (pgState: signed in, their own character, or one of the show's own:
 * the house cast and the Botchelor originals, picked under the Studio (ShowCastPicker) or by address). Anyone else gets
 * the way in: sign in, or make a character.
 */
export default async function MyStudioPage({ searchParams }: Props = {}) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const sp = (await searchParams) ?? {};
  const asked = (Array.isArray(sp.character) ? sp.character[0] : sp.character) ?? null;
  const store = await cookies();
  const auth = authFromCookieStore(store);
  const db = await getDb();
  const mine = auth ? await listMyDatingProfiles(db, auth.userId).catch(() => []) : [];
  const picked = pickCharacter(mine, asked, rememberedCharacter(store));
  // One of the show's own (or, for an admin, the house cast) is opened by its address: it isn't one of "mine", so it has
  // no face in the row. Asked for nobody: theirs.
  const id = asked ?? picked?.id ?? null;
  const r = id && auth?.authenticated ? await pgState(db, auth.userId, id, siteUrl(process.env)) : null;
  // The show's own characters, for anyone signed in (a few seconds' shared copy: the same list for everyone).
  const showCast = auth?.authenticated ? await shared("studio:show-cast", () => pgShowCast(db)).catch(soft("studio: show cast", [])) : [];
  // For someone with no character yet: one public character in several scenes, from the Gallery (lib/showcase.ts).
  const proof = !r?.ok && mine.length === 0 ? await shared("studio:proof", () => sameCharacterProof(db)).catch(() => null) : null;

  if (!r?.ok) {
    return (
      <article className="pg-studio-page my-studio-page">
        <h1>{t("My studio")}</h1>
        <section className="card">
          {mine.length === 0 ? (
            <>
              <p className="studio-promise">{t("Your character. Any scene. Still unmistakably them.")}</p>
              <p>{t("Photo shoots of your own character: pick a shot, a place and what they wear, and get pictures that keep their face. Make a character first.")}</p>
              {proof && (
                <figure className="studio-proof">
                  <div className="studio-proof-row">
                    {proof.posts.map((postId) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={postId} src={`/api/showcase/${postId}/media?size=tile`} alt={t("{shortName} in a Studio picture", { shortName: shortName(proof.name) })} loading="lazy" decoding="async" />
                    ))}
                  </div>
                  <figcaption className="muted small">
                    {/* Only what the pictures are: several shoots when they are, else one face across a shoot's pictures. */}
                    {proof.shoots >= 3
                      ? t("{shortName}, in {shoots} different shoots.", { shortName: shortName(proof.name), shoots: proof.shoots })
                      : t("{shortName}: {length} pictures from the Studio, one face.", { shortName: shortName(proof.name), length: proof.posts.length })}{" "}
                    <Link href={`/showcase?character=${encodeURIComponent(proof.character_id)}`}>{t("See more of them →")}</Link>
                  </figcaption>
                </figure>
              )}
              <p className="cta-row">
                <Link className="button" href="/create?next=%2Fstudio">
                  {t("Make your character")}
                </Link>
                <Link className="button-ghost" href="/showcase">
                  {t("See what others made")}
                </Link>
              </p>
            </>
          ) : !auth?.authenticated ? (
            <>
              <p>{t("The Studio keeps your pictures with your account, so it needs you signed in.")}</p>
              <p className="cta-row">
                <Link className="button" href={`/account?next=${encodeURIComponent(id ? `/studio?character=${id}` : "/studio")}`}>
                  {t("Sign in to open the Studio")}
                </Link>
              </p>
            </>
          ) : (
            <p>{r?.message ?? t("The Studio isn't open for this character.")}</p>
          )}
        </section>
        {/* Signed in with nothing of their own open here: the show's own are. */}
        <ShowCastPicker cast={showCast} open />
      </article>
    );
  }

  const c = r.state.character;
  // The way to the After Dark Studio (lib/adult/studio-door.ts): words and a link, never a picture; only for whom After
  // Dark's own rules allow it, else nothing.
  const adDoor = await studioDoorFor(db, auth, await headers(), store, store.get(ADULT_COOKIE)?.value === "1", c.id).catch(() => null);
  const first = c.name.split(/\s+/)[0] || c.name;
  return (
    <article className="pg-studio-page my-studio-page">
      {mine.some((m) => m.id === c.id) && <RememberCharacter id={c.id} />}
      <p className="kicker">
        {fillNodes(t("{link} · Studio"), { link: <Link href={`/characters/${c.id}`}>← {c.name}</Link> })}
      </p>
      <h1>
        {mine.length > 1 && mine.some((m) => m.id === c.id) && locale === "en" ? (
          // English keeps the name and its 's on one line (the switcher's suffix); other languages word the possessive their own way.
          <>
            📸 <SwitchCharacter name={c.name} suffix="'s" /> Studio {/* i18n-ok: the English form of the line below */}
          </>
        ) : (
          fillNodes(t("📸 {name}'s Studio"), { name: mine.length > 1 && mine.some((m) => m.id === c.id) ? <SwitchCharacter name={c.name} /> : c.name })
        )}
      </h1>
      <p className="muted">
        {fillNodes(t("Photo shoots for the show: pick a shot, a place, what they wear and the details, and get {shoot_size} pictures that keep their face. Everything here is safe for everyone: every picture is checked before it's kept."), { shoot_size: r.state.shoot_size })}
      </p>
      {/* Keyed by the character, so picking another starts its own Studio rather than keeping the last one's picks. */}
      {/* The other way (2026-12-09, Dave: "just have a cta on each page"): what everyone shares, now the Studio and the
          Showcase are separate doors. */}
      <p className="studio-showcase-link">
        <Link className="button-ghost small" href="/showcase" data-track="studio-showcase-top">
          {t("See what others made in the Showcase")} →
        </Link>
      </p>
      <PgStudio key={c.id} initial={r.state} />
      <ShowCastPicker cast={showCast} current={c.id} open={!c.own} />
      {adDoor && (
        <section className="card pg-studio-ad-door" data-ad-studio-door={adDoor.state} aria-labelledby="pg-studio-ad-door">
          <h2 id="pg-studio-ad-door">
            {fillNodes(t("{icon} After Dark Studio"), { icon: <Icon name="moon" /> })}
          </h2>
          <p className="muted">
            {adDoor.state === "open"
              ? t("Private shoots of {first} for adults, in After Dark.", { first })
              : adDoor.state === "switch_in"
                ? t("Private shoots of {first} for adults, in After Dark. Add {first2} to After Dark there first.", { first, first2: first })
                : t("Private shoots of your own characters, for adults only.{x}", { x: adDoor.inviteOnly ? t(" It's invite only while it's in beta.") : "" })}
          </p>
          <p>
            <Link className="button-ghost" href={adDoor.href} prefetch={false}>
              {adDoor.state === "open" ? t("Open {first}'s After Dark Studio", { first }) : adDoor.state === "switch_in" ? t("Add {first} to After Dark", { first }) : t("See the After Dark Studio")}
            </Link>
          </p>
        </section>
      )}
    </article>
  );
}
