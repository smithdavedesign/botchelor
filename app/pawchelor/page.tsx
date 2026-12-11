import type { Metadata } from "next";
import Link from "next/link";
import { getMetaT, getT } from "@/lib/i18n/server";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { shortName } from "@/lib/names";
import { HOUSE_PETS, PAW_EGO_LABELS, PAW_EGOS, PAW_NAME_MAX, PAW_SPECIES, PAW_SPECIES_LABELS, PAW_TRAIT_LABELS, PAW_TRAITS, PAW_TRAITS_MAX, PAWCHELOR_PATH, PAWCHELOR_RESULT_PATH, pawPrefill } from "@/lib/pawchelor";
import { pageMetadata } from "@/lib/seo";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
    title: t("Pawchelor: a playdate for your pet with the cast's pets · Botchelor"),
    description: t("Tell us your pet's name, three habits and their secret alter ego. One of the show's pets hosts the playdate, and their owner calls how it went. Free, no sign-up."),
    path: PAWCHELOR_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
  });
}

/**
 * Pawchelor (lib/pawchelor.ts): a pet's name, kind, habits and alter ego, then a playdate with one of the house cast's
 * pets. A plain form that sends its answers to the result's address, so it works without JavaScript and every result
 * is a link to send. A link can open it filled in (?name=…&species=…&ego=…), which is how alterpaw hands a pet over.
 */
export default async function PawchelorPage({ searchParams }: Props) {
  const params = await searchParams;
  const t = await getT();
  const pre = pawPrefill(params);
  const refused = params.e === "name";
  return (
    <>
      <section className="card ship-tool type-quiz pawchelor">
        <p className="kicker">{t("Pawchelor")}</p>
        <h1>{t("Send your pet on a playdate")}</h1>
        <p className="lede">{t("The cast have pets, and the pets have opinions. Tell us about yours, and one of them hosts. Their owner watches from the sofa and calls how it went.")}</p>

        <form action={PAWCHELOR_RESULT_PATH} method="get" className="type-quiz-form" data-track="pawchelor-submit">
          <fieldset className="type-quiz-q">
            <legend>{t("Your pet's name")}</legend>
            <input type="text" name="name" required maxLength={PAW_NAME_MAX} defaultValue={pre.name} autoComplete="off" aria-label={t("Your pet's name")} aria-invalid={refused || undefined} />
            {refused && (
              <p className="error small" role="alert">
                {t("We couldn't use that name. Try another one.")}
              </p>
            )}
          </fieldset>
          <fieldset className="type-quiz-q">
            <legend>{t("What are they?")}</legend>
            <div className="type-quiz-options type-quiz-into">
              {PAW_SPECIES.map((v, i) => (
                <label key={v} className="type-quiz-option">
                  <input type="radio" name="species" value={v} required defaultChecked={pre.species ? pre.species === v : i === 0} />
                  <span>{t(PAW_SPECIES_LABELS[v])}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="type-quiz-q">
            <legend>{t("What are they like? Pick up to {n}", { n: PAW_TRAITS_MAX })}</legend>
            <div className="type-quiz-options">
              {PAW_TRAITS.map((v) => (
                <label key={v} className="type-quiz-option">
                  <input type="checkbox" name="t" value={v} defaultChecked={pre.traits.includes(v)} />
                  <span>{t(PAW_TRAIT_LABELS[v])}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="type-quiz-q">
            <legend>{t("Their secret alter ego")}</legend>
            <div className="type-quiz-options">
              {PAW_EGOS.map((v) => (
                <label key={v} className="type-quiz-option">
                  <input type="radio" name="ego" value={v} required defaultChecked={pre.ego === v} />
                  <span>{t(PAW_EGO_LABELS[v])}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="cta-row">
            <button type="submit" className="button">
              {t("Start the playdate")}
            </button>
          </p>
          <p className="muted small">{t("For fun. No photo needed and nothing is saved: your answers live only in the result's link.")}</p>
        </form>
      </section>

      <section className="card">
        <h2>{t("Who might host")}</h2>
        <ul className="paw-hosts">
          {HOUSE_PETS.map((p) => {
            const owner = HOUSE_CHARACTERS.find((c) => c.id === p.owner)!;
            return (
              <li key={p.id}>
                <span className="paw-face" aria-hidden="true">
                  {p.emoji}
                </span>
                <div>
                  <strong>{p.name}</strong> <span className="muted">{t(p.kind)}</span>
                  <p className="small">{t(p.about)}</p>
                  <p className="muted small">
                    {t("Lives with")} <Link href={`/characters/${owner.id}`}>{shortName(owner.name) || owner.name}</Link>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
        <h2>{t("How it works")}</h2>
        <ul className="ship-how-list">
          <li>{t("Every host loves some habits and can't stand others, and each has a weakness for one alter ego.")}</li>
          <li>{t("No AI and no dice: the same answers always get the same playdate, so your result's link is yours to send.")}</li>
          <li>{t("It's a playdate, not a date. The dating is for the people on the show, who are fictional adults played by AI.")}</li>
        </ul>
        <p>
          {t("Botchelor is a blind-date show for fictional characters. Watching is free.")} <Link href="/watch">{t("See tonight's dates")}</Link>
        </p>
      </section>
    </>
  );
}
