# Kirkit — product and cricket scoring gap analysis

**Audit date:** 19 December 2026  
**Product:** Kirkit v1.0.0  
**Audience:** Product owner, engineering and launch team  
**Decision:** Prioritize a trustworthy offline limited-overs scorebook, followed by connected club and tournament features.

## 1. Executive assessment

Kirkit already has a useful foundation for grassroots cricket: offline match creation and scoring after account sign-in, persistent score history, saved teams and players, undo, career totals and shareable PDF scorecards. Its pure TypeScript scoring engine and transactional SQLite repository provide a good base for expansion.

The principal launch risk is cricket scoring accuracy. The current event model represents a delivery as one of nine mutually exclusive outcomes. Real deliveries can simultaneously contain bat runs, extras, a dismissal and changes of ends. This limitation makes ordinary match situations impossible to record accurately, especially run-outs, multi-run wides, no-balls hit for boundaries, byes and leg-byes. Ten wickets and six balls per over are hard-coded, which also limits small-team and gully cricket.

CricHeroes' published feature set spans match scoring, detailed insights, player profiles, public live scores, organized competitions, streaming and discovery. Kirkit can launch competitively in the offline grassroots segment once its core scorebook is reliable and recoverable. Wider competitive parity requires additional product phases.

**Recommended release scope:** Local, tennis-ball, leather-ball and club limited-overs matches with configurable rules. Full multi-innings cricket, specialized variants and media/community features are tracked below for later decisions.

**Audit method:** Static inspection of the current working tree, manifests, migrations, engine, repository, screens, export paths and existing test files, supplemented by MCC, ICC and CricHeroes public documentation. Implemented means present in source. No runtime test, physical-device test, production availability check or competitor hands-on test was performed. Current README contains historical server-first descriptions, so the offline source and offline-specific documentation take precedence. The metric inventory covers conventional scorekeeping, standard statistical derivatives and competitive analytics. New bespoke metrics can always be constructed from the underlying observations.

## 2. Technology stack and architecture

| Area | Current implementation | Assessment |
| --- | --- | --- |
| Mobile | Expo SDK ~57.0.27, React Native 0.86.3, React 19.2.3, TypeScript ~6.0.3 | Shared Android/iOS/web project |
| Navigation | Expo Router ~57.0.25 | File-based routes |
| UI | React Native components, shared theme, safe-area and screens packages | Existing match centre, teams and scorebook |
| Local storage | expo-sqlite, account-specific databases, WAL, foreign keys, schema version 1, serialized transactions | Primary scoring store |
| Scoring domain | Pure TypeScript `mobile/src/cricket/engine.ts`, repository and scorecard calculator | Suitable for deterministic rules and replay |
| Authentication | Email/password backend, bearer sessions, Expo SecureStore on native, separate web credential adapter | Initial sign-in/signup requires connectivity |
| Export | Expo Print, FileSystem, Sharing, web PDF path and HTML templates | Offline PDF supported on native |
| Backend | Node.js 22–24, Express 5.2.1, TypeScript ^7.0.2, Prisma 7.10, PostgreSQL | Account/session API and historical scoring implementation |
| Hosted services | Neon documented for PostgreSQL. EAS preview configured with a Render HTTPS endpoint | Configured endpoints only, deployment health unverified |
| Build and CI | EAS internal Android APK and production profiles, Docker, GitHub Actions backend pipeline with PostgreSQL 16 | Mobile release CI and device acceptance evidence still needed |
| Tests | Node test runner, mobile engine/SQLite/PDF/session tests, backend unit and HTTP integration tests | Existing automated foundation |

### Current data flow

```mermaid
flowchart LR
  UI[Expo scoring screens] --> API[Local cricket service]
  API --> Repo[Transactional repository]
  Repo --> Engine[TypeScript scoring engine]
  Repo --> DB[(Per-account SQLite)]
  DB --> Card[Scorecard and career statistics]
  Card --> PDF[Offline PDF and share sheet]
  UI --> Auth[Express authentication API]
  Auth --> PG[(PostgreSQL / Neon)]
  PG -->|Optional one-time legacy import| DB
```

The offline engine is authoritative for current mobile scoring. Legacy server scoring endpoints are disabled by default and return HTTP 410 unless explicitly enabled. The one-time import only works for an empty local account database. Current source shows no ongoing match upload, cross-device synchronization or public score feed. Maintain the offline-first behavior as connected features are added.

## 3. Existing product capabilities

| Feature | Status | Evidence |
| --- | --- | --- |
| Email/password signup, login and cached account session | Implemented, online first login | `mobile/src/app/auth.tsx`, `mobile/src/auth/`, backend auth routes |
| Create custom match with two named teams and positive over limit | Implemented | `create-match.tsx`, repository |
| Choose batting-first team and opening batter pair/bowler | Implemented | `setup-innings.tsx`, engine |
| Toss winner and decision | Schema only | SQLite and LocalMatch fields exist, initialized null and startMatch has no toss input |
| Score 0,1,2,3,4,6 off the bat | Implemented with limitations | engine and scoring controls |
| Wides/no-balls | Partial | Fixed +1, no associated runs or dismissal |
| Wickets | Partial | Always striker, legal ball, bowler wicket, zero runs |
| Strike rotation, six-ball over and next bowler | Implemented for simple deliveries | engine |
| First innings, chase, target, required runs and balls left | Implemented | engine, scoring screen |
| Auto completion, manual innings finish, runs/wickets win and tie | Partial | fixed ten-wicket limit and basic result calculator |
| Recent deliveries and full delivery history | Implemented | scoring and match details screens |
| Undo, request deduplication and revision validation | Implemented with scope limits | repository transaction and snapshots |
| Saved team/player creation and selection | Implemented | teams screen, repository |
| Basic career totals | Implemented for linked player records | repository getTeams |
| Batting/bowling cards, extras, partnerships, fall of wickets, over summaries | Implemented for simplified events | scorecard calculator and details component |
| PDF scorecard and native share sheet | Implemented | export folder, match details screen |
| Match centre, active/completed filtering and resume | Implemented | index and match screens |
| Legacy cloud score import | Implemented with empty-local-account restriction | repository importLegacy, offline documentation |
| Live sharing, sync, tournament management, advanced charts, public profiles | Missing | No corresponding product routes/data models identified |

## 4. MoSCoW framework

- **Must (M)** — essential for a credible marketed grassroots scoring release. Missing or incorrect items are launch blockers for the advertised scope.
- **Should (S)** — high-value club functionality and near-term competitive parity.
- **Could (C)** — advanced insights, convenience or differentiation after the core product is stable.
- **Won't this release (W)** — tracked for future expansion or explicitly excluded from the proposed limited-overs launch.

Status codes in the following inventory: **✓** present, **△** partial/inconsistent/schema-only, **✗** missing, **D** derivable from adequate underlying events but not currently exposed. A derivable metric may still require improved events for accuracy. Priority refers to the proposed product scope, including preservation of existing features.

## 5. Complete scoring and metric inventory

### 5.1 Match setup, participants and playing conditions

| Metric / record / feature | V1 | Priority | Requirement |
| --- | --- | --- | --- |
| Match ID, team IDs/names, creation time, status | ✓ | M | Preserve stable IDs and private local records |
| Match title, date, scheduled start, actual start/end, timezone, ground/location | △ | M | Creation time exists; distinguish match time and venue |
| Match category (friendly, practice, league, knockout), format (custom, T10, T20, ODI) | ✗ | M | Select format/rules preset |
| Ball type (tennis, leather, tape), pitch/surface | ✗ | S | Useful filters for local statistics |
| Toss winner, elected bat/bowl, batting order of teams | △ | M | Expose and persist actual toss; allow no toss |
| Playing squad and substitutes, batting order, captain and wicketkeeper | ✗ | M | Match-specific roster snapshot with stable identities, DNB list |
| Player count per side, wickets available, last-batter-standing/single-batter rule | ✗ | M | Determine all-out and wicket margin from match rules |
| Overs per innings, legal balls per over | △ | M | Overs configurable; six balls fixed; standard default, house variants explicit |
| Maximum overs per bowler, consecutive-over restriction, bowling quota | ✗ | M | Validate against configured rules, permit documented umpire override |
| Wide/no-ball penalty, re-bowl policy, free-hit rule | △ | M | Rule presets for local competitions; standard default |
| Powerplay phases, fielding restrictions, innings-specific limits | ✗ | S | Track phase boundaries and umpire decisions |
| Retire-at-runs/balls rules, compulsory bowler rotation, batting pairs, local scoring zones | ✗ | S | Configurable common grassroots variants |
| Scorer, umpire(s), official/admin, tournament and fixture IDs | ✗ | S | Attribution, official scorecard and competition links |
| Weather, toss time, ground conditions, innings time limits and breaks | ✗ | C | Optional match metadata |

### 5.2 Delivery capture and scoring correctness

| Metric / event | V1 | Priority | Requirement |
| --- | --- | --- | --- |
| Delivery sequence, over/ball index, timestamp | ✓ | M | Keep attempted-delivery order distinct from counted balls |
| Striker, non-striker, bowler identity and ends before/after | △ | M | Striker ID and names stored, add stable partner/bowler IDs and end transitions |
| Dot, 1,2,3,4,6 runs | ✓ | M | Fast one-tap standard scoring |
| 5, 7+ runs, completed runs, boundary allowances, overthrows/misfields | ✗ | M | Allow valid nonstandard totals and separate completed runs from boundary |
| True boundary four/six flags vs all-run 4/6 | ✗ | M | Prevent inflated boundary counts |
| Wide penalty plus running/boundary wides (e.g. 2,5 wides) | △ | M | Charge total wides to bowler, no legal ball under standard rules |
| No-ball penalty plus bat runs | △ | M | E.g. no-ball hit for six = 7 team runs, 6 batter, 7 bowler |
| Byes and leg-byes, including on no-ball | ✗ | M | Attribute extras correctly, exclude from bowler conceded runs except no-ball component |
| Penalty runs to either side, reasons and adjustment | ✗ | M | Support umpire-awarded runs without fabricating a delivery |
| Dead ball, cancelled delivery, revoked signal, short run/disallowed runs | ✗ | M | Retain umpire decision and explicit legal-ball/count effect |
| Legal balls, ball faced, attempted balls | △ | M | Independent fields; no-ball participation/statistics convention must be consistent |
| Runs with wicket, wicket on wide/no-ball, non-delivery dismissal | ✗ | M | Atomic composite event and rules validation |
| Bowled, caught, caught-and-bowled, LBW, stumped, hit wicket | △ | M | Method and correct bowler/fielder credit |
| Run out striker/non-striker, including before delivery | ✗ | M | Select dismissed player and ends; no bowler wicket credit |
| Obstructing field, hit ball twice, timed out | ✗ | M | Record rare valid dismissals and legal-ball treatment |
| Retired out, retired hurt/ill, return to crease, absent hurt | ✗ | M | Distinguish dismissal from retirement/absence, permitted return, no false bowler credit |
| Fielder(s), wicketkeeper, direct-hit or assisted run-out | ✗ | M | Store credited participants, allow unknown legacy identity |
| Strike on completed runs, extras, run-outs, caught dismissal, end of over | △ | M | Resolve from rules and actual ends; odd total extras alone do not determine strike |
| Manual swap strike/end correction with reason | ✗ | M | Correct umpire-confirmed position and retain audit |
| Free hit pending/consumed and permitted dismissal conditions | ✗ | M | Enable for formats applying it; carry through another wide/no-ball |
| Mid-over bowler replacement (injury/suspension), split overs | ✗ | M | Preserve both bowlers' legal balls and figures |
| Bowling arm/type, ball line, length, delivery variation, speed | ✗ | C | Optional manual capture or sensor data |
| Shot type, shot direction/sector, contact quality, lofted/ground, fielding location | ✗ | S/C | Direction should be captured early optionally; detailed tags could follow |
| Dropped catch, missed stumping/run-out, misfield, saved runs | ✗ | S | Optional fielding events and responsibility |
| Notes, umpire signal, review/decision reversal, referral | ✗ | S | Attach optional notes/review outcome without changing score twice |

MCC Laws 17–23, 25 and 32–41 are the source for the base scoring rules. ICC and league conditions add format-specific restrictions. Kirkit should record umpire-adjudicated outcomes with validation and explicit overrides where local rules differ. See sources [1–3].

### 5.3 Team innings and live scoreboard metrics

| Metric | V1 | Priority | Definition / requirement |
| --- | --- | --- | --- |
| Total runs, wickets lost, overs, legal balls | ✓ | M | Overs displayed as completed overs.remainder, never decimal overs arithmetic |
| Extras total and Wd/Nb/B/Lb/P breakdown | △ | M | Include all extras; preserve per-category counts and runs |
| Current and completed over ball-by-ball summaries | ✓ | M | Runs, wickets, extras, cumulative score and legal position |
| Current run rate (CRR) | ✓ | M | Runs × balls per over / legal balls; show on live view too |
| Target, runs required, balls remaining | ✓ | M | Apply effective innings quota and revised target |
| Required run rate (RRR) | D | M | Required runs × balls per over / remaining legal balls |
| Wickets in hand, overs remaining, balls used/available | △ | M | Based on actual playing conditions |
| Innings/over run and wicket progression | ✓ | M | Maintain accurate ordered events |
| Dot balls, scoring balls, singles/twos/threes, boundary counts, four/six runs | △ | S | Separate zero-team-run and batter-dot definitions |
| Team dot %, boundary %, boundary-run %, scoring-shot %, extras % | D | S | Defined denominator and true boundary data |
| Current partnership, last wicket, next batters, last 5 overs/last N balls | △ | S | Current partnership and FOW on full scorecard; expose on live view |
| Projected score at CRR, projected chase finish and target comparison | D | S | Clearly identify simple extrapolation |
| Powerplay/middle/death phase runs, wickets, rates and dots | D | S | Format-specific phase limits |
| Highest/lowest scoring over, maiden overs, wicket-maidens, runs per over distribution | △ | S | Maidens currently derived in PDF only |
| Worm (cumulative score), Manhattan (runs per over), run-rate and required-rate charts | D | S | Derive using legal-ball aligned event data |
| Win probability, expected total/target likelihood | ✗ | C | Validated predictive model and uncertainty |
| DLS par score and revised target, interruption time and resource information | ✗ | S | Approved competition method or manually entered official revised target at launch |

### 5.4 Batter scorecard and career metrics

| Metric | V1 | Priority | Definition / requirement |
| --- | --- | --- | --- |
| Batter name, stable ID, batting position/order, active strike | △ | M | Existing name/ID plus roster position |
| Runs, balls faced (BF), strike rate (SR) | △ | M | SR = 100 × runs/BF. No-ball BF inconsistent across app/PDF |
| Fours and sixes | △ | M | Count actual boundaries from flags |
| Dismissal description, bowler/fielder, not out, DNB, retired/absent | △ | M | isOut only, richer states required |
| Singles, twos, threes, fives, dots and scoring shots | D | S | From batter event attribution |
| Batting minutes, time at crease, balls per boundary | ✗ | S | Start/end timestamps and valid ball conventions |
| Matches, batting innings, outs, not-outs | △ | M | Matches currently counted only with a batting/bowling record |
| Career runs, balls, batting average, strike rate | ✓ | M | Average = runs/dismissals, SR = 100 × aggregate runs/BF |
| Highest score (with * for not out), 30s, 50s, 100s, 150s, 200s | D | S | Milestone counts by innings, format-aware |
| Ducks, golden ducks, diamond ducks, scores by range | D | S | Explicit definitions, dismissed zero vs not out zero |
| Career boundary totals, boundary frequency, dot-ball %, scoring-shot %, consistency | D | S | Aggregate counts, documented denominators |
| Recent form/last 5–10 innings, season/format/ball-type filters, average by batting position | D | S | Match metadata and participation needed |
| Batter-vs-bowler matchup (runs, BF, dismissals, SR, dot/boundary %) | D | S | Stable participant IDs |
| Performance by phase, opponent, venue, batting first/chasing, result, bowler type | D | S/C | Capture metadata; phase/venue filters before detailed type analysis |
| Wagon wheel, scoring areas, shot distribution, off/leg-side %, control/false-shot % | ✗ | C | Shot direction, handedness and optional contact tags |

### 5.5 Bowler scorecard and career metrics

| Metric | V1 | Priority | Definition / requirement |
| --- | --- | --- | --- |
| Bowler ID/name, spell start/end, overs and legal balls | △ | M | Stable event IDs, multiple spells and split overs |
| Runs conceded, wickets credited, economy | △ | M | Bat runs + wides + no-ball extras; exclude byes/leg-byes/independent penalties |
| Maidens (M), wicket-maidens | △ | M/S | PDF-only maidens currently; move to shared stats. Define wicket-maiden separately |
| Wides/no-balls by bowler (deliveries and runs separately) | D | M | Per-bowler breakdown from attributed events |
| Dot balls, dot %, boundary balls conceded, boundary % | D | S | Document whether legal or all attempted balls denominator |
| Bowling average, strike rate | D | M | Avg = conceded/credited wickets; SR = legal balls/credited wickets |
| Matches, bowling innings, career overs/balls, runs, wickets, economy | △ | M | Present basic totals, proper participation counts needed |
| Best bowling innings (BBI), 3/4/5-wicket hauls, 10 wickets per multi-innings match | D | S/W | BBI and limited-overs hauls first, multi-innings later |
| Hat-trick incl. across overs, maiden frequency, extras rate | D | S | Use chronological credited wickets and bowling sequences |
| Recent form, bowling spells, wickets by dismissal, phase economy/SR | D | S | Richer chronology and dismissal details |
| Matchups vs batter, left/right hand, pace/spin, venue, opponents, format | D | S/C | Stable identities and player attributes |
| Line/length pitch map, speed, deliveries by variation, control | ✗ | C | Optional observation/sensor data |

### 5.6 Fielding and wicketkeeping metrics

| Metric | V1 | Priority | Requirement |
| --- | --- | --- | --- |
| Catches, caught-and-bowled, stumpings | ✗ | M | Credit named fielders/keeper and distinguish roles |
| Direct-hit and assisted run-outs | ✗ | M | Record participating fielders and dismissal type |
| Total dismissals as fielder/keeper, innings/matches fielded | ✗ | S | Match participation independent of batting/bowling |
| Dropped catches, chances created, catch success %, missed stumpings/run-outs | ✗ | S | Optional manually captured chances |
| Misfields, boundary saves, runs saved, fielding efficiency | ✗ | C | Observational metrics with explicit methodology |
| Byes while keeping, keeper spells, catches vs stumpings | ✗ | S | Keeper identity at event time; avoid assigning blame for every bye |

### 5.7 Partnerships, wickets and match results

| Metric | V1 | Priority | Requirement |
| --- | --- | --- | --- |
| Fall of wickets: wicket #, team score, dismissed batter, over/ball | ✓ | M | Correct for non-striker, illegal-ball and non-delivery wickets |
| Partnership pair, runs, balls, wicket number and ended state | △ | M | Stable pair IDs; handle retirements and returning batter |
| Individual contribution, extras, partnership rate and time | D | S | Attribute each batter's runs and balls |
| Highest partnership, 50/100 stands, opening and last-wicket stands | D | S | Derive from pair segments |
| Innings end reason: quota, all out, target reached, concession/retirement/manual | △ | M | Persist structured reason, scorer confirmation |
| Winner, win by runs or wickets, tie | △ | M | Wicket margin follows wickets available and official rules |
| Balls remaining at win, result method, first-innings and chase summaries | △ | M | Derive from effective quota; preserve outcome method |
| Abandoned, cancelled, no result, walkover, forfeited, awarded, paused/resumed | ✗ | M | Distinguish incomplete play from a normal loss |
| Revised innings quota and target, rain interruption, official override | ✗ | M | Manual official target/method first; full DLS later |
| Super over, repeated super overs, configured tie-breaker | ✗ | S | Separate innings/result context |
| Player of match, best batter/bowler/fielder, MVP points | ✗ | S | Manual awards first; transparent optional ranking model |
| Margin summary, head-to-head, team wins/losses/ties/no results, win % | D | S | Stable teams and result states |
| Multi-innings aggregate, lead/trail, declaration, follow-on, draw, innings victory | ✗ | W | Future Test/multi-day support |

## 6. Concrete issues found in V1

| ID | Severity | Source evidence and impact | Required outcome |
| --- | --- | --- | --- |
| G01 | Critical | `engine.ts` uses exclusive action kinds and hard-coded extras +1; `migrations.ts` constrains eventType to nine values | Atomic composite scoring (bat, extras, dismissal, validity, ends) |
| G02 | Critical | `engine.ts` increments wickets and bowler wickets together and marks striker out for all wickets | Dismissal-specific credit and selectable batter |
| G03 | Critical | `engine.ts` ends at wickets >= 10; `calculateResult.ts` computes 10 minus wickets | Match roster/rules determine all-out and margin |
| G04 | High | `engine.ts` excludes all no-balls from BF; `export/scorecardStats.ts` adds them for PDF | One shared BF convention across live, history, career and PDF |
| G05 | High | `scorecard.ts` identifies fours/sixes from distinct event types that also stand for numeric run totals | Store true boundary type separately |
| G06 | High | `engine.ts` only changes bowler at completed over boundary and allows selecting same bowler again, with no quota validation | Enforce configured bowling conditions and mid-over replacement |
| G07 | High | `repository.ts` permits arbitrary names and career match counts from batting/bowling rows only | Match squad, durable player identity and participation records |
| G08 | High | `repository.ts` blocks undo of earlier innings after chase start and lacks undo of initial setup or arbitrary delivery correction | Safe audited edit/replay with target/result recalculation and validation |
| G09 | High | `calculateResult.ts` compares innings totals after manual finish, without interruption or no-result state | Distinct completion reasons and official result rules |
| G10 | High | Toss fields initialized null but no corresponding start input; match setup limited to teams/overs | Complete match header, metadata and rule configuration |
| G11 | High | `export/scorecardStats.ts` separately derives maidens; scorecard/career lack shared equivalent | Shared canonical scorecard statistics |
| G12 | High | Local DB is authoritative; legacy import into empty DB only, no regular backup/restore path identified | Restorable score archive, migration health and optional sync |
| G13 | Medium | `scorecard.ts` and legacy event model rely on names in several aggregations; missing non-striker possible in imported matches | Stable IDs and honest unknowns for historical data |
| G14 | Medium | `getMatches` loads all rows; scoring repeatedly loads match and history, saves state/snapshots | Profile long matches and large history, paginate/index as needed |

These are static findings. Validate each scoring scenario on release builds. Existing offline, undo and data isolation behavior should be covered by regression checks.

## 7. Competitive product scope

CricHeroes' official materials confirm match/tournament scoring, detailed scorecards and charts, public live scoring, team/player profiles and leaderboards, PRO insights, live streaming, discovery and tournament management. Feature availability and subscription entitlements may change. References [4–8].

| Product capability | Kirkit V1 | MoSCoW | Competitive goal |
| --- | --- | --- | --- |
| Offline scorebook and resume, PDF sharing | ✓ | M | Reliable full match in airplane mode, understandable scorecard |
| Complete standard scoring and custom local rules | △ | M | All common legal cricket delivery combinations |
| Transparent detailed scorecard and career statistics | △ | M | Consistent batting/bowling/fielding |
| Backup, restore, data portability (JSON/CSV plus PDF) | △ | M | Loss-resilient local match archive; explicit restore validation |
| Match/roster corrections and player merge, archive/delete | △ | M | Preserve history and accurate identities |
| First-run offline guest mode, optional account linking | ✗ | S | Remove connectivity barrier to starting a new scorebook |
| Password reset, account recovery/deletion, privacy controls and support | △ | M | Complete account lifecycle for public launch |
| Search, filter by date/team/format/venue, history pagination | △ | S | Manage season-long histories |
| Live public scorecard link, ball-by-ball updates and commentary | ✗ | S | Spectator sharing when internet returns |
| Online backup and cross-device sync with scoring ownership/handoff | ✗ | S | Recover on a new device and avoid duplicate events |
| Scorer permissions, team admins, co-scorer review and verification | ✗ | S | Controlled collaboration and trust |
| Team branding, player profiles, photos, player identity across teams | △ | S | Portable career identity |
| Team stats, player comparisons, head-to-head, rankings, form | △ | S | Meaningful player/team analytics |
| Charts and basic match insights | ✗ | S | Worm, Manhattan, run-rate, partnership and dismissal graphs |
| Tournaments/leagues | ✗ | S | Organizer, fixtures, rounds/groups, schedule, teams, points, NRR, brackets, standings, leaderboard, awards |
| Offline tournament operations | ✗ | S | Score fixtures and update local standings without internet |
| Invitations, follow team/player, match notifications | ✗ | S | Retention and spectator engagement |
| Wagon wheel, pitch map, shot maps, advanced matchup insights | ✗ | C | Optional capture, unobtrusive scoring |
| Scoreboard display mode, QR sharing, image highlights, embeddable ticker | ✗ | C | Ground and social media distribution |
| Multilingual interface, accessibility and larger scorer controls | △ | M/S | Accessible controls and readable outdoor UI are Must; localization expansion Should |
| Profiles/discovery of grounds, scorers, umpires, players and teams | ✗ | C | Local cricket network |
| Live stream, video highlight generation, score overlay | ✗ | C | Integrate synchronized scores and video |
| Premium analytics/subscription, payments, team/organizer tools | ✗ | C | Monetize after proving retention; basic scoring remains accessible |
| Marketplace, news/social feeds, fantasy, betting, automated ball tracking | ✗ | W | Outside proposed release scope |
| Test/multi-day, The Hundred specialized conditions, indoor pairs cricket | ✗ | W | Separate rule packs once primary limited-overs scoring is mature |

### Tournament metrics required in the Should phase

Record matches played, won, lost, tied, no result, points, penalties, group, qualification rank and head-to-head. Keep runs scored/conceded and legal-ball denominators for net run rate (NRR = aggregate scoring rate minus aggregate conceding rate), applying competition-specific all-out and shortened-match conventions. Include fixture dates, venues, round/bracket, team eligibility, tie-break rules, batting/bowling/fielding leaders, awards and auditable corrections. Avoid averaging individual match NRR values.

## 8. Data architecture needed for reliable metrics

Keep the existing offline-first stack. Evolve the domain model before adding visual analytics.

| Data entity | Proposed fields and behaviors |
| --- | --- |
| Match and rules snapshot | Format, category, venue/date, toss, squads, innings quota, wickets available, balls per over, extras policy, free-hit, quota and tie-break settings, rule version |
| Player and participation | Stable player identity across teams, match roster/role, batting/bowling/fielding eligibility, historical display name, substitute/keeper status |
| Innings | Sequence, target and revision history, effective quota, result/end reason, wickets/balls available, timestamps |
| Delivery | Stable ID, sequence, attempt and legal position, striker/non-striker/bowler IDs, bat runs, wides, no-ball, byes, leg-byes, penalties, completed runs, boundary kind, legal-ball and BF flags, free-hit state, end transition, timestamp |
| Dismissal | Delivery or standalone event reference, dismissed player, dismissal type, credited bowler when applicable, fielders, runs allowed, wicket count effect |
| Other events | Retirement/return, strike correction, bowler replacement, penalty, interruption, target revision, innings start/end, umpire override |
| Optional observations | Shot sector, line/length, ball/shot type, fielding chance, commentary and tags |
| Scorecard projections | Batting, bowling, fielding, team, partnership, FOW and career statistics from one canonical calculation layer |
| Action and audit history | Unique command ID, revision, actor, timestamp, before/after or replayable events, correction/undo/redo and reasons |
| Sync/backup | Local durable outbox, per-match scoring authority, idempotent server upload, conflict policy, schema/versioned archive and restore verification |

Preserve the existing SQLite schema through additive/versioned migrations, including legacy snapshots. Historical simplified events cannot reveal which wicket type, fielders, true boundary or missing partner actually occurred. Represent those values as unknown where evidence is absent. Maintain legacy calculation semantics or clearly label statistical revisions, and avoid silently inventing missing facts. Use the same calculator for live UI, career, PDF and optional server views. Rate calculations return unavailable when their denominator is zero.

### Core scoring invariants

- Innings runs = sum of batter runs + every credited extras category (with explicit rules for penalties awarded to the other side).
- Bowler conceded = bat runs + wides + no-ball extras charged to that bowler.
- Team wickets count dismissals that end a batter's innings under the applicable rules; credited bowler wickets are a subset.
- Legal balls = sum of delivery validity flags; overs derived from legal balls and balls-per-over, never floating-point over notation.
- BF is independent of legal balls, with wides and exceptional non-delivery/invalid events handled under a documented statistics convention.
- Boundaries are counted from boundary flags, not from the numeric run value.
- Partnership contributions, fall of wickets and per-over cumulative scores reconcile with event history.
- Replaying the same ordered valid events yields the same score, result and statistics. Undo, correction, replay and sync preserve that property.

## 9. Roadmap and acceptance gates

| Phase | Deliverables | Exit criteria |
| --- | --- | --- |
| 1 — Scoring foundation (Must) | Composite delivery/dismissal model, all extras, rules presets, roster limits, correct ends and result handling, shared stats, migrations | Golden scoring scenarios pass across engine/database/UI/PDF; v1 data opens safely |
| 2 — Market-ready offline release (Must) | Full scorecards, fielding stats, recovery/backup/export, correction workflow, account lifecycle, accessible scorer UX, crash reporting and release checks | Real matches completed offline on Android/iOS, restore tested, no known critical scoring defects |
| 3 — Connected cricket (Should) | Public live link, sync, identity across teams, scoring permissions/handoff, notifications, search and charts | Offline-to-online upload converges without lost/duplicate deliveries; published score matches device |
| 4 — Clubs and competitions (Should) | Fixtures, standings/NRR, leaders, leagues, tie-breaks, advanced team stats and competition rules | Complete tournament from setup through finals with corrected standings |
| 5 — Competitive analytics and growth (Could) | Shot maps, advanced analysis, streaming integrations, discovery, subscriptions | Measure adoption/retention before expanding further |

No implementation duration is estimated because team size, launch date and delivery capacity are unknown. Prioritize dependencies in the above order; phases 1 and 2 are the proposed market launch gate.

### Minimum scenario matrix to verify before launch

| Scenario | Expected result |
| --- | --- |
| Six legal dots and intervening wide/no-ball | Over advances only on counted balls; correct maiden eligibility |
| Four byes / one leg-bye | Team extras increase, bowler conceded unchanged, strike according to actual ends |
| No-ball + six off bat | Team +7, batter +6, bowler +7, no legal-ball advancement; free-hit under applicable rules |
| No-ball + two byes | Team +3, no-ball +1 and byes +2, bowler +1 |
| Wide plus one completed run | Team/wides +2, ends swap, no ball faced or legal ball |
| All-run four and overthrow five | Correct bat runs, no false boundary, correct ends |
| Run-out after completed run on legal/wide/no-ball delivery | Correct player, credited runs, end placement, wicket, no bowler wicket |
| Stumped off wide | Wide extras and credited bowler/keeper wicket without advancing legal count |
| Invalid bowled dismissal on no-ball/free hit | Prevent invalid dismissal while allowing valid recorded outcome |
| Caught on sixth ball, non-striker run-out before delivery | Correct replacement and next striker according to rules |
| Retired hurt returns and retired out | Correct eligibility, wicket count and batting average |
| Bowler injured mid-over and next over same bowler | Split figures and apply quota/consecutive-over rules |
| Five-player innings, last-batter-standing preset | End and winning wicket margin match configured rules |
| Chase won on a wide or boundary; exact tie | Correct completion, credited runs, remaining balls and margin |
| Rain pause, revised target, abandoned match | Correct official result and preserved original target history |
| Penalty runs, short run, dead ball | Accurate accounting and no phantom balls |
| Undo winning ball, correction in first innings after chase start | Safe target/result recomputation or explicit invalidation for review |
| Repeated tap/retry, app killed mid-transaction, restart offline | One committed event, consistent scoreboard and undo state |
| Import old matches, migration, export/restore to new device | Preserve scores, history and unknown fields; validate account boundaries |
| Compare live, history, career, PDF and public sync scorecards | Identical canonical totals and rates |
| Large history and long match, poor network, low storage | Responsive controls, clear errors, committed data retained |

## 10. Launch readiness and growth metrics

Beyond cricket statistics, track product health with privacy-conscious instrumentation. These are proposed measurements, since no production analytics were identified.

| Metric | Priority | Measurement |
| --- | --- | --- |
| Score accuracy/reconciliation rate | M | Percentage of completed scorecards passing internal invariants and sampled scorer review |
| Offline match completion rate | M | Completed offline matches / offline matches started, with abandoned classified separately |
| Data loss, duplicate deliveries and restore success | M | Incident rate and verified recovery attempts |
| Crash-free scoring sessions, save latency P95 | M | Device-specific and offline/online modes |
| Activation and time to first scored ball | M | New users reaching valid first delivery and elapsed time |
| Matches per scorer, weekly active scorers, D7/D30 retention | S | Distinct active accounts/devices and repeat scoring |
| PDF exports, share success, spectator opens and re-engagement | S | Feature adoption with delivery success measured where possible |
| Teams returning each week, player linkage, tournament completion | S | Club adoption and data completeness |
| Sync backlog, conflict rate and public score freshness | S | Applicable once sync exists |
| Paid conversion, churn and revenue per paying user | C | Applicable once monetization exists |

Public release should also verify account recovery/deletion, privacy notice and consent, device data handling, secure transport, production auth availability, crash diagnostics, app store assets, onboarding and support contact. Existing backend CI is useful; add mobile build and migration verification as part of release work. Proposed marketing promise after validation: score a complete grassroots cricket match offline, retain it reliably and share a professional scorecard.

## 11. Source references

### Cricket rules and competition conditions

1. MCC, [Laws of Cricket, 2017 Code, fourth edition (2026)](https://www.lords.org/getmedia/a4ef9f77-2a25-4f5b-a286-4601f08e6334/Laws-of-Cricket-2017-Code-4th-Edition-%282026%29_5.pdf). Laws 1–3 (participants and scorers), 12–23 (play, innings, result, overs, runs, boundaries and extras), 24–28 (fielders, batters and keepers), 32–42 (dismissals, unfair play and conduct).
2. MCC, [New edition effective October 2026](https://www.lords.org/lords/news-stories/mcc-announces-new-edition-of-laws-from-1-october-2026). Use effective rule versions, including revised overthrow provisions.
3. ICC, [Men's T20I playing conditions](https://images.icc-cricket.com/image/upload/prd/rz8dfczzfiwa0pwzmcs3.pdf). Format-specific conditions and result procedures, including interruptions and super overs. Local tournaments may adopt different conditions.

### Competitor evidence (official CricHeroes publications)

4. [Scoring workflow, team profiles, tournament tools and live streaming](https://blog.cricheroes.com/how-to-score-a-cricket-match-with-cricheroes-app/).
5. [Scorecards and detailed match insights](https://blog.cricheroes.com/improving-grassroots-cricket-one-scorecard-at-a-time/).
6. [Tournament management and match graphs](https://blog.cricheroes.com/how-to-host-a-cricket-tournament-on-the-cricheroes-app/) and [tournament offering](https://cricheroes.com/score-cricket-tournaments-free).
7. [Wagon wheel and advanced analysis](https://blog.cricheroes.com/wagon-wheel-in-cricket-how-to-make-with-cricheroes-app/).
8. [Lifetime player/team stats and leaderboards](https://blog.cricheroes.com/every-match-is-worth-scoring/) and [PRO feature overview](https://blog.cricheroes.com/cricheroes-pro-just-got-better/).

### Repository evidence

- [Mobile dependencies](mobile/package.json), [backend dependencies](backend/package.json), [mobile app configuration](mobile/app.json), [EAS profiles](mobile/eas.json), [backend CI](.github/workflows/backend.yml).
- [Offline architecture](docs/OFFLINE-FIRST.md), [scoring feature history](docs/SCORING-FEATURES.md), [README](README.md).
- [Scoring rules](mobile/src/cricket/engine.ts), [domain models](mobile/src/cricket/models.ts), [repository](mobile/src/cricket/repository.ts), [SQLite migrations](mobile/src/database/migrations.ts), [database opening](mobile/src/database/open.ts).
- [Scorecard calculator](mobile/src/cricket/scorecard.ts), [result calculator](mobile/src/cricket/calculateResult.ts), [API types](mobile/src/types/api.ts), [PDF statistics](mobile/src/export/scorecardStats.ts).
- [Scoring screen](mobile/src/app/innings/%5BinningsId%5D.tsx), [match detail screen](mobile/src/app/matches/%5BmatchId%5D.tsx), [match centre](mobile/src/app/index.tsx), [scorecard UI](mobile/src/components/ScorecardDetails.tsx).
- [PostgreSQL schema](backend/prisma/schema.prisma), [mobile tests](mobile/tests/), [backend tests](backend/tests/).

## 12. Conclusion

Kirkit's next release should focus on accuracy, complete cricket event capture, reliable recovery and flexible local-match rules. This makes the current offline architecture a strong foundation for trustworthy scorecards and all subsequent cricket analytics. Connected sharing, club profiles and tournaments are the next priorities for direct CricHeroes competition. The report proposes scope and sequencing only; no code changes are required for this audit.

