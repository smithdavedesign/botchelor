import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { getT } from "@/lib/i18n/server";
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

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My studio · Botchelor", robots: { index: false, follow: false } };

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
  const sp = (await searchParams) ?? {};
  const asked = (Array.isArray(sp.character) ? sp.character[0] : sp.character) ?? null;
  const store = await cookies();
  const auth = authFromCookieStore(store);
  const db = await getDb();
  const t = await getT();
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
        <h1>My studio</h1>
        <section className="card">
          {mine.length === 0 ? (
            <>
              <p className="studio-promise">Your character. Any scene. Still unmistakably them.</p>
              <p>Photo shoots of your own character: pick a shot, a place and what they wear, and get pictures that keep their face. Make a character first.</p>
              {proof && (
                <figure className="studio-proof">
                  <div className="studio-proof-row">
                    {proof.posts.map((postId) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={postId} src={`/api/showcase/${postId}/media?size=tile`} alt={`${shortName(proof.name)} in a Studio picture`} loading="lazy" decoding="async" />
                    ))}
                  </div>
                  <figcaption className="muted small">
                    {/* Only what the pictures are: several shoots when they are, else one face across a shoot's pictures. */}
                    {proof.shoots >= 3
                      ? `${shortName(proof.name)}, in ${proof.shoots} different shoots.`
                      : `${shortName(proof.name)}: ${proof.posts.length} pictures from the Studio, one face.`}{" "}
                    <Link href={`/showcase?character=${encodeURIComponent(proof.character_id)}`}>See more of them →</Link>
                  </figcaption>
                </figure>
              )}
              <p className="cta-row">
                <Link className="button" href="/create?next=%2Fstudio">
                  Make your character
                </Link>
                <Link className="button-ghost" href="/showcase">
                  See what others made
                </Link>
              </p>
            </>
          ) : !auth?.authenticated ? (
            <>
              <p>The Studio keeps your pictures with your account, so it needs you signed in.</p>
              <p className="cta-row">
                <Link className="button" href={`/account?next=${encodeURIComponent(id ? `/studio?character=${id}` : "/studio")}`}>
                  Sign in to open the Studio
                </Link>
              </p>
            </>
          ) : (
            <p>{r?.message ?? "The Studio isn't open for this character."}</p>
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
        <Link href={`/characters/${c.id}`}>← {c.name}</Link> · Studio
      </p>
      <h1>
        📸 {mine.length > 1 && mine.some((m) => m.id === c.id) ? <SwitchCharacter name={c.name} suffix="'s" /> : `${c.name}'s`} Studio
      </h1>
      <p className="muted">
        Photo shoots for the show: pick a shot, a place, what they wear and the details, and get {r.state.shoot_size} pictures that keep their face. Everything here is
        safe for everyone: every picture is checked before it&apos;s kept.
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
            <Icon name="moon" /> After Dark Studio
          </h2>
          <p className="muted">
            {adDoor.state === "open"
              ? `Private shoots of ${first} for adults, in After Dark.`
              : adDoor.state === "switch_in"
                ? `Private shoots of ${first} for adults, in After Dark. Add ${first} to After Dark there first.`
                : `Private shoots of your own characters, for adults only.${adDoor.inviteOnly ? " It's invite only while it's in beta." : ""}`}
          </p>
          <p>
            <Link className="button-ghost" href={adDoor.href} prefetch={false}>
              {adDoor.state === "open" ? `Open ${first}'s After Dark Studio` : adDoor.state === "switch_in" ? `Add ${first} to After Dark` : "See the After Dark Studio"}
            </Link>
          </p>
        </section>
      )}
    </article>
  );
}
