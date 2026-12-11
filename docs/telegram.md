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
4. `/who` picks which companion Telegram talks with (their eight newest), `/stop` unlinks, `/help` explains. The
   site's Settings shows the link and has **Unlink Telegram**.

## The rules are the site's

A line from Telegram goes through `lib/companion.ts` `sendMessage`, so everything a reply on the site has, it has:

- **The free replies and the plan** (`lib/companion-plan.ts` `takeReply`): the same daily count, taken before the
  reply and given back when none came. At the end of the free ones the bot says so with a button to the Companion
  Plan (`/pricing?utm_source=telegram`).
- **The PG line and the self-harm protocol**: a crisis line pauses the thread and the bot sends the helplines in
  full; carrying on happens on the site.
- **The AI notice** (New York GBL Art. 47, SB 243): put in the thread when due and sent to Telegram with the reply,
  and said once at linking.
- **18+**: the link is made on the site, by an account that is past the 18+ gate. An under-18 statement closes the
  chat as it does on the site.

Words only. No pictures, voice notes or scenes' pictures go to Telegram (a text with a photo says the photo is on the
site), the bot reads no pictures or voice, and it says nothing in a group. After Dark never leaves the site.

## How it works

- `telegram_links`: one row a person. The link code is kept hashed; `/start <code>` trades it for the chat's id. A
  chat belongs to one account at a time. `last_update_id` answers an update once when Telegram sends it twice.
- `POST /api/webhooks/telegram`: checks the `X-Telegram-Bot-Api-Secret-Token` header (derived from the token,
  `telegramWebhookSecret`, so there is one secret to keep), answers 200 at once and does the work after the response.
- `GET`/`POST /api/companion/telegram`: where a person's link stands, `link` and `unlink`.
- `postFromCharacter` calls `telegramTextFromCharacter` after a text is written. Best effort: a failure is logged and
  the text is on the site either way.
- The account export has the link (`telegram`), and deleting an account deletes it.

## Setting it up (once, about five minutes)

1. In Telegram, message **@BotFather**: `/newbot`, a name ("Botchelor") and a username ending in `bot`. It answers
   with the bot's token.
2. Keep the token in the keychain as `vault/botchelor/TELEGRAM_BOT_TOKEN` and in the show app's encrypted values on
   DigitalOcean as `TELEGRAM_BOT_TOKEN`. Never in the repo.
3. On the Mac: `node scripts/telegram/setup.mjs` (sets the webhook, the three commands and the bot's description).
   `--status` shows what Telegram has on file; `--dry` prints the calls without the secret.

To turn it off, remove the value: the button goes and the webhook answers 404. Links stay in the table and work again
when the value is back.

## Cost and what to watch

$0 beyond the replies themselves, which cost what they cost on the site. Events: `telegram_linked`,
`telegram_unlinked`, `telegram_message`, `telegram_wall`, `telegram_text_out`, and the `telegram-link`,
`telegram-open` and `telegram-unlink` clicks.

**Keep it if** 5 accounts are linked a month after it is switched on. Telegram is small in the US, so read which
countries visitors come from before spending more on it (voice notes there would be the next step).
