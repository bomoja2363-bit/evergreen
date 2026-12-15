# Deploy Evergreen Web V5

Evergreen must run as a Node web service with PostgreSQL. Do not deploy it as a static-only site.

## 1. Put the folder in GitHub

Upload the complete `evergreen-web-v5` folder into the root of your existing `evergreen` repository. Keep the old V4 folders for backup while you test V5. Do not upload `node_modules` or a real `.env` file.

## 2. Create the web service

In your hosting dashboard, create a new **Node web service** connected to the `bomoja2363-bit/evergreen` repository. Set:

- Root Directory: `evergreen-web-v5`
- Build Command: `npm install`
- Start Command: `npm start`

## 3. Attach PostgreSQL

Create a PostgreSQL database with your host (or use another PostgreSQL provider). Copy its connection URL into the service environment as `DATABASE_URL`. Keep the database credentials private. Check the provider's backup, storage, sleep and free-tier expiry terms before using it for a community.

## 4. Add environment variables

Set these in the host's environment-variable page:

| Name | Required | Value |
|---|---|---|
| `NODE_ENV` | Yes | `production` |
| `DATABASE_URL` | Yes | PostgreSQL connection URL |
| `SESSION_SECRET` | Yes | A unique random string of at least 32 characters |
| `OWNER_SETUP_KEY` | For first Owner claim | A long one-time code you choose |
| `YOUTUBE_API_KEY` | For music search | Your YouTube Data API v3 key |
| `AI_API_KEY` | For AI replies | Your AI provider's secret API key |
| `AI_BASE_URL` | Optional | Defaults to `https://api.openai.com/v1` |
| `AI_MODEL` | Optional | Defaults to `gpt-4o-mini` |
| `APP_URL` | Optional | Your public HTTPS website URL |

Do not place secret keys in `public/app.js`, `public/index.html`, or any file uploaded to GitHub. The optional music and AI keys belong only in the server environment.

## 5. Claim the Owner account

After the service deploys, open the website and register your personal account. Sign in, go to **My Profile**, and enter the `OWNER_SETUP_KEY` you configured. The first valid claim is the only Owner. After it succeeds, remove or rotate `OWNER_SETUP_KEY` in your host environment and redeploy. Owner protection is enforced on the server.

## 6. Test before inviting people

Create a second test account. Check that chat messages appear in a second browser, playlists remain after sign-out/sign-in, coin purchases update the same account, quests award once per day, and the Owner cannot be moderated by Admins. Test a temporary ban/mute and confirm it expires as expected. Configure database backups before opening the site publicly.

## Notes on media

Music uses YouTube search metadata and the official YouTube embedded player. Some videos do not permit embedding or may be unavailable in a region. Movies are searched through Internet Archive; check the rights and playback status of each item. Evergreen does not bypass DRM, paywalls or copyright restrictions, and cannot promise every film ever made is available for free.
