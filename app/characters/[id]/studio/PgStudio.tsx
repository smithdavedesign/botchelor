"use client";

import PublishButton from "@/app/showcase/PublishButton";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { requestJson } from "@/app/request";
import { AiTag } from "@/app/AiLabel";
import { PG_CUSTOM_MAX, type PgChoices, type PgGroup, type PgGroupId } from "@/lib/studio/pg-catalog";
import type { PgPicture, PgState } from "@/lib/studio/pg";
import type { Library } from "@/lib/studio/library";
import CreateLibrary from "@/app/studio/CreateLibrary";
import ExportDialog from "@/app/studio/ExportDialog";
import TileTools, { SelectBar } from "@/app/studio/TileTools";
import { PG_API, useSelection, type Selection } from "@/app/studio/selection";
import IdentityPackGrid from "@/app/studio/IdentityPackGrid";
import { identityPrice, type IdentityViewId } from "@/lib/studio/identity-views";
import FormatChips, { tileRatio } from "@/app/studio/FormatChips";
import { FORMATS, type FormatId } from "@/lib/studio/formats";
import PgFilterBar from "@/app/studio/PgFilterBar";
import { DEFAULT_PG_FILTER, filterPg, type PgFilter } from "@/lib/media-filter";
import { okJson } from "@/lib/ok-json";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

const pictureUrl = (id: string) => `/api/studio/pictures/${id}`;

/**
 * The PG Studio's page (lib/studio/pg.ts): Shoot (the menus, a pick or a few per group, their own words, then a shoot of
 * four), Gallery (every picture they've kept, each with its rating) and Identity (their identity pack's eight views). One
 * open group at a time keeps a phone's page short.
 */
export default function PgStudio({ initial }: { initial: PgState }) {
  const t = useT();
  const [state, setState] = useState(initial);
  const [tab, setTab] = useState<"shoot" | "gallery" | "identity" | "create">("shoot");
  // One of their own venues (Create), standing in for the menu's place.
  const [ownPlace, setOwnPlace] = useState<string | null>(null);
  const [choices, setChoices] = useState<Partial<Record<PgGroupId, string | string[]>>>({});
  const [custom, setCustom] = useState("");
  const [open, setOpen] = useState<PgGroupId | null>("shot");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [fresh, setFresh] = useState<PgPicture[]>([]);
  // The shape a shoot is drawn in (native sizes, lib/studio/formats.ts).
  const [format, setFormat] = useState<FormatId>("portrait");
  // The creator suite (2026-10-26): pictures picked to export together, and the export open for them.
  const sel = useSelection();
  const [exporting, setExporting] = useState<string[] | null>(null);
  const [filter, setFilter] = useState<PgFilter>(DEFAULT_PG_FILTER);
  const shown = filterPg(state.pictures, filter);
  const c = state.character;
  const groups = state.groups as readonly PgGroup[];

  const place = typeof choices.place === "string" ? choices.place : null;
  const beach = place === "beach" || place === "pool";

  function toggle(g: PgGroup, id: string) {
    setChoices((cur) => {
      const now = cur[g.id];
      if (g.pick === "one") return { ...cur, [g.id]: now === id ? undefined : id };
      const list = Array.isArray(now) ? now : [];
      if (list.includes(id)) return { ...cur, [g.id]: list.filter((x) => x !== id) };
      if (g.max && list.length >= g.max) return cur;
      return { ...cur, [g.id]: [...list, id] };
    });
  }
  const picked = (g: PgGroup, id: string) => (Array.isArray(choices[g.id]) ? (choices[g.id] as string[]).includes(id) : choices[g.id] === id);
  const summary = (g: PgGroup) => {
    const v = choices[g.id];
    const ids = Array.isArray(v) ? v : v ? [v] : [];
    return ids.map((id) => g.options.find((o) => o.id === id)?.label).filter(Boolean).join(", ");
  };

  async function shoot() {
    setBusy(true);
    setNote(null);
    // Swimwear only goes with a beach or pool: a pick left over from another place is dropped rather than refused.
    const mine = state.library.places.find((p) => p.id === ownPlace);
    const body: PgChoices = { ...choices, ...(custom.trim() ? { custom: custom.trim() } : {}), ...(mine ? { own_place: { name: mine.name, description: mine.description } } : {}) };
    if (mine) delete body.place;
    if (!beach && body.wardrobe === "swim") delete body.wardrobe;
    const res = await requestJson(`/api/characters/${c.id}/studio`, { action: "shoot", choices: body, format }).catch(() => null);
    setBusy(false);
    if (!res) return setNote({ text: t("That didn't reach the server. Check your connection and try again."), error: true });
    if (!res.ok) return setNote({ text: res.message, error: true });
    const pics = (res.data.pictures as PgPicture[]) ?? [];
    setFresh(pics);
    const refresh = await fetch(`/api/characters/${c.id}/studio`).then(okJson).catch(() => null);
    if (refresh) setState(refresh as PgState);
    setNote(res.data.message ? { text: String(res.data.message), error: pics.length === 0 } : { text: (pics.length === 1 ? t("1 new picture: it's in the gallery too.") : t("{length} new pictures: they're in the gallery too.", { length: pics.length })) });
  }

  // The identity pack (the creator suite): all eight views, or the ones picked to redraw.
  async function drawPack(views: IdentityViewId[]) {
    setBusy(true);
    setNote(null);
    const res = await requestJson(`/api/characters/${c.id}/studio`, { action: "identity_pack", views }, "POST", { timeoutMs: 290_000 }).catch(() => null);
    setBusy(false);
    if (!res) return setNote({ text: t("That didn't reach the server. Check your connection and try again."), error: true });
    if (!res.ok) return setNote({ text: res.message, error: true });
    const refresh = await fetch(`/api/characters/${c.id}/studio`).then(okJson).catch(() => null);
    if (refresh) setState(refresh as PgState);
    const n = ((res.data.pictures as PgPicture[]) ?? []).length;
    setNote(res.data.message ? { text: String(res.data.message), error: n === 0 } : { text: (n === 1 ? t("1 view drawn: it's in the gallery too.") : t("{n} views drawn: they're in the gallery too.", { n })) });
  }
  const tokenWord = (n: number) => (n === 0 ? "free" : `${n} token${n === 1 ? "" : "s"}`);

  // A carousel (the creator suite): one picture's very moment from six angles, in the feed's 4:5 unless another shape is picked.
  async function carousel(id: string) {
    setBusy(true);
    setNote({ text: t("Drawing six angles of that moment… about a minute.") });
    const res = await requestJson(`/api/characters/${c.id}/studio`, { action: "carousel", picture_id: id, format: format === "portrait" ? "feed" : format }, "POST", { timeoutMs: 290_000 }).catch(() => null);
    setBusy(false);
    if (!res) return setNote({ text: t("That didn't reach the server. Check your connection and try again."), error: true });
    if (!res.ok) return setNote({ text: res.message, error: true });
    const pics = (res.data.pictures as PgPicture[]) ?? [];
    setFresh(pics);
    const refresh = await fetch(`/api/characters/${c.id}/studio`).then(okJson).catch(() => null);
    if (refresh) setState(refresh as PgState);
    setNote(res.data.message ? { text: String(res.data.message), error: pics.length === 0 } : { text: t("A carousel of {length}: they're in the gallery, in order.", { length: pics.length }) });
  }
  const carouselPrice = state.admin ? "free for admins" : tokenWord(state.carousel_price);

  // Shoot like this (the showcase, lib/showcase.ts remixOf): a post's menu picks on this character, never its words.
  // Once, as the page arrives.
  const applyRemix = useEffectEvent((r: { choices: Record<string, unknown>; format: string | null; creator: string }) => {
    const ids = new Set((state.groups as readonly PgGroup[]).map((g) => g.id as string));
    setChoices(Object.fromEntries(Object.entries(r.choices).filter(([k]) => ids.has(k))) as Partial<Record<PgGroupId, string | string[]>>);
    if (r.format && FORMATS.some((f) => f.id === r.format)) setFormat(r.format as FormatId);
    setNote({ text: t("Shooting like @{creator}'s post: their picks, your character.", { creator: r.creator }) });
  });
  useEffect(() => {
    const remix = new URLSearchParams(window.location.search).get("remix");
    if (!remix) return;
    void fetch(`/api/showcase/posts/${encodeURIComponent(remix)}/remix`)
      .then(okJson)
      .then((d: { remix?: { studio: string; choices: Record<string, unknown>; format: string | null; creator: string } } | null) => {
        const r = d?.remix;
        if (!r || r.studio !== "pg") return;
        applyRemix(r);
      })
      .catch(() => {});
  }, []);

  // The Create tab saved or deleted something: the Where menu and the prompts row follow at once.
  const onLibrary = useCallback((lib: Library) => setState((s) => ({ ...s, library: { places: lib.places.filter((p) => p.mode === "safe"), prompts: lib.prompts.filter((p) => p.mode === "safe") } })), []);

  // Whether "After Dark face" is offered (After Dark open to them, the character in their After Dark).
  const [afterDark, setAfterDark] = useState(false);
  useEffect(() => {
    fetch(`/api/characters/${c.id}/pictures`)
      .then(okJson)
      .then((d) => d && setAfterDark(Boolean(d.after_dark)))
      .catch(() => {});
  }, [c.id]);
  async function usePicture(id: string, as: "portrait" | "face") {
    const res = await requestJson(`/api/characters/${c.id}/pictures`, { source: "studio", id, as }).catch(() => null);
    if (!res || !res.ok) return setNote({ text: res ? res.message : t("That didn't reach the server."), error: true });
    setNote({ text: as === "portrait" ? t("That's {first}'s profile picture now.", { first: c.name.split(/\s+/)[0] }) : t("That's {first}'s After Dark face now.", { first: c.name.split(/\s+/)[0] }) });
  }

  // 📌 In the Photos on their page, or out of them (lib/studio/profile-photos.ts): pg pictures only.
  async function pin(id: string, on: boolean) {
    const res = await requestJson(`/api/characters/${c.id}/photos`, { action: on ? "pin" : "unpin", picture_id: id }).catch(() => null);
    if (!res || !res.ok) return setNote({ text: res ? res.message : t("That didn't reach the server."), error: true });
    const mark = (p: PgPicture) => (p.id === id ? { ...p, pinned: on } : p);
    setState((s) => ({ ...s, pictures: s.pictures.map(mark) }));
    setFresh((f) => f.map(mark));
    setNote({ text: on ? t("It's in the Photos on {x}'s page.", { x: c.name.split(/\s+/)[0] }) : t("It's out of their Photos.") });
  }
  // 💬 A photo in the texts with someone they've dated.
  async function send(id: string, to: string) {
    const res = await requestJson(`/api/characters/${c.id}/photos`, { action: "send", picture_id: id, to_character: to }).catch(() => null);
    if (!res || !res.ok) return setNote({ text: res ? res.message : t("That didn't reach the server."), error: true });
    const name = state.partners.find((p) => p.character_id === to)?.name ?? "them";
    setNote({ text: t("📷 Sent to {name}, in their texts.", { name }) });
  }

  // What changes the character itself (its profile picture, its Photos, its texts) is its owner's: one of the show's own
  // (the house cast, a Botchelor original) is shot by anyone, for their own gallery and the showcase (lib/studio/pg.ts).
  const ownUses = c.own ? { onUse: usePicture, onPin: pin, onSend: send } : {};

  // Asked first, in the tile (Pictures below): a picture paid for in tokens is gone for good once deleted.
  async function remove(id: string) {
    const res = await requestJson(`/api/characters/${c.id}/studio`, { action: "delete", picture_id: id }).catch(() => null);
    if (!res?.ok) return setNote({ text: res ? res.message : t("That didn't reach the server."), error: true });
    setState((s) => ({ ...s, pictures: s.pictures.filter((p) => p.id !== id) }));
    setFresh((f) => f.filter((p) => p.id !== id));
  }

  const price = state.free ? (state.admin ? "free for admins" : "free: their first shoot") : `${state.price} token${state.price === 1 ? "" : "s"}`;
  const canPay = state.free || state.tokens >= state.price;

  return (
    <section className="pg-studio">
      <div className="segmented" role="tablist" aria-label={t("Studio")}>
        {(
          [
            ["shoot", "📸 Shoot"],
            // "Pictures", not "Gallery": the Studio door's own Gallery tab sits right above this one (app/studio/StudioTabs.tsx).
            ["gallery", `🖼 Pictures (${state.pictures.length})`],
            ["identity", "🪪 Identity"],
            ["create", "✨ Create"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`segmented-tab${tab === id ? " on" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "shoot" ? (
        <>
          {!c.face && <p className="muted small">{t("They have no portrait yet, so this shoot draws them from their look. Give them a portrait first to keep one face across every shoot.")}</p>}
          <div className="pg-groups">
            {groups.map((g) => (
              <div key={g.id} className={`pg-group card${open === g.id ? " open" : ""}`}>
                <button type="button" className="pg-group-head" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                  <strong>{g.title}</strong>
                  <span className="muted small">{(g.id === "place" && ownPlace ? `✨ ${state.library.places.find((p) => p.id === ownPlace)?.name ?? ""}` : summary(g)) || (g.pick === "many" ? t("up to {max}", { max: g.max ?? "" }) : t("any"))}</span>
                </button>
                {open === g.id && (
                  <div className="chips pg-chips" role="group" aria-label={g.title}>
                    {/* Their own venues (Create) first, under the menu's: one place or the other. */}
                    {g.id === "place" &&
                      state.library.places.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`chip pg-mine${ownPlace === p.id ? " chip-on" : ""}`}
                          aria-pressed={ownPlace === p.id}
                          title={p.description ?? undefined}
                          onClick={() => {
                            setOwnPlace(ownPlace === p.id ? null : p.id);
                            setChoices((cur) => ({ ...cur, place: undefined }));
                          }}
                        >
                          ✨ {p.name}
                        </button>
                      ))}
                    {g.options
                      .filter((o) => !o.beach || beach)
                      .map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          className={`chip${picked(g, o.id) ? " chip-on" : ""}`}
                          aria-pressed={picked(g, o.id)}
                          onClick={() => {
                            if (g.id === "place") setOwnPlace(null);
                            toggle(g, o.id);
                          }}
                        >
                          {o.label}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <label htmlFor="pg-custom">{t("Your own words (optional)")}</label>
          <textarea id="pg-custom" rows={2} maxLength={PG_CUSTOM_MAX} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={t("Holding a red umbrella, laughing at something off camera…")} />
          {state.library.prompts.length > 0 && (
            <p className="create-ideas pg-my-prompts">
              <span className="muted small">{t("✨ Your prompts:")}</span>
              {state.library.prompts.map((p) => (
                <button key={p.id} type="button" className="chip" title={p.text} onClick={() => setCustom(p.text.slice(0, PG_CUSTOM_MAX))}>
                  {p.title ?? (p.text.length > 30 ? `${p.text.slice(0, 28)}…` : p.text)}
                </button>
              ))}
            </p>
          )}
          <FormatChips value={format} onChange={setFormat} disabled={busy} />
          <p className="muted small pg-go-fine">
            {t("Every picture is checked; one that doesn't pass isn't kept, and a shoot that keeps none gives the token back.")}
          </p>
          {/* Shoot stays in reach while the choices above scroll (2026-11-20 mobile audit, B9): a bar stuck to the foot of
              the screen, with what it leaves under it. */}
          <p className="pg-go">
            <button type="button" className="primary" disabled={busy || !canPay || state.left_this_month < state.shoot_size} onClick={() => void shoot()}>
              {busy ? t("Shooting… (about a minute)") : t("Shoot {shoot_size} · {price}", { shoot_size: state.shoot_size, price })}
            </button>
            <span className="muted small">
              {fillNodes(t("{x}{left_this_month} pictures left this month"), { x: state.admin ? "" : (state.tokens === 1 ? t("1 token · ") : t("{tokens} tokens · ", { tokens: state.tokens })), left_this_month: state.left_this_month })}
            </span>
          </p>
          {note && (
            <p className={note.error ? "error" : "notice"} role={note.error ? "alert" : "status"}>
              {note.text}
            </p>
          )}
          {fresh.length > 0 && <Pictures items={fresh} onDelete={remove} {...ownUses} partners={state.partners} afterDark={afterDark} sel={sel} onCarousel={busy ? undefined : carousel} carouselPrice={carouselPrice} hidden={c.private} />}
        </>
      ) : tab === "create" ? (
        <CreateLibrary scope="safe" onLibrary={onLibrary} />
      ) : tab === "identity" ? (
        <>
          {note && (
            <p className={note.error ? "error" : "notice"} role={note.error ? "alert" : "status"}>
              {note.text}
            </p>
          )}
          {c.face ? (
            <IdentityPackGrid
              pack={state.identity_pack}
              name={c.name}
              price={(n) => (state.admin ? "free for admins" : tokenWord(identityPrice(state.identity_price, n)))}
              src={pictureUrl}
              busy={busy}
              uses={`Eight views of ${c.name.split(/\s+/)[0]} from their portrait: the same face from every angle, to post as a set or keep for later shoots.`}
              onDraw={(views) => void drawPack(views)}
            />
          ) : (
            <p className="muted">{fillNodes(t("The identity pack is drawn from their portrait: give {first} one first."), { first: c.name.split(/\s+/)[0] })}</p>
          )}
        </>
      ) : state.pictures.length ? (
        <>
          {note && (
            <p className={note.error ? "error" : "notice"} role={note.error ? "alert" : "status"}>
              {note.text}
            </p>
          )}
          {!sel.selecting && (
            <p className="studio-gallery-head">
              <button type="button" className="button-ghost small" onClick={sel.start} title={t("Pick pictures to download together: sizes for stories and feeds, captions, a contact sheet")}>
                {t("⬇ Pick to export")}
              </button>
            </p>
          )}
          <PgFilterBar items={state.pictures} value={filter} onChange={setFilter} shown={shown.length} />
          <Pictures items={shown} onDelete={remove} {...ownUses} partners={state.partners} afterDark={afterDark} sel={sel} onCarousel={busy ? undefined : carousel} carouselPrice={carouselPrice} hidden={c.private} />
          {sel.selecting && (
            <SelectBar count={sel.ids.length} total={shown.length} onAll={() => sel.set(shown.map((p) => p.id))} onExport={() => setExporting(sel.ids)} onDone={sel.done} />
          )}
          {exporting && <ExportDialog ids={exporting} api={PG_API} onClose={() => setExporting(null)} />}
        </>
      ) : (
        <p className="muted">{t("No pictures yet: a shoot puts its pictures here.")}</p>
      )}
    </section>
  );
}

function Pictures({
  items,
  onDelete,
  onUse,
  afterDark = false,
  sel,
  onCarousel,
  carouselPrice = "",
  onPin,
  onSend,
  partners = [],
  hidden = false,
}: {
  items: PgPicture[];
  /** 📌 In their profile's Photos, or out of them. */
  onPin?: (id: string, on: boolean) => void;
  /** 💬 As a photo in their texts with one of `partners`. */
  onSend?: (id: string, to: string) => void;
  partners?: { character_id: string; name: string }[];
  onDelete: (id: string) => void;
  onUse?: (id: string, as: "portrait" | "face") => void;
  afterDark?: boolean;
  sel?: Selection;
  /** A carousel of this picture (six angles of its moment), and what one costs; absent while something's being drawn. */
  onCarousel?: (id: string) => void;
  carouselPrice?: string;
  /** A private character: only its owner sees it, so a picture of it isn't offered for the showcase. */
  hidden?: boolean;
}) {
  const t = useT();
  // The picture whose Delete was pressed: it asks in place before anything goes (2026-11-22 audit: one press deleted a
  // paid picture, with no way back).
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <ul className="pg-pictures">
      {items.map((p) => {
        const pg = p.rating === "pg";
        const useIt = Boolean(onUse && (pg || afterDark)) || Boolean(onPin && pg);
        return (
          <li key={p.id} className={`card${sel?.has(p.id) ? " picked" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the owner's private picture, from its own route */}
            <img src={pictureUrl(p.id)} alt={t("A Studio picture")} loading="lazy" style={{ aspectRatio: tileRatio(p.aspect) }} />
            <span className="pg-picture-meta">
              <AiTag label={t("AI-generated")} />
              {p.rating === "suggestive" && <span className="badge" title={t("Signed-in people only")}>{t("Suggestive")}</span>}
              {p.pinned && <span className="badge">{t("📌 In their Photos")}</span>}
            </span>
            {/* Picking pictures to export: only the tick on the tile (app/studio/TileTools.tsx). */}
            {sel?.selecting ? (
              <TileTools id={p.id} api={PG_API} selecting selected={sel.has(p.id)} onToggle={() => sel.toggle(p.id)} />
            ) : (
              // Everything else in one ⋯, in labelled rows (the After Dark Studio's way): seven buttons under every picture
              // were taller than it, and Delete looked like the rest. Delete sits apart, in the danger colour.
              <details className="studio-tile-more">
                <summary title={t("Use it, share it, make more, or delete it")}>⋯</summary>
                <div className="studio-tile-groups">
                  {useIt && (
                    <div className="studio-tile-group" role="group" aria-label={t("Use it")}>
                      <span className="muted small">{t("Use it")}</span>
                      <div className="studio-tile-menu">
                        {/* Their profile picture (pg only) or their After Dark face (lib/studio/picture-choice.ts). */}
                        {onUse && pg && (
                          <button type="button" className="button-ghost small" onClick={() => onUse(p.id, "portrait")}>
                            {t("Use as profile picture")}
                          </button>
                        )}
                        {onUse && afterDark && (
                          <button type="button" className="button-ghost small" onClick={() => onUse(p.id, "face")}>
                            {t("🌙 Use as After Dark face")}
                          </button>
                        )}
                        {/* The Photos on their page (lib/studio/profile-photos.ts): pg only. */}
                        {onPin && pg && (
                          <button type="button" className="button-ghost small" aria-pressed={Boolean(p.pinned)} onClick={() => onPin(p.id, !p.pinned)} title={t("The Photos on their page: what other people and agents see")}>
                            {p.pinned ? t("📌 In their Photos ✓") : t("📌 Add to their Photos")}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="studio-tile-group" role="group" aria-label={t("Share it")}>
                    <span className="muted small">{t("Share it")}</span>
                    <div className="studio-tile-menu">
                      {/* 📣 On the creator showcase (lib/showcase.ts), under their handle; a post already up can still be taken down. */}
                      {hidden && !p.post ? (
                        <span className="muted small">{t("Private character: make them public to publish their pictures.")}</span>
                      ) : (
                        <PublishButton source="pg" mediaId={p.id} post={p.post ?? null} />
                      )}
                      {onSend && pg && partners.length > 0 && (
                        <select
                          className="small"
                          aria-label={t("Send in texts")}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) onSend(p.id, e.target.value);
                          }}
                        >
                          <option value="">{t("💬 Send to…")}</option>
                          {partners.map((m) => (
                            <option key={m.character_id} value={m.character_id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {/* ⬇ Download and ✍️ captions in their voice (app/studio/TileTools.tsx). */}
                    <TileTools id={p.id} api={PG_API} selecting={false} selected={false} onToggle={() => sel?.toggle(p.id)} />
                  </div>
                  <div className="studio-tile-group" role="group" aria-label={t("Make more")}>
                    <span className="muted small">{t("Make more")}</span>
                    <div className="studio-tile-menu">
                      <button type="button" className="button-ghost small" disabled={!onCarousel} onClick={() => onCarousel?.(p.id)} title={t("This very moment from six angles, a set to post together: {carouselPrice}", { carouselPrice })}>
                        {fillNodes(t("🎠 Carousel · {carouselPrice}"), { carouselPrice })}
                      </button>
                    </div>
                  </div>
                  <p className="studio-tile-delete">
                    {asking === p.id ? (
                      <span className="pg-picture-confirm" role="group" aria-label={t("Delete this picture for good?")}>
                        <span className="small">{p.pinned ? t("Delete for good? It comes out of their Photos too.") : t("Delete for good?")}</span>
                        <button
                          type="button"
                          className="button-ghost small danger"
                          onClick={() => {
                            setAsking(null);
                            onDelete(p.id);
                          }}
                          data-track="studio-delete"
                        >
                          {t("Yes, delete")}
                        </button>
                        <button type="button" className="button-ghost small" onClick={() => setAsking(null)}>
                          {t("Keep")}
                        </button>
                      </span>
                    ) : (
                      <button type="button" className="button-ghost small danger" onClick={() => setAsking(p.id)}>
                        {t("Delete")}
                      </button>
                    )}
                  </p>
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
