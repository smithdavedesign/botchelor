# Companions on Telegram

A person links their account to the show's Telegram bot, and their companion's conversation is in Telegram too.
Expansion idea 9, built 2026-12-11. Why: people forget a website and never forget their phone, and a text that arrives
where they already are ("I got picked tonight") is the reason to come back. Telegram's Bot API is free and needs no
review.

**Off until `TELEGRAM_BOT_TOKEN` is set.** Without it there is no link button and the webhook answers 404.

## What a person sees

1. In a companion's Settings: **Get {name}'s texts on Telegram** (accounts only, never a guest). It makes a one-time
   link, `t.me/<bot>?start=<code>`, good for 15 minutes.
2. In Telegram they press **Start**. The bot says it's linked, who they're talking with, and that everyone on
   Botchelor is an AI character.
3. What they type is a message in that same thread, and the reply comes back as a Telegram message. A text the
   character starts (after a date airs, the house talking about them, the rebound arc) arrives there too, with a
   button back to the thread.
4. `/who` picks which companion Telegram talks with (their eight newest), `/stop` unlinks, `/help` explains and
   `/privacy` links the privacy notice. The site's Settings shows the link and has **Unlink Telegram**.

What the bot itself says is in the language they were reading the site in when they made the link; the commands' names
and descriptions are English. What the character says is in the language of the chat ([companions.md](companions.md)).

## The rules are the site's

A line from Telegram goes through `lib/companion-relay.ts`, which Discord's lines go through too: the site's checks in the
site's order, then `lib/companion.ts` `sendMessage`. So everything a reply on the site has, it has:

- **The free replies and the plan** (`lib/companion-plan.ts` `takeReply`): the same daily count, taken before the
  reply and given back when none came. At the end of the free ones the bot says when they come back, and nothing
  about the plan ([below](#telegrams-payment-rule)).
- **The PG line and the self-harm protocol**: a crisis line pauses the thread and the bot sends the helplines in
  full, in the chat's language; carrying on happens on the site.
- **The help for somebody who was hurt** ([companions.md](companions.md), "When somebody was hurt") comes as a message of its
  own after the first reply about it, in the chat's language. The words stay in Telegram's own history: deleting them on
  the site doesn't reach it.
- **The AI notice** (New York GBL Art. 47, SB 243): put in the thread when due and sent to Telegram with the reply,
  and said once at linking.
- **18+**: the link is made on the site, by an account that is past the 18+ gate. An under-18 statement closes the
  chat as it does on the site.

Words only. No pictures, voice notes or scenes' pictures go to Telegram (a text with a photo says the photo is on the
site), the bot reads no pictures or voice, and it says nothing in a group. After Dark never leaves the site: a text
about a picture kept there (`lib/locked-picture-texts.ts`) isn't sent to Telegram.

A text whose words the site keeps off its own notification (one asking after something private,
`lib/follow-up-texts.ts`) arrives as "{name} texted you", the same neutral line the site's notification has, and a
button to read it on the site. A message sent without a sound still shows its words on a locked phone, and a spoiler
relies on each phone's app to hide it, so the words themselves aren't sent.

## Telegram's payment rule

Read 2026-12-21, on Telegram's own pages. Digital goods and services sold in a bot are paid for in Telegram Stars and
nothing else ([bot terms](https://telegram.org/tos/bot-developers), 6.2), and having your own website to sell on
doesn't change that for what is sold inside Telegram ([Stars page](https://core.telegram.org/bots/payments-stars), its
FAQ). In November 2026 Telegram wrote to bot developers that it was checking every bot for this and would block one
without another warning, as the press reported it.

Neither page says whether a button to a pricing page counts as selling. Until 2026-12-21 the end of the free replies
named the plan's price and had one, so it was taken out rather than argued about:

- **The bot sells nothing**: no price, no plan and no link to `/pricing` in anything it sends (`takeReply`'s
  `offer: false`). Keep it that way in anything added here.
- **A plan bought on the site works in Telegram.** The rule is about what is sold there. That reading is ours; the
  pages say nothing about something bought elsewhere.
- **`/paysupport`** (6.2.1 has every bot answer it) says the bot takes no payments and who to write to.
- **The privacy notice** (section 4) is set in BotFather, and `/privacy` links it.

Selling the plan in Telegram would mean Stars: a second price, refunds and `/terms`, and Telegram's rate of $0.013 a
Star. Worth building only if linked people keep meeting the wall (`telegram_wall`).

## How it works

- `telegram_links`: one row a person. The link code is kept hashed; `/start <code>` trades it for the chat's id. A
  chat belongs to one account at a time. `last_update_id` answers an update once when Telegram sends it twice.
  `locale` is the site's language when they last pressed the button in Settings; a link from before 29 December 2026
  has none, and the bot speaks English there until they press it again.
- `POST /api/webhooks/telegram`: checks the `X-Telegram-Bot-Api-Secret-Token` header (derived from the token,
  `telegramWebhookSecret`, so there is one secret to keep), answers 200 at once and does the work after the response.
- `GET`/`POST /api/companion/telegram`: where a person's link stands, `link` and `unlink`.
- `postFromCharacter` calls `telegramTextFromCharacter` after a text is written. Best effort: a failure is logged and
  the text is on the site either way.
- The account export has the link (`telegram`), and deleting an account deletes it.

## Setting it up (once, about ten minutes)

1. In Telegram, message **@BotFather**: `/newbot`, a name ("Botchelor") and a username ending in `bot`. It answers
   with the bot's token. A username can't be changed later.
2. Still in BotFather: `/mybots` → the bot → **Edit Bot** → **Edit Privacy Policy** → `https://botchelor.com/privacy`.
3. Keep the token in the Mac's keychain. It asks for the value and shows nothing as you paste:

   ```bash
   security add-generic-password -U -s vault/botchelor/TELEGRAM_BOT_TOKEN -a botchelor -w
   ```

4. Add the same token to the show in DigitalOcean: Apps → `botchelor-show` → Settings → the `web` component →
   Environment Variables → Edit → `TELEGRAM_BOT_TOKEN`, **Encrypt**, run time → Save. Saving redeploys the show.
   Never in the repo.
5. When the deploy is live, on the Mac: `node scripts/telegram/setup.mjs`. It checks that the site has the same token
   and stops if not, then sets the webhook, the commands and the bot's description. `--status` shows what Telegram has
   on file; `--dry` prints the calls without the secret.
6. Try it: a companion's Settings → **Get {name}'s texts on Telegram** → **Start**, then say something.

To turn it off, remove the value: the button goes and the webhook answers 404. Links stay in the table and work again
when the value is back.

## Cost and what to watch

$0 beyond the replies themselves, which cost what they cost on the site. Events: `telegram_linked`,
`telegram_unlinked`, `telegram_message`, `telegram_wall`, `telegram_text_out`, and the `telegram-link`,
`telegram-open` and `telegram-unlink` clicks.

**Keep it if** 5 accounts are linked a month after it is switched on. Telegram is small in the US, so read which
countries visitors come from before spending more on it (voice notes there would be the next step).
