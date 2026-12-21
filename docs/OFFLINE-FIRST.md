# Kirkit offline-first scoring

Kirkit now stores teams, players, matches, innings, score events, and undo history in a per-account SQLite database on the phone. Login and signup use the backend. New and returning players use Continue with Google. Email-linked cricket records appear after email verification and historical records can be linked after scorer approval. A saved session is held in Android/iOS secure storage, so a signed-in account can open and score matches offline. Google credentials are never stored in the app. If the backend later rejects an expired session, the app asks the user to sign in again when online and leaves local scores available.

The local database is named for the authenticated account and uses versioned, additive migrations. Do not delete the database or lower `PRAGMA user_version` as a troubleshooting step. App updates preserve these files.

## Existing Neon matches

The old Prisma tables and their rows remain in place. No migration deletes or alters those match records. To copy a user's old saved data onto a device:

1. Sign in to that same Kirkit account on the device and connect it to the internet.
2. In `backend/.env`, set `ENABLE_LEGACY_EXPORT=true`, then restart the backend.
3. In the app's empty Match centre, tap **Import saved matches**. This is one owner-scoped, read-only export of that user's teams, players, matches, innings, ball-by-ball events, and undo history. The local transaction either imports the full export or rolls back.
4. Confirm the imported matches and scorecards on the device. Then set `ENABLE_LEGACY_EXPORT=false` and restart the backend.

Import is offered only when that account's local SQLite database has no teams or matches. This avoids overwriting or combining existing local scoring. If that condition is not met, keep the cloud rows in Neon and review a separate data-merging workflow before changing local data. The import copies rows; it does not delete them from Neon. Keep the existing database backup/retention policy until the copied records have been reviewed.

`LEGACY_SCORING_ENABLED` defaults to `false`. Therefore `/teams`, `/matches`, and `/innings` return HTTP 410 unless the variable is explicitly enabled. The app's scoring screens do not call those endpoints. For integration tests, the routes are enabled by the test environment. Do not enable legacy scoring in production as part of ordinary operation.

## Optional live score sharing and career profiles

- Add a player's own email address when creating a saved player or choosing a playing squad. Existing match participants can be linked from **Share live score & link players**. Players without email still appear in the scorecard and can be linked later.
- Email-linked matches sync privately by default. From a created, active or completed match, open **Share live score & link players** to enable a public browser link or manage player links. Match privacy changes are queued when offline; the last synced status is shown until the server accepts the change.
- The scorebook saves locally first. Each committed scoring/correction action increments its revision. The sync worker backs up pending match revisions on activity, reconnection or manual sync. The server atomically updates the published match career contributions and rejects stale revisions. Spectators see the last accepted revision and poll active matches every five seconds.
- **My cricket profile** automatically includes completed synced performances from every team and scorer linked to the same verified email. Previously linked historical profiles stay accessible. Cached stats remain readable offline. Email addresses and older private contact details are excluded from the public scorecard payload.
- Player identity records store a keyed hash of the normalized email and a permanent profile ID. Private scorebook backups encrypt identity links. Assigning an email to a previously unlinked roster player also links their unassigned historical matches. Existing links are changed explicitly on the match to preserve attribution.

### Google sign-in

Tap Continue with Google to create or open your account. The browser sends the app a one-time proof automatically, and Kirkit opens the scorebook. Players who previously used another sign-in method can continue using the Google account with the same email. The internal account ID stays the same.

New email-linked cricket records appear automatically after email verification. For historical profile records, open My cricket, enter the scorecard link and the name shown on the scorecard, and request approval. Each other existing owner of a synced scorebook linked to the historical profile must approve in their own My cricket screen. The requester cannot approve their own claim. Already claimed profiles require recovery assistance.

### Backend configuration

1. Keep the existing PLAYER_IDENTITY_SECRET and SCOREBOOK_BACKUP_SECRET stable. The former identifies player-linked records and the latter encrypts backups.
2. Keep Google Sign-In enabled in Firebase Authentication. Email/password and phone verification are disabled.
3. Create a Google Auth Platform Web application OAuth client. Configure its exact authorized redirect URI as the backend HTTPS origin followed by /auth/google/callback; set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI and the GOOGLE_APP_RETURN_URIS allowlist on the backend.
4. Apply additive PostgreSQL migrations to the intended environment and regenerate/build the backend before releasing the mobile update. See SIGNUP-OTP-PROGRESS.md for detailed console steps.

The sign-in and approval flows require no SMS provider. Older SMS endpoints return an update prompt.

## PDF scorecards

Scorecard HTML and PDF files are generated on device with Expo Print, then copied to the app's documents folder under `scorecards/` and offered through the Android/iOS share sheet. Export reads SQLite only and works without internet. The user can use the share sheet to save or send the PDF.

## Running the app

The backend is needed for signing in, signup, old-match import, private backup, scorecard syncing, and verified player profiles. The backend still needs its normal PostgreSQL connection for those operations. Expo Go needs Metro to load the app; all scoring actions and PDF creation commit locally before network sync. For fully independent launches with no Metro server, install a standalone/development build on the device.

Install the SDK-matched packages in `mobile/` with `npx expo install` before starting the app. Then run `npx expo start --lan --go --port 8081 --clear` from `mobile/` and scan that QR code while phone and laptop share the same reachable LAN. Expo's tunnel concerns Metro only; it is not used for match scoring.

## Verification

From `mobile/`, run `node --experimental-strip-types --test tests/*.test.mjs` and `npx tsc --noEmit`. From `backend/`, run `npm test` and `npm run typecheck`. Integration tests require an explicitly configured disposable `TEST_DATABASE_URL`.


## Scorebook architecture v2

The pure TypeScript scoring engine, rules, scorecard calculation and backup
contracts live in `backend/src/cricket-core`. Expo watches this directory
and the backend builds it directly. Existing imports within the mobile app
remain compatible.

New innings persist the opening lineup. A version-1 journal of effective
scoring commands is reconstructed from durable action receipts and replayed
by the backend. Corrections and undo retain the original action records
inside the private backup. Older innings without opening-lineup records
retain their historical scores and use the legacy scorecard validation.

The authenticated `/v2/scorebooks/backups` API automatically backs up every
match, even if public sharing is disabled. Initial sync sends a full match
record with its teams, players, innings, deliveries, opening setups, action
receipts and player identity links. Later syncs send row upserts and removals relative
to the acknowledged cloud revision. The pending patch is persisted before
network I/O. Repeated requests with the same revision and fingerprint
are safe, and a mismatched base revision is rejected. Public scorecard and
career contributions are updated in the same database transaction for email-linked matches and explicitly published scorebooks.

Identity links in private backups are encrypted with AES-256-GCM. The
player-profile table holds a keyed email digest for matching and preserves older identifiers.
Configure an independent `SCOREBOOK_BACKUP_SECRET` of at least
32 bytes on the backend and retain it securely for restores. Rotate it
only through a migration that re-encrypts existing backups.

The Cloud backup section on Home contains sync, restore and conflict resolution controls.
Restore preserves matches with unsynced changes. The explicit keep-both
option retains a divergent local scorebook as a new private match and
restores the cloud original. A standalone team that has never participated
in a match is outside the match-backup contract. An existing match's
captured teams and roster restore with the scorebook.

Deploy the backend migrations before distributing the updated mobile app.
The original scorebook API is available to older app versions for their
legacy matches. Scoring a match already upgraded to v2 requires the v2
client. For integration tests always set both DATABASE_URL and DIRECT_URL
to the disposable database as well as TEST_DATABASE_URL.
