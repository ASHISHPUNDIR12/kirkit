import type { SqlConnection, SqlValue } from './types.ts';
import type { LocalMatch, LocalInnings, LocalPlayer, LocalBall, MatchState } from '../cricket/models.ts';

const columns = {
  matches: ['id','team1Id','team2Id','team1Name','team2Name','oversLimit','battingFirstTeam','tossWinner','tossDecision','currentInnings','status','firstInningsRuns','firstInningsWickets','target','winner','result','revision','createdAt','updatedAt','pendingPenaltyRuns','playersPerSide','bowlerOversLimit','freeHitEnabled','team1Squad','team2Squad','ground','ballType','pitchType','matchFormat','scheduledAt','wagonWheelEnabled'],
  innings: ['id','matchId','inningsNumber','battingTeamName','bowlingTeamName','runs','wickets','completedOvers','ballsInCurrentOver','pendingBatsmanRole','status','awardedPenaltyRuns','freeHit','effectiveOvers','endReason'],
  player_innings: ['id','inningsId','playerId','playerName','playerType','activeRole','runs','ballsFaced','runsConceded','ballsBowled','wicketsTaken','isOut','dismissal','retired','participantId'],
  ball_events: ['id','inningsId','sequence','overNumber','ballNumber','batsmanId','batsmanName','nonStrikerName','bowlerName','runs','eventType','createdAt','delivery','bowlerId','nonStrikerId'],
  match_actions: ['id','matchId','inningsId','requestId','fingerprint','kind','revision','snapshot','undoneAt','createdAt'],
} as const;

/** Table/column identifiers come only from the fixed allowlist, never user input. */
export async function put(tx: SqlConnection, table: keyof typeof columns, record: object) {
  const keys = columns[table];
  const row = record as Record<string, unknown>;
  const values = keys.map(key => typeof row[key] === 'boolean' ? Number(row[key]) : typeof row[key] === 'object' && row[key] !== null ? JSON.stringify(row[key]) : row[key] ?? null) as SqlValue[];
  await tx.runAsync(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})
    ON CONFLICT(id) DO UPDATE SET ${keys.filter(k => k !== 'id').map(k => `${k}=excluded.${k}`).join(',')}`, ...values);
}

export function normalizeMatch(match: LocalMatch) {
  for (const key of ['team1Squad', 'team2Squad'] as const) {
    const value = match[key];
    if (typeof value === 'string') match[key] = JSON.parse(value);
    else if (!value) match[key] = undefined;
  }
  if (match.wagonWheelEnabled != null) match.wagonWheelEnabled = Boolean(match.wagonWheelEnabled);
  if (match.freeHitEnabled != null) match.freeHitEnabled = Boolean(match.freeHitEnabled);
  return match;
}

export async function loadMatch(tx: SqlConnection, id: string): Promise<MatchState> {
  const match = await tx.getFirstAsync<LocalMatch>('SELECT * FROM matches WHERE id=?', id);
  if (!match) throw new Error('Match not found on this device.');
  normalizeMatch(match);
  const innings = await tx.getAllAsync<LocalInnings>('SELECT * FROM innings WHERE matchId=? ORDER BY inningsNumber', id);
  for (const inning of innings) {
    const players = await tx.getAllAsync<Omit<LocalPlayer, 'isOut'> & { isOut: number }>('SELECT * FROM player_innings WHERE inningsId=? ORDER BY rowid', inning.id);
    inning.players = players.map(p => ({ ...p, isOut: Boolean(p.isOut), retired: Boolean(p.retired) }));
    inning.freeHit = Boolean(inning.freeHit);
    inning.ballEvents = await tx.getAllAsync<LocalBall>('SELECT * FROM ball_events WHERE inningsId=? ORDER BY sequence', inning.id);
    for (const event of inning.ballEvents) if (typeof event.delivery === 'string') event.delivery = JSON.parse(event.delivery);
  }
  return { match, innings };
}

export async function saveMatch(tx: SqlConnection, state: MatchState) {
  await put(tx, 'matches', state.match);
  for (const innings of state.innings) {
    await put(tx, 'innings', innings);
    // Undo removes newly-added players and deliveries. Keep historical action receipts.
    await tx.runAsync('DELETE FROM ball_events WHERE inningsId=? AND sequence>?', innings.id, innings.ballEvents.at(-1)?.sequence ?? 0);
    const ids = innings.players.map(p => p.id);
    if (ids.length) await tx.runAsync(`DELETE FROM player_innings WHERE inningsId=? AND id NOT IN (${ids.map(() => '?').join(',')})`, innings.id, ...ids);
    const savedPlayers = await tx.getAllAsync<LocalPlayer>('SELECT * FROM player_innings WHERE inningsId=?', innings.id);
    const savedById = new Map(savedPlayers.map(player => [player.id, player]));
    for (const player of innings.players) {
      const previous = savedById.get(player.id);
      if (!previous || columns.player_innings.some(key => {
        const value = player[key];
        return (typeof value === 'boolean' ? Number(value) : value ?? null) !== (previous[key] ?? null);
      })) await put(tx, 'player_innings', player);
    }
    const last = await tx.getFirstAsync<{ sequence: number }>('SELECT MAX(sequence) AS sequence FROM ball_events WHERE inningsId=?', innings.id);
    for (const event of innings.ballEvents.filter(event => event.sequence > (last?.sequence ?? 0))) await put(tx, 'ball_events', event);
  }
}

export async function linkPlayers(tx: SqlConnection, state: MatchState, innings: LocalInnings) {
  const battingFirst = innings.battingTeamName === state.match.team1Name;
  async function ensureRosterPlayer(teamId: string | null, name: string) {
    if (!teamId) return null;
    const nameKey = name.toLowerCase();
    await tx.runAsync('INSERT INTO players(id,teamId,name,nameKey,phone) VALUES (lower(hex(randomblob(16))),?,?,?,NULL) ON CONFLICT(teamId,nameKey) DO NOTHING', teamId, name, nameKey);
    return tx.getFirstAsync<{ id: string; phone: string | null; email: string | null }>('SELECT id,phone,email FROM players WHERE teamId=? AND nameKey=?', teamId, nameKey);
  }
  for (const player of innings.players.filter(p => !p.participantId)) {
    const firstSide = player.playerType === 'BATSMAN' ? battingFirst : !battingFirst;
    const side = firstSide ? 1 : 2;
    const teamId = firstSide ? state.match.team1Id : state.match.team2Id;
    const nameKey = player.playerName.toLowerCase();
    const saved = await ensureRosterPlayer(teamId, player.playerName);
    player.playerId = saved?.id ?? player.playerId;
    const existingLink = await tx.getFirstAsync<{ participantId: string }>('SELECT participantId FROM match_player_links WHERE matchId=? AND side=? AND nameKey=?', state.match.id, side, nameKey);
    if (existingLink) {
      player.participantId = existingLink.participantId;
      continue;
    }
    const phone = saved?.phone ?? null;
    const email = saved?.email ?? null;
    if (phone && await tx.getFirstAsync('SELECT 1 FROM match_player_links WHERE matchId=? AND phone=?', state.match.id, phone)) {
      throw new Error('This player is already linked to another participant in this match.');
    }
    if (email && await tx.getFirstAsync('SELECT 1 FROM match_player_links WHERE matchId=? AND email=?', state.match.id, email)) {
      throw new Error('This email is already linked to another participant in this match.');
    }
    await tx.runAsync('INSERT INTO match_player_links(matchId,side,nameKey,name,phone,email,participantId) VALUES (?,?,?,?,?,?,lower(hex(randomblob(16))))',state.match.id,side,nameKey,player.playerName,phone,email);
    if (email) await tx.runAsync('INSERT OR IGNORE INTO match_publications(matchId,isPublic) VALUES (?,0)', state.match.id);
    const participant = await tx.getFirstAsync<{ participantId: string }>('SELECT participantId FROM match_player_links WHERE matchId=? AND side=? AND nameKey=?',state.match.id,side,nameKey);
    if (!participant) throw new Error('Could not save the match participant.');
    player.participantId = participant.participantId;
  }
  const fielders = innings.ballEvents.at(-1)?.delivery?.dismissal?.fielders ?? [];
  const fieldingTeamId = battingFirst ? state.match.team2Id : state.match.team1Id;
  for (const fielder of fielders) await ensureRosterPlayer(fieldingTeamId, fielder);
}
