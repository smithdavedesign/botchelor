# Companions on Discord

A person links their Discord account from a companion's settings, and that conversation is in their private messages
with the show's Discord app too. Built 2026-12-21, on the pattern of [Telegram](telegram.md). Why: people who write
original characters already spend their day on Discord. The show's own server and its posts are something else:
[discord.md](discord.md).

**Off until `DISCORD_APP_TOKEN` and `DISCORD_APP_SECRET` are both set.** Without them there is no link button and no
connection, and the routes answer 404.

## What a person sees

1. In a companion's Settings: **Get {name}'s texts on Discord** (accounts only, never a guest). It goes to Discord's own
   page, which asks them to add the Botchelor app to their account, and comes back to the chat, where Settings says how
   it went.
2. The app writes to them first: it's linked, who they're talking with, and that everyone on Botchelor is an AI character.
3. What they type there is a message in that same thread, and the reply comes back as a Discord message, on a card headed
   by the character's face and name. A text the character starts arrives there too, with a button back to the thread.
4. `/who` picks which companion Discord talks with (their ten newest), `/stop` unlinks, `/help` explains and links the
   report page. The site's Settings shows the link, opens Discord and has **Unlink Discord**.

The app writes in the language they read the site in when they linked (`lib/i18n`).

## The rules are the site's

A line from Discord goes through `lib/companion-relay.ts`, which makes the site's checks in the site's order and then
calls `lib/companion.ts` `sendMessage`. So it has the PG line, the self-harm protocol (the helplines come in full, in the
chat's language, and carrying on happens on the site), the help for somebody who was hurt (a message of its own after the
first reply about it), the under-18 rule, the abuse limit, bans, and the AI notice when due. The link is made on the site,
by an account past the 18+ gate.

Words only: no pictures or voice either way beyond the character's face ([below](#the-face)), and no answer outside private messages. After Dark never leaves the site,
and a text about a locked picture isn't sent to Discord. A text whose words the site keeps off its own notification (one
asking after something private, `lib/follow-up-texts.ts`) arrives with Discord's notification turned off.

## The face

An app has one picture and one name for everybody. Only a server's webhooks may change them for each message, and private
messages have none, so the app's own icon stays the show's. What a character says comes on cards (Discord's embeds)
instead: the first is headed by their face and name, and each bubble is a card. `/who`, and the first message after
linking, show the face too.

The face is the one the site's avatar uses: the cast's own file, else their newest approved PG portrait, as a small copy
Discord fetches from the site. Without one, only the name shows. The picture of a character that's off the show opens for
its owner alone, and Discord has no session: its address there is signed, for that one picture and for 30 days at least
(`lib/kept-files.ts`). A text the character starts also says who texted in plain words, since a phone's notification may
not show what's on a card.

## The plan

**Everyone has the free tier's replies a day on Discord (15), with the Companion Plan or without.** A free account's
count is the one it has on the site; someone on the plan has 15 there and no limit on the site. At the end of them the
app says when they come back and links the conversation. It never names a plan or a price.

Why: Discord's [Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy)
says an app with paid features must also sell them through Discord's Premium Apps, at prices there no higher than
anywhere else. [Its rules](https://support-dev.discord.com/hc/en-us/articles/23810643331735-Premium-Apps-Required-Support-for-Monetizing-Apps)
count better access for paying users as a paid feature. Read 2026-12-21. The ways to do it:

| Way | What it takes | |
|---|---|---|
| The same replies for everyone | Nothing | **Built.** The app has no paid feature, so there is nothing Discord must sell |
| Sell the plan on Discord too, and let either purchase count in both places | Discord has to [verify the app](https://docs.discord.com/developers/monetization/enabling-monetization), which belongs to a developer team with two-factor sign-in and payouts set up; at most $9.99 a month there, of which Discord keeps 15%; then code to read Discord's purchases | Worth it once people reach the 15 often (`discord_wall`) |
| Honour the plan on Discord and sell it only on the site | | Breaks the policy |

## Discord's other rules, and where each is kept

| Rule | Kept by |
|---|---|
| No message without explicit permission | Nothing is sent before the person links. Blocking or removing the app makes Discord refuse the next message (403), and that ends the link |
| Message content trains no model | Companion conversations are in no dataset ([data-plan.md](data-plan.md)), and the privacy notice says so for Discord |
| Data only for what the app does | It asks for direct messages only (one intent, not a privileged one), so it never sees a server. The access token from linking is used once and dropped |
| A way to report | `/help` links `/report` |
| Adult content only for adults, and an honest rating | The words are PG. The show is 18+, so label the app age-restricted (below) |

## How it works

- `lib/discord-gateway.ts`: one WebSocket to Discord. What a person types to an app's bot arrives only that way;
  Discord has no webhook for it. The live show opens it at start-up (`instrumentation.ts`, production only, never After
  Dark's host). It resumes after a drop, so what was said meanwhile is replayed.
- A deploy restarts the server. While two run, both hear a line, and the one that moves `discord_links.last_event_id`
  past it answers. After a restart the app asks for what was typed in the last 15 minutes in the 25 conversations used
  most recently, so a line sent during a deploy still gets its answer.
- `lib/discord-app.ts`: linking, what the app hears, texts a character starts. `lib/discord-api.ts`: the REST calls;
  a failure logs what it was for, the status and Discord's code, never a token or an address with one in it.
- `discord_links`: one row a person. A Discord account belongs to one account here at a time. The account export has it
  (`discord`), and deleting an account or unlinking deletes it.
- `GET`/`POST /api/companion/discord`: where the link stands, `link` and `unlink`. `GET /api/companion/discord/callback`:
  back from Discord's page. It finishes only for the account that started, so a link sent to someone else ties nothing.
- `lib/companion-relay.ts` knows nothing about Discord: Telegram's bot uses it too, since 2026-12-29 ([telegram.md](telegram.md)).

## Setting it up (once, about fifteen minutes)

At [discord.com/developers/applications](https://discord.com/developers/applications):

1. **New Application**, named Botchelor. Making it accepts Discord's developer terms and policy.
2. **General Information**: the show's icon (`public/icons/apple-touch-icon.png`), Terms of Service URL
   `https://botchelor.com/terms`, Privacy Policy URL `https://botchelor.com/privacy`. Leave Interactions Endpoint URL
   empty. Under the age-restricted labels, choose **Other Adult Content**: the show is 18+, and the label keeps teen
   accounts out. It also keeps the app out of Discord's directory, which costs little, since linking starts on the site.
3. **Installation**: tick User Install, untick Guild Install.
4. **OAuth2** → Redirects: add `https://botchelor.com/api/companion/discord/callback`, exactly. On the same page, Reset
   Secret gives the client secret.
5. **Bot**: Reset Token gives the bot's token. Turn Public Bot on. Leave every Privileged Gateway Intent off.
6. Keep both in the Mac's keychain. Each command asks for the value and shows nothing as you paste:

   ```bash
   security add-generic-password -U -s vault/botchelor/DISCORD_APP_TOKEN -a botchelor -w
   security add-generic-password -U -s vault/botchelor/DISCORD_APP_SECRET -a botchelor -w
   ```

   Then add the same two to the show in DigitalOcean: Apps → `botchelor-show` → Settings → the `web` component →
   Environment Variables → Edit, **Encrypt**, run time → Save. Saving redeploys the show. Never in the repo.
7. On the Mac: `node scripts/discord-app/setup.mjs`. It adds the three commands and the description, and lists anything
   above that's still missing. `--status` only lists; `--dry` prints the calls.
8. **Check**: link your own account from a companion's Settings, say something in Discord, then try `/who` and `/stop`.
   Do it with the label from step 2 on. If Discord blocks the three commands in private messages because of the label,
   typing them as plain words works too.

To turn it off, remove either value: the button goes and the connection isn't opened. Links stay in the table and work
again when the value is back.

## Not checked, because it needs a real app

- That Discord delivers the first message to someone who added the app and shares no server with it. Discord's pages
  don't say; one developer's test on 2026-09-04 says yes. If it doesn't, Settings says so and the person writes first.
- What the age-restricted label (new on 2026-12-10) does to slash commands in private messages.
- An iPhone with Botchelor installed as an app: Discord's page may open in Safari, where they may not be signed in. Then
  nothing is linked, and they're asked to sign in there.

## Cost and what to watch

$0 beyond the replies themselves. Events: `discord_linked`, `discord_unlinked`, `discord_message`, `discord_wall`,
`discord_text_out`, and the `discord-link`, `discord-open` and `discord-unlink` clicks.

**Keep it if** 5 accounts are linked a month after it is switched on, the same bar as Telegram's.
