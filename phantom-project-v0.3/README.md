# PHANTOM 👻 — THE INNER CIRCLE WhatsApp Group Bot

PHANTOM is a WhatsApp group companion built with Node.js and Baileys. It includes member XP, ranks, birthdays, group moderation, and optional Gemini-powered conversation.

## Requirements

- Node.js 20 or newer
- A WhatsApp account to link the bot
- A Gemini API key for AI replies (optional)

## Setup

1. Install dependencies:

   `npm ci`

2. Copy `.env.example` to `.env` and configure the values:

   - `OWNER_JID`: the owner's WhatsApp JID
   - `BOT_PHONE_NUMBER`: phone number used for pairing, if pairing-code login is configured
   - `GEMINI_API_KEY`: Gemini API key (optional; keep it private)
   - `GEMINI_MODEL`: Gemini model name

3. Start the bot:

   `npm start`

## Useful scripts

- `npm start` — start PHANTOM
- `npm run dev` — restart on source changes
- `npm run check` — check JavaScript syntax
- `npm test` — run automated tests

## Commands

- `/help` — show available commands
- `/rank` — show your rank
- `/leaderboard` — show the top members
- `/profile` — show your profile
- `/birthday` — view or set your birthday
- `/daily` — claim daily XP
- `/achievements` — view achievement badges
- `/lock` and `/unlock` — admin-only group posting controls

Short aliases include `/r`, `/b`, `/le`, `/p`, `/d`, `/a`, and `/h`.

## Data and secrets

The `.env`, `auth_info/`, and `data/` paths are private runtime data and must not be committed. The bot's WhatsApp session and SQLite database are stored locally in those paths.
