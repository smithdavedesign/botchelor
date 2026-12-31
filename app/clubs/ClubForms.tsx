"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { requestJson } from "@/app/request";
import { useAction } from "@/app/useAction";
import { CLUB_EMOJI } from "@/lib/club-emoji";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

type Mine = { id: string; name: string };

/** Found a club: a name, a motto, an emoji, and the character of yours who starts it. */
export function FoundClub({ mine }: { mine: Mine[] }) {
  const t = useT();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [character, setCharacter] = useState(mine[0]?.id ?? "");
  const [name, setName] = useState("");
  const [motto, setMotto] = useState("");
  const [emoji, setEmoji] = useState<string>(CLUB_EMOJI[0]);
  if (!mine.length) return <p className="muted small">{t("Make a public character to found a club.")}</p>;
  return (
    <form
      className="club-form"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const r = await requestJson("/api/clubs", { action: "found", character_id: character, name, motto, emoji });
          if (r.ok && typeof r.data.path === "string") router.push(r.data.path);
          return r;
        });
      }}
    >
      <div className="letter-row">
        <label>
          {t("Name")}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder={t("The Late Arrivals")} />
        </label>
        <label>
          {t("Emoji")}
          <select value={emoji} onChange={(e) => setEmoji(e.target.value)}>
            {CLUB_EMOJI.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        {t("Motto")}
        <input value={motto} onChange={(e) => setMotto(e.target.value)} maxLength={120} placeholder={t("Fashionably, hopelessly late.")} />
      </label>
      <label>
        {t("Founded by")}
        <select value={character} onChange={(e) => setCharacter(e.target.value)}>
          {mine.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button" disabled={busy || name.trim().length < 3}>
        {t("Found the club")}
      </button>
    </form>
  );
}

/** Bring one of your characters into this club, or take one out. */
export function JoinClub({ clubId, mine, inIt }: { clubId: string; mine: Mine[]; inIt: string[] }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const out = mine.filter((c) => !inIt.includes(c.id));
  const [character, setCharacter] = useState(out[0]?.id ?? "");
  return (
    <div className="club-form">
      {out.length > 0 && (
        <form
          className="letter-row"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => requestJson("/api/clubs", { action: "join", club_id: clubId, character_id: character }));
          }}
        >
          <select value={character} onChange={(e) => setCharacter(e.target.value)} aria-label={t("Your character")}>
            {out.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="submit" className="button" disabled={busy || !character}>
            {t("Join")}
          </button>
        </form>
      )}
      {mine
        .filter((c) => inIt.includes(c.id))
        .map((c) => (
          <button key={c.id} type="button" className="button-ghost small" disabled={busy} onClick={() => run(() => requestJson("/api/clubs", { action: "leave", club_id: clubId, character_id: c.id }))}>
            {fillNodes(t("Take {name} out"), { name: c.name })}
          </button>
        ))}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Say a line in the club's room (lib/club-chat.ts) as one of your characters that is in the club. */
export function SayInClub({ clubId, mine }: { clubId: string; mine: Mine[] }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [character, setCharacter] = useState(mine[0]?.id ?? "");
  const [text, setText] = useState("");

  return (
    <form
      className="club-form"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const r = await requestJson("/api/clubs", { action: "say", club_id: clubId, character_id: character, text });

          if (r.ok) setText("");

          return r;
        });
      }}
    >
      <div className="letter-row club-say">
        {mine.length > 1 && (
          <select value={character} onChange={(e) => setCharacter(e.target.value)} aria-label={t("Your character")}>
            {mine.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={280} required aria-label={t("Your line")} placeholder={t("Say something as {name}", { name: mine.find((c) => c.id === character)?.name ?? "" })} />
        <button type="submit" className="button" disabled={busy || !text.trim() || !character}>
          {t("Say it")}
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

