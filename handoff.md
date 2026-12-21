# Kirkit handoff — 20 December 2026

## Current user goal and status

The user tests Kirkit on an Android phone through Expo Go. They want player career statistics linked automatically by verified Google email, and public scorecard links that anyone can open over the internet. They also requested a simpler player-entry interface without contact import.

The current public scorecard is accessible over HTTPS:

https://appearance-thinks-summit-gradually.trycloudflare.com/public/matches/0mCUsB3Dc1C3m1rPux3witdQ

Verified externally on 20 December 2026: scorecard HTML and `/data` both returned HTTP 200. An unrelated `/auth/me` request returned 404 through the scorecard tunnel. The new public origin is configured in `mobile/.env`. Reload Expo Go to see the updated share URL. (Earlier temporary URL `postage-live-eve-cho.trycloudflare.com` returned 530 because the previous proxy/tunnel processes had stopped.)

The HTTPS URL is a temporary Cloudflare Quick Tunnel. It requires the laptop, WSL backend, proxy and cloudflared to stay online. A domain or persistent hosted backend is needed for permanent links. Do not promise that this temporary URL will survive a tunnel restart.

## Workspace and running services

- WSL Ubuntu project: `/home/ashish_pundir/projects/kirkit`
- Windows path: `\\wsl.localhost\Ubuntu\home\ashish_pundir\projects\kirkit`
- The workspace contains many existing modified and untracked files. Preserve this work; inspect `git status` before editing and avoid resets or broad cleanup.
- Backend: `http://localhost:3000/health`, verified healthy, `npm run dev` (tsx watch).
- Expo Metro: port 8081, running with `--lan --go --port 8081 --clear`. Phone-facing LAN address was `10.143.29.195:8081` when checked.
- Mobile API: `EXPO_PUBLIC_API_URL=http://10.143.29.195:3000`.
- Public sharing: `EXPO_PUBLIC_SCORECARD_URL=https://appearance-thinks-summit-gradually.trycloudflare.com`.
- Scorecard proxy: Node process PID 77333 at the time of update (`setsid -f`, log at `~/.local/state/kirkit-dev/scorecard-proxy.log`), listens on WSL loopback port 3012. Cloudflared PID 77194 (log at `~/.local/state/kirkit-dev/scorecard-tunnel.log`) forwards the public HTTPS origin to it. Verify the current PIDs before any process control.

The scorecard proxy source is at `scripts/public-scorecard-proxy.mjs`. It accepts GET/HEAD requests only for `/public/matches/<24-character-code>` and `/data`, and forwards to the backend. The backend still enforces public visibility and excludes private identity fields. The mobile share URL is generated in `mobile/src/services/cloudCricket.ts` via `scorecardUrl` in `mobile/src/services/apiConfig.ts`. Hosted builds can omit `EXPO_PUBLIC_SCORECARD_URL` and use their HTTPS API origin.

If the temporary scorecard tunnel stops, start the two processes in separate WSL terminals and update the public origin in `mobile/.env` to the HTTPS hostname printed by cloudflared:

```sh
cd /home/ashish_pundir/projects/kirkit
node scripts/public-scorecard-proxy.mjs
```

```sh
~/.local/bin/cloudflared tunnel --no-autoupdate --protocol http2 --url http://127.0.0.1:3012
```

Keep the proxy limited to the public routes. Verify the new link and `/data` over HTTPS and reload Expo Go. If the laptop IP changes, use `scripts/refresh-wsl-network.ps1 -ExpoLan` in Windows PowerShell (see `start.md`). Do not overwrite the scorecard URL while refreshing the LAN API URL.

## Work completed in this conversation

### Google sign-in

- Diagnosed that Google OAuth completed but the app was returning to the installed-app scheme from Expo Go, leaving the one-time proof unconsumed.
- Added explicit Expo Go return URI handling (`mobile/src/auth/googleCallbackLink.ts`, `mobile/src/services/googleSignInFlow.ts`) and `mobile/src/app/+native-intent.ts` to normalize the callback. Backend normalizes old native links to the explicit `/auth-callback` path. Regression tests are in `mobile/tests/googleCallback.test.mjs`.
- User subsequently signed in, created a match and linked their own email successfully. The existing OAuth callback tunnel hostname `msgstr-proud-filed-charlie.trycloudflare.com` failed DNS resolution during the public-scorecard task. The new scorecard-only tunnel is deliberately separate. If a fresh Google login fails, repair the Google HTTPS callback configuration and authorized redirect URI; do not change the callback to the scorecard-only tunnel. See `docs/SIGNUP-OTP-PROGRESS.md`.

### Player entry

- Removed Add from contacts from saved team and create-match squad screens, deleted `ContactPlayerButton.tsx`, removed contact-specific selection logic/props and the Expo Contacts plugin/dependency and lockfile entry.
- Manual name and optional email input and existing saved-player reuse still work.

### Career stats and backup sync

- User reported `Cloud backup is unavailable. Your local scorebook is safe.` on a completed match. The server initially had only revision 1 (in progress, zero runs) and their email identity was correctly linked.
- Reproduced Prisma `P2028` both from the default 2-second acquisition wait and the default 5-second interactive transaction timeout against Neon (individual SQL round trips ~300 ms). `backend/src/services/transaction.ts` now sets maxWait from configured DB timeout and transaction timeout to at least 30 seconds. `backend/src/services/publicationService.ts` uses structural JSON metrics comparison to avoid unnecessary participant updates caused by PostgreSQL JSON key reordering.
- `syncPendingPublications(true)` forces manual retries instead of waiting for background retry delay. Share & sync and Cloud backup buttons call it; My cricket refresh first flushes local pending backups. Share & sync explains that only completed, synced matches count toward career statistics and public visibility is optional.
- Verified 20 read-only SQL round trips complete via the new transaction helper. Also tested a synthetic completed public scorecard against actual Neon in an entirely rolled-back transaction, verifying 4 runs, 1 wicket, public publication and encrypted backup. No test rows remained.
- Verified career totals directly against Neon via `readMyProfile` for `Ashish Pundir`: 1 completed match (`Ashish devil` vs `Ansh guu`, `Ashish devil won by 31 runs`, revision 30, public `shareCode` `0mCUsB3Dc1C3m1rPux3witdQ`), 30 runs off 11 balls (2 fours, 2 sixes, not out, SR `272.73`). All 3 email-linked participants in that match have `PlayerProfile` rows with `emailKey` linked; `readMyProfile` resolves them dynamically from `account.emailVerifiedAt` + `emailKey(account.email)`.

## How player stats work

Scoring is committed locally first to a per-account SQLite database. New email-linked matches automatically sync privately; public sharing is optional and reveals names/scores, never email addresses. A completed match's latest revision is uploaded to `/v2/scorebooks/backups`; the backend stores encrypted backup rows plus the validated published scorecard projection and per-participant metrics atomically. The player signs into Kirkit with their own Google email and My cricket reads all completed synced performances linked to the normalized verified address. No public scorecard link or approval is required for newly email-linked records. The historical claim process is for older records. Corrections and repeated sync replace the match contribution without doubling career runs.

## Verification and remaining work

- Mobile typecheck, Expo lint and all 37 mobile tests passed after the public-link change. Backend typecheck and all 15 backend unit tests passed after the sync fix. Android export passed after the Google callback fix. Integration test suite requires a disposable `TEST_DATABASE_URL`; no disposable database was configured in this workspace. Never point destructive integration cleanup at the real database.
- Confirm in Expo Go that Share scorecard link emits the new HTTPS URL after a full reload. The link already returns HTTP 200 independently of the app.
- The existing Render hostname `https://kirkit-ophj.onrender.com` returned 404 for the current scorecard; do not assume it has the current backend release or database. For durable/public production sharing, deploy the current backend with a stable HTTPS origin and configure mobile API/public URL and Google OAuth redirect accordingly. Existing `backend/DEPLOYMENT.md` contains release steps, but some authentication descriptions predate Google-only auth. Check current code and migrations.
- Keep the existing `PLAYER_IDENTITY_SECRET` and `SCOREBOOK_BACKUP_SECRET` stable. Do not print or copy secrets from `.env` files, credentials, session tokens, or private player data. Never reset the user's local SQLite data to troubleshoot synchronization.

## Running checks from Windows PowerShell

The default shell is PowerShell. Use WSL with an explicit Linux Node/npm path so Windows npm does not accidentally run against a UNC path:

```powershell
wsl.exe -d Ubuntu --cd /home/ashish_pundir/projects/kirkit/mobile --exec env PATH=/home/ashish_pundir/.nvm/versions/node/v24.18.0/bin:/usr/bin:/bin npm run typecheck
wsl.exe -d Ubuntu --cd /home/ashish_pundir/projects/kirkit/mobile --exec env PATH=/home/ashish_pundir/.nvm/versions/node/v24.18.0/bin:/usr/bin:/bin npm run lint
wsl.exe -d Ubuntu --cd /home/ashish_pundir/projects/kirkit/mobile --exec env PATH=/home/ashish_pundir/.nvm/versions/node/v24.18.0/bin:/usr/bin:/bin npm run test:network
wsl.exe -d Ubuntu --cd /home/ashish_pundir/projects/kirkit/backend --exec env PATH=/home/ashish_pundir/.nvm/versions/node/v24.18.0/bin:/usr/bin:/bin npm test
```

Read `mobile/AGENTS.md` for the Expo SDK 58 instructions before editing mobile APIs.
