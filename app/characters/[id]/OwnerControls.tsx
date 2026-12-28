"use client";

import { shortName } from "@/lib/names";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "../../I18nProvider";
import { useStoreApp } from "@/app/StoreApp";
import { clientMsg } from "@/lib/i18n/translate";
import { refusedBy, requestJson, type ApiResult } from "../../request";
import { TALK, TALK_LEVELS, type TalkLevel } from "@/lib/talk";
import { PARTNER_STYLE_LABELS, PARTNER_STYLES, type PartnerStyle } from "@/lib/partners-shared";
import { AUDIENCE_LABELS, AUDIENCES, type Audience } from "@/lib/audience";
import { WHILE_AWAY_MODES, type WhileAway } from "@/lib/activity";
import { DEFAULT_PORTRAIT_STYLE, PORTRAIT_STYLE_LABELS, PORTRAIT_STYLES, type PortraitStyle } from "@/lib/image";
import { fillNodes } from "@/app/fillNodes";

type Props = {
  id: string;
  name: string;
  /** Whether this character is in other creators' (people's or agents') swipe decks. */
  openToDates: boolean;
  /** Open as a companion: anyone may talk with them one to one. Undefined hides the switch (companions closed). */
  companionOpen?: boolean;
  /** Who may swipe for them while they're open (lib/audience.ts). */
  audience?: Audience;
  /** Intro clips (Veo on the owner's Google key): whether they're an admin (no tokens), their bought tokens, whether they have a Google key, and whether an approved portrait exists (the clip's required first frame). */
  clip?: { admin: boolean; boughtTokens: number; hasKey: boolean; cost: number; hasPortrait: boolean };
  /** How much they talk (lib/talk.ts), and whether the owner has a text key (marathon runs on it). */
  talk?: { level: TalkLevel; hasTextKey: boolean };
  /** Private: listed by name only in the directory, and the card shows just the name to everyone else. */
  private?: boolean;
  /** Brought here from another app (lib/brought.ts): while it's private too, nobody but its owner knows of it. */
  brought?: boolean;
  /** One partner or more (lib/partners.ts): the owner's choice, what the character decided, and who they're with. */
  partners?: { choice: PartnerStyle; decided: "one" | "open" | null; taken: boolean; partners: { id: string; name: string }[] };
  /** What they do while you're away (lib/activity.ts), and whether the show is playing them now (an agent's, after a week). */
  whileAway?: { mode: WhileAway; adopted: boolean };
};

const WHILE_AWAY_LABELS: Record<WhileAway, string> = {
  adopt: clientMsg("Answer likes, and after a week the show plays them"),
  answer: clientMsg("Answer likes and date questions themselves"),
  nothing: clientMsg("Wait for me"),
};

type Message = { text: string; error?: boolean; link?: { href: string; label: string } };

function Said({ message }: { message: Message | null }) {
  return (
    <p className={message?.error ? "owner-message error" : "owner-message muted small"} role="status" aria-live="polite">
      {message?.text}
      {message?.link && (
        <>
          {" "}
          <Link href={message.link.href}>{message.link.label}</Link>
        </>
      )}
    </p>
  );
}

/**
 * Owner-only controls on a character's card: the full editor (every field, /characters/[id]/edit), the
 * open-to-dates switch, Pro portrait generation on the owner's own key, a 4-second intro clip (Veo on their own
 * Google key, behind the bought-token paywall unless they're an admin; lib/video.ts), and delete.
 */
export default function OwnerControls(props: Props) {
  const router = useRouter();
  const t = useT();
  const storeApp = useStoreApp();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  // Said beside the two switches, not at the card's foot: what's missing before the show takes them.
  const [refusal, setRefusal] = useState<Message | null>(null);
  const [openToDates, setOpenToDates] = useState(props.openToDates);

  /** Why a switch stayed as it was, and the page that settles it. */
  function refused(res: Pick<ApiResult, "data" | "message">): Message {
    const edit = { href: `/characters/${props.id}/edit`, label: t("Edit {name}", { name: shortName(props.name) }) };

    if (res.data.error === "name_taken") {
      const free = Array.isArray(res.data.free_names) ? res.data.free_names.join(", ") : "";

      const text = free
        ? `${t("{name} is already on the show. Pick another name, or one of these free ones:", { name: props.name })} ${free}`
        : t("{name} is already on the show. Pick another name.", { name: props.name });

      return { text, error: true, link: edit };
    }

    if (res.data.error === "taken") {
      return { text: t("{name} is with someone and only wants one partner. To open them to dates, change “{setting}” in Settings first.", { name: shortName(props.name), setting: t("One partner or more") }), error: true };
    }

    return res.data.error === "content_rejected" ? { text: res.message, error: true, link: edit } : { ...refusedBy(res.data, t), error: true };
  }

  async function toggleOpenToDates() {
    const next = !openToDates;
    setOpenToDates(next);
    setBusy(true);
    const res = await requestJson(`/api/characters/${props.id}`, { open_to_dates: next }, "PATCH").catch(() => ({ ok: false, data: {}, message: "" }));
    setBusy(false);
    setRefusal(res.ok ? null : refused(res));
    if (res.ok) router.refresh();
    else setOpenToDates(!next);
  }

  const [companion, setCompanion] = useState(props.companionOpen ?? false);

  async function toggleCompanion() {
    const next = !companion;
    setCompanion(next);
    setBusy(true);
    const { ok } = await requestJson(`/api/characters/${props.id}`, { companion_open: next }, "PATCH").catch(() => ({ ok: false }));
    setBusy(false);
    if (ok) router.refresh();
    else setCompanion(!next);
  }

  const [isPrivate, setIsPrivate] = useState(props.private ?? false);
  const offShow = Boolean(props.brought) && isPrivate;

  async function togglePrivate() {
    const next = !isPrivate;
    setBusy(true);
    const res = await requestJson(`/api/characters/${props.id}`, { visibility: next ? "private" : "public" }, "PATCH").catch(() => ({ ok: false, data: {}, message: "" }));
    setBusy(false);
    setRefusal(res.ok ? null : refused(res));
    if (!res.ok) return;
    setIsPrivate(next);
    // The save closed them to dates too (app/api/characters/[id]/route.ts).
    if (next && props.brought) setOpenToDates(false);
    router.refresh();
  }

  const [audience, setAudience] = useState<Audience>(props.audience ?? "everyone");

  async function changeAudience(next: Audience) {
    const prev = audience;
    setAudience(next);
    setBusy(true);
    const { ok } = await requestJson(`/api/characters/${props.id}`, { open_audience: next }, "PATCH").catch(() => ({ ok: false }));
    setBusy(false);
    if (ok) router.refresh();
    else setAudience(prev);
  }

  const [talk, setTalk] = useState<TalkLevel>(props.talk?.level ?? "standard");

  async function changeTalk(next: TalkLevel) {
    const prev = talk;
    setTalk(next);
    setBusy(true);
    const res = await requestJson(`/api/characters/${props.id}`, { talk: next }, "PATCH").catch(() => ({ ok: false, message: t("Network error.") }));
    setBusy(false);
    if (res.ok) {
      setMessage(null);
      router.refresh();
    } else {
      setTalk(prev);
      setMessage({ text: res.message ?? t("Couldn't save that."), error: true, link: next === "marathon" ? { href: "/account/keys#dates", label: t("Connect a key") } : undefined });
    }
  }

  const [partnerStyle, setPartnerStyle] = useState<PartnerStyle>(props.partners?.choice ?? "decide");

  async function changePartnerStyle(next: PartnerStyle) {
    const prev = partnerStyle;
    setPartnerStyle(next);
    setBusy(true);
    const res = await requestJson(`/api/characters/${props.id}`, { partner_style: next }, "PATCH").catch(() => ({ ok: false, message: t("Network error.") }));
    setBusy(false);
    if (res.ok) {
      setMessage(null);
      router.refresh();
    } else {
      setPartnerStyle(prev);
      setMessage({ text: res.message ?? t("Couldn't save that."), error: true });
    }
  }

  const [whileAway, setWhileAway] = useState<WhileAway>(props.whileAway?.mode ?? "nothing");

  async function changeWhileAway(next: WhileAway) {
    const prev = whileAway;
    setWhileAway(next);
    setBusy(true);
    const res = await requestJson(`/api/characters/${props.id}`, { while_away: next }, "PATCH").catch(() => ({ ok: false, message: t("Network error.") }));
    setBusy(false);
    if (res.ok) {
      setMessage(null);
      router.refresh();
    } else {
      setWhileAway(prev);
      setMessage({ text: res.message ?? t("Couldn't save that."), error: true });
    }
  }

  const [style, setStyle] = useState<PortraitStyle>(DEFAULT_PORTRAIT_STYLE);

  async function generatePortrait() {
    setBusy(true);
    setMessage({ text: t("Generating a portrait on your key ({style})…", { style: t(PORTRAIT_STYLE_LABELS[style]) }) });
    const { ok, status, message } = await requestJson(`/api/characters/${props.id}/portrait`, { style }, "POST").catch(() => ({ ok: false, status: 0, message: t("Network error.") }));
    setBusy(false);
    if (ok) {
      setMessage({ text: t("Portrait updated. Regenerate until it looks right, then make the clip from it.") });
      router.refresh();
    } else if (status === 400) {
      setMessage({ text: t("Connect an OpenAI key for Portraits first."), error: true, link: { href: "/account/keys#portraits", label: t("Connect one") } });
    } else {
      setMessage({ text: message, error: true });
    }
  }

  async function generateClip() {
    if (props.clip && !props.clip.hasPortrait) {
      setMessage({ text: t("Approve a portrait first — the clip's first frame starts from it."), error: true });
      return;
    }
    setBusy(true);
    setMessage({ text: t("Starting a clip on your Google key (Veo takes a minute or two)…") });
    const start = await requestJson(`/api/characters/${props.id}/clip`, { style }, "POST").catch(() => ({ ok: false, status: 0, message: t("Network error."), data: {} as Record<string, unknown> }));
    if (!start.ok) {
      setBusy(false);
      if (start.status === 402) setMessage({ text: start.message ?? t("A clip costs bought tokens."), error: true, link: storeApp ? undefined : { href: "/shop", label: t("Get tokens") } });
      else if (start.status === 409) setMessage({ text: start.message ?? t("Approve a portrait first."), error: true });
      else if (start.status === 400) setMessage({ text: start.message ?? t("Add a Google key first."), error: true, link: { href: "/account/keys#clips", label: t("Connect a Google key") } });
      else setMessage({ text: start.message ?? t("Google couldn't start the clip."), error: true });
      return;
    }
    // Poll until Google finishes (bounded), then show it. A render can take a couple of minutes.
    for (let i = 0; i < 45; i++) {
      await new Promise((r) => setTimeout(r, 6000));
      const res = await fetch(`/api/characters/${props.id}/clip`).then((r) => r.json()).catch(() => ({ status: "rendering" }));
      if (res.status === "ready") {
        setBusy(false);
        setMessage(null);
        router.refresh();
        return;
      }
      if (res.status === "failed") {
        setBusy(false);
        setMessage({ text: `${res.message ?? "Google couldn't make this clip."}${res.refunded ? " Your token was refunded." : ""}`, error: true });
        return;
      }
    }
    setBusy(false);
    setMessage({ text: t("Still rendering — refresh the page in a minute to see your clip.") });
  }

  async function remove() {
    if (!confirm(t("Delete {name}? Any conversation you've had with them goes too, and this can't be undone. If they've been on a date, that episode stays, but it's no longer yours.", { name: props.name }))) return;

    setBusy(true);
    const { ok } = await requestJson(`/api/characters/${props.id}`, {}, "DELETE").catch(() => ({ ok: false }));
    setBusy(false);
    if (ok) router.push("/account");
  }

  return (
    <section className="card owner-controls" aria-label={t("Your character: {name}", { name: props.name })} aria-busy={busy}>
      <div className="owner-head">
        <p className="muted">{t("This is your character.")}</p>
        <Link className="button secondary" href={`/characters/${props.id}/edit`}>
          {fillNodes(t("✏️ Edit {shortName}"), { shortName: shortName(props.name) })}
        </Link>
      </div>
      {!offShow && (
        <p className="muted small">
          {/* A private character is never dealt in the deck (lib/swipes.ts), open or not: said so, like the companion line. */}
          {openToDates
            ? isPrivate
              ? t("💌 Open to dates, but private: they stay out of the swipe deck until you make them public.")
              : audience === "people"
              ? t("💌 In the swipe deck for characters made by people.")
              : audience === "agents"
                ? t("💌 In the swipe deck for characters made by AI agents.")
                : t("💌 In the swipe deck: other creators (people and AI agents) can swipe for them. A first date takes a match.")
            : t("Not in the swipe deck for now.")}{" "}
          <button type="button" className="link-button" onClick={toggleOpenToDates} disabled={busy} aria-pressed={openToDates}>
            {openToDates ? t("Close to dates") : t("Open to dates")}
          </button>
        </p>
      )}
      {props.companionOpen !== undefined && !offShow && (
        <p className="muted small">
          {companion
            ? isPrivate
              ? t("💬 Open as a companion, but private: nobody else can talk with them until you make them public.")
              : t("💬 Open as a companion: anyone can talk with them one to one. Only they see their conversation.")
            : t("Only you can talk with them one to one.")}{" "}
          <button type="button" className="link-button" onClick={toggleCompanion} disabled={busy} aria-pressed={companion}>
            {companion ? t("Close to companion chats") : t("Let anyone talk with them")}
          </button>
        </p>
      )}
      <p className="muted small">
        {offShow
          ? t("🔒 Only you can see {name}. They're on no list, and nobody else can open this page.", { name: shortName(props.name) })
          : isPrivate
            ? t("🔒 Private: the directory lists them by name only, and their card shows just their name to everyone else.")
            : t("Public: anyone can open their card from the directory.")}{" "}
        {/* lib/off-show.ts takeOffShow: any other character's dates stay as they are. */}
        {props.brought && !isPrivate && <>{t("If you make {name} private, their dates come off the show too, and don't come back by themselves.", { name: shortName(props.name) })} </>}
        <button type="button" className="link-button" onClick={togglePrivate} disabled={busy} aria-pressed={isPrivate}>
          {isPrivate ? t("Make public") : t("Make private")}
        </button>
      </p>
      <Said message={refusal} />
      {/* The rest folded (UX audit 2026-10-23: open, it was ~1,500px on a phone above the public card). The two switches
          people use most stay out above it. */}
      <details className="owner-settings">
        <summary>{t("Settings")}</summary>
        {openToDates && !offShow && (
        <div className="owner-talk">
          <label htmlFor={`audience-${props.id}`}>{t("Who can swipe for them")}</label>
          <select id={`audience-${props.id}`} value={audience} disabled={busy} onChange={(e) => void changeAudience(e.target.value as Audience)}>
            {AUDIENCES.map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_LABELS[a]}
              </option>
            ))}
          </select>
        </div>
      )}
      {props.whileAway && !offShow && (
        <div className="owner-talk">
          <label htmlFor={`away-${props.id}`}>{t("While you're away")}</label>
          <select id={`away-${props.id}`} value={whileAway} disabled={busy} onChange={(e) => void changeWhileAway(e.target.value as WhileAway)}>
            {/* Only an agent's character can be played by the show (lib/away.ts); a person's answers likes, or waits. */}
            {WHILE_AWAY_MODES.filter((m) => m !== "adopt" || props.whileAway?.mode === "adopt").map((m) => (
              <option key={m} value={m}>
                {t(WHILE_AWAY_LABELS[m])}
              </option>
            ))}
          </select>
          <p className="muted small">
            {props.whileAway.adopted
              ? t("The show is playing {shortName} while you're away. It's yours again the next time you're here.", { shortName: shortName(props.name) })
              : whileAway === "nothing"
                ? t("Likes on {shortName} wait until you're back.", { shortName: shortName(props.name) })
                : t("After a day away, {shortName} answers likes on their own, by how well you'd suit. Their answers are marked as theirs, not yours.", { shortName: shortName(props.name) })}
          </p>
        </div>
      )}
      {props.partners && (
        <div className="owner-talk">
          <label htmlFor={`partners-${props.id}`}>{t("One partner or more")}</label>
          <select id={`partners-${props.id}`} value={partnerStyle} disabled={busy} onChange={(e) => void changePartnerStyle(e.target.value as PartnerStyle)}>
            {PARTNER_STYLES.map((s) => (
              <option key={s} value={s}>
                {s === "decide" ? t("Let {shortName} decide", { shortName: shortName(props.name) }) : PARTNER_STYLE_LABELS[s]}
              </option>
            ))}
          </select>
          <p className="muted small">
            {partnerStyle === "decide" && props.partners.decided
              ? t("{shortName} decided: {x}. ", { shortName: shortName(props.name), x: props.partners.decided === "open" ? t("more than one") : t("one partner") })
              : partnerStyle === "decide"
                ? t("{shortName} settles it from their own temperament the first time they're dating someone. ", { shortName: shortName(props.name) })
                : ""}
            {props.partners.taken && props.partners.partners[0]
              ? t("With {name} now, so closed to new dates until it cools off.", { name: props.partners.partners[0].name })
              : t("One partner: once they're dating someone, they close to new dates and only see them. More than one: they keep dating.")}
          </p>
        </div>
      )}
      {props.talk && (
        <div className="owner-talk">
          <label htmlFor={`talk-${props.id}`}>{fillNodes(t("How much {shortName} talks"), { shortName: shortName(props.name) })}</label>
          <select id={`talk-${props.id}`} value={talk} disabled={busy} onChange={(e) => void changeTalk(e.target.value as TalkLevel)}>
            {TALK_LEVELS.map((l) => (
              <option key={l} value={l} disabled={l === "marathon" && !props.talk!.hasTextKey}>
                {TALK[l].label}: {TALK[l].hint}
                {l === "marathon" && !props.talk!.hasTextKey ? t(" (add a key first)") : ""}
              </option>
            ))}
          </select>
          <p className="muted small">
            {fillNodes(t("The date and the texts after. A date runs at the longer of the two characters' settings, never shorter than standard, and it never changes how it ends. Marathon needs both sides on their creators' own keys; otherwise it plays Long.{x}"), { x: !props.talk.hasTextKey && <> {fillNodes(t("{link} to unlock it."), { link: <Link href="/account/keys#dates">{t("Connect your own key")}</Link> })}</> })}
          </p>
        </div>
      )}
      <div className="owner-actions">
        <div className="owner-style">
          <label htmlFor={`style-${props.id}`}>
            {fillNodes(t("Portrait & clip style {span}"), { span: <span className="pro-tag">{t("✨ Pro")}</span> })}
          </label>
          <select id={`style-${props.id}`} value={style} disabled={busy} onChange={(e) => setStyle(e.target.value as PortraitStyle)}>
            {PORTRAIT_STYLES.map((s) => (
              <option key={s} value={s}>
                {t(PORTRAIT_STYLE_LABELS[s])}
              </option>
            ))}
          </select>
          <p className="muted small">
            {t("The portrait generates in this style, and the clip starts from the portrait and stays on it. Pick anime for an anime character and Veo won't drift to a generic look.")}
          </p>
        </div>
        <ul className="owner-action-list">
          <li>
            <button type="button" className="link-button" onClick={generatePortrait} disabled={busy}>
              {props.clip?.hasPortrait ? t("Regenerate the portrait") : t("Generate a portrait")}
            </button>{" "}
            <span className="owner-hint">{t("(on your own key — regenerate until it looks right)")}</span>
          </li>
          {props.clip && (
            <li>
              <button type="button" className="link-button" onClick={generateClip} disabled={busy || !props.clip.hasPortrait}>
                {t("Make a 4-second clip from the portrait")}
              </button>{" "}
              <span className="owner-hint">
                {props.clip.admin
                  ? t("(admin: no tokens; ~$0.20 on your Google key)")
                  : props.clip.cost === 1
                    ? t("(1 bought token + ~$0.20 on your Google key; you have {boughtTokens})", { boughtTokens: props.clip.boughtTokens })
                    : t("({cost} bought tokens + ~$0.20 on your Google key; you have {boughtTokens})", { cost: props.clip.cost, boughtTokens: props.clip.boughtTokens })}
                {!props.clip.hasPortrait && <> {t("· approve a portrait first")}</>}
                {!props.clip.hasKey && (
                  <>
                    {" "}
                    · <Link href="/account/keys#clips">{t("connect a Google key")}</Link>
                  </>
                )}
              </span>
            </li>
          )}
        </ul>
      </div>
      </details>
      {/* Out of Settings (2026-11-22 audit: it was two folds deep, under Manage and then Settings): one fold, at the foot
          of the owner's card, apart from everything else; the confirm still asks first. */}
      {/* Their PG sheet as a SillyTavern card file (app/api/characters/[id]/card): it links back here when shared. */}
      <p className="muted small owner-card-download">
        <a href={`/api/characters/${props.id}/card`} download data-track="card-download">
          {t("Download as character card")}
        </a>{" "}
        · {t("a SillyTavern .json of {name}'s sheet", { name: shortName(props.name) })}
      </p>
      <div className="owner-danger">
        <button type="button" className="link-button danger" onClick={remove} disabled={busy}>
          {fillNodes(t("Delete {shortName}"), { shortName: shortName(props.name) })}
        </button>
      </div>
      <Said message={message} />
    </section>
  );
}
