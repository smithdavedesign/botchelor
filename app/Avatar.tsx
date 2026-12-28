import { avatarPalette, initials } from "@/lib/avatar";
import { english, type T } from "@/lib/i18n/translate";
import { characterPortrait, portraitAt } from "@/lib/portraits";

type Props = {
  /** Stable seed for the gradient; use the character id so the avatar never changes (and so a house
   *  character resolves to its reviewed portrait). */
  seed: string;
  name: string;
  /** 1..360 to force a hue; 0/undefined derives one from the seed. */
  hue?: number | null;
  size?: number;
  /** A house character gets a small ring so it reads as the show's own cast. */
  house?: boolean;
  /** A BYOK-generated portrait to show instead of the drawn tile (served from /api/assets/<id>): pass the
   *  character's `portrait` wherever it's drawn, or an OC that has one shows its initials instead. */
  portraitSrc?: string | null;
  /** A realistic headshot that wins over the reviewed portrait too (After Dark: the face the viewer keeps for them). */
  photoSrc?: string | null;
  /** Next to the character's name (app/CharacterName.tsx): hidden from screen readers, which read the name instead. */
  decorative?: boolean;
  /** A circle instead of the rounded tile (the small inline face before a name). */
  round?: boolean;
  /**
   * Fill the box it sits in (a photo-forward card, /characters): no inline size or corner, so the stylesheet sizes it
   * (.avatar-fill); `size` still sets the width/height attributes (no layout shift) and the picture's resolution.
   */
  fill?: boolean;
  /** Load at once (a card in the first row) instead of lazily. */
  eager?: boolean;
  /** What its label for screen readers is written with; English unless the page passes its own. */
  t?: T;
};

/**
 * A character's avatar. A house character with a reviewed portrait (lib/portraits.ts) shows that image; an
 * OC shows its generated portrait when it has one, and otherwise the gradient tile with a soft motif and its
 * initials. Pure (no hooks, no client directive), so it renders in both server and client components.
 */
export default function Avatar({ seed, name, hue, size = 48, house = false, portraitSrc = null, photoSrc = null, decorative = false, round = false, fill = false, eager = false, t = english }: Props) {
  const r = round ? "50%" : size * 0.28;
  // A house character's reviewed file first: its ledger row (when it has one) only redirects to that same file.
  // Then an OC's BYOK-generated portrait (the owner's own, provider-moderated).
  const portrait = sized(photoSrc, size) ?? sized(characterPortrait(seed), size) ?? sized(portraitSrc, size);

  if (portrait) {
    // The tile's own gradient under the picture, so a face still loading (they're lazy) reads as theirs, not a blank box.
    const p = avatarPalette(seed, hue);

    return (
      // eslint-disable-next-line @next/next/no-img-element -- a static public asset; no loader/optimizer needed
      <img
        src={portrait}
        alt={decorative ? "" : t("{name} portrait", { name })}
        width={size}
        height={size}
        decoding="async"
        loading={eager ? "eager" : "lazy"}
        className={`avatar avatar-portrait${house ? " avatar-house" : ""}${photoSrc ? " avatar-photo" : ""}${fill ? " avatar-fill" : ""}`}
        style={fill ? { background: quietTint(p) } : { borderRadius: r, width: size, height: size, background: `linear-gradient(135deg, ${p.from}, ${p.to})` }}
      />
    );
  }

  const p = avatarPalette(seed, hue);
  const id = `av-${seed.replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : t("{name} avatar", { name })}
      aria-hidden={decorative ? true : undefined}
      className={`avatar${house ? " avatar-house" : ""}${fill ? " avatar-fill" : ""}`}
      // The same gradient as a background: the fill's url(#id) resolves to the first element with that id, and when
      // that one sits in a hidden subtree (the theater's scene on a phone) the tile would otherwise render empty.
      style={fill ? { background: `linear-gradient(135deg, ${p.from}, ${p.to})` } : { borderRadius: r, flex: "0 0 auto", background: `linear-gradient(135deg, ${p.from}, ${p.to})` }}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.from} />
          <stop offset="100%" stopColor={p.to} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx={fill ? 0 : round ? 50 : 28} fill={`url(#${id})`} />
      <circle cx="78" cy="22" r="30" fill={p.soft} opacity="0.25" />
      <circle cx="20" cy="86" r="22" fill="#000" opacity="0.08" />
      <text
        x="50"
        y="54"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="40"
        fontWeight="800"
        fill={p.ink}
        fontFamily="system-ui, sans-serif"
      >
        {initials(name)}
      </text>
    </svg>
  );
}

/**
 * A generated portrait (/api/assets/<id>), or a house-look portrait (/cast), at about twice its drawn size, for sharp
 * screens, instead of the 1024px original.
 * The small copy's address ends in .webp so Cloudflare keeps it at the edge: it caches by file extension, and with no
 * extension every thumbnail for every visitor reached the one replica (2026-11-01 audit, R3). A gated picture still
 * answers private, so it's never kept for everyone.
 */
export function sized(src: string | null, size: number): string | null {
  // A house-look portrait has small copies of its own (lib/portraits.ts portraitAt).
  if (!src || !ASSET_PATH.test(src)) return portraitAt(src, size);

  return `${src}.webp?w=${Math.ceil(size * 2)}`;
}

const ASSET_PATH = /^\/api\/assets\/[^/?.]+$/;

/** An audition tape's poster: the portrait it was made from, at a card's size (not the 1024px original). */
export const tapePoster = (portrait: string | null): string | undefined => sized(portrait, 320) ?? undefined;

/**
 * A big tile's colour while its portrait loads: their own hues, sunk into the show's night, not the bright gradient a
 * small avatar wears (2026-12-06 designer's-eye audit, item 15: lime and bright blue cards before the faces came in).
 */
export function quietTint(p: { from: string; to: string }): string {
  return `linear-gradient(160deg, color-mix(in srgb, ${p.from} 26%, var(--card-dark)), color-mix(in srgb, ${p.to} 18%, var(--card-dark)))`;
}
