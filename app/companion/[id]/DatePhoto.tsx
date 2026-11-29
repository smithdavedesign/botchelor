import Link from "next/link";
import { english, type T } from "@/lib/i18n/translate";
import { DATE_PHOTO_ASPECT } from "@/lib/companion-shared";
import { ZoomButton } from "@/app/PhotoViewer";

/**
 * A photo the character sent from one of its dates (lib/date-photo.ts): the snapshot the show composes of the place and
 * the two of them, or the real date photo when its owner made one. A tap on the photo opens it full screen (2026-11-29,
 * Dave: tapping it only went to the date, and the picture couldn't be seen any bigger anywhere); the pill on it opens the
 * date it is from, and the full-screen view has the way there too. The box keeps the picture's shape before it loads
 * (width and height on the image, app/ux/phone.css), so the thread never jumps under a thumb.
 */
export default function DatePhoto({ src, alt, href, track = "companion-date-photo", t = english }: { src: string; alt: string; href: string; /** The click's name where it isn't a companion thread (the couple's phone). */ track?: string; t?: T }) {
  return (
    <figure className="date-photo">
      <div className="date-photo-link">
        <ZoomButton photos={[{ src, alt, href: `${href}#photos`, hrefLabel: t("Watch the date") }]}>
          {/* What shows while the photo is composed (a second or two on our own route): a light placeholder that says so,
              under the picture, which covers it once it arrives (2026-11-22 audit: a dark box read as broken). */}
          <span className="sk date-photo-wait" aria-hidden="true">
            📸 {t("Developing…")}
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element -- composed on request by our own route; next/image would proxy and re-encode it */}
          <img src={src} alt={alt} width={DATE_PHOTO_ASPECT.width * 80} height={DATE_PHOTO_ASPECT.height * 80} loading="lazy" decoding="async" />
        </ZoomButton>
        <figcaption>
          <Link href={href} data-track={track}>
            <span aria-hidden="true">▶</span> {t("Watch the date")}
          </Link>
        </figcaption>
      </div>
    </figure>
  );
}
