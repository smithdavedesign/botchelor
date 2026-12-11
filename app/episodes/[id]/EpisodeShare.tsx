import { english, type T } from "@/lib/i18n/translate";
import ShareButton from "@/app/ShareButton";
import { blueskyShareUrl, redditShareUrl, SHARE_QUESTION, sharedEpisodePath } from "@/lib/episode-share";

/**
 * Sharing an episode (GROWTH.md, 2026-10-21): Reddit and Bluesky open with the link and words filled in, and Copy link
 * is for Discord and everywhere else. Every one carries ?ref=share, so RepoHQ's beacon counts the visits it brings
 * apart from "direct" (app/funnel.ts). `base` is the site's address (lib/site), so a share never names a preview host.
 */
export default function EpisodeShare({ path, base, names, dateNumber, receipt, t = english }: { path: string; base: string; names: [string, string]; dateNumber?: number | null; /** The receipt picture's path (lib/receipt.ts), when this date has one to post. */ receipt?: string | null; t?: T }) {
  const shared = sharedEpisodePath(path);
  const url = `${base}${shared}`;
  // One button (2026-10-31 UX audit, D3): the share sheet on a phone, else Copy link, Reddit and Bluesky in a popover.
  return (
    <p className="episode-share">
      <ShareButton
        track="share-episode"
        path={shared}
        title={t("{a} × {b} on Botchelor", { a: names[0], b: names[1] })}
        label={`🔗 ${t("Share this date")}`}
        field={t("Episode link")}
        targets={[
          { label: "Reddit", href: redditShareUrl(url, names) },
          { label: "Bluesky", href: blueskyShareUrl(url, names, dateNumber) },
        ]}
        note={t("The link shows a card asking “{question}”", { question: t(SHARE_QUESTION) })}
      />
      {receipt && (
        // The receipts (lib/receipt.ts): a few of the date's lines as a text thread, a picture for where a link doesn't travel.
        <a className="button-ghost small" href={receipt} target="_blank" rel="noopener" data-track="share-receipt" data-share="receipt" title={t("A few lines of this date as a picture to post")}>
          {`📱 ${t("Get the receipts")}`}
        </a>
      )}
    </p>
  );
}
