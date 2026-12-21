# Kirkit authentication checklist

## Completed

- [x] Authorized Firebase CLI and configured project `kirkit-4e5cd`.
- [x] Enabled Google Sign-In. Email/password, phone and anonymous sign-in are disabled.
- [x] Confirmed Google Cloud billing is disabled.
- [x] Replaced registration and login with one Continue with Google button.
- [x] Configured automatic return from Google to Kirkit, including Expo Go.
- [x] Preserved existing player identities and statistics when linking a verified Google email.
- [x] Backed up the database and applied the authentication migration.
- [x] Rebuilt the backend and started Expo. Both services are reachable over the local network.
- [x] Passed 55 automated tests, mobile typechecking, linting and Android/web exports.
- [x] Verified the Google OAuth redirect and a simulated browser-to-app sign-in.

## Your remaining tasks

- [ ] Reload Kirkit on your phone using Expo Go (`exp://10.143.29.195:8081` on the current Wi-Fi network).
- [ ] Tap Continue with Google and choose your account. Confirm Kirkit opens the match centre. If your browser blocks automatic opening, tap Return to Kirkit.
- [ ] Score and sync a match with a player's email, then confirm that player can see the statistics after signing in with the associated Google account.

## Deployment notes

Firebase project: [kirkit-4e5cd](https://console.firebase.google.com/project/kirkit-4e5cd/overview)

The local development Google callback uses a temporary HTTPS Cloudflare Quick Tunnel restricted to the OAuth callback. A production release needs a stable HTTPS backend address and matching Google OAuth redirect URI. No paid SMS provider is required.

A verified database backup is retained in `~/.local/state/kirkit-dev/backups/`. Keep the backend secrets stable and private.

Implementation details: [Google-only authentication](docs/SIGNUP-OTP-PROGRESS.md).
