/**
 * The email that brings a character's text (2026-12-28; kind character_texted_you, lib/companion.ts postFromCharacter): it
 * reads like the text. Their name and first line as the subject, the lines as they were written, and one button to answer.
 * Until then it was the frame of every notice, "Something on Botchelor is waiting on you:", around the first line.
 *
 * A text whose words should stay off a locked phone's screen (its `notice`) says only that they texted: a subject is
 * read there too. In the language they read the site in (companion_prefs.locale), but for the character's own words.
 */
import type { T } from "./i18n/translate";
import { betweenLetters, escapeHtml } from "./text";

/** A text as an email tells it. */
export type EmailedText = {
  /** What the character is called, short (lib/names.ts shortName). */
  name: string;
  lines: readonly string[];
  /** Said in place of the lines, when those are private. */
  notice?: string;
  /** A photo came with it, to see on the site. */
  photo?: boolean;
  /** They asked for this one (lib/text-me.ts): it isn't one of the day's few emails nobody asked for (lib/email.ts). */
  asked?: boolean;
};

export type WrittenEmail = { subject: string; html: string; text: string };

/** A subject stays under 60 characters, which a phone's list of mail shows whole. */
const SUBJECT_MAX = 59;

/** Less of the first line than this says nothing. */
const LINE_MIN = 12;

/** Cut to `max` at a word, in any language: Japanese puts no space between them. One word longer than that is cut inside it. */
function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = 0;

  for (const { segment, index } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) {
    if (index + segment.length >= max) break;
    end = index + segment.length;
  }

  return `${text.slice(0, end || betweenLetters(text, max - 1)).replace(/[\s\p{P}]+$/u, "")}…`;
}

function subjectOf(t: T, text: EmailedText): string {
  const before = `${text.name}: `;
  const room = SUBJECT_MAX - before.length;

  if (text.notice || room < LINE_MIN) return t("{name} texted you", { name: text.name });

  return before + cutAtWord(text.lines[0].replace(/\s+/g, " ").trim(), room);
}

const small = (label: string, href: string) => `<a href="${escapeHtml(href)}" style="color:#6a5a6f">${escapeHtml(label)}</a>`;

export function textEmail(t: T, text: EmailedText, to: { answer: string; unsubscribe: string; settings: string }): WrittenEmail {
  const { name } = text;
  const photo = text.photo ? [`📷 ${t("There's a photo with this one, on the site.")}`] : [];
  const said = [...(text.notice ? [t(text.notice)] : text.lines), ...photo];
  const answer = t("Answer {name}", { name });
  const why = t("{name} is an AI character on Botchelor. You get these because you turned email on there.", { name });
  const [out, settings] = [t("Unsubscribe"), t("Settings")];

  return {
    subject: subjectOf(t, text),
    html:
      `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;color:#241022">` +
      `<p style="margin:0 0 10px;font-size:17px;font-weight:700;color:#c82f60">${escapeHtml(name)}</p>` +
      said.map((line) => `<p style="margin:0 0 10px;font-size:17px;line-height:1.45">${escapeHtml(line)}</p>`).join("") +
      `<p style="margin:20px 0 0"><a href="${escapeHtml(to.answer)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#c82f60;color:#ffffff;font-weight:700;text-decoration:none">${escapeHtml(answer)}</a></p>` +
      `<p style="margin:26px 0 0;font-size:13px;color:#6a5a6f">${escapeHtml(why)} ${small(out, to.unsubscribe)} · ${small(settings, to.settings)}</p></div>`,
    text: [`${name}:`, ...said, `${answer}: ${to.answer}`, why, `${out}: ${to.unsubscribe}`].join("\n\n"),
  };
}
