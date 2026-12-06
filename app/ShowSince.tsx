"use client";

import IntentLink from "@/app/IntentLink";
import { useEffect, useState } from "react";
import Icon from "@/app/Icon";
import When from "./When";
import { fillNodes } from "./fillNodes";
import { useT } from "./I18nProvider";
import { clientMsg } from "@/lib/i18n/translate";
import type { ShowSince as ShowSinceData } from "@/lib/show-since";

const DISMISSED = "bz-show-since-dismissed";

/** Where a couple stands (lib/relationship-stages.ts STAGE_LABELS, kept free of imports for the browser), marked here for the catalogs' browser half. */
const STAGE_WORDS: readonly string[] = [
  clientMsg("👋 Just met"),
  clientMsg("✨ Sparks"),
  clientMsg("💞 Dating"),
  clientMsg("💍 Going steady"),
  clientMsg("🤝 Friends"),
  clientMsg("💔 Exes"),
  clientMsg("🔥 Bad blood"),
  clientMsg("🤷 Didn't click"),
  clientMsg("🌙 Keeping it casual"),
  clientMsg("💑 Official"),
  clientMsg("🏡 Moved in together"),
  clientMsg("💎 Engaged"),
  clientMsg("💒 Married"),
  clientMsg("💔 Broke up"),
  clientMsg("🔁 Back together"),
  clientMsg("📄 Divorced"),
];

/** A stage's words without its emoji ("✨ Sparks" → "Sparks"): the row's line icon says it (2026-12-06 designer's-eye audit, item 7). */
export const bare = (label: string) => label.replace(/^[^\p{L}\p{N}]+/u, "");

/** How many of the news show as cards on /watch before "See everything" (2026-12-06 designer's-eye audit, item 5). */
export const SINCE_CARDS_SHOWN = 3;

/** How many lines of the show's news home shows inside "Since you were here"; the rest are on /watch. */
export const SINCE_INSIDE_SHOWN = 3;

/**
 * The show's news since your last visit, as a list (lib/show-since.ts). `limit`: home's part of "Since you were here"
 * shows the first few and links to the rest on /watch, which has the whole card (the 2026-11-22 audit: home repeated
 * /watch's news word for word and ran seven phone screens). In the page's language (docs/i18n.md): each line is one
 * sentence with `{slots}` for its names and links (app/fillNodes.tsx), so a language keeps its own word order.
 */
function Items({ card, limit, fold = false }: { card: ShowSinceData; limit?: number; fold?: boolean }) {
  const t = useT();
  const n = (count: number, one: string, many: string) => (count === 1 ? t(one) : t(many, { n: count }));
  const rows = [
    card.season && (
      <li key="season">
        <Icon name="clapper" />{" "}
        {fillNodes(t("Season {number} ({label}) is over: {recap}", { number: card.season.number, label: card.season.label }), {
          recap: <IntentLink href={card.season.path}>{t("watch the recap")}</IntentLink>,
        })}
      </li>
    ),
    card.aired > 0 && (
      <li key="aired">
        <Icon name="tv" /> <IntentLink href="/watch#latest">{card.aired === 1 ? t("1 date aired") : t("{n} dates aired", { n: card.aired })}</IntentLink>
      </li>
    ),
    card.twist && (
      <li key="twist">
        <Icon name="sparkles" />{" "}
        {fillNodes(t("This week on Botchelor: {twist} — {link}"), {
          twist: <strong>{card.twist.label}</strong>,
          link: (
            <IntentLink href="/watch#this-week" data-track="since-this-week">
              {t("see what's on")}
            </IntentLink>
          ),
        })}
      </li>
    ),
    card.story && (
      <li key="story">
        <Icon name="clapper" /> {card.story.previously} <strong>{card.story.tonight}</strong>{" "}
        {card.story.vote && (
          <IntentLink href="/vote" data-track="since-story">
            {t("Vote")}
          </IntentLink>
        )}
      </li>
    ),
    card.chat && (
      <li key="chat">
        <Icon name="chat" />{" "}
        {fillNodes(t("Leaked from the cast group chat: {name} {text}"), { name: <strong>{card.chat.name}</strong>, text: <em>“{card.chat.text}”</em> })}{" "}
        <IntentLink href="/reunion#cast-chat" data-track="cast-chat" data-track-where="since">
          {card.chat.more > 0 ? t("read the other {n}", { n: card.chat.more }) : t("read it")}
        </IntentLink>
      </li>
    ),
    card.house && (
      <li key="house">
        <Icon name="users" />{" "}
        {fillNodes(t("In the house, {who}: {name} {text}", { who: card.house.who }), { name: <strong>{card.house.name}</strong>, text: <em>“{card.house.text}”</em> })}{" "}
        <IntentLink href={card.house.path} data-track="house-scene" data-track-where="since">
          {t("hear the rest")}
        </IntentLink>
      </li>
    ),
    card.situation && (
      <li key="situation">
        <Icon name="vote" />{" "}
        {fillNodes(t("The viewers picked {title}: {link}"), {
          title: <strong>{card.situation.title}</strong>,
          link: <IntentLink href={card.situation.room_path}>{t("watch how it went")}</IntentLink>,
        })}
      </li>
    ),
    card.diary && (
      <li key="diary">
        <Icon name="play" />{" "}
        {fillNodes(t("{name}, after the date with {partner}: {line}", { name: card.diary.name, partner: card.diary.partner }), { line: <em>“{card.diary.line}”</em> })}{" "}
        <IntentLink href={card.diary.episode_path}>{t("watch it")}</IntentLink>
      </li>
    ),
    card.secret && (
      <li key="secret">
        <Icon name="lock" />{" "}
        {fillNodes(t("A secret came out: {name} {secret} ({index} of {total}).", { name: card.secret.name, index: card.secret.index, total: card.secret.total }), {
          secret: <em>{card.secret.secret.charAt(0).toLowerCase() + card.secret.secret.slice(1)}</em>,
        })}{" "}
        {card.secret.own ? (
          <IntentLink href={card.secret.own.episode_path}>{t("See the date")}</IntentLink>
        ) : (
          <IntentLink href={`/characters/${card.secret.character_id}#secrets`}>{t("See their secrets")}</IntentLink>
        )}
      </li>
    ),
    ...card.moves.map((m) => (
      <li key={`${m.lo}-${m.hi}`}>
        <Icon name="heart" />{" "}
        {fillNodes(t("{couple} are now {label}", { label: bare(STAGE_WORDS.includes(m.label) ? t(m.label) : m.label) }), {
          couple: (
            <IntentLink href={`/couples/${m.lo}/${m.hi}`}>
              {m.a} &amp; {m.b}
            </IntentLink>
          ),
        })}
        {m.following && <span className="chip">{t("You follow")}</span>}
      </li>
    )),
    ...(card.overnights ?? []).map((o) => (
      <li key={o.episode_path}>
        <Icon name="moon" />{" "}
        {fillNodes(t("{couple} left their overnight date together: {link}"), {
          couple: (
            <IntentLink href={`/couples/${o.lo}/${o.hi}`}>
              {o.a} &amp; {o.b}
            </IntentLink>
          ),
          link: <IntentLink href={o.episode_path}>{t("watch it")}</IntentLink>,
        })}
      </li>
    )),
    card.followed > 0 && (
      <li key="followed">
        <Icon name="eye" /> {n(card.followed, "Couples you follow went on 1 date", "Couples you follow went on {n} dates")}
      </li>
    ),
    card.backing && (
      <li key="backing">
        <Icon name="trophy" />{" "}
        {fillNodes(
          card.backing.aired === 1 ? t("Your cast pick {name} went on 1 date") : t("Your cast pick {name} went on {n} dates", { n: card.backing.aired }),
          { name: <IntentLink href={`/characters/${card.backing.character_id}`}>{card.backing.name}</IntentLink> },
        )}
      </li>
    ),
    card.shift && (
      <li key="shift">
        <Icon name={card.shift.shift > 0 ? "flame" : "heart"} />{" "}
        {fillNodes(t("Biggest chemistry shift this week: {couple} {shift}"), {
          couple: (
            <IntentLink href={`/couples/${card.shift.lo}/${card.shift.hi}`}>
              {card.shift.a} &amp; {card.shift.b}
            </IntentLink>
          ),
          shift: `${card.shift.shift > 0 ? "+" : "−"}${Math.abs(card.shift.shift)}`,
        })}
      </li>
    ),
    card.calls && (
      <li key="calls">
        <Icon name="star" /> {t("You called {right} of {called} right", { right: card.calls.right, called: card.calls.called })}
        {card.calls.streak >= 2 ? `: ${t("{n} in a row", { n: card.calls.streak })}` : ""}
      </li>
    ),
  ].filter(Boolean);
  const more = limit !== undefined ? rows.length - limit : 0;
  if (fold) {
    // The first few as cards side by side (a swipe row on a phone), the rest folded: a log of fifteen lines read like a
    // database, not television (2026-12-06 designer's-eye audit, item 5).
    const rest = rows.length - SINCE_CARDS_SHOWN;
    return (
      <>
        <ul className="show-since-list show-since-cards">{rows.slice(0, SINCE_CARDS_SHOWN)}</ul>
        {rest > 0 && (
          <details className="show-since-rest">
            <summary className="small">{t("See everything ({n} more)", { n: rest })}</summary>
            <ul className="show-since-list">{rows.slice(SINCE_CARDS_SHOWN)}</ul>
          </details>
        )}
      </>
    );
  }
  return (
    <>
      <ul className="show-since-list">{more > 0 ? rows.slice(0, limit) : rows}</ul>
      {more > 0 && (
        <p className="show-since-more small">
          <IntentLink href="/watch" data-track="since-more">
            {t("{n} more from the show on Watch", { n: more })} →
          </IntentLink>
        </p>
      )}
    </>
  );
}

/**
 * What happened on the show since your last visit (lib/show-since.ts). `inside`: a part of home's "Since you were here"
 * card for someone with characters (app/page.tsx). Otherwise its own card, at the top of home for a spectator and of
 * /watch for everyone, with "Got it" to hide it for this visit (it remembers which visit, so the next return shows anew).
 */
export default function ShowSince({ card, inside = false, teaser = false }: { card: ShowSinceData; inside?: boolean; teaser?: boolean }) {
  const t = useT();
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (inside) return;
    try {
      if (window.localStorage.getItem(DISMISSED) === card.since) setHidden(true);
    } catch {
      // Storage blocked: the card just stays.
    }
  }, [card.since, inside]);
  if (inside) {
    return (
      <div className="show-since-inside">
        <h3>{t("On the show")}</h3>
        <Items card={card} limit={SINCE_INSIDE_SHOWN} />
      </div>
    );
  }
  if (hidden) return null;
  // Home's spectator gets one line that opens /watch's card: the news lives on Watch (2026-12-06 designer's-eye audit, item 5).
  if (teaser) {
    return (
      <p className="show-since-teaser">
        <Icon name="tv" />{" "}
        <IntentLink href="/watch#show-since-head" data-track="since-teaser">
          {t("New on the show since you were here")} →
        </IntentLink>
      </p>
    );
  }
  const dismiss = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(DISMISSED, card.since);
    } catch {
      // Storage blocked: hidden for this page only.
    }
  };
  return (
    <section className="card show-since" aria-labelledby="show-since-head" data-track-area="show-since">
      <div className="show-since-top">
        <h2 id="show-since-head">
          {t("Since you were here")} <span className="muted show-since-when">(<When iso={card.since} />)</span>
        </h2>
        <button type="button" className="button-ghost small" onClick={dismiss}>
          {t("Got it")}
        </button>
      </div>
      <Items card={card} fold />
    </section>
  );
}
