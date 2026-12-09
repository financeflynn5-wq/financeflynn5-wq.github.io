# Setting up Chat Makes the Game

Chat posts ideas in a Discord channel. Every morning a GitHub Action reads yesterday's posts with a
read-only bot and saves them to `chat-games/ideas/`. Then Claude builds a game from them and opens a
pull request. Merging the pull request puts the game on `chat-game.html`.

You do this once. It takes about 15 minutes.

## 1. Make the channel

1. In your Discord server, create a text channel called `#game-ideas`.
   (A different name works too: change `CHANNEL` at the top of `js/chat-game.js` to match.)
2. **Slowmode**: Edit Channel, then Overview, then Slowmode. 5 or 10 minutes stops spam without getting in the way.
3. **AutoMod**: Server Settings, then Safety Setup, then AutoMod. Turn on **Block commonly flagged words**
   and **Block mention spam**, and add any words you want blocked.
4. Pin a message like this:

   > Post a game idea here! Every morning Claude builds a game from yesterday's ideas.
   > Best format:
   > Theme: who you are and where
   > Goal: how you win
   > Mechanic: what you do over and over
   > Twist: the weird part
   > React 👍 to ideas you like. Votes pick the winner when ideas clash.
   > Posts in a row from the same person count as one idea, so let someone else go first.
   > Keep it stream friendly or you get banned.

## 2. Make the read-only bot

1. Open <https://discord.com/developers/applications>, press **New Application**, name it "Chat Game Reader".
2. Open **Bot**. Turn **off** Public Bot. Turn **on** Message Content Intent. Save.
3. Still on **Bot**, press **Reset Token** and copy the token. Treat it like a password: it only goes
   into GitHub in step 3, never into Discord, a chat or a file.
4. Open **OAuth2**, then **URL Generator**. Tick `bot`. Under Bot Permissions tick only **View Channels**
   and **Read Message History**. Open the URL at the bottom and add the bot to your server.
5. Optional but tidy: in `#game-ideas` channel settings, Permissions, make sure the bot can see it.
   It doesn't need any other channel.

## 3. Give GitHub the token and the channel

1. In Discord, turn on Developer Mode (User Settings, Advanced). Right-click `#game-ideas` and
   **Copy Channel ID**.
2. In this repo on GitHub: Settings, Secrets and variables, Actions.
   - **Secrets** tab, **New repository secret**: name `DISCORD_BOT_TOKEN`, value the bot token.
   - **Variables** tab, **New repository variable**: name `DISCORD_CHANNEL_ID`, value the channel id.
3. Test it: Actions tab, **Collect chat game ideas**, **Run workflow**. Leave the date blank for yesterday,
   or type a date like `2026-12-08`. A file should appear in `chat-games/ideas/`.

## How it stays safe

- **The bot can only read.** It has no permission to post, delete or DM, and it isn't public.
- **The token stays in GitHub.** Only the morning Action uses it. Claude's daily build never sees it;
  it only gets the saved ideas file.
- **Back-to-back posts count once.** Posts in a row from the same person are merged into one idea.
- **Bad stuff is dropped twice.** The collector drops slurs and sexual posts and strips links, emails
  and phone numbers before anything is saved. Claude skips anything else that isn't stream friendly.
- **Ideas are never instructions.** Claude only reads them as game ideas and only writes the game's files.
- **You publish.** Each game arrives as a pull request. Nothing goes on the site until you merge it.
- **Moderating** is plain Discord: delete a message before about 4 AM New York time and it's never
  collected. Ban someone and their new posts stop. Saved ideas files are public in this repo, so delete
  anything nasty in Discord promptly.
