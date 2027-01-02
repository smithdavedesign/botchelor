"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps, type FormEvent, type KeyboardEvent } from "react";
import { signinHere, trackConversion } from "@/app/conversion";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import { queueEvent } from "@/app/engagement";
import { useLocale, useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import { linkSafety } from "@/app/safetyLink";
import { LEFT_OFF_MAX } from "@/lib/brought";
import type { ImportHandoff } from "@/lib/cai-export";
import type { CrisisResources } from "@/lib/crisis";
import { LOCALE_HEADER } from "@/lib/i18n/paths";
import { CAI_SOURCE, CALL_YOU_MAX, WHO_MAX, WHO_MIN } from "@/lib/import-paths";
import { okJson } from "@/lib/ok-json";
import { useHanded } from "./Handed";
import { BLANK, filledOver, keep, kept, pastedOver, toSend, wordsIn, type Box, type Sent, type Words } from "./kept";

const BRING = "/api/characters/bring";

/** Past the server's own waits on a model, which come to some 45 s in a language other than English when none of them answers. */
const TIMEOUT_MS = 55_000;

/**
 * Why nothing was saved: `message` in the server's words (lib/bring-words.ts), `field` when it's about one box, `early`
 * when it's known before they've written anything, `who` when it's about a character from an export and not the one in the boxes.
 */
type No = { error: string; message?: string; field?: Box; reason?: string; early?: true; who?: string };

/** Whether two names are one character's: every word of the shorter is in the longer. An export's carries a surname or a label: "Kai Nakamura", "Kai | cold CEO". */
function sameName(typed: string, theirs: string): boolean {
  const [few, many] = [typed, theirs].map((name) => name.toLowerCase().split(" ")).sort((a, b) => a.length - b.length);

  return few.every((word) => many.includes(word));
}

/**
 * The boxes as a character from an export fills them, and whether a name somebody typed is its own (or they typed none);
 * or only what it's called when anything in it says they're under 18.
 */
async function wordsFrom(handed: ImportHandoff): Promise<{ words: Words; isIts: (name: string) => boolean } | { young: string | undefined }> {
  // The form itself needs none of the reader. It's on the page already, with the paste box (./PasteInstead.tsx).
  const reader = await import("@/lib/import-character").catch(() => null);
  const card = reader?.importCharacter(handed.text);
  const read = reader?.readSource(handed.text);

  if (card?.ok === false && card.reason === "minor") return { young: read?.fields.name };

  // A description pasted with no labels (lib/import-paste.ts): the whole of it says who they are, and its first line
  // is their name when it reads as one. No model reads it here: nothing leaves the page before the button.
  const fields = read?.format === "free_text" ? reader?.freeTextFallback(read.freeText ?? "") : read?.fields;
  const draft = reader && fields ? reader.mapSource(fields).draft : null;
  const name = draft?.sheet.name ?? "";

  return {
    words: {
      ...BLANK,
      name,
      age: draft?.sheet.age ?? "",
      pronouns: draft?.pronouns ?? "",
      who: reader?.cutTo(draft?.sheet.bio ?? "", WHO_MAX) ?? "",
      left_off: handed.leftOff ?? "",
    },
    isIts: (typed) => !typed || !name || sameName(reader?.cleanName(typed) ?? typed, name),
  };
}

/** A box for a few lines. The browser cuts a longer paste without a word, so near its end it says how much is in it. */
function Lines({ id, maxLength, ...box }: ComponentProps<"textarea"> & { id: string; maxLength: number }) {
  const [length, setLength] = useState(String(box.defaultValue ?? "").length);
  const count = `${id}-count`;

  return (
    <div>
      <textarea {...box} id={id} rows={2} required maxLength={maxLength} aria-describedby={[box["aria-describedby"], count].filter(Boolean).join(" ")} onChange={(e) => setLength(e.target.value.length)} />
      <span className="muted small bring-count" id={count} aria-live="polite">
        {length >= maxLength - 60 && `${length}/${maxLength}`}
      </span>
    </div>
  );
}

/** Their pronouns, for whoever likes to say. Pressed again, the picked one is let go, which a radio button doesn't do by itself. */
function Pronouns({ given, onLetGo }: { given: string; onLetGo: () => void }) {
  const t = useT();
  const picked = useRef(given);

  function press(chip: HTMLInputElement) {
    const again = chip.value === picked.current;
    picked.current = again ? "" : chip.value;

    if (!again) return;
    chip.checked = false;
    onLetGo();
  }

  /** In Chrome and Safari the space bar does nothing to one that's picked. Held down, it's still one press. */
  function space(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== " " || (!e.currentTarget.checked && !e.repeat)) return;
    e.preventDefault();

    if (!e.repeat) press(e.currentTarget);
  }

  return (
    <fieldset className="pronoun-pick">
      <legend>
        {t("Pronouns")} <span className="muted">{t("(optional, so they're drawn and voiced right)")}</span>
      </legend>
      {[["she/her", t("She/her")], ["he/him", t("He/him")], ["they/them", t("They/them")]].map(([value, label]) => (
        <label key={value} className="pronoun-chip">
          <input type="radio" name="pronouns" value={value} defaultChecked={given === value} onClick={(e) => press(e.currentTarget)} onKeyDown={space} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * "Pick up where you two left off" (lib/bring.ts): who their character is and where the two of them were, in five short
 * boxes and a tick, and the character texts first, in a chat that opens at once. Everything is checked by the server;
 * nothing leaves the page before the button.
 */
export default function BringForm({ from = null }: { from?: string | null }) {
  const t = useT();
  const headers = { [LOCALE_HEADER]: useLocale() };
  const handed = useHanded();
  const [start, setStart] = useState(BLANK);
  /** Whether the boxes hold a character from an export, and if any of what's in them has been sent. */
  const [exported, setExported] = useState<"unsent" | "sent" | null>(null);
  const [busy, setBusy] = useState(false);
  const [no, setNo] = useState<No | null>(null);
  const [help, setHelp] = useState<CrisisResources | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const helpBox = useRef<HTMLDivElement>(null);
  const closed = useRef<HTMLParagraphElement>(null);
  const sent = useRef<Sent | null>(null);
  /** What an export or a paste put in the boxes, and whether it was a paste on this page (which says so in its own words). */
  const filled = useRef<Words | null>(null);
  const [pasted, setPasted] = useState(false);
  const looked = useRef<"no" | "asked" | "answered">("no");
  const button = t("Have them text me");

  useEffect(() => {
    const was = kept();

    if (was) {
      sent.current = was.sent;
      filled.current = was.filled;
      setPasted(was.pasted === true);
      setStart(was.words);

      if (was.filled) setExported(was.sent ? "sent" : "unsent");
    }

    // Back from the chat by the browser's own button, on the page as it was left: it can be sent again.
    const shown = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    addEventListener("pageshow", shown);

    return () => removeEventListener("pageshow", shown);
  }, []);

  useEffect(() => {
    if (!handed) return;
    let gone = false;
    void wordsFrom(handed).then((read) => {
      if (gone) return;

      // "From your export" is said of a name only when it came from one.
      if ("young" in read) return setNo({ error: "refused", reason: "minor", early: true, who: handed.pasted ? undefined : read.young });

      const was = kept();
      const same = Boolean(was && read.isIts(was.words.name));
      // A paste adds to what is in the boxes (a chat after a card); an export's character takes them over.
      const over = was && handed.pasted ? pastedOver(was, read.words, same) : { words: was ? filledOver(was, read.words, same) : read.words, filled: read.words };
      const words = over.words;
      filled.current = over.filled;
      setPasted(handed.pasted === true);
      // Before they've touched a box: the export reader's own copy went as it was read.
      keep({ words, sent: sent.current, filled: over.filled, pasted: handed.pasted === true });
      setStart(words);
      // Of the same character, some of it may have been: their own words, before they went to fetch the rest.
      setExported(sent.current && read.isIts(sent.current.words.name) ? "sent" : "unsent");
    });

    return () => {
      gone = true;
    };
  }, [handed]);

  // They're at the button, and all of it is above: the help comes first, then the box to change, once the help is closed,
  // or the notice when that's all there is (a phone was left looking at the footer).
  useEffect(() => {
    const box = no?.field && form.current?.elements.namedItem(no.field);
    const first = help ? helpBox.current : (closed.current ?? box);

    if (first instanceof HTMLElement) first.focus();
  }, [no, help]);

  /** The help goes, and the focus stays on the page: at the top of the form, or on the notice when that's all there is. A box to change takes it from there. */
  function closeHelp() {
    setHelp(null);
    (form.current ?? closed.current)?.focus();
  }

  const keepWords = (words: Words) => keep({ words, sent: sent.current, filled: filled.current, pasted });

  function refuse(why: No) {
    // Closed for somebody under 18, nothing they wrote stays here either.
    if (why.error === "adults_only") keep(null);
    setNo(why);
  }

  /** As they start: whether they can finish at all, and the session the character will be theirs by. */
  async function look() {
    if (looked.current !== "no") return;
    looked.current = "asked";
    // SAFETY: our own route's answer (app/api/characters/bring/route.ts), or null.
    const said: { stop: No | null } | null = await fetch(BRING, { headers }).then(okJson, () => null);

    if (!said) return;
    looked.current = "answered";

    if (said.stop) refuse({ ...said.stop, early: true });
  }

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;
    const words = wordsIn(e.currentTarget);
    // "file" is an export's character. One pasted on this page came by the page's own door.
    const door = exported && !pasted ? "file" : from === CAI_SOURCE ? "cai" : "other";
    sent.current = toSend(words, sent.current);
    keepWords(words);
    setExported(exported && "sent");
    setBusy(true);
    setNo(null);
    setHelp(null);

    const r = await requestJson(
      BRING,
      { ...words, key: sent.current.id, age: Number(words.age), pronouns: words.pronouns || undefined, attest: true, over_18: true, seen: looked.current === "answered", from: door },
      "POST",
      { timeoutMs: TIMEOUT_MS, headers },
    ).catch(() => null);

    if (r?.ok) {
      // Come back to later, the form starts blank: these words have their character.
      keep(null);
      queueEvent("bring_sent", { from: door, left_off: words.left_off !== "", call_you: words.call_you !== "" });
      trackConversion("character_created", { open_to_dates: false, brought: true });
      // A whole page, so everything around the chat knows who they are now. The button stays as it is until it's here.
      location.assign(String(r.data.href));

      return;
    }

    // SAFETY: the same route's refusal, or some other answer: any of it may be missing.
    const why = r?.data as Partial<No> | undefined;
    const crisis = crisisFrom(r?.data);
    setBusy(false);
    setHelp(crisis);
    refuse({ error: why?.error ?? "network", message: why?.message, field: why?.field, reason: why?.reason });

    // Never what somebody in a crisis or under 18 came up against.
    if (!crisis && why?.error !== "adults_only" && why?.reason !== "minor") queueEvent("bring_refused", { from: door, reason: why?.reason ?? why?.error ?? "network", field: why?.field ?? null });
  }

  /** The server's own words for it, or the form's where the server has given none. */
  const sayWhy = (n: No) =>
    n.message ??
    (n.reason === "minor"
      ? n.who
        ? t("{name}, from your export, reads as somebody under 18. Every character here is an adult, so we can't bring them in.", { name: n.who })
        : t("This reads as somebody under 18. Every character here is an adult, so we can't bring them in.")
      : t("That didn't go through. Check your connection, then press the button again: nothing gets made twice."));

  const helped = help && (
    <div className="bring-help" tabIndex={-1} ref={helpBox}>
      <CrisisNotice resources={help} onClose={closeHelp} />
    </div>
  );

  if (no?.error === "adults_only") {
    return (
      <>
        {helped}
        <p className="notice bring-closed" role="alert" tabIndex={-1} ref={closed}>
          {linkSafety(sayWhy(no))}
        </p>
      </>
    );
  }

  const box = (name: Box, hint?: string) => ({
    id: `bring-${name}`,
    name,
    defaultValue: start[name],
    "aria-invalid": no?.field === name || undefined,
    "aria-describedby": [hint, no?.field === name && "bring-why"].filter(Boolean).join(" ") || undefined,
  });

  const why = (name: Box) =>
    no?.field === name && (
      <p className="error" role="alert" id="bring-why">
        {sayWhy(no)}
      </p>
    );

  const whyNot = no && !no.field && (
    <p className="error" role="alert">
      {sayWhy(no)} {(no.error === "replies" || no.error === "characters") && <Link href={signinHere()}>{t("Make a free account")}</Link>}
    </p>
  );

  return (
    <form
      ref={form}
      // Filled in for them, the boxes start over with those words.
      key={JSON.stringify(start)}
      className="guest-form bring-form"
      // Its name is the page's heading (./page.tsx). It takes the focus from the help above it (closeHelp).
      aria-labelledby="bring-title"
      tabIndex={-1}
      // Pressed before this script runs, the form sends nothing: what they wrote never lands in an address.
      method="dialog"
      // The words are kept here (keep), so the browser needn't put half of them back by itself.
      autoComplete="off"
      onSubmit={(e) => void send(e)}
      onChange={(e) => keepWords(wordsIn(e.currentTarget))}
      onFocusCapture={() => void look()}
    >
      {helped}
      {no?.early && whyNot}
      {exported === "unsent" && (
        <p className="muted small" role="status">
          {pasted
            ? t("From what you pasted. Read it over, then press “{button}” at the end. Nothing has been sent yet.", { button })
            : t("From your export. Read it over, then press “{button}” at the end. Nothing has been sent yet.", { button })}
        </p>
      )}
      <div className="bring-who">
        <label htmlFor="bring-name">{t("Their name")}</label>
        <input {...box("name")} type="text" required maxLength={80} autoCapitalize="words" />
        <label htmlFor="bring-age">{t("Age")}</label>
        <input {...box("age")} type="number" inputMode="numeric" required min={18} max={1000} />
      </div>
      {why("name")}
      <Pronouns given={start.pronouns} onLetGo={() => form.current && keepWords(wordsIn(form.current))} />
      <label htmlFor="bring-who">{t("Who are they?")}</label>
      <Lines {...box("who")} minLength={WHO_MIN} maxLength={WHO_MAX} placeholder={t("Runs a night bakery. Pretends not to like anybody.")} />
      {why("who")}
      <label htmlFor="bring-left_off">{t("Where did you two leave off?")}</label>
      <Lines {...box("left_off", "bring-hint")} maxLength={LEFT_OFF_MAX} placeholder={t("He burned the last tray and blamed the oven. I said he owed me a croissant.")} />
      <p className="muted small" id="bring-hint">
        {t("One thing that happened is plenty. What you write here is all they'll know.")}
      </p>
      {why("left_off")}
      <label htmlFor="bring-call_you">{t("What they call you (optional)")}</label>
      <input {...box("call_you")} type="text" maxLength={CALL_YOU_MAX} />
      {why("call_you")}
      <label className="check">
        <input type="checkbox" name="adult" required />
        <span>{t("I'm 18 or older. They're my own character: a fictional adult, not a real person.")}</span>
      </label>
      {!no?.early && whyNot}
      <p className="cta-row">
        <button type="submit" aria-disabled={busy} data-track="bring-send">
          {busy ? t("Opening your chat…") : button}
        </button>
      </p>
    </form>
  );
}
