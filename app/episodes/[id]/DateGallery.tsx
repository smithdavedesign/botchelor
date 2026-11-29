import { AiTag } from "@/app/AiLabel";
import { PhotoGrid } from "@/app/PhotoViewer";
import type { T } from "@/lib/i18n/translate";
import type { ShownDatePhoto } from "@/lib/studio/date-photos";

/**
 * The photos from this date (lib/studio/date-photos.ts episodeDatePhotos) for anyone who may see them but has no maker's
 * panel (./DatePhotos.tsx shows them there): a public date between two public characters, or an owner whose Studio is
 * closed. Each opens full screen (2026-11-29, Dave: the photo from the texts led here, and it wasn't here). `#photos`
 * is where the texts' full-screen view sends "Watch the date".
 */
export default function DateGallery({ photos, names, t }: { photos: readonly ShownDatePhoto[]; names: readonly [string, string]; t: T }) {
  if (!photos.length) return null;
  const alt = t("A photo of {a} and {b} from the date", { a: names[0], b: names[1] });
  return (
    <section id="photos" className="card date-photos" aria-labelledby="date-gallery-title">
      <h2 id="date-gallery-title">📸 {t("Photos from this date")}</h2>
      <PhotoGrid photos={photos.map((p) => ({ src: p.url, alt }))} />
      <AiTag label={t("AI-generated")} />
    </section>
  );
}
