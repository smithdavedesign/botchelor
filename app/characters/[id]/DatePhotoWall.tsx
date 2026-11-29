import { AiTag } from "@/app/AiLabel";
import { PhotoGrid } from "@/app/PhotoViewer";
import type { T } from "@/lib/i18n/translate";
import { shortName } from "@/lib/names";
import type { ShownDatePhoto } from "@/lib/studio/date-photos";

/**
 * The photos from a character's dates (lib/studio/date-photos.ts characterDatePhotos, 2026-11-29, Dave: "Need to surface
 * it and use those date created asset better"): a selfie, a photo-booth strip, a slow dance, newest first, each with
 * who it was with. A tap opens it full screen, with the way to the date it's from. Only dates this viewer may see.
 */
export default function DatePhotoWall({ photos, name, t }: { photos: readonly ShownDatePhoto[]; name: string; t: T }) {
  if (!photos.length) return null;
  return (
    <section className="card profile-photos date-photo-wall" aria-labelledby="date-photo-wall-title">
      <h2 id="date-photo-wall-title">📸 {t("From {name}'s dates", { name })}</h2>
      <PhotoGrid
        photos={photos.map((p) => {
          const other = shortName(p.with_name);
          return {
            src: p.url,
            alt: t("A photo of {a} and {b} from the date", { a: name, b: other }),
            caption: t("With {name}", { name: other }),
            href: `/episodes/${p.episode_id}`,
            hrefLabel: t("Watch the date"),
          };
        })}
      />
      <AiTag label={t("AI-generated")} />
    </section>
  );
}
