import Link from "next/link";
import Avatar from "./Avatar";
import { rightSide } from "./chat-sides";
import type { CastChat as Chat } from "@/lib/cast-chat";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

/**
 * Leaked from the cast group chat (lib/cast-chat.ts): yesterday's messages among this season's cast, as a phone
 * thread — faces first, first names, the lines. Only ever about what has aired. /watch shows it in full.
 */
export default function CastChat({ chat, t = english }: { chat: Chat; t?: T }) {
  // A back-and-forth, each voice on its own side (app/chat-sides.ts), as on /house.
  const right = rightSide(chat.lines.map((l) => l.character_id));
  return (
    <section id="cast-chat" className="watch-section cast-chat" aria-labelledby="cast-chat-head" data-track-area="cast-chat">
      <p className="watch-tonight-kicker">{t("Leaked from the cast group chat")}</p>
      <h2 id="cast-chat-head">{chat.code ? t("The morning after {replace}", { replace: chat.code.replace("S", "Season ").replace(" · ", ", ") }) : t("The morning after")}</h2>
      <ol className="cast-chat-thread cast-chat-sides">
        {chat.lines.map((l, i) => (
          <li key={i} className={`cast-chat-line${right[i] ? " is-right" : ""}`}>
            <Link href={`/characters/${l.character_id}`} className="cast-chat-face" data-track="cast-chat" data-track-where="face" aria-label={l.name}>
              <Avatar seed={l.character_id} name={l.name} hue={l.hue} house size={36} portraitSrc={l.portrait} decorative />
            </Link>
            <div className="cast-chat-bubble">
              <span className="cast-chat-name">{l.name}</span>
              <span>{l.text}</span>
            </div>
          </li>
        ))}
      </ol>
      <p className="muted small">
        {fillNodes(t("The producers deny everything. {link}"), { link: <Link href="/watch#latest" data-track="cast-chat" data-track-where="latest">
          {t("Watch what they're talking about →")}
        </Link> })}
      </p>
    </section>
  );
}
