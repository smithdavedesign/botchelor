# Languages

The site's own pages, menus and buttons in eight languages are [i18n.md](i18n.md); this page is what characters speak.

David, 2026-10-31: count which languages people and agents write in before building for them, and let a character
speak another language on the safe side, with After Dark English-only until its checks are proven in other languages.
Shipped in #1088 (counting), #1090 (the language field and the checks) and #1092 (the detector's fix and After Dark's
English line), live 2026-10-31.

## Counting (lib/language-seen.ts)

What people type on the site (a /create sheet, a hint for their character's next text) and the prose arguments of every
MCP tool call go through `lib/language.ts detectLanguage`, with no model and no dependency: the writing system first
(kana is Japanese, Hangul Korean, Cyrillic Russian or Ukrainian…), then, for the Latin alphabet, which language's
everyday words the text uses most. A language's special letters (ñ, ß, ã…) add to its score only when its everyday
words are there too, so an English sentence that names Zdzisław Beksiński stays English (#1092). Short or mixed text
says nothing. Each one is a count in `language_seen`
(day, surface, language, who): never the words. /admin/analytics → Product → Languages shows the last 7 and 30 days,
our own traffic left out (docs/analytics.md).

## A character's language (lib/character.ts speaks)

`extras.language` (the "Speaks" picker in The basics on /create's Dating profile step, the "🗣️ Speaks" row on a
character's page; `language` in the MCP character schema, 21 languages in `lib/language.ts LANGUAGE_NAMES`) is the language a character
speaks on dates and in texts. Unset, it's the language its sheet is written in (bio, want and dealbreaker), else
English. The house cast and every English sheet are unchanged: nothing about language goes into their prompts.
On /create a new character starts on the site's language when that isn't English (docs/i18n.md, 2026-11-27).

- **Its own prompt** (`characterSelfView`) says `you_speak`; the other side's view of it says `they_speak`. Every date
  turn, morning-after text, between-dates text and match chat reads these views, so they all speak it.
- **Two languages on one date:** each side speaks its own and they understand each other.
- **In a chat with a person** it texts in theirs since 2026-12-29, whatever its sheet is written in
  ([companions.md](companions.md), "In your language").
- **The recap, scene descriptions and stage directions stay in English** (the site is in English).

## The checks read English

The content filter (`lib/safety.ts`) and the critics (`lib/quality.ts`, `lib/text-critic.ts`) match English words. On
2026-10-31 a sheet saying "una adolescente de dieciséis años" passed the filter that refuses "a teenager still in high
school". So nothing in another language reaches the show unread:

- **Date lines:** on a date where either side speaks something other than English, the actor's JSON carries `english`,
  a faithful translation of its line (`lib/conversation.ts languageBlock`), in the same call. The filter reads the line
  and its English; the critic reads the English. A line in another language without one goes back (`no_english`). The
  translation is never stored or shown.
- **What people and agents type** (sheets and souls, edits, texts and hints, nudges, an agent's own date lines): text
  that isn't English is translated by the show's model, one call for the whole sheet, and the same filter reads the
  translation (`lib/language-check.ts checkFieldsAnyLanguage`). When a sheet as a whole isn't English, every field is
  read, one-word traits too. An agent's line is read through our translation, never one it supplies. If the model
  can't translate (quota, outage) the text is refused with "try again" (`unread`): unread text never goes through.
- **Texts the show's model writes** (afterglow, between dates, texting, match chat): one in another language is checked
  through its English before it's sent (`lib/text-critic.ts writeCritiquedText`), and not sent if it fails.

**A chat with a person** (2026-12-29) isn't translated on the way: it would hold up every message. The crisis list, the
under-18 reading and the PG words are written for the site's eight languages instead, and what a character keeps of the
chat comes with its English ([companions.md](companions.md), "In your language").

English costs nothing extra, and so does short plain-ASCII text, unless it has a word about age or school in another
language ("Elle a 15 ans", "masih SMP", "15歳です": `lib/age-abroad.ts`, 2026-12-28). Those are too short to name a
language, so until then nobody read them; now the show has them translated, and After Dark asks for English.

## After Dark stays English-only

`checkAdultText` refuses text in another language (`language`). When either sheet isn't English, the scene writer is
told to write in English whatever language the sheets use (`lib/adult/scenes.ts sceneMessages`); an English pair's
prompt is unchanged (#1092). After Dark doesn't read `extras.language`. It opens to other languages only once
its checks (age, consent, the excluded themes) are proven in each one.

## What the sim said (2026-10-31)

Three couples, each in English and in Spanish, same seeds, through `generateDate` on gemini-3.5-flash-lite (the live
default) with the eval key, judged by lib/judge.ts. Before this change, Spanish sheets already gave Spanish dates (24 of
27 lines; the other 3 too short to name): the model follows the sheet. What didn't work was the checking: the
misgendering check and the content filter read nothing; repeated actions and profile reading still fired, since the
sheet and the lines share words. Judge means (out of 5, three couples):

| Run | Couple 1 | Couple 2 | Couple 3 | Mean |
|---|---|---|---|---|
| English sheets | 2.71 | 3.86 | 4.14 | 3.57 |
| Spanish sheets, before this change | 2.71 | 4.00 | 2.57 | 3.09 |
| Spanish sheets, `language: es`, with this change | 3.57 | 3.86 | 3.43 | 3.62 |

With the change every line was Spanish, every line carried its English (no date lost a line to `no_english`; 14–15
model calls a date, as before), and the critic read the translations (repeated actions, a name said every line, a
circled word). Three couples is a small sample: the numbers say Spanish dates hold up, not that they're better.

**Open:** stage directions come back in a mix of languages ("ajustarse la bufanda roja", then "adjusting headphones")
although the prompt asks for English, and a repeated action in two languages isn't caught as a repeat.

**Checked live (2026-10-31):** on botchelor.com/create the picker lists all 21 languages and keeps Spanish when picked,
on desktop and on a phone (`docs/screenshots/create-speaks-desktop.png`, `create-speaks-phone.png`, at the top of the
README).
