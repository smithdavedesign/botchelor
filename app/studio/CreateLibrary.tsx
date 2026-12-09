"use client";

import { useEffect, useState } from "react";
import { requestJson } from "@/app/request";
import { SCENE_CATEGORIES } from "@/lib/adult/scene-catalog";
import {
  checkRoleplay,
  PLACE_DESCRIPTION_MAX,
  PLACE_NAME_MAX,
  PROMPT_MAX,
  ROLE_MAX,
  ROLEPLAY_CATEGORIES,
  ROLEPLAY_PREMISE_MAX,
  ROLEPLAY_TITLE_MAX,
  type Library,
  type LibraryMode,
} from "@/lib/studio/library";
import { PLACE_IDEAS, PROMPT_IDEAS, ROLEPLAY_IDEAS } from "@/lib/studio/library-ideas";
import { okJson } from "@/lib/ok-json";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

const CATEGORY_LABEL = Object.fromEntries(SCENE_CATEGORIES.map((c) => [c.id, `${c.icon} ${c.label}`])) as Record<string, string>;

type Section = "prompts" | "places" | "roleplays";

/** How long after a roleplay is saved the list is read again: its story for Step in is drafted past the save, in a few seconds. */
const STORY_AFTER_MS = 8000;

/**
 * What the tab lists: the PG Studio's (`safe`) only the safe ones, so an After Dark venue, prompt or roleplay of theirs
 * never shows on the show's side.
 */
export function listedIn(scope: LibraryMode, lib: Library): Library {
  if (scope !== "safe") return lib;
  const safe = (x: { mode: LibraryMode }) => x.mode === "safe";
  return { places: lib.places.filter(safe), prompts: lib.prompts.filter(safe), roleplays: lib.roleplays.filter(safe) };
}

/**
 * The Create tab (lib/studio/library.ts): the viewer's own prompts, venues and roleplays, in either Studio. `scope`:
 * the PG Studio's is `safe` (safe ones only; a safe roleplay plays on show dates); After Dark's Studio is `after_dark`
 * (each can be safe, usable everywhere, or After Dark only; its roleplays start on After Dark only, as they always
 * have). Each list has its form and a row of ideas to start from. For someone After Dark's Step in is open to, a
 * roleplay also plays there, with a story drafted for it once it's saved (lib/adult/own-roleplay-card.ts): the tab
 * says so, and says under each roleplay once its story is there.
 */
export default function CreateLibrary({ scope, onLibrary }: { scope: LibraryMode; onLibrary?: (lib: Library) => void }) {
  const t = useT();
  const [lib, setLib] = useState<Library | null>(null);
  const [afterDark, setAfterDark] = useState(false);
  const [stepIn, setStepIn] = useState(false);
  const [section, setSection] = useState<Section>("places");
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<LibraryMode>("safe");
  const [prompt, setPrompt] = useState({ text: "", title: "" });
  const [place, setPlace] = useState({ name: "", description: "" });
  const [rp, setRp] = useState<{ title: string; premise: string; roleA: string; roleB: string; category: string }>({ title: "", premise: "", roleA: "", roleB: "", category: "romance" });
  const [rpMode, setRpMode] = useState<LibraryMode>("after_dark");
  const ad = scope === "after_dark" && afterDark;

  useEffect(() => {
    let live = true;
    fetch("/api/library")
      .then(okJson)
      .then((d) => {
        if (!live || !d) return;
        setLib(d.library as Library);
        setAfterDark(Boolean(d.after_dark));
        setStepIn(Boolean(d.step_in));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (lib) onLibrary?.(lib);
  }, [lib, onLibrary]);

  async function send(body: Record<string, unknown>, done: string, reset: () => void) {
    setBusy(true);
    setNote(null);
    const res = await requestJson("/api/library", body).catch(() => null);
    setBusy(false);
    if (!res) return setNote({ text: t("That didn't reach the server. Try again."), error: true });
    if (!res.ok) return setNote({ text: res.message, error: true });
    reset();
    const fresh = await fetch("/api/library").then(okJson).catch(() => null);
    if (fresh) setLib(fresh.library as Library);
    setNote({ text: done });
    // A roleplay's story for Step in is drafted past the save: the list is read once more when it should be there.
    if (body.action === "save_roleplay" && stepIn) {
      window.setTimeout(() => {
        void fetch("/api/library")
          .then(okJson)
          .then((d) => {
            if (d) setLib(d.library as Library);
          })
          .catch(() => {});
      }, STORY_AFTER_MS);
    }
  }
  const remove = (kind: "prompt" | "place" | "roleplay", id: string) => send({ action: "delete", kind, id }, "Deleted.", () => {});

  if (!lib) return <p className="muted">{t("Loading your library…")}</p>;
  const shown = listedIn(scope, lib);
  const sections: [Section, string][] = [
    ["places", `📍 Venues (${shown.places.length})`],
    ["prompts", `✍️ Prompts (${shown.prompts.length})`],
    ["roleplays", `🎭 Roleplays (${shown.roleplays.length})`],
  ];
  const pickFor = (value: LibraryMode, set: (m: LibraryMode) => void, name: string, safeLabel: string) =>
    ad && (
      <span className="create-mode" role="radiogroup" aria-label={t("Where it can be used")}>
        <label>
          <input type="radio" name={name} checked={value === "safe"} onChange={() => set("safe")} /> 🛡 {safeLabel}
        </label>
        <label>
          <input type="radio" name={name} checked={value === "after_dark"} onChange={() => set("after_dark")} />{" "}{t("🌙 After Dark only")}
        </label>
      </span>
    );
  const modePick = pickFor(mode, setMode, "create-mode", "Safe: both Studios and After Dark");
  // A roleplay's own: safe ones play on show dates too, and After Dark's Studio starts on its own kind, as it always has.
  const roleplayMode: LibraryMode = ad ? rpMode : "safe";
  const roleplayIdeas = ROLEPLAY_IDEAS.filter((x) => roleplayMode === "after_dark" || checkRoleplay(x, "safe") === null);
  const modeBadge = (m: LibraryMode) => <span className={`badge create-badge is-${m}`}>{m === "safe" ? t("🛡 Safe") : t("🌙 After Dark")}</span>;

  return (
    <section className="create-library">
      <p className="muted small">
        {scope === "safe"
          ? t("Your own venues, prompts and roleplays. Everything is held to the safe rules: venues and prompts are for shoots here, and a roleplay shows up under ✨ Yours when you pick one for a date on the show.")
          : t("Your own venues, prompts and roleplays. Venues and roleplays show up under ✨ Yours in a night's Scene & roleplay; prompts and venues in your shoots; safe roleplays on show dates too.{x} Only you see them.", { x: ad && stepIn ? t(" A roleplay is on Step in's shelf too, with a goal and an ending drafted for it.") : "" })}
      </p>
      <div className="create-tabs" role="tablist" aria-label={t("Your library")}>
        {sections.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={section === id} className={section === id ? "on" : ""} onClick={() => setSection(id)}>
            {label}
          </button>
        ))}
      </div>

      {section === "places" && (
        <div className="create-section">
          <form
            className="create-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send({ action: "save_place", name: place.name, description: place.description || null, mode: ad ? mode : "safe" }, `Saved "${place.name}".`, () => setPlace({ name: "", description: "" }));
            }}
          >
            <label>
              {t("Name")}{" "}<input value={place.name} maxLength={PLACE_NAME_MAX} placeholder={t("The lighthouse lantern room")} onChange={(e) => setPlace((p) => ({ ...p, name: e.target.value }))} required />
            </label>
            <label>
              {t("What it's like")}{" "}<span className="muted small">{t("(the writer plays it as tonight's situation)")}</span>
              <textarea rows={2} value={place.description} maxLength={PLACE_DESCRIPTION_MAX} placeholder={t("the top of an old lighthouse, the lamp turning slowly, wind rattling the glass")} onChange={(e) => setPlace((p) => ({ ...p, description: e.target.value }))} />
            </label>
            {modePick}
            <p className="create-ideas">
              <span className="muted small">{t("Ideas:")}</span>
              {PLACE_IDEAS.map((x) => (
                <button key={x.name} type="button" className="chip" onClick={() => setPlace({ name: x.name, description: x.description })}>
                  {x.name}
                </button>
              ))}
            </p>
            <button type="submit" className="primary" disabled={busy || !place.name.trim()}>
              {t("Save venue")}
            </button>
          </form>
          <ul className="create-list">
            {shown.places.map((x) => (
              <li key={x.id} className="card">
                <strong>{x.name}</strong> {modeBadge(x.mode)}
                {x.description && <span className="muted small">{x.description}</span>}
                <button type="button" className="linklike" disabled={busy} onClick={() => void remove("place", x.id)}>
                  {t("delete")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {section === "prompts" && (
        <div className="create-section">
          <form
            className="create-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send({ action: "save_prompt", text: prompt.text, title: prompt.title || null, mode: ad ? mode : "safe" }, "Saved: it's in the Your prompts row of a shoot.", () => setPrompt({ text: "", title: "" }));
            }}
          >
            <label>
              {t("Prompt")}
              <textarea rows={3} value={prompt.text} maxLength={PROMPT_MAX} placeholder={t("Golden-hour portrait on a rooftop, wind in their hair…")} onChange={(e) => setPrompt((p) => ({ ...p, text: e.target.value }))} required />
            </label>
            <label>
              {t("Short name")}{" "}<span className="muted small">{t("(optional)")}</span> <input value={prompt.title} maxLength={60} placeholder={t("Rooftop golden hour")} onChange={(e) => setPrompt((p) => ({ ...p, title: e.target.value }))} />
            </label>
            {modePick}
            <p className="create-ideas">
              <span className="muted small">{t("Ideas:")}</span>
              {PROMPT_IDEAS[ad ? mode : "safe"].map((x) => (
                <button key={x} type="button" className="chip" onClick={() => setPrompt({ text: x, title: "" })}>
                  {x.length > 34 ? `${x.slice(0, 32)}…` : x}
                </button>
              ))}
              <a className="small" href="/prompts">
                {t("Browse 2,000 more")}
              </a>
            </p>
            <button type="submit" className="primary" disabled={busy || !prompt.text.trim()}>
              {t("Save prompt")}
            </button>
          </form>
          <ul className="create-list">
            {shown.prompts.map((x) => (
              <li key={x.id} className="card">
                <strong>{x.title ?? x.text.slice(0, 40)}</strong> {modeBadge(x.mode)}
                <span className="muted small">{x.text}</span>
                <button type="button" className="linklike" disabled={busy} onClick={() => void remove("prompt", x.id)}>
                  {t("delete")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {section === "roleplays" && (
        <div className="create-section">
          <form
            className="create-form"
            onSubmit={(e) => {
              e.preventDefault();
              const roles = rp.roleA.trim() && rp.roleB.trim() ? [rp.roleA, rp.roleB] : null;
              const scenes = ad && stepIn ? "Scene & roleplay and on Step in's shelf" : "Scene & roleplay";
              const where = roleplayMode === "safe" ? (ad ? `it's under ✨ Yours on show dates and in ${scenes}` : "it's under ✨ Yours when you pick a roleplay for a date") : `it's under ✨ Yours in ${scenes}`;
              void send({ action: "save_roleplay", title: rp.title, premise: rp.premise, roles, category: rp.category, mode: roleplayMode }, `Saved "${rp.title}": ${where}.`, () =>
                setRp({ title: "", premise: "", roleA: "", roleB: "", category: "romance" }),
              );
            }}
          >
            <label>
              {t("Title")}{" "}<input value={rp.title} maxLength={ROLEPLAY_TITLE_MAX} placeholder={t("Rival food trucks")} onChange={(e) => setRp((x) => ({ ...x, title: e.target.value }))} required />
            </label>
            <label>
              {t("The situation")}{" "}<span className="muted small">{t("(write {a} and {b} for the two of them; their names go in)")}</span>
              <textarea rows={3} value={rp.premise} maxLength={ROLEPLAY_PREMISE_MAX} placeholder={t("{a} and {b} run food trucks parked side by side…")} onChange={(e) => setRp((x) => ({ ...x, premise: e.target.value }))} required />
            </label>
            <span className="create-roles">
              <label>
                {"{a}"}{" "}{t("plays")}{" "}<input value={rp.roleA} maxLength={ROLE_MAX} placeholder={t("the taco truck owner")} onChange={(e) => setRp((x) => ({ ...x, roleA: e.target.value }))} />
              </label>
              <label>
                {"{b}"}{" "}{t("plays")}{" "}<input value={rp.roleB} maxLength={ROLE_MAX} placeholder={t("the ramen truck owner")} onChange={(e) => setRp((x) => ({ ...x, roleB: e.target.value }))} />
              </label>
            </span>
            {ad && (
              <label>
                {t("Category")}{" "}
                <select value={rp.category} onChange={(e) => setRp((x) => ({ ...x, category: e.target.value }))}>
                  {ROLEPLAY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {pickFor(rpMode, setRpMode, "create-rp-mode", "Safe: show dates, both Studios and After Dark")}
            <p className="muted small">
              {roleplayMode === "safe"
                ? t("PG, and two adults who both want to be there: no family, school or babysitter, nobody with a say over the other's job, and nobody paid, drunk or trapped.")
                : t("Two adults who both want to be there: no family or step-family, babysitter, teacher or school, and nobody paid, drunk or trapped.")}
            </p>
            <p className="create-ideas">
              <span className="muted small">{t("Ideas:")}</span>
              {roleplayIdeas.map((x) => (
                <button key={x.title} type="button" className="chip" onClick={() => setRp({ title: x.title, premise: x.premise, roleA: x.roles?.[0] ?? "", roleB: x.roles?.[1] ?? "", category: x.category })}>
                  {x.title}
                </button>
              ))}
            </p>
            <button type="submit" className="primary" disabled={busy || !rp.title.trim() || !rp.premise.trim()}>
              {t("Save roleplay")}
            </button>
          </form>
          <ul className="create-list">
            {shown.roleplays.map((x) => (
              <li key={x.id} className="card">
                <strong>✨ {x.title}</strong> {ad && <span className="badge">{CATEGORY_LABEL[x.category] ?? x.category}</span>} {modeBadge(x.mode)}
                <span className="muted small">{x.premise}</span>
                {x.roles && <span className="small">{t("{a} plays {roleA}, {b} {roleB}", { roleA: x.roles[0], roleB: x.roles[1] })}</span>}
                {/* Its story for Step in (lib/adult/own-roleplay-card.ts), once drafted: only that it's there, never the beats. */}
                {x.story_beats ? (
                  <span className="muted small" data-roleplay-story>
                    {fillNodes(t("Has a story for Step in: a goal and {story_beats} beats."), { story_beats: x.story_beats })}
                  </span>
                ) : null}
                <button type="button" className="linklike" disabled={busy} onClick={() => void remove("roleplay", x.id)}>
                  {t("delete")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {note && (
        <p className={note.error ? "error" : "notice"} role={note.error ? "alert" : "status"}>
          {note.text}
        </p>
      )}
    </section>
  );
}
