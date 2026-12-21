import type { LocalDatabase, SqlConnection } from '../database/types.ts';
import { linkPlayers, loadMatch, normalizeMatch, put, saveMatch } from '../database/store.ts';
import { applyScoring, checkCompletion, newInnings, playerName, restoreSnapshot, takeSnapshot } from './engine.ts';
import { createBackupRepository } from './backup.ts';
import { createPublicationRepository } from './publication.ts';
import { normalizePhone } from './phone.ts';
import { normalizePlayerEmail } from '../../../backend/src/cricket-core/playerEmail.ts';
import { calculateScorecard, legacyNoBallsFaced } from './scorecard.ts';
import type { Command, CorrectionAction, IdFactory, LocalInnings, LocalMatch, LocalPlayer, ScoringAction, StoredAction, UndoSnapshot } from './models.ts';
import type { CreateMatchInput, MatchDetails, MatchListItem, ScoreboardInnings, StartMatchInput, Team, TeamStats } from '../types/api.ts';

export function createCricketRepository(db: LocalDatabase, id: IdFactory, clock = () => new Date().toISOString()) {
  async function stateForInnings(tx: SqlConnection, inningsId: string) {
    const row = await tx.getFirstAsync<{ matchId: string }>('SELECT matchId FROM innings WHERE id=?', inningsId);
    if (!row) throw new Error('Innings not found on this device.');
    const state = await loadMatch(tx, row.matchId);
    return { state, innings: state.innings.find(i => i.id === inningsId)! };
  }
  async function scoreboard(tx: SqlConnection, inningsId: string, loaded?: Awaited<ReturnType<typeof stateForInnings>>): Promise<ScoreboardInnings> {
    const { state, innings } = loaded ?? await stateForInnings(tx, inningsId);
    const last = await tx.getFirstAsync<StoredAction>("SELECT * FROM match_actions WHERE matchId=? AND kind NOT IN ('UNDO','REWIND','EDIT_DELIVERY') AND undoneAt IS NULL ORDER BY revision DESC LIMIT 1", state.match.id);
    const canUndo = !!last?.snapshot && last.inningsId === inningsId && state.match.currentInnings === innings.inningsNumber;
    return { ...innings, players: innings.players.map(player => ({ ...player, retired: Boolean(player.retired), ballsFaced: player.ballsFaced + legacyNoBallsFaced(player, innings.ballEvents) })), ballEvents: [...innings.ballEvents].reverse(), match: state.match, canUndo, undoLabel: canUndo ? last!.kind.replaceAll('_', ' ').toLowerCase() : null };
  }
  async function perform(inningsId: string, action: ScoringAction | { kind: 'UNDO' } | CorrectionAction, command: Command) {
    return db.transaction(async tx => {
      const { state, innings } = await stateForInnings(tx, inningsId);
      const fingerprint = JSON.stringify({ inningsId, action });
      const previous = await tx.getFirstAsync<StoredAction>('SELECT * FROM match_actions WHERE matchId=? AND requestId=?', state.match.id, command.requestId);
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new Error('This action ID was already used for a different score.');
        return scoreboard(tx, inningsId);
      }
      if (command.revision !== undefined && command.revision !== state.match.revision) throw new Error('The score has changed. Refresh the scoreboard before scoring again.');
      if (state.match.currentInnings !== innings.inningsNumber) throw new Error('Only the current innings can be changed.');
      const snapshot = takeSnapshot(state, innings);
      const now = clock();
      if (action.kind === 'REWIND' || action.kind === 'EDIT_DELIVERY') {
        if (!Number.isInteger(action.sequence) || action.sequence < 1 || !innings.ballEvents.some(event => event.sequence === action.sequence)) throw new Error('Choose a recorded delivery.');
        const actions = await tx.getAllAsync<StoredAction>("SELECT * FROM match_actions WHERE matchId=? AND inningsId=? AND kind NOT IN ('UNDO','REWIND','EDIT_DELIVERY') AND undoneAt IS NULL ORDER BY revision DESC", state.match.id, inningsId);
        const affected: StoredAction[] = [];
        for (const item of actions) {
          if (!item.snapshot) break;
          const before = JSON.parse(item.snapshot) as UndoSnapshot;
          if (!Number.isInteger(before.sequence)) break;
          affected.push(item);
          if (before.sequence === action.sequence - 1) {
            restoreSnapshot(state, innings, before);
            break;
          }
        }
        if (innings.ballEvents.at(-1)?.sequence !== (action.sequence === 1 ? undefined : action.sequence - 1)) throw new Error('This delivery has no available correction history.');
        if (action.kind === 'EDIT_DELIVERY') {
          // Replay the corrected delivery and all subsequent actions in order.
          // Any invalid transition rolls the entire correction back.
          const replay = affected.reverse().map((item, index): ScoringAction => {
            if (index === 0) return { kind: 'DELIVERY', delivery: action.delivery };
            try {
              const parsed = JSON.parse(item.fingerprint) as { action?: ScoringAction };
              if (parsed.action?.kind !== item.kind) throw new Error('Unavailable action');
              return parsed.action;
            } catch {
              throw new Error('A later action has no replay data. Rewind and re-enter these deliveries instead.');
            }
          });
          for (const item of affected) await tx.runAsync('UPDATE match_actions SET undoneAt=? WHERE id=?', now, item.id);
          await tx.runAsync('DELETE FROM ball_events WHERE inningsId=? AND sequence>=?', innings.id, action.sequence);
          for (const [index, replayAction] of replay.entries()) {
            const before = takeSnapshot(state, innings);
            try {
              applyScoring(state, innings, replayAction, id, affected[index].createdAt);
              await linkPlayers(tx, state, innings);
            } catch (error) {
              throw new Error('Correction cannot replay later actions: ' + (error instanceof Error ? error.message : 'invalid score') + '. Rewind and re-enter if needed.');
            }
            state.match.revision++;
            await put(tx, 'match_actions', { id: id(), matchId: state.match.id, inningsId, requestId: id(),
              fingerprint: JSON.stringify({ inningsId, action: replayAction }), kind: replayAction.kind,
              revision: state.match.revision, snapshot: JSON.stringify(before), undoneAt: null, createdAt: now });
          }
        } else {
          for (const item of affected) await tx.runAsync('UPDATE match_actions SET undoneAt=? WHERE id=?', now, item.id);
        }
      } else if (action.kind === 'UNDO') {
        const last = await tx.getFirstAsync<StoredAction>("SELECT * FROM match_actions WHERE matchId=? AND kind NOT IN ('UNDO','REWIND','EDIT_DELIVERY') AND undoneAt IS NULL ORDER BY revision DESC LIMIT 1", state.match.id);
        if (!last?.snapshot || last.inningsId !== inningsId) throw new Error('There is no action to undo in this innings.');
        restoreSnapshot(state, innings, JSON.parse(last.snapshot) as UndoSnapshot);
        await tx.runAsync('UPDATE match_actions SET undoneAt=? WHERE id=?', now, last.id);
      } else {
        applyScoring(state, innings, action, id, now);
        await linkPlayers(tx, state, innings);
      }
      state.match.revision++;
      state.match.updatedAt = now;
      await saveMatch(tx, state);
      await put(tx, 'match_actions', {
        id: id(), matchId: state.match.id, inningsId, requestId: command.requestId, fingerprint,
        kind: action.kind, revision: state.match.revision, snapshot: action.kind === 'UNDO' || action.kind === 'REWIND' || action.kind === 'EDIT_DELIVERY' ? null : JSON.stringify(snapshot), undoneAt: null, createdAt: now,
      });
      return scoreboard(tx, inningsId, { state, innings });
    });
  }
  const repository = {
    ...createPublicationRepository(db, clock),
    ...createBackupRepository(db, id),
    getMatches: (limit?: number, offset = 0) => db.transaction(async tx => (await tx.getAllAsync<LocalMatch>(
      'SELECT * FROM matches ORDER BY createdAt DESC, id DESC LIMIT ? OFFSET ?', limit ?? -1, offset)).map(normalizeMatch)),
    getMatchPage: (filter: 'all' | 'active' | 'completed', after?: { createdAt: string; id: string }) => db.transaction(async tx => {
      const status = filter === 'active' ? "status!='COMPLETED'" : filter === 'completed' ? "status='COMPLETED'" : '1=1';
      const cursor = after ? ' AND (createdAt < ? OR (createdAt = ? AND id < ?))' : '';
      const rows = await tx.getAllAsync<LocalMatch>('SELECT * FROM matches WHERE '+status+cursor+' ORDER BY createdAt DESC,id DESC LIMIT 31', ...(after ? [after.createdAt,after.createdAt,after.id] : []));
      const count = await tx.getFirstAsync<{ total: number; active: number }>("SELECT COUNT(*) AS total, COALESCE(SUM(status!='COMPLETED'),0) AS active FROM matches");
      const matches = rows.slice(0,30).map(normalizeMatch);
      const summaries = matches.length ? await tx.getAllAsync<MatchListItem['scores'][number] & { matchId: string }>(
        'SELECT matchId,battingTeamName,runs,wickets,completedOvers,ballsInCurrentOver FROM innings WHERE matchId IN ('+matches.map(()=>'?').join(',')+') ORDER BY inningsNumber', ...matches.map(match=>match.id)) : [];
      const byMatch = new Map<string, MatchListItem['scores']>();
      for (const { matchId, ...score } of summaries) {
        const group = byMatch.get(matchId) ?? [];
        group.push(score);
        byMatch.set(matchId,group);
      }
      const syncRows = matches.length ? await tx.getAllAsync<{ matchId: string; revision: number | null; pending: string | null; lastError: string | null }>(
        'SELECT matchId,revision,pending,lastError FROM backup_sync WHERE matchId IN ('+matches.map(()=>'?').join(',')+')', ...matches.map(match=>match.id)) : [];
      const syncByMatch = new Map(syncRows.map(row => [row.matchId, row]));
      return {
        matches: matches.map(match => {
          const sync = syncByMatch.get(match.id);
          const syncState: MatchListItem['syncState'] = sync?.lastError
            ? 'ERROR'
            : sync?.revision === match.revision && !sync.pending
              ? 'SYNCED'
              : sync?.revision != null || sync?.pending
                ? 'PENDING'
                : 'LOCAL';
          return { ...match, syncState, scores: byMatch.get(match.id) ?? [] };
        }),
        hasMore: rows.length > 30,
        total: count?.total ?? 0,
        active: count?.active ?? 0,
      };
    }),
    getMatch: (matchId: string): Promise<MatchDetails> => db.transaction(async tx => {
      const state = await loadMatch(tx, matchId);
      return { ...state.match, innings: state.innings.map(innings => ({ ...innings, scorecard: calculateScorecard(innings) })) };
    }),
    getInnings: (inningsId: string) => db.transaction(tx => scoreboard(tx, inningsId)),
    createMatch: (input: CreateMatchInput) => db.transaction(async tx => {
      let team1Name = playerName(input.team1Name), team2Name = playerName(input.team2Name);
      if (team1Name.toLowerCase() === team2Name.toLowerCase()) throw new Error('Choose two different teams.');
      if (!Number.isInteger(input.oversLimit) || input.oversLimit < 1 || input.oversLimit > 2147483647) throw new Error('Enter a positive whole number of overs.');
      for (const [teamId, name] of [[input.team1Id, team1Name], [input.team2Id, team2Name]]) {
        if (!teamId) continue;
        const team = await tx.getFirstAsync<{ name: string }>('SELECT name FROM teams WHERE id=?', teamId);
        if (!team || team.name !== name) throw new Error('Choose a saved team from this account, or enter a custom team.');
      }
      let team1Id = input.team1Id ?? null, team2Id = input.team2Id ?? null;
      if (input.saveTeams) {
        async function resolveTeam(name: string, teamId: string | null) {
          if (teamId) return { id: teamId, name };
          const saved = await tx.getFirstAsync<{ id: string; name: string }>('SELECT id,name FROM teams WHERE nameKey=?', name.toLowerCase());
          if (saved) return saved;
          const team = { id: id(), name };
          await tx.runAsync('INSERT INTO teams(id,name,nameKey) VALUES (?,?,?)', team.id, name, name.toLowerCase());
          return team;
        }
        const first = await resolveTeam(team1Name, team1Id), second = await resolveTeam(team2Name, team2Id);
        team1Id = first.id; team1Name = first.name; team2Id = second.id; team2Name = second.name;
      }
      const size = input.playersPerSide ?? 11;
      if (!Number.isInteger(size) || size < 2 || size > 11) throw new Error('Choose 2 to 11 players per side.');
      const quota = input.bowlerOversLimit ?? null;
      if (quota !== null && (!Number.isInteger(quota) || quota < 1 || quota > input.oversLimit)) throw new Error('Choose a valid bowler over limit.');
      function squad(names?: string[]) {
        if (!names?.length) return undefined;
        const clean = names.map(playerName);
        if (clean.length !== size || new Set(clean.map(n => n.toLowerCase())).size !== size) throw new Error('Each squad must contain the configured number of distinct players.');
        return clean;
      }
      const ground = input.ground?.trim() || null;
      if (ground && ground.length > 120) throw new Error('Ground name is too long.');
      if (input.ballType && !['LEATHER', 'TENNIS', 'RUBBER', 'OTHER'].includes(input.ballType)) throw new Error('Choose a valid ball type.');
      if (input.pitchType && !['TURF', 'MATTING', 'CEMENT', 'OTHER'].includes(input.pitchType)) throw new Error('Choose a valid pitch type.');
      if (input.matchFormat && !['LIMITED_OVERS', 'BOX_CRICKET'].includes(input.matchFormat)) throw new Error('Choose a supported match format.');
      if (input.scheduledAt && !Number.isFinite(Date.parse(input.scheduledAt))) throw new Error('Choose a valid match date and time.');
      const now = clock();
      const match: LocalMatch = {
        id: id(), team1Id, team2Id, team1Name, team2Name,
        ground, ballType: input.ballType ?? null, pitchType: input.pitchType ?? null, matchFormat: input.matchFormat ?? null,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt).toISOString() : null, wagonWheelEnabled: input.wagonWheelEnabled ?? null,
        oversLimit: input.oversLimit, playersPerSide: size, bowlerOversLimit: quota, freeHitEnabled: input.freeHitEnabled ?? false, team1Squad: squad(input.team1Squad), team2Squad: squad(input.team2Squad), battingFirstTeam: null, tossWinner: null, tossDecision: null,
        currentInnings: 1, status: 'CREATED', firstInningsRuns: null, firstInningsWickets: null,
        target: null, winner: null, result: null, revision: 0, createdAt: now, updatedAt: now,
      };
      const phoneKeys = new Set<string>();
      const emailKeys = new Set<string>();
      const names = new Set<string>();
      const links = (input.playerLinks ?? []).map(link => {
        const squad = link.side === 1 ? match.team1Squad : match.team2Squad;
        const name = squad?.find(member => member.toLowerCase() === link.name.trim().toLowerCase());
        const phone = link.phone?.trim() ? normalizePhone(link.phone) : null;
        const email = link.email?.trim() ? normalizePlayerEmail(link.email) : null;
        if (!name || (link.phone?.trim() && !phone)) throw new Error('Enter valid phone links for the selected playing squads.');
        if (link.email?.trim() && !email) throw new Error('Enter a valid player email.');
        const key = `${link.side}:${name.toLowerCase()}`;
        if (names.has(key) || (phone && phoneKeys.has(phone))) throw new Error('A phone number can identify only one player in this match.');
        names.add(key); if (phone) phoneKeys.add(phone);
        if (email && emailKeys.has(email)) throw new Error('An email can identify only one player in this match.');
        if (email) emailKeys.add(email);
        return { side: link.side, name, phone, email };
      });
      // Match creation also supports callers that provide squads without explicit phone links.
      for (const side of [1, 2] as const) {
        const teamId = side === 1 ? match.team1Id : match.team2Id;
        const squad = side === 1 ? match.team1Squad : match.team2Squad;
        if (!teamId || !squad) continue;
        for (const name of squad) {
          if (names.has(side + ':' + name.toLowerCase())) continue;
          const player = await tx.getFirstAsync<{ phone: string | null; email: string | null }>('SELECT phone,email FROM players WHERE teamId=? AND nameKey=?', teamId, name.toLowerCase());
          const phone = normalizePhone(player?.phone ?? '');
          const email = normalizePlayerEmail(player?.email ?? '');
          if (phone && phoneKeys.has(phone)) throw new Error('A phone number can identify only one player in this match.');
          if (phone) phoneKeys.add(phone);
          if (email && emailKeys.has(email)) throw new Error('An email can identify only one player in this match.');
          if (email) emailKeys.add(email);
          links.push({ side, name, phone, email });
        }
      }
      if (input.saveTeams) {
        for (const link of links) {
          const teamId = link.side === 1 ? match.team1Id : match.team2Id;
          if (!teamId) continue;
          const current = await tx.getFirstAsync<{ id: string; phone: string | null; email: string | null }>('SELECT id,phone,email FROM players WHERE teamId=? AND nameKey=?', teamId, link.name.toLowerCase());
          if (current?.email && link.email && current.email !== link.email) throw new Error(link.name + ' already has a different email. Edit the saved player first.');
          if (link.email && await tx.getFirstAsync('SELECT id FROM players WHERE teamId=? AND email=? AND nameKey!=?', teamId, link.email, link.name.toLowerCase())) throw new Error('Use the existing player linked to this email.');
          if (current?.phone && link.phone && current.phone !== link.phone) {
            throw new Error(link.name + ' already has a different phone linked on this team. Edit the saved player before creating this match.');
          }
          if (link.phone) {
            const conflicts = await tx.getAllAsync<{ id: string; teamId: string; name: string }>('SELECT id,teamId,name FROM players WHERE phone=?', link.phone);
            const duplicate = conflicts.find(player => player.teamId === teamId && player.id !== current?.id);
            if (duplicate) throw new Error('Use the existing squad member ' + duplicate.name + ' for this phone.');
            if (conflicts.length && !conflicts.some(player => player.name.toLowerCase() === link.name.toLowerCase())) {
              throw new Error('This phone belongs to ' + conflicts[0].name + '. Select that existing player.');
            }
          }
          if (current) {
            if (!current.phone && link.phone) await tx.runAsync('UPDATE players SET phone=? WHERE id=?', link.phone, current.id);
            if (!current.email && link.email) await tx.runAsync('UPDATE players SET email=? WHERE id=?', link.email, current.id);
          } else {
            await tx.runAsync('INSERT INTO players(id,teamId,name,nameKey,phone,email) VALUES (?,?,?,?,?,?)', id(), teamId, link.name, link.name.toLowerCase(), link.phone, link.email);
          }
        }
      }
      await put(tx, 'matches', match);
      for (const link of links) await tx.runAsync('INSERT INTO match_player_links(matchId,side,nameKey,name,phone,email,participantId) VALUES (?,?,?,?,?,?,lower(hex(randomblob(16))))', match.id, link.side, link.name.toLowerCase(), link.name, link.phone, link.email);
      if (links.some(link => link.email)) await tx.runAsync('INSERT INTO match_publications(matchId,isPublic) VALUES (?,0)', match.id);
      return match;
    }),
    startMatch: (matchId: string, setup: StartMatchInput) => db.transaction(async tx => {
      const state = await loadMatch(tx, matchId);
      if (state.match.status !== 'CREATED') throw new Error('This match has already started. Open its scoreboard.');
      if (![state.match.team1Name, state.match.team2Name].includes(setup.battingFirstTeam)) throw new Error('Choose one of the match teams to bat first.');
      if (setup.tossWinner || setup.tossDecision) {
        if (![state.match.team1Name, state.match.team2Name].includes(setup.tossWinner ?? '') || !['BAT', 'BOWL'].includes(setup.tossDecision ?? '')) throw new Error('Choose the toss winner and decision.');
        if ((setup.tossWinner === setup.battingFirstTeam) !== (setup.tossDecision === 'BAT')) throw new Error('Toss decision must agree with the batting team.');
        state.match.tossWinner = setup.tossWinner!;
        state.match.tossDecision = setup.tossDecision!;
      }
      const innings = newInnings(state, 1, setup.battingFirstTeam, setup, id);
      state.innings.push(innings);
      Object.assign(state.match, { status: 'IN_PROGRESS', battingFirstTeam: setup.battingFirstTeam, updatedAt: clock(), revision: state.match.revision + 1 });
      await linkPlayers(tx, state, innings);
      await saveMatch(tx, state);
      await tx.runAsync('INSERT INTO innings_openers(inningsId,setup) VALUES (?,?)', innings.id, JSON.stringify(setup));
      return { ...state.match, innings: state.innings };
    }),
    startSecondInnings: (matchId: string, setup: Omit<StartMatchInput, 'battingFirstTeam'>) => db.transaction(async tx => {
      const state = await loadMatch(tx, matchId);
      const first = state.innings.find(i => i.inningsNumber === 1);
      if (!first || first.status !== 'COMPLETED' || state.match.currentInnings !== 1 || state.match.status !== 'IN_PROGRESS') throw new Error('End the first innings before starting the chase.');
      const innings = newInnings(state, 2, first.bowlingTeamName, setup, id);
      innings.effectiveOvers = first.effectiveOvers;
      state.innings.push(innings);
      Object.assign(state.match, { currentInnings: 2, updatedAt: clock(), revision: state.match.revision + 1 });
      await linkPlayers(tx, state, innings);
      checkCompletion(state, innings);
      await saveMatch(tx, state);
      await tx.runAsync('INSERT INTO innings_openers(inningsId,setup) VALUES (?,?)', innings.id, JSON.stringify(setup));
      return scoreboard(tx, innings.id);
    }),
    perform,
    finishMatch: async (matchId: string, command: Command) => {
      const match = await repository.getMatch(matchId);
      const second = match.innings.find(i => i.inningsNumber === 2);
      if (!second) throw new Error('Start the second innings before finishing the match.');
      await perform(second.id, { kind: 'END_INNINGS' }, command);
      return repository.getMatch(matchId);
    },
    createTeam: (value: string) => db.transaction(async tx => {
      const name = playerName(value);
      if (await tx.getFirstAsync('SELECT id FROM teams WHERE nameKey=?', name.toLowerCase())) throw new Error('That team is already saved. Choose a different name.');
      const team = { id: id(), name, players: [] };
      await tx.runAsync('INSERT INTO teams(id,name,nameKey) VALUES (?,?,?)', team.id, name, name.toLowerCase());
      return team;
    }),
    addTeamPlayer: (teamId: string, value: string, phoneValue = "", emailValue = "") => db.transaction(async tx => {
      const name = playerName(value);
      if (!await tx.getFirstAsync('SELECT id FROM teams WHERE id=?', teamId)) throw new Error('Team not found on this device.');
      if (await tx.getFirstAsync('SELECT id FROM players WHERE teamId=? AND nameKey=?', teamId, name.toLowerCase())) throw new Error('That player is already in this team.');
      const phone = phoneValue.trim() ? normalizePhone(phoneValue) : null;
      const email = emailValue.trim() ? normalizePlayerEmail(emailValue) : null;
      if (emailValue.trim() && !email) throw new Error('Enter a valid email address.');
      if (email && await tx.getFirstAsync('SELECT id FROM players WHERE teamId=? AND email=?', teamId, email)) throw new Error('This email already belongs to a player on this team.');
      if (phoneValue.trim() && !phone) throw new Error('Enter a valid phone number with country code.');
      if (phone) {
        const existing = await tx.getAllAsync<{ name: string; teamId: string }>('SELECT name,teamId FROM players WHERE phone=?', phone);
        const onTeam = existing.find(player => player.teamId === teamId);
        if (onTeam) throw new Error(onTeam.name + ' is already linked to this phone in this squad.');
        if (existing.length && !existing.some(player => player.name.toLowerCase() === name.toLowerCase())) {
          throw new Error('This mobile number belongs to ' + existing[0].name + '. Reuse the existing player name to add them to another team.');
        }
      }
      const player = { id: id(), name, teamId, phone, email };
      await tx.runAsync('INSERT INTO players(id,teamId,name,nameKey,phone,email) VALUES (?,?,?,?,?,?)', player.id, teamId, name, name.toLowerCase(), phone,email);
      return player;
    }),
    setTeamPlayerPhone: (playerId: string, value: string) => db.transaction(async tx => {
      const player = await tx.getFirstAsync<{ teamId: string; name: string }>('SELECT teamId,name FROM players WHERE id=?', playerId);
      if (!player) throw new Error('Player not found on this device.');
      const phone = value.trim() ? normalizePhone(value) : null;
      if (value.trim() && !phone) throw new Error('Enter a valid phone number with country code.');
      if (phone) {
        const existing = await tx.getAllAsync<{ name: string; teamId: string }>('SELECT name,teamId FROM players WHERE phone=? AND id!=?', phone, playerId);
        if (existing.some(other => other.teamId === player.teamId)) throw new Error('This phone is already linked to a player on this team.');
        if (existing.length && !existing.some(other => other.name.toLowerCase() === player.name.toLowerCase())) {
          throw new Error('This mobile number belongs to ' + existing[0].name + '. Check the player identity before linking.');
        }
      }
      await tx.runAsync('UPDATE players SET phone=? WHERE id=?', phone, playerId);
    }),
    setTeamPlayerEmail: (playerId: string, value: string) => db.transaction(async tx => {
      const player = await tx.getFirstAsync<{ teamId: string; nameKey: string; email: string | null }>('SELECT teamId,nameKey,email FROM players WHERE id=?', playerId);
      if (!player) throw new Error('Player not found on this device.');
      const email = value.trim() ? normalizePlayerEmail(value) : null;
      if (value.trim() && !email) throw new Error('Enter a valid email address.');
      if (email && await tx.getFirstAsync('SELECT id FROM players WHERE teamId=? AND email=? AND id!=?', player.teamId, email, playerId)) throw new Error('This email already belongs to a player on this team.');
      await tx.runAsync('UPDATE players SET email=? WHERE id=?', email, playerId);
      if (email && !player.email) {
        const matches = await tx.getAllAsync<{ matchId: string; side: number }>(`SELECT l.matchId,l.side FROM match_player_links l JOIN matches m ON m.id=l.matchId
          WHERE l.nameKey=? AND l.email IS NULL AND l.phone IS NULL
          AND ((l.side=1 AND m.team1Id=?) OR (l.side=2 AND m.team2Id=?))
          AND NOT EXISTS (SELECT 1 FROM match_player_links other WHERE other.matchId=l.matchId AND other.email=?)`,player.nameKey,player.teamId,player.teamId,email);
        for (const match of matches) {
          await tx.runAsync('UPDATE match_player_links SET email=? WHERE matchId=? AND side=? AND nameKey=?',email,match.matchId,match.side,player.nameKey);
          await tx.runAsync('INSERT OR IGNORE INTO match_publications(matchId,isPublic) VALUES (?,0)',match.matchId);
          await tx.runAsync('UPDATE matches SET revision=revision+1,updatedAt=? WHERE id=?',clock(),match.matchId);
        }
      }
    }),
    getTeams: (): Promise<Team[]> => db.transaction(async tx => {
      const teams = await tx.getAllAsync<{ id: string; name: string }>('SELECT id,name FROM teams ORDER BY name');
      const result: Team[] = [];
      for (const team of teams) {
        const players = await tx.getAllAsync<{ id: string; name: string; phone: string | null; email: string | null }>('SELECT id,name,phone,email FROM players WHERE teamId=? ORDER BY name', team.id);
        const withStats: Team['players'] = [];
        const teamMatches = (await tx.getAllAsync<LocalMatch>('SELECT * FROM matches WHERE team1Id=? OR team2Id=?', team.id, team.id)).map(normalizeMatch);
        const teamStates = await Promise.all(teamMatches.map(match => loadMatch(tx, match.id)));
        const fieldingCards = teamStates.flatMap(state => state.innings.filter(inning => inning.bowlingTeamName === team.name).map(inning => ({ matchId: state.match.id, fielding: calculateScorecard(inning).fielding })));
        const teamRows = await tx.getAllAsync<LocalPlayer & { matchId: string }>('SELECT p.*,i.matchId FROM player_innings p JOIN innings i ON i.id=p.inningsId JOIN players roster ON roster.id=p.playerId WHERE roster.teamId=?', team.id);
        const rowsByPlayer = new Map<string, typeof teamRows>();
        for (const row of teamRows) {
          if (!row.playerId) continue;
          const entries = rowsByPlayer.get(row.playerId) ?? [];
          entries.push(row);
          rowsByPlayer.set(row.playerId, entries);
        }
        for (const player of players) {
          const rows = rowsByPlayer.get(player.id) ?? [];
          const batting = rows.filter(p => p.playerType === 'BATSMAN'), bowling = rows.filter(p => p.playerType === 'BOWLER');
          const sum = (list: LocalPlayer[], key: 'runs' | 'ballsFaced' | 'runsConceded' | 'ballsBowled' | 'wicketsTaken') => list.reduce((n, p) => n + p[key], 0);
          let legacyBalls = 0, catches = 0, stumpings = 0, runOuts = 0;
          const matches = new Set(rows.map(p => p.matchId));
          for (const state of teamStates) {
            const match = state.match;
            const squad = match.team1Id === team.id ? match.team1Squad : match.team2Squad;
            if (match.status !== 'CREATED' && squad?.some(name => name.toLowerCase() === player.name.toLowerCase())) matches.add(match.id);
            for (const inning of state.innings) {
              for (const batter of inning.players.filter(p => p.playerId === player.id && p.playerType === 'BATSMAN')) legacyBalls += legacyNoBallsFaced(batter, inning.ballEvents);
            }
          }
          for (const card of fieldingCards) {
            const fielding = card.fielding.find(f => f.name.toLowerCase() === player.name.toLowerCase());
            if (fielding) { catches += fielding.catches; stumpings += fielding.stumpings; runOuts += fielding.runOuts; matches.add(card.matchId); }
          }
          const runs = sum(batting, 'runs'), ballsFaced = sum(batting, 'ballsFaced') + legacyBalls, ballsBowled = sum(bowling, 'ballsBowled'), runsConceded = sum(bowling, 'runsConceded');
          const outs = batting.filter(p => p.isOut).length;
          withStats.push({ ...player, stats: { matches: matches.size, runs, ballsFaced, wickets: sum(bowling, 'wicketsTaken'), ballsBowled, runsConceded,
            strikeRate: ballsFaced ? Number((runs * 100 / ballsFaced).toFixed(2)) : null,
            economy: ballsBowled ? Number((runsConceded * 6 / ballsBowled).toFixed(2)) : null,
            average: outs ? Number((runs / outs).toFixed(2)) : null,
            bowlingAverage: sum(bowling, 'wicketsTaken') ? Number((runsConceded / sum(bowling, 'wicketsTaken')).toFixed(2)) : null,
            bowlingStrikeRate: sum(bowling, 'wicketsTaken') ? Number((ballsBowled / sum(bowling, 'wicketsTaken')).toFixed(2)) : null, catches, stumpings, runOuts,
          } });
        }
        const completed = teamMatches.filter(match => match.status === 'COMPLETED')
          .sort((a, b) => (b.scheduledAt ?? b.createdAt).localeCompare(a.scheduledAt ?? a.createdAt));
        const outcomes = completed.map(match => match.winner ? (match.winner === team.name ? 'W' : 'L') : match.result === 'Match tied' ? 'T' : 'NR');
        const won = outcomes.filter(outcome => outcome === 'W').length;
        const lost = outcomes.filter(outcome => outcome === 'L').length;
        const tied = outcomes.filter(outcome => outcome === 'T').length;
        const decided = won + lost + tied;
        const stats: TeamStats = {
          played: completed.length, won, lost, tied, noResult: outcomes.length - decided,
          inProgress: teamMatches.filter(match => match.status === 'IN_PROGRESS').length,
          winPercentage: decided ? Number((won * 100 / decided).toFixed(2)) : null,
          recentForm: outcomes.slice(0, 5).reverse(),
        };
        result.push({ ...team, players: withStats, stats });
      }
      return result;
    }),
    importLegacy: (payload: { version: number; teams: { id: string; name: string; players: { id: string; name: string }[] }[]; matches: Record<string, unknown>[] }) => db.transaction(async tx => {
      if (payload.version !== 1 || !Array.isArray(payload.teams) || !Array.isArray(payload.matches)) throw new Error('The saved-match export has an unsupported format. Update the app and try again.');
      const sourceId = 'neon-v1';
      if (await tx.getFirstAsync('SELECT sourceId FROM imports WHERE sourceId=?', sourceId)) return { teams: payload.teams.length, matches: payload.matches.length, alreadyImported: true };
      const existing = await tx.getFirstAsync<{ count: number }>('SELECT (SELECT COUNT(*) FROM teams) + (SELECT COUNT(*) FROM matches) AS count');
      if ((existing?.count ?? 0) > 0) throw new Error('This device already has saved teams or matches. Import is available only into an empty account database, so your local scores stay safe.');
      for (const source of payload.teams) {
        await tx.runAsync('INSERT INTO teams(id,name,nameKey) VALUES (?,?,?)', source.id, source.name, source.name.toLowerCase());
        for (const player of source.players) await tx.runAsync('INSERT INTO players(id,teamId,name,nameKey) VALUES (?,?,?,?)', player.id, source.id, player.name, player.name.toLowerCase());
      }
      for (const value of payload.matches) {
        const raw = value as Record<string, any>;
        const match = { ...raw, createdAt: new Date(raw.createdAt).toISOString(), updatedAt: new Date(raw.updatedAt).toISOString() } as LocalMatch;
        const innings: LocalInnings[] = (raw.innings ?? []).map((row: any) => ({
          ...row, matchId: raw.id,
          players: (row.players ?? []).map((p: any) => ({ ...p, inningsId: row.id, isOut: Boolean(p.isOut) })),
          ballEvents: (row.ballEvents ?? []).map((event: any) => ({ ...event, inningsId: row.id, createdAt: new Date(event.createdAt).toISOString() })),
        }));
        await saveMatch(tx, { match, innings });
        for (const action of raw.actions ?? []) await put(tx, 'match_actions', { ...action, snapshot: action.snapshot == null ? null : JSON.stringify(action.snapshot), undoneAt: action.undoneAt ? new Date(action.undoneAt).toISOString() : null, createdAt: new Date(action.createdAt).toISOString() });
      }
      await tx.runAsync('INSERT INTO imports(sourceId,importedAt) VALUES (?,?)', sourceId, clock());
      return { teams: payload.teams.length, matches: payload.matches.length, alreadyImported: false };
    }),
  };
  return repository;
}
export type CricketRepository = ReturnType<typeof createCricketRepository>;
