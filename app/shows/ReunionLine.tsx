import Link from "next/link";
import type { T } from "@/lib/i18n/translate";
import type { ReunionLink } from "@/lib/shared-reunion";

/**
 * The way to the shared reunion (lib/shared-reunion.ts) from the shows' own pages, while its vote is open and for a
 * while after it airs. One action: vote while it's open, read once it has aired. Absent when there is none.
 */
export default function ReunionLine({ link, t }: { link: ReunionLink | null; t: T }) {
  if (!link) return null;
  const open = link.state === "open";
  return (
    <p className="card shared-reunion-line" data-reunion={link.state}>
      <span aria-hidden="true">🎤</span>{" "}
      {open ? t("The Reunion is taking questions: two casts, one pier, and you pick what each pair is asked.") : t("The Reunion has aired: two casts, one pier, and what each pair said.")}{" "}
      <Link href={link.path} data-track="shared-reunion-open">
        {open ? t("Pick the questions") : t("Read what they said")} →
      </Link>
    </p>
  );
}
