# Evergreen Glow — Website Edition (V5)

This is a **website-only** rebuild of Evergreen. It no longer uses Electron, BrowserView, `main.js`, or `preload.js`. The web server serves the site and provides accounts, shared rewards, real-time chat, music search/playlists, a cinema search, AI proxying, and staff tools.

## What is included

- Responsive Evergreen Glow interface for desktop, tablet and phones.
- Email/username and password accounts with server sessions.
- Real-time Socket.IO chat channels: `general`, `games`, `music`, `movies`, `help`.
- Ten playable arcade games: Snake, 2048, Tic-Tac-Toe, Memory Match, Minesweeper, Pong, Breakout, falling-block puzzle, five-letter word guessing and Whack-a-Mole.
- YouTube Data API music search and the official YouTube embedded player. Playlist creation and track saving are supported. Results that disallow embedding cannot be played inside Evergreen; no audio is extracted from YouTube.
- Cinema search over Internet Archive's movie collection and an Archive.org embedded player. Check each title's rights and availability; this is not a catalogue of every copyrighted movie.
- Server-side AI proxy so provider keys are not exposed in browser JavaScript.
- Shared coin balance, login streaks, one automatically consumed streak freeze for a single missed day, daily chat/game quests and coin rewards.
- Shop cosmetics: animated backgrounds, display-name colours/effects, profile titles/title colours, cursors and pets. Purchases and equipped cosmetics are stored per account.
- Staff dashboard with warnings, mute, timeout, ban/unban, coin adjustments, profile image/banner removal, role assignment, custom role definitions with member/moderator/admin permission levels, giveaways and moderation logs. Custom Admin-level roles can be created only by the Owner.
- Owner protection: only the Owner can assign/remove the Owner role; the Owner cannot be banned, muted, timed out, demoted, or have their profile media removed by staff tools.

## Important setup

This project requires **Node.js 20+** and a **PostgreSQL database**. A browser-only static host is not enough because accounts, coins and chat must be saved on a server.

1. Install Node.js 20 LTS or newer.
2. Create a PostgreSQL database (for local development, PostgreSQL can run on your computer; for hosting, use a provider's managed PostgreSQL service).
3. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and a long random `SESSION_SECRET`.
4. Run `npm install`.
5. Run `npm start`.
6. Open `http://localhost:3000`.

### Optional integrations

- **Music search:** create a Google Cloud project, enable YouTube Data API v3, and add its API key as `YOUTUBE_API_KEY` in the server environment. Search uses metadata from YouTube and playback uses the official embed player. It cannot guarantee every song is embeddable or available in every country.
- **AI:** add an OpenAI-compatible provider key as `AI_API_KEY`; set `AI_BASE_URL` and `AI_MODEL` if needed. Never put provider keys in `public/` files or commit `.env`.
- **Owner setup:** set `OWNER_SETUP_KEY` in the server environment. Register your account, sign in, open **My Profile**, and use the **Evergreen owner setup** panel to enter the code once. Remove/rotate the environment value after claiming the Owner role. A unique database constraint and server-side checks protect the one Owner account.

## Deployment

Deploy this as a **Node web service**, not as a static site. Set all environment variables in the host dashboard and attach PostgreSQL. Use the start command `npm start`. Configure `APP_URL` to your public HTTPS origin. A free instance/database may have sleep, storage, or expiry limitations; check the host's current terms before relying on it for a community.

## Security notes

- Passwords are hashed with bcryptjs; browser sessions are server-side and stored in PostgreSQL.
- Profile pictures and banners are set using HTTPS image URLs (not uploaded as files in this starter).
- Staff permissions are checked on the server for every moderation action.
- Owner protection is enforced server-side, not just hidden in the UI.
- The app is a solid starter, not a completed security audit. Before inviting the public, configure HTTPS, strong secrets, database backups, provider quotas, moderation policy, and rate limits; review logs and test restore procedures.
- Coins are in-app points only and have no cash value.
- Movie playback is limited to public-domain or otherwise authorized sources. Evergreen does not bypass paywalls, DRM, or copyright restrictions.

## Uploading to your existing GitHub repository

The ZIP is arranged as a separate `evergreen-web-v5/` folder. Upload that folder at the repository root and keep your existing V4 files as a backup. For hosting, set the service's **Root Directory** to `evergreen-web-v5`; Build Command: `npm install`; Start Command: `npm start`. Add the environment variables listed in `.env.example` in the hosting dashboard. Do not upload `.env` or `node_modules`.
