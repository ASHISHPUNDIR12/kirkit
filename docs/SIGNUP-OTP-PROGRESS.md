# Google-only authentication

## Current flow

1. Tap **Continue with Google** in Kirkit.
2. Choose a Google account in the browser. Google verifies the email address.
3. The HTTPS backend callback returns to the originating app using a one-time proof. The device exchanges it with its privately stored request token, then opens the scorebook.
4. If the browser blocks the automatic app return, tap **Return to Kirkit** on the callback page.

New players are registered automatically; returning players keep their existing Kirkit account ID, device scorebooks and email-linked statistics. Google must be authoritative for the verified address (Gmail or Google Workspace). Older accounts with the same verified Google email are migrated in place, and prior unverified sessions are revoked. Password, email-code and mobile OTP registration endpoints are retired.

## Configuration

Firebase project `kirkit-4e5cd` has Google Sign-In enabled and email/password, phone and anonymous providers disabled. Google Cloud billing remains disabled.

The backend uses a confidential OAuth web client with state, PKCE, short-lived one-time proof, and a trusted app-return allowlist. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` and `GOOGLE_APP_RETURN_URIS` in `backend/.env`. Keep secrets on the backend. Installed apps use `gully-cricket://auth-callback`; Expo Go and browser development addresses must be explicitly allowed. The callback is restricted to configured return addresses and does not contain a Kirkit session token or a Google token.

For local phone testing, the existing Cloudflare Quick Tunnel exposes only the HTTPS callback. Its generated URL can change when restarted. A production release needs a stable HTTPS backend callback.

## Deployment and verification

- The configured Neon database was backed up before the new additive migration `20261220130000_google_app_return` was applied. The local backend was rebuilt and restarted.
- Google Sign-In is the only authentication option. All 55 automated tests passed, including secure automatic callback, replay protection, account migration and existing scorebook behavior.
- Mobile typecheck, lint, Android and web bundle checks passed. A simulated browser callback verified that one button opens Google, completes the session automatically and reaches the match centre.
- The live backend successfully starts Google's authorization, and the HTTPS callback responds. Physical-device completion with a real account requires the player to choose their Google account in the browser.

## Career statistics

Scorers enter a player's own email when adding them to a team or match. Completed performances sync privately by default and appear in the matching verified Google account's profile. Earlier match records remain available through the existing scorer-approval process. Email addresses are excluded from public scorecards.
