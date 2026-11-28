import { permanentRedirect } from "next/navigation";

/**
 * /episodes: the obvious guess from an episode's own URL (/episodes/<id>), which used to dead-end on a 404. The list of
 * episodes is /watch, so this sends the browser there for good.
 */
export default function EpisodesIndex(): never {
  permanentRedirect("/watch");
}
