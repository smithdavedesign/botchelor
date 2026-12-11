import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import ShareButton from "@/app/ShareButton";
import { getMetaT, getT } from "@/lib/i18n/server";
import { shortName } from "@/lib/names";
import {
  alterpawHref,
  PAW_EGO_LABELS,
  PAW_OUTCOME_LABELS,
  PAW_TRAIT_LABELS,
  PAWCHELOR_PATH,
  pawCardPath,
  pawOwnerTextHref,
  pawQuery,
  pawResultHref,
  playdate,
  readPaw,
} from "@/lib/pawchelor";
import { pageMetadata } from "@/lib/seo";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TOOK = { loved: "♥", hated: "✗", missed: "·" } as const;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const read = readPaw(await searchParams);
  if (!read.ok) return { robots: { index: false, follow: true } };
  const d = playdate(read.paw);
  const title = t("{name} went on a Pawchelor playdate with {pet}", { name: read.paw.name, pet: d.pet.name });
  return {
    ...pageMetadata({
      title,
      description: t("How it ended: {outcome}. Send your own pet on a playdate with the Botchelor cast's pets and see how it goes.", { outcome: t(PAW_OUTCOME_LABELS[d.outcome]) }),
      path: PAWCHELOR_PATH,
      image: { url: pawCardPath(read.paw, d.pet.id), width: 1200, height: 630, alt: title },
    }),
    // A result is Pawchelor's page with answers in its address: followed, never indexed (one page in search).
    robots: { index: false, follow: true },
  };
}

/**
 * A Pawchelor result (lib/pawchelor.ts): the afternoon line by line, the owner's verdict from the sofa, and the ways
 * on from here: send it, get the pet's alterpaw poster (while ALTERPAW_URL is set), text the owner, try another host.
 */
export default async function PawchelorResultPage({ searchParams }: Props) {
  const read = readPaw(await searchParams);
  if (!read.ok) redirect(read.reason === "name" ? `${PAWCHELOR_PATH}?e=name` : PAWCHELOR_PATH);
  const t = await getT();
  const paw = read.paw;
  const d = playdate(paw);
  const ownerFirst = shortName(d.owner.name) || d.owner.name;
  const fill = { name: paw.name, pet: d.pet.name };
  const here = pawResultHref(paw, d.pet.id);
  const poster = alterpawHref(paw);
  const ego = t(PAW_EGO_LABELS[paw.ego]);
  return (
    <>
      <section className="card ship-tool type-quiz-result pawchelor-result" data-host={d.pet.id} data-outcome={d.outcome}>
        <p className="kicker">
          <Link href={PAWCHELOR_PATH}>{t("Pawchelor")}</Link>
        </p>
        <h1>{t("{name} and {pet}: the playdate", fill)}</h1>
        <p className="muted">{t("{name} (alter ego: {ego}) visits {pet} ({kind}), who lives with {owner}.", { ...fill, ego, kind: t(d.pet.kind), owner: d.owner.name })}</p>

        <ol className="paw-beats">
          {d.beats.map((b) => (
            <li key={b}>{t(b, fill)}</li>
          ))}
        </ol>

        <div className="chem-score" data-score={d.score}>
          <p className="chem-score-num">
            <strong>{d.score}</strong>
            <span>{`/100 · ${t(PAW_OUTCOME_LABELS[d.outcome])}`}</span>
          </p>
          <meter min={0} max={100} low={45} high={68} optimum={100} value={d.score} aria-label={t("How the playdate went")} />
        </div>

        <blockquote className="paw-says">
          <p>{t(d.says)}</p>
          <footer>
            <Link href={`/characters/${d.owner.id}`}>{d.owner.name}</Link>
            {`, ${t("from the sofa")}`}
          </footer>
        </blockquote>

        {d.takes.length > 0 && (
          <ul className="paw-takes" aria-label={t("What {pet} made of it", { pet: d.pet.name })}>
            {d.takes.map((x) => (
              <li key={x.trait} data-took={x.took}>
                <span aria-hidden="true">{TOOK[x.took]}</span> {t(PAW_TRAIT_LABELS[x.trait])}
                <span className="muted small">{` ${x.took === "loved" ? t("{pet} loved it", { pet: d.pet.name }) : x.took === "hated" ? t("{pet} did not love it", { pet: d.pet.name }) : t("{pet} didn't notice", { pet: d.pet.name })}`}</span>
              </li>
            ))}
          </ul>
        )}

        <p className="type-quiz-share">
          <ShareButton track="share-pawchelor" path={here} title={t("{name} went on a Pawchelor playdate with {pet}", fill)} label={`🔗 ${t("Send the playdate")}`} />
          <Link href={`${PAWCHELOR_PATH}?${pawQuery(paw, null)}`} className="button-ghost small" data-track="pawchelor-again">
            {t("Change the answers")}
          </Link>
        </p>
      </section>

      {poster && (
        <section className="card paw-poster">
          <h2>{t("{name} has a secret life", { name: paw.name })}</h2>
          <p>{t("alterpaw turns one photo of {name} into a wanted poster, a newspaper front page and a trading card for that alter ego ({ego}). The preview is free.", { name: paw.name, ego })}</p>
          <p className="cta-row">
            <a className="button" href={poster} target="_blank" rel="noopener" data-track="pawchelor-alterpaw">
              {t("Get {name}'s wanted poster", { name: paw.name })}
            </a>
          </p>
          <p className="muted small">{t("alterpaw is a separate site from the makers of Botchelor. Your pet's answers go along in the link, so there's nothing to type twice.")}</p>
        </section>
      )}

      <section className="card">
        <h2>{t("Try another host")}</h2>
        <ul className="paw-hosts">
          {d.others.map((p) => (
            <li key={p.id}>
              <span className="paw-face" aria-hidden="true">
                {p.emoji}
              </span>
              <div>
                <Link href={pawResultHref(paw, p.id)} data-track="pawchelor-other-host">
                  <strong>{p.name}</strong>
                </Link>{" "}
                <span className="muted">{t(p.kind)}</span>
                <p className="small">{t(p.about)}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="cta-row">
          <Link className="button secondary" href={pawOwnerTextHref(d.owner.id)} rel="nofollow" data-track="pawchelor-text-owner">
            {t("Text {name} about it", { name: ownerFirst })}
          </Link>
          <Link className="button-ghost" href="/quiz" data-track="pawchelor-quiz">
            {t("Now find your own type")}
          </Link>
        </p>
        <p className="muted small">{t("For fun: a playdate between pets, written by us. {owner} is a fictional adult on the show, played by AI.", { owner: d.owner.name })}</p>
      </section>
    </>
  );
}
