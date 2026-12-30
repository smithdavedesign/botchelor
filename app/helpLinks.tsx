import type { ReactNode } from "react";

/** Each helpline's site, by the name every language gives it (lib/crisis.ts CRISIS_RESOURCES, lib/help-lines.ts, lib/rules.ts CRISIS_LINKS). */
const SITES = new Map([
  ["988 Suicide & Crisis Lifeline", "https://988lifeline.org"],
  ["Samaritans", "https://www.samaritans.org"],
  ["findahelpline.com", "https://findahelpline.com"],
]);

/** Those names, and phone numbers: "988", "116 123", "0120-279-338", "#8891". Fewer than three digits are an hour, or a key to press. */
const LINKED = /(988 Suicide & Crisis Lifeline|Samaritans|findahelpline\.com|#?\d(?:[ -]?\d){2,})/;

/** Numbers to write to (lib/help-lines.ts, lib/crisis.ts): five are texted a word, one is on WhatsApp, and Korea's takes a call from a mobile only behind an area code. */
const WRITTEN_TO = new Map([
  // The crisis text lines a second pause names (lib/crisis.ts CRISIS_RESOURCES_AGAIN): each is texted a word.
  ["741741", "sms:741741?&body=HOME"],
  ["85258", "sms:85258?&body=SHOUT"],
  ["50808", "sms:50808?&body=HELLO"],
  ["88788", "sms:88788?&body=START"],
  ["64673", "sms:64673?&body=HOPE"],
  ["08111-129-129", "https://wa.me/628111129129"],
  ["1388", "sms:1388"],
]);

/** A sentence that says who to call, in any language: each number is a link that calls it or writes to it, each name one to its site. */
export const helpLinks = (text: string): ReactNode[] =>
  text.split(LINKED).map((part, i) => {
    if (i % 2 === 0) return part;

    const site = SITES.get(part);

    return site ? (
      <a key={i} href={site} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      <a key={i} className="nowrap" href={WRITTEN_TO.get(part) ?? `tel:${encodeURIComponent(part.replace(/[^\d#]/g, ""))}`}>
        {part}
      </a>
    );
  });
