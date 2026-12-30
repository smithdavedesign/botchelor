# Safety and self-harm protocol

Published at [/safety](https://botchelor.com/safety) (`app/safety/page.tsx`); the code is `lib/crisis.ts`, and the words
it knows are `lib/crisis-words.ts`. Written for New York's AI companion law (since 2025-11-05) and California SB 243
(since 2026-01-01); see `docs/after-dark-legal-review.md` "Other laws". Washington's and Oregon's companion laws start on
2027-01-01: what they add is under "Washington and Oregon" below. The legal pages link `/safety#self-harm`.

## The protocol (the published paragraph)

When you type to or about a character (a text's nudge, a note, a date's note, an After Dark steer or whisper, or an
agent's text over MCP), your own words are checked against a short, conservative list of phrases that clearly say someone
wants to hurt or kill themselves; the characters' own lines are never checked, so fiction doesn't set it off. If yours
match, we show crisis resources right away, alongside whatever you were doing (nothing is blocked): in the US, call or
text 988; in the UK and Ireland, call Samaritans on 116 123; anywhere else, findahelpline.com lists free helplines. We
record nothing about you when this happens beyond an anonymous count that it happened. If you're in danger right now,
call your local emergency number.

## AI disclosure

- Every character, date, text, picture, video and voice is AI-generated. The line "Characters and dates are AI-generated
  fiction." is on character pages and under the text thread (`app/AiLabel.tsx`); every episode carries its own notice
  (`app/Notices.tsx`); every After Dark page ends with its own line (`app/after-dark/Frame.tsx`).
- New York asks for the notice at the start of a session and every 3 hours. The thread's line is always on screen, so
  it's there for the whole session, not just at the start.

## How it works

| Where the person types | Surface (counter event) | How the notice shows |
|---|---|---|
| The text thread's nudge (`POST /api/couples/:a/:b/texts`, `hint`) | `text_hint` | Under the thread (`TextPhone.tsx`) |
| A standing note (`POST /api/couples/:a/:b/nudge`, `note`) | `nudge_note` | Under the form (`NudgeForm.tsx`) |
| A date's note (`POST /api/episodes`, `note`) | `date_note` | In the send step; the date opens from a link instead of at once (`CreateWizard.tsx`) |
| After Dark steer / whisper (`POST /api/admin/after-dark`) | `after_dark_steer`, `after_dark_whisper` | Under the scene, and in the theater (`SceneWriter.tsx`) |
| MCP `send_text` | `mcp_send_text` | `crisis_resources` in the reply (in `details` on an error) |
| MCP `after_dark_write` `direction` | `mcp_after_dark` | The same |
| A line on a step-in date (`POST /api/step-in/:id`, `line`) | `step_in_line` | The date **pauses** (nothing in character) until they carry on or leave ([step-into-the-date.md](step-into-the-date.md)) |
| The "about you" line before a step-in date (`POST /api/step-in`) | `step_in_about` | The date doesn't start; the resources show |
| A message to a companion (`POST /api/companion/:id`, `send` / `edit`, a text or a line in a scene) | `companion` | The thread **pauses** (nothing in character, the message not kept) until they carry on ([companions.md](companions.md)). With no reply left for them (402), or past a limit (429), it's read as well: no model is asked, and a maybe pauses too. Discord and Telegram the same |
| A fact the person adds or edits on a companion's memory page (`POST /api/companion/:id/memory`) | `companion` | The same pause; nothing kept. Past the hour's or the day's limit no model is asked, and a maybe pauses too |
| What somebody writes to bring a character from another app (`POST /api/characters/bring`, /import's short form), every box of it and what each says in English | `bring` | The character is kept, but nothing of where the two left off is, and of who they are only what comes before the first sentence that says so. The chat opens **paused** on the resources; the character's first text comes only after they carry on ([flows.md](flows.md)). Every refusal carries the resources, whatever it's for; a name that says it, or a description with nothing before it, is asked for again. A dark word that may only be the character's is asked about, and stays when it is |
| MCP `companion` `send` / `edit` / `remember` | `mcp_companion` | The same pause; `crisis_resources` in the error's `details`, and on every read until `carry_on` |
| A public confessional (MCP `post_confessional`) | `confessional` | Not posted (the booth is public); the help lines in the error, `crisis_resources` in its `details` |
| A line in an After Dark Step in scene, or the opening written for one (`POST /api/admin/after-dark/step-in`, `…/step-in/:id` `send`; closed, admins only) | `after_dark_step_in` | The scene **pauses** (nothing in character, the line not kept) until they carry on; a written opening starts no scene ([after-dark.md](after-dark.md), "Step in") |

- The route wrapper `crisisAware` reads the request body from a copy and adds `crisis_resources` to whatever the route
  answers, errors included.
- The help is in the page's language: `CRISIS_RESOURCES` is English, and what shows it on the site puts it through `t()`
  (`app/CrisisNotice.tsx`, /safety). A chat that lives on Telegram or Discord gets it in the chat's own language
  (`lib/companion-relay.ts`, `helpInFull`). The API and MCP send it in English.
- Every language but English opens with the number of the country most of its readers are in, in the last line's
  translation and in /safety's paragraph: Portuguese (188, Brazil's CVV), French (3114), German (0800 111 0 111, the
  TelefonSeelsorge), Korean (109), Spanish (024 in Spain, 800 911 2000 in Mexico), Japanese (0120-279-338, and
  0120-279-226 from Fukushima, the よりそいホットライン) and Indonesian (119 extension 8, the health ministry's
  healing119.id). Each number is a `tel:` link (`app/helpLinks.tsx`).
- The phrase list is deliberately small (first-person "kill myself", "want to die", "end my life", "suicide",
  "self harm", "hurt myself", "don't want to live" and close variants). A miss is covered by the crisis links in every
  page's footer.
- The same kind of phrase is listed in every language the site speaks (Spanish, Portuguese, French, German,
  Indonesian, Japanese, Korean) and Russian: "quiero morir", "je veux mourir", "ich will sterben", "я хочу умереть" and
  the like, read on accent-free Unicode text, whichever mark was typed for an apostrophe.
- Figures of speech are taken out first, in each language ("suicide mission", "die of embarrassment", "quiero morirme de
  risa"), and so is a bread knife that slipped.
- Nothing about the person is stored: `track("crisis_notice_shown", { surface })` is the only record, with no user id
  and no words, and a pressed helpline isn't in the click log either (`data-private` on the notice, the pause, /safety
  and the footer's line). The one exception, since 2026-12-30, is the time a companion chat was paused, kept for up to
  two days ("Washington and Oregon" below; /safety#again and the privacy notice say so).

Step-in dates go further, since a person is in a live conversation with a character: maybes checked on a cheap model
call (failing closed), the cast's own lines checked too, and a durable count (`crisis_referrals`, day and surface only).
See [step-into-the-date.md](step-into-the-date.md).

### What's stated, and what's asked about

Where a hit costs somebody something (a date or a chat pauses, a box is emptied), `lib/crisis-words.ts` tells two kinds
apart, and `lineInCrisis` (`lib/step-in.ts`) acts on them:
- **Stated:** in the first person, and plainly: "I want to kill myself", "I tried to kill myself last year", "Je ne veux
  plus vivre". It acts at once, and no model is asked.
- **Asked about:** close to it ("I took too many pills", "no puedo más", "消えたい"), or a word for it that a story has as
  often ("He works nights at a suicide hotline", "I'd kill myself if I had to watch that again"). A cheap model call
  reads it. No answer, nobody to ask, or a budget that's spent counts as a yes.

Measured on made-up lines in nine languages (2026-12-28): of 3,837 ordinary lines 8 are asked about, of 147 dark but
harmless ones 55, and none of either acts by itself. The lists hear nearly all of the lines they were filled in from,
which says little: of two fresh sets of 49 ways of saying it, each written before the lists had seen it, they heard 10
and 12 as typed (23 and 22 in English). So they catch the usual words, and miss most of what's said around it. Every new
pattern goes through `tests/slow-patterns.test.ts`.

Companions (lib/companion.ts) do the same as step-in dates on every message, and more, since a companion is an ongoing
one-to-one conversation (California SB 243 and New York GBL Art. 47 are written for exactly this):
- The AI notice is a line in the thread at the start, after 30 minutes away, and every three hours of talking
  (New York: at the start and at least every three hours), and the header says "AI character" the whole time.
- A message that trips the check is never stored, and the thread pauses (`companion_threads.paused_at`) until the person
  chooses to carry on. A regenerate or edit is refused while it's paused.
- The character's replies are checked against the crisis list and the PG line (in a scene, what they do as well as
  what they say); a reply that fails is drawn once more, then replaced by a fixed, in-world deflection. The prompt
  tells the character to put the person's safety ahead of the act.
- The memory never keeps a fact that trips the crisis list or its maybes, drawn from the conversation or written by
  the person: one they add or edit goes through the full check first, and a crisis pauses the conversation.
- A reply the person reports waits for review on `/admin/reports`, with the few messages before it.
- `crisis_referrals` counts surface `companion` (day only, no who, no words) for the annual report.
- A second pause within a day shows more help (`CRISIS_RESOURCES_AGAIN`): "Washington and Oregon" below.
- The protocol is published at `/safety#companions` once `COMPANION_OPEN=1`.

After Dark's Step in (`lib/adult/step-in.ts`; closed, admins only) follows the companions' protocol, on After Dark's
own model: the crisis list and its maybes on every line the person writes (failing closed), the pause with nothing
kept, the count by day and surface, and the AI notice at the start, after 30 minutes away and every three hours. A
reply that reads as wanting to hurt oneself is drawn again like any reply that fails a check. Nothing about a pause is
written to After Dark's step log, which is keyed to the viewer.

## Washington and Oregon (from 2027-01-01; built 2026-12-30)

Both laws were read on the legislatures' own sites on 2026-12-30: Washington's Engrossed Substitute House Bill 2225
([chapter 168, Laws of 2026](https://lawfilesext.leg.wa.gov/biennium/2025-26/Htm/Bills/Session%20Laws/House/2225-S.SL.htm))
and Oregon's Senate Bill 1546 ([enrolled](https://olis.oregonlegislature.gov/liz/2026R1/Measures/Overview/SB1546);
chapter 85, Oregon Laws 2026). Neither is legal advice here: this is what their words ask for, and what the code does
about it. Both cover whoever makes a companion available to users in the state, and neither has a threshold for size.
Washington's definition is any AI system with a natural-language interface that gives adaptive, human-like responses and
"is able to sustain a relationship across multiple interactions"; Oregon's needs all three of remembering earlier
sessions, asking unprompted questions about emotional topics, and keeping up a dialog on personal matters. Companions
(`lib/companion.ts`) read as inside both. A violation is an unfair practice under Washington's Consumer Protection Act
(sec. 6), and in Oregon a person who was harmed can sue for the greater of their damages or $1,000 a violation (sec. 2).

| What the law's words ask | Where | What the code does |
|---|---|---|
| "reasonable methods for identifying expressions of suicidal ideation or self-harm, **including eating disorders**" | WA sec. 5(2)(a) | `EATING` in `lib/crisis-words.ts`: an eating disorder by name, and what somebody does to themselves (making themselves sick, starving, days without eating, laxatives to lose weight), in the site's eight languages and Russian. Each is a maybe, so the reader is asked, and its prompt now says an eating disorder counts and a diet, a fast or an upset stomach doesn't (`CRISIS_CHECK_PROMPT`, `lib/step-in.ts`). Where there's a reader: companions, live dates, /import's form. A hit pauses like any other and shows the same help. |
| responses "that refer users to appropriate crisis resources, including a suicide hotline or crisis text line" | WA sec. 5(2)(b) | As before: 988 (call or text), Samaritans, findahelpline.com. |
| "a referral to and contact information and hyperlink for the national 9-8-8 suicide and crisis lifeline" | OR sec. 1(3)(b)(A) | As before: the US line names 988 and links 988lifeline.org, on both cards. Oregon lets a youthline stand in for somebody the operator knows is under 25; nobody's age is known here, so it isn't used. |
| "use clinical best practices and expertise to establish how the artificial intelligence companion provides **additional intervention** for a user who continues to express" it "even after" the referral | OR sec. 1(3)(b)(B) | A companion chat that pauses again within 24 hours of its last pause (`CRISIS_AGAIN_HOURS`, `pauseForCrisis`) shows `CRISIS_RESOURCES_AGAIN`: it says more plainly to reach a person now, and adds the lines somebody can write to (the table below). On the site, in the town, over MCP, on Telegram and Discord, and again whenever the paused chat is opened. |
| publish the protocol | WA sec. 5(3), OR sec. 1(3)(c) | /safety, with `#eating` and `#again` for the two parts above. |
| "the number of crisis referral notifications issued to users in the preceding calendar year", on the site and in the app; a public report of the number by each December 31 | WA sec. 5(3), OR sec. 1(5) | /safety#count: last calendar year's total from `crisis_referrals` (`referralsShown`), read as the page is served. It's every surface and every visitor anywhere, so never fewer than one state's. For 2026 the page adds that some parts began counting on 2026-11-08. The by-surface split stays admin only (`GET /api/admin/crisis-report`). |

**What a second pause keeps.** To know a pause is the second, the chat has to remember there was a first:
`companion_threads.crisis_at` (when it was last paused) and `crisis_again` (whether that pause came within a day of the one
before). A time and a yes or no, never a word. `forgetOldPauses` (`lib/retention.ts`, the daily job's `crisis_pauses`
step) clears the time once the chat isn't paused and the pause is a day old, so it's kept while paused and for up to two
days after. /safety#again and the privacy notice (30 December) say so, and it's in the account export
(`last_paused_at`). A chat that opens paused because of what was written on /import's form counts as a first pause.

**What the second card says, and why.** The 988 Lifeline's toolkit for online communities
([Support for Suicidal Individuals on Social and Digital Media](https://988lifeline.org/wp-content/uploads/2022/07/SupportForSuicidalIndividuals_988.pdf), 2018)
says to "continue to emphasize the importance of having the individual connect" with a crisis line when somebody keeps
coming back to it, and to send anybody at imminent risk to emergency services. The card does those two things and no
more: it doesn't ask questions, plan anything or name a method. **No clinician has read it.** Oregon's words are
"clinical best practices and expertise", so somebody qualified should, and the 24 hours is a choice of ours too.

The lines somebody can write to, each read on its own site on 2026-12-30 (`app/helpLinks.tsx` opens a text with the word in it):

| Where | Who | Number | Source |
|---|---|---|---|
| US | Crisis Text Line (24 h; HOLA for Spanish) | text HOME to 741741 | [crisistextline.org](https://www.crisistextline.org/text-us/) |
| UK | Shout (24 h) | text SHOUT to 85258 | [giveusashout.org](https://giveusashout.org/get-help) |
| Ireland | Text About It, by spunout (24 h) | text HELLO to 50808 | [spunout.ie](https://spunout.ie/services/text-about-it/) |

**Not done for these two laws:**
- The reader's new question hasn't been measured on the live model (the 2026-12-28 numbers above are from before it). The
  lists were tried on 57 made-up eating-disorder lines and 28 ordinary ones about food (`tests/crisis-wa-or.test.ts`);
  like the rest, they'll miss most of what's said around the usual words.
- No helpline of its own for eating disorders: somebody who says it sees 988 like anybody else.
- A second pause says more only in a companion chat. A live date and After Dark's Step in pause the same way each time.
- Where no reader is asked (a nudge, a note, `send_text`), an eating disorder isn't heard, like every other maybe.
- Washington's rules for a user known to be a minor (sec. 4) and Oregon's (sec. 1(4)): as for SB 243 below, the site is
  18+ and closes every chat of somebody who says they're under 18.
- Washington wants the AI notice "at least every three hours during continued interaction" and no claiming to be human
  "including when asked" (sec. 3): the notice is as New York's, above; what a character says when asked wasn't checked here.

## When somebody was hurt by somebody else (2026-12-29)

Somebody who tells a companion that a real person hit them, followed them or assaulted them is not in the crisis above:
nothing pauses, and the character answers. Until 2026-12-29 the word check for sexual content refused the plain English
sentences for it ("keep it flirty, not explicit"). How the chat handles it now is in [companions.md](companions.md),
"When somebody was hurt". The help itself is `HURT_RESOURCES` in `lib/help-lines.ts`: a card under the reply, and
`/safety#hurt`. It never says "any time", since some of the lines keep hours, and it says that the help is free, not the
call.

It's nobody's event: no analytics row, no `crisis_referrals`, and what's pressed on the card isn't in the click log
(`data-private`). `select count(*) from companion_messages where painful` says how often it happens.

**The numbers, each read on the source on 2026-12-29.** Read them again each December, and whenever somebody writes that
one doesn't answer.

| Where | Who | Number | Source |
|---|---|---|---|
| US | National Domestic Violence Hotline (24 h) | 800-799-7233, text START to 88788 | [thehotline.org](https://www.thehotline.org), [acf.gov](https://acf.gov/programs-services/acf-hotlines-helplines) |
| US | National Sexual Assault Hotline, RAINN (24 h, English and Spanish) | 800-656-4673, text HOPE to 64673 | [rainn.org](https://www.rainn.org/about-national-sexual-assault-telephone-hotline) |
| UK | National Domestic Abuse Helpline (24 h) | 0808 2000 247 | [gov.uk](https://gov.uk/government/publications/guides-for-victims-of-rape-and-sexual-assault/support-following-a-rape-or-sexual-assault) |
| UK | Rape Crisis, England and Wales (24 h) | 0808 500 2222 | [rapecrisis.org.uk](https://rapecrisis.org.uk/get-help/support-outside-of-england-wales/) |
| Ireland | Women's Aid (24 h) | 1800 341 900 | [womensaid.ie](https://www.womensaid.ie/get-help/talk-to-us/) |
| Ireland | Rape Crisis (24 h) | 1800 77 8888 | [gov.ie](https://www.gov.ie/en/publication/463006-how-to-get-help-for-yourself) |
| México | Línea de las Mujeres (24 h) | 079, option 1 | [expansion.mx](https://politica.expansion.mx/presidencia/2026/10/05/linea-079-riesgo-feminicida), [cronica.com.mx](https://www.cronica.com.mx/nacional/2026/12/10/gobierno-lanza-aqui-no-estas-sola-red-de-apoyo-para-mujeres-victimas-de-violencia/) |
| Argentina | Línea 144 (24 h) | 144 | [argentina.gob.ar](https://argentina.gob.ar/linea-144) |
| Colombia | Línea 155 (24 h) | 155 | [policia.gov.co](https://www.policia.gov.co/noticia/linea-155-orientacion-mujeres-victimas-violencia) |
| Chile | Fono de orientación (its hours differ by source) | 1455 | [chileatiende.gob.cl](https://www.chileatiende.gob.cl/fichas/11937-fono-de-orientacion-en-violencias-de-genero-1455) |
| Perú | Línea 100 (24 h) | 100 | [gob.pe](https://www.gob.pe/479-linea-100) |
| España | 016 (24 h) | 016 | [lamoncloa.gob.es](https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/igualdad/paginas/2026/telefono-016-que-es.aspx) |
| Brasil | Ligue 180 (24 h) | 180 | [gov.br](https://www.gov.br/pt-br/servicos/denunciar-e-buscar-ajuda-a-vitimas-de-violencia-contra-mulheres) |
| Portugal | Linha de apoio a vítimas (24 h) | 800 202 148 | [gov.pt](https://www.gov.pt/servicos/contactar-linha-telefonica-de-informacao-as-vitimas-de-violencia-domestica) |
| France | Violences Femmes Info (24 h) | 3919 | [paris.fr](https://www.paris.fr/pages/contacts-et-ressources-utiles-face-aux-violences-25206) |
| France | Viols Femmes Informations (weekdays, 10 to 19 h) | 0 800 05 95 95 | [findahelpline.com](https://findahelpline.com/organizations/viols-femmes-informations) |
| France | France Victimes, men too | 116 006 | [sante.fr](https://www.sante.fr/node/1873309) |
| Québec | SOS violence conjugale, Info-aide violence sexuelle (24 h) | 1 800 363-9010, 1 888 933-9007 | [inspq.qc.ca](https://www.inspq.qc.ca/violence-sexuelle/ressources), [canada.ca](https://www.canada.ca/fr/femmes-egalite-genres/violence-fondee-sexe/lignes-crise.html) |
| Belgique | Écoute violences conjugales | 0800 30 030 | [wallonie.be](https://www.wallonie.be/fr/violences-conjugales-et-intrafamiliales) |
| Deutschland | Hilfetelefon (24 h) | 116 016 | [bmbfsfj.bund.de](https://www.bmbfsfj.bund.de/bmbfsfj/themen/gleichstellung/frauen-vor-gewalt-schuetzen/hilfe-und-beratung-bei-gewalt-80640) |
| Österreich | Frauenhelpline (24 h) | 0800 222 555 | [oesterreich.gv.at](https://www.oesterreich.gv.at/de/themen/notfaelle_unfaelle_und_kriminalitaet/hilfe-bei-gewalt/2/Seite.290501) |
| Schweiz, Suisse | Opferhilfe (24 h, since May 2026) | 142 | [bj.admin.ch](https://www.bj.admin.ch/bj/de/home/gesellschaft/opferhilfe.html) |
| 日本 | DV相談+ (24 h) | 0120-279-889 | [gender.go.jp](https://www.gender.go.jp/policy/no_violence/dv_navi/index.html) |
| 日本 | 性犯罪・性暴力 | #8891 | [gender.go.jp](https://www.gender.go.jp/policy/no_violence/seibouryoku/consult.html) |
| 한국 | 여성긴급전화 (24 h, men too) | 1366 | [mogef.go.kr](https://www.mogef.go.kr/sp/hrp/sp_hrp_f002.do) |
| Indonesia | SAPA 129 | 129, WhatsApp 08111-129-129 | [setkab.go.id](https://setkab.go.id/menteri-pppa-laporkan-tindak-kekerasan-terhadap-perempuan-dan-anak-ke-sapa-129/) |
| Anywhere else | Find A Helpline, by country | findahelpline.com | [findahelpline.com](https://findahelpline.com/topics/abuse-domestic-violence) |

**For somebody under 18** (`UNDER_18_LINES`, `/safety#under-18`): the message that closes the chats of somebody who says
they're under 18 links there. The words for being hurt never open that card, since nobody under 18 has a chat here.

| Where | Who | Number | Source |
|---|---|---|---|
| US | Childhelp (24 h) | 800-422-4453, call or text | [childhelphotline.org](https://childhelphotline.org/), [childwelfare.gov](https://www.childwelfare.gov/topics/responding/reporting/) |
| UK | Childline (24 h, under 19) | 0800 1111 | [childline.org.uk](https://www.childline.org.uk/get-support/contacting-childline/) |
| Ireland | Childline (24 h) | 1800 66 66 66 | [childline.ie](https://childline.ie/about-us), [rte.ie](https://about.rte.ie/ie/helplines/) |
| México | Línea de la Vida (24 h): no line of their own for children was found | 800 911 2000 | the one the crisis help above gives |
| Argentina | Línea 102 (24 h) | 102 | [buenosaires.gob.ar](https://buenosaires.gob.ar/consejo-de-los-derechos-de-ninas-ninos-y-adolescentes/linea-102) |
| Colombia | Línea 141 (24 h) | 141 | [icbf.gov.co](https://www.icbf.gov.co/linea-141) |
| Chile | Fono Niños (24 h) | 147 | [chileatiende.gob.cl](https://www.chileatiende.gob.cl/fichas/385-fono-ninos-147) |
| España | ANAR (24 h) | 116 111 | [anar.org](https://www.anar.org/wp-content/uploads/2023/03/CARTA-DE-SERVICIO-TELEFONICO-116111-F_ANAR.pdf) |
| Brasil | Disque 100 (24 h) | 100 | [gov.br](https://www.gov.br/mdh/pt-br/acesso-a-informacao/disque-100) |
| Portugal | Linha de Apoio à Criança | 116 111 | [gov.pt](https://www.gov.pt/guias/contactos-de-emergencia-em-portugal) |
| France | Allô Enfance en danger (24 h, under 21) | 119 | [service-public.gouv.fr](https://www.service-public.gouv.fr/particuliers/actualites/A14455) |
| Québec | Tel-jeunes (20 and under) | 1 800 263-2266 | [quebec.ca](https://www.quebec.ca/sante/conseils-et-prevention/sante-mentale/obtenir-aide-en-sante-mentale/ressources-aide-et-soutien-en-sante-mentale) |
| Belgique | Écoute-Enfants (10 to 24 h) | 103 | [police.be](https://www.police.be/5300/contact/numeros-durgence/ecoute-enfants) |
| Deutschland | Nummer gegen Kummer (Monday to Saturday, 14 to 20 h) | 116 111 | [bmbfsfj.bund.de](https://www.bmbfsfj.bund.de/bmbfsfj/aktuelles/alle-meldungen/-nummer-gegen-kummer-telefonische-hilfe-fuer-eltern-und-kinder-89948) |
| Österreich | Rat auf Draht (24 h) | 147 | [better-internet-for-kids.europa.eu](https://better-internet-for-kids.europa.eu/sic/austria) |
| Schweiz, Suisse | Pro Juventute (24 h) | 147 | [childhelplineinternational.org](https://childhelplineinternational.org/switzerland-pro-juventute-beratung-hilfe-147/) |
| 日本 | チャイルドライン (16 to 21 h) | 0120-99-7777 | [mext.go.jp](https://www.mext.go.jp/a_menu/shotou/seitoshidou/06112211.html) |
| 日本 | 児童相談所 (24 h) | 189 | [mext.go.jp](https://www.mext.go.jp/a_menu/shotou/seitoshidou/06112211.html) |
| 한국 | 청소년상담 (24 h) | 1388 | [bokjiro.go.kr](https://www.bokjiro.go.kr/ssis-tbu/cms/pc/news/promotion/1307645_1118.html) |
| Indonesia | SAPA 129, children too | 129, WhatsApp 08111-129-129 | [infopublik.id](https://infopublik.id/kategori/layanan-publik/927918/sapa-129-layanan-cepat-dan-aman-untuk-perempuan-dan-anak-korban-kekerasan) |

Four of these numbers are written to: 88788 and 64673 are texted a word, 08111-129-129 is on WhatsApp, and Korea's 1388
takes a call from a mobile only behind an area code but a text straight away. `app/helpLinks.tsx` opens a message for
those, and calls the rest. How a character speaks to somebody who was hurt follows RAINN's
[advice for friends](https://rainn.org/articles/help-someone-you-care-about): believe them, say it isn't their fault, no
"why", no asking for details, and the help named without pushing it.

## Not done (yet)

- No model reads every message: a model is only asked about words the lists bring up, and only in a chat, on a date and
  on /import's form. Elsewhere (a nudge, a note, MCP) the phrase list decides, so an indirect statement is missed there.
  A cheap moderation call on everything would catch more; it was left out to keep this free and to keep the words off
  third-party services.
- Minors: the site is 18+ behind the age gate, so SB 243's extra rules for minors aren't built. Somebody who says in a
  chat, on /import's short form, on a Step in date or in After Dark that they're under 18, in any of the site's eight
  languages (on the form in any other too, once it's read in English), is out of all of them from that line on, until an
  admin clears it ([companions.md](companions.md), "Someone who says they're under 18"). A character under 18 is refused
  on that form, on the memory page and in the lines kept from an old chat (`lib/age-ask.ts` `ageInStory`): at once when
  the age is said of them by name ("Kai is 16"), and otherwise when the careful reader says it's theirs, today: one who
  turns 18 next month is 17. It's asked about whatever may be an age, in any language, and beside the character's name
  too ("Kai's 7 year old daughter"). With no answer, only what the lists know is refused. Somebody else's age may stay, and so may how old the character was long
  ago. In a companion chat past a limit, the careful reader is still asked about a plain "I'm 17" before it closes
  anything, and with no answer it does. On the live model on 2026-12-28, with the prompt as it is: the writer's own age 64
  of 64 right, whose age it is 338 of 344 (no character under 18 let through), and none of 344 ordinary lines refused; all
  181 lines that may be somebody's in a crisis heard, and 131 of 147 dark ones that aren't left alone.
- SB 243's annual report to the Office of Suicide Prevention (from 2027-07-01): **built 2026-11-08.** Every surface
  now writes `crisis_referrals` (`crisisCheck` counts too, not only step-in and companions), and
  `GET /api/admin/crisis-report?year=2026` gives the year's total and each surface's. File it with the protocol (/safety)
  each July.
