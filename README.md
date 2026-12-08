# Meme coin watcher

A small app for day traders who watch Solana meme coins. Pick a coin, press **Check now**, and the app saves two risk signals for that coin, check after check:

- **Top 10 holders own**: the share of all the coins held by the 10 biggest wallets.
- **Dev team still holds**: the share the coin’s makers kept for themselves, plus a short line about insider wallets.

This app shows signals, not buy or sell advice.

**What is ready, and what you build.** The coin list, the Check now button, the server lookup and saving every check are ready. The two cards say “coming soon”: each student fills one card (big number, small chart, big-jump line) from the saved checks. Your prompts are in your team’s prompt list.

**Your alert style.** The Student workshop card you saved last sets your alert style, and your style decides which moves get a **Big jump** mark on the charts: **Tell me fast** marks small moves too, **Balanced** (the start) marks moves of 1 point or more, **Only big changes** marks only the biggest moves. Two accounts can look at the same coin and see different marks.

## Open this starter from Slack

1. Sign in to GitHub with your own school-approved account and open the starter link from Slack.
2. Partner A selects **Use this template → Create a new repository** and creates one **public** repository for the pair or trio. Teammates watch the setup. Partner A shares the team repo link and invites every teammate through **Settings → Collaborators**. Each teammate accepts with their own account.
3. On Day 1, each student opens **Code → Local → HTTPS** in the **team repository** and copies its clone URL. In Terminal, replace the example URL and folder name with your team’s values.

   ```sh
   git clone https://github.com/TEAM-OWNER/TEAM-REPO.git
   cd TEAM-REPO
   ```

4. Run the starter locally. Each student creates an individual branch such as `day-1/fern-first-change` and uses approved Claude Code (`claude`) or the GitHub Copilot CLI backup (`copilot`) to make one visible change. Open the pull request against your **team repository’s `main`**. Have a teammate review your diff and run the branch locally or open its Vercel preview when available, then merge.

In your Build Log, save the team repository link and your own pull request. Add the deployed app link on Day 2.

## Run on your own laptop

Install Node.js 24 LTS, open the folder containing this README in Terminal, then run:

```sh
npm ci
npm test
npm start
```

`npm test` reports **36 passing tests and 0 failures**. Open the address printed by `npm start`, normally `http://127.0.0.1:3000`. If port 3000 is busy, stop the earlier server with **Ctrl+C** or run `PORT=3001 npm start`. The local server uses SQLite and creates `.classroom/data.sqlite` automatically.

## Where the coin numbers come from

- The server (never the browser) asks Firecrawl’s data library for the coin: provider `gmgn-ai`, capability `crypto/token_detail`, Solana chain. One answer has both numbers and the insider wallet counts. One lookup costs 5 credits.
- The key, `FIRECRAWL_API_KEY`, lives only on the server (Vercel environment variable). It is never in this repo or in browser code.
- **No key (like on your laptop):** the app shows **practice numbers**. They are made up, move a little on each check (the same way for every account, so two windows can compare their marks), and carry a “practice numbers” tag.
- **Saving credits:** each coin’s answer is kept for 5 minutes, so pressing Check now again soon gives a calm “Checked. New numbers come every 5 minutes…” note and saves nothing new. The whole app makes at most 20 paid lookups per hour.
- Big, older coins (BONK, WIF, SAMO) usually show 0% for the dev team. To see that number move, use **Other coin** and paste a brand-new coin’s address.

## Try it

1. Click **Try private demo** (or sign in with a class account).
2. Pick BONK and press **Check now**. The line under the button says how many checks are saved for this coin.
3. Press it again: on the live app you get the calm 5-minute note; with practice numbers every check is saved.
4. Pick **Other coin**, paste a wrong address and press Check now: you get one short, friendly sentence.

## Tuesday: test a shared room

Your instructor hosts the team's live link (Vercel with a Neon database), so there is nothing to set up. To host it yourself, import the repository into Vercel with the **Other** framework preset, connect one Neon Postgres database, set `DATABASE_URL` as a server-side secret for **Production**, then redeploy. Keep credentials out of the public repo, browser code, screenshots and Build Log, and use fictional aliases and data.

Open the live link twice: on two laptops, or on one laptop in a normal window and a private (incognito) window. Each window signs in separately. Working solo? Do both sides yourself, or ask your reviewer or instructor to join.

1. In the first window, select **Create account**, use a fictional alias and classroom-only password, and leave the room-code box empty to create a room. Copy the generated code; share it only with your partner or reviewer.
2. In the second window, create **a separate** account on the same link using the same room code. Both see **Room options** (open after sign-in). The room can choose Early warning, Balanced or Fewer interruptions as **Our team’s alert style**.
3. In the first window, change the room choice and click **Save room choice**. The second window shows the new value without refreshing; check the separate room activity list for the alias, action and time. Reverse roles and record three changes. Refresh and confirm the latest value still appears.
4. Check a coin and sign in as a different learner. Each account keeps its own coin checks. Room members see only the shared choice and general activity lines such as “Checked a coin”.

**Private demo** uses this browser tab and works for Day 1. On Day 2, use separate accounts in the same room on the Neon-backed deployment for the shared activity test. Each local server has its own SQLite file.

## Build your feature across the week

Pick a different feature for each teammate. The Student workshop has three cards: `first-choice` (My jump alert), `early-alert` (My early warning), `quiet-shift` (My calm alert). The feature files are in `src/features/`. Use one personal branch and pull request per day. Keep your own Build Log and demo the feature you changed.

| Day | Your work | Evidence to keep |
| --- | --- | --- |
| Monday | Name your user. Make one visible, useful change to the feature they will use. | Your commit and reviewed pull request. |
| Tuesday | Read the code behind your feature. Write a failing test, then implement one change that makes the user’s choice survive reload. Check a second alias and show room activity. | Your failing and passing test results and the partner review. |
| Wednesday | Read the feedback code. Write a failing test, then make one change that connects feedback to the next suggestion. Hold the inputs fixed and try opposite ratings. Have a classmate try your feature without coaching. | Your failing and passing test results, the controlled comparison, and the partner review. |
| Thursday | Demo your feature, adapt it to the new request, and explain one decision and one test. | Your pull request and test, one release tag for the team, and an app link or recording with run instructions. |

Follow the [individual workshop instructions](exercises/README.md) and [database walkthrough](docs/storage.md). Use `node exercises/check.mjs 1 first-choice` for the first feature checkpoint. Substitute your feature ID and day number (1–3). These checks build on earlier days and report the first unfinished exercise. Run `npm test` again before asking your teammate to review.

## Where the pieces live

| File | Role |
| --- | --- |
| `public/index.html`, `public/track.mjs`, `public/track.css` | The page, the coin list and Check now button, and the look. |
| `public/top10-card.mjs` | The “Top 10 holders own” card. One student fills it. |
| `public/dev-team-card.mjs` | The “Dev team still holds” card and the insider sentence. The other student fills it. |
| `src/token-stats.mjs` | Server only: the Firecrawl lookup, the key, practice numbers, the 5-minute memory and the hourly limit. |
| `src/coin-watch.mjs` | Checks a coin, saves each check per coin, the calm repeat note, and the big-jump marks found with your alert style (`alertStyle`). |
| `src/signals.mjs` | The change detector that marks big jumps (Balanced: 3 checks against the next 3, 1 percentage point or more). |
| `src/features/`, `public/student-feature.mjs`, `src/student-feature.mjs` | The Student workshop cards. |
| `src/track.mjs`, `src/bandit.mjs` | What each account saves, and the shared learning helper the workshop uses. |
| `src/service.mjs`, `src/storage.mjs`, `src/room.mjs` | Accounts, rooms, the shared room choice and the activity log. |
| `server.mjs`, `api/classroom.mjs`, `vercel.json` | The local web server and the deployed API. |

[Create a repository from a GitHub template](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-repository-from-a-template) · [Vercel Git deployment](https://vercel.com/docs/git) · [Connect Neon to Vercel](https://neon.com/docs/guides/vercel-overview)
