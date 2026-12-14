# HUJUR Project Handover

Last reviewed: 2026-12-14
Repository: `Sanjid279/phantom-bot`
Project directory: `phantom-project-v0.3/`
Branch: `main`
WhatsApp group: **THE INNER CIRCLE**
Bot name: **HUJUR**

This file is the handover note for continuing work in a fresh ChatGPT conversation. Read it before making changes.

## Working rules

- Reply to the owner in concise Bengali script (বাংলা হরফ); work one step at a time.
- Make repository changes directly through GitHub tools when requested. Do not ask the owner to paste source code.
- Fetch the latest file and SHA before every edit. Make sequential commits when changing the same file.
- Do not claim tests passed unless they were actually run and the result was observed.
- Never request or expose API keys, phone numbers, JIDs, `.env`, WhatsApp auth/session files, or other credentials.
- Never delete/reset/overwrite `.env`, authentication data, or the SQLite database.
- Do not add a Member Verification System. The owner explicitly rejected it.
- Do not add unnecessary commands or oversized features. Keep bot messages and owner controls compact.
- Preserve existing behavior unless the owner explicitly asks for a change.

## Local update and run commands

From the project directory:

```bash
git pull --ff-only origin main
npm run check
npm start
```

The package check script runs `node --check` on the main source files. It is a syntax check, not a full runtime/integration test.

## Project structure and important persistence

- `src/index.js`: WhatsApp connection, incoming-message flow, moderation, XP handling, scheduled jobs.
- `src/commands.js`: commands, quiz handling, command replies and message text.
- `src/database.js`: SQLite schema and persistence helpers.
- `src/community.js`: polls and community helpers.
- `src/birthday.js`: birthday parsing/formatting.
- `src/ai.js`: AI response integration.
- SQLite database path is intentionally `./data/phantom.sqlite`. Preserve it; do not rename or reset it.
- `.env` is local/private and must never be committed.

## Implemented features (based on the current source and prior project work)

- Member profile / Intro, birthday, rank, leaderboard, levels, achievements and daily rewards.
- Daily XP and permanent XP tracking.
- Owner-only controls and member lookup tools, including warning tools.
- Group rules and group statistics.
- Bad-word filter and custom auto-replies.
- Poll creation, voting and results.
- Group activity logging and daily group summary scheduler.
- Quiz game.
- Link moderation, repeated-message / flood protection and warning behavior.
- AI conversation and contextual reply flow.
- Welcome/goodbye and birthday notification behavior from earlier project work.

Feature behavior should be verified in source before modifying it; this list is a handover index, not a guarantee that every feature has been runtime-tested.

## XP rules requested by the owner

- Ordinary members: Daily XP increases with ordinary messages; Permanent XP has a 60-second cooldown.
- Admins: Permanent XP only (called LXP / Legend XP in the project language).
- Owner: no XP and no leaderboard rank.
- HUJUR: no XP and no leaderboard rank.
- Daily XP is based on the Dhaka date and resets daily.
- Permanent XP remains stored.
- The closing report should distinguish Daily XP from all-time Permanent XP and exclude the Owner.

## Existing project decisions

- Group name: THE INNER CIRCLE.
- Bot name: HUJUR (formerly PHANTOM).
- No Member Verification System.
- Anonymous Confession was removed from the selected feature plan.
- Do not turn every small behavior into a new command.
- The owner wants concise, visually distinct bot cards; decoration is the current design topic.

## Current card-decoration direction (implemented in part)

WhatsApp plain-text cards use Unicode bold text, emoji palettes, ornamental borders and spacing; WhatsApp does not support arbitrary font colors or colored backgrounds.

Approved design: keep the rich ROYAL CARD structure, but give each card type a distinct color identity and layout so cards are visually different from ordinary messages:
- Profile: blue / cyan royal theme.
- Rank and leaderboard: gold / crown theme.
- Welcome: green / leaf theme.
- Goodbye: neutral white / cloud theme.
- Warning and moderation: red / alert theme.
- Quiz: purple theme.
- Birthday: pink theme.
- Group summaries: blue / cyan theme.
- Poll: orange theme.
- Daily reward: gold accents.
- Achievements: purple accents.

Keep card widths compact for WhatsApp mobile and avoid unnecessary line wrapping. Do not change command logic during design-only work. Not every message or short status reply needs a full card; prioritize actual card-like outputs.

Latest design commits updated `src/commands.js`, `src/index.js`, and `src/birthday.js`. This is a first visual pass, not a claim that every single response string has been redesigned or runtime-tested.

## Known follow-ups / cautions

1. **Card redesign:** First royal color-theme pass is committed. Profile uses blue, rank/leaderboard gold, welcome green, goodbye neutral white, quiz purple, birthday pink, group summary blue, daily reward gold accents, achievements purple, and language moderation red. Some secondary responses (such as quiz feedback/winner, some warning variants, poll results and unconfigured birthday states) may still need visual cleanup. Preserve command logic.
2. **Quiz answer matching:** Current quiz uses a list of accepted strings and normalization (lowercase/removing spaces and punctuation). Some transliterated answers for the Pacific Ocean question have been added. General meaning-based/fuzzy answer matching has NOT been implemented.
3. **Quiz lifecycle:** Quiz state is held in an in-memory Map; active quizzes are lost if the bot restarts. Wrong answers currently receive feedback while a quiz is active.
4. **Poll lifecycle:** Poll state is in memory; a restart can lose the active poll and votes.
5. **Daily summary:** A persistent `group_summary_sent` table and `claimGroupSummary` guard were added to prevent duplicate daily summaries after repeated scheduler ticks/restarts. The claim is recorded before sending, so a send failure may prevent retry that day.
6. **Profile alias/help consistency:** Current source supports `/pp` as a profile alias, but the Help text still lists `/p` in its quick-alias section. The quick-command footer lists `/pp`. Consider correcting the Help display during a relevant cleanup.
7. **No runtime verification recorded for the latest batch:** Several recent changes were committed directly to GitHub. The owner should run `git pull --ff-only origin main` and `npm run check`; do not state that the latest changes are verified until they report the result.

## Latest source fingerprints reviewed

These are blob SHAs from the source files fetched on 2026-12-14 (not a promise that they remain latest after future commits):

- `package.json`: `c7f0225157f0979a7a1e776bddb509892188b1e2`
- `src/commands.js`: `f89ace726925ea639082b9ced78eb62aac51435f`
- `src/database.js`: `04408ee4ffc163d70ef056b2f0db3859f53eae82`

## Safe continuation checklist

1. Read this handover file.
2. Fetch the latest relevant source files from `main`; do not rely only on old chat summaries.
3. Confirm the exact requested change and keep it narrowly scoped.
4. Preserve existing database, auth and environment files.
5. Commit the smallest useful change.
6. Tell the owner the commit was made and provide only the commands needed to pull/check.
7. Wait for the owner's actual terminal result before claiming verification.


## Royal card implementation update (2026-12-15)

- Added `src/cards.js` with reusable compact WhatsApp card templates.
- Wired Profile (Blue), Rank (Gold), Leaderboard (Orange), Welcome (Emerald), Goodbye (Silver), Quiz (Amethyst), Birthday (Pink), Group Summary (Teal), Warning (Crimson), Poll (Amber), Daily Reward (Gold), and Achievements (Amethyst) to themed cards.
- Removed the automatic generic QUICK COMMANDS suffix from every command reply. Relevant card templates now show their own short command hints.
- Updated birthday reminders/countdown greetings and the scheduled daily group summary to use their theme templates.
- Kept welcome intro parsing compatible with the new stylized welcome heading.
- Added `src/cards.js` to the `npm run check` syntax-check script.
- These changes were committed to `main`; runtime behavior has not been tested in a live WhatsApp group. Owner should run `git pull --ff-only origin main` then `npm run check` before starting the bot.
