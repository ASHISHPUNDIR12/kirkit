import { shotZones } from './api.ts';
import { calculateResult } from './calculateResult.ts';
import type { IdFactory, LocalInnings, LocalPlayer, MatchState, ScoringAction, UndoSnapshot } from './models.ts';
import type { Delivery, StartMatchInput } from './api.ts';

export function playerName(value: string) {
  const name = value.trim();
  if (!name || name.length > 60) throw new Error('Names must contain 1–60 characters.');
  return name;
}
export function validateOpeners(setup: Omit<StartMatchInput, 'battingFirstTeam'>) {
  const strikerName = playerName(setup.strikerName);
  const nonStrikerName = playerName(setup.nonStrikerName);
  const bowlerName = playerName(setup.bowlerName);
  if (strikerName.toLowerCase() === nonStrikerName.toLowerCase()) throw new Error('Choose two different opening batsmen.');
  return { strikerName, nonStrikerName, bowlerName };
}
export function newPlayer(inningsId: string, name: string, role: NonNullable<LocalPlayer['activeRole']>, id: IdFactory): LocalPlayer {
  return {
    id: id(), inningsId, playerId: null, playerName: playerName(name),
    playerType: role === 'BOWLER' ? 'BOWLER' : 'BATSMAN', activeRole: role,
    runs: 0, ballsFaced: 0, runsConceded: 0, ballsBowled: 0, wicketsTaken: 0, isOut: false,
  };
}
export function squadFor(state: MatchState, team: string) {
  return (team === state.match.team1Name ? state.match.team1Squad : state.match.team2Squad) ?? [];
}
function checkSquad(state: MatchState, team: string, name: string) {
  const squad = squadFor(state, team);
  if (squad.length && !squad.some(member => member.toLowerCase() === name.toLowerCase())) throw new Error('Choose a player from the match squad.');
}
export function newInnings(state: MatchState, number: 1 | 2, battingTeam: string, setup: Omit<StartMatchInput, 'battingFirstTeam'>, id: IdFactory): LocalInnings {
  const names = validateOpeners(setup);
  checkSquad(state, battingTeam, names.strikerName);
  checkSquad(state, battingTeam, names.nonStrikerName);
  checkSquad(state, battingTeam === state.match.team1Name ? state.match.team2Name : state.match.team1Name, names.bowlerName);
  const inningsId = id();
  return {
    id: inningsId, matchId: state.match.id, inningsNumber: number, battingTeamName: battingTeam,
    bowlingTeamName: battingTeam === state.match.team1Name ? state.match.team2Name : state.match.team1Name,
    runs: number === 2 ? state.match.pendingPenaltyRuns ?? 0 : 0, awardedPenaltyRuns: number === 2 ? state.match.pendingPenaltyRuns ?? 0 : 0, wickets: 0, completedOvers: 0, ballsInCurrentOver: 0,
    pendingBatsmanRole: null, status: 'IN_PROGRESS', ballEvents: [],
    players: [newPlayer(inningsId, names.strikerName, 'STRIKER', id), newPlayer(inningsId, names.nonStrikerName, 'NON_STRIKER', id), newPlayer(inningsId, names.bowlerName, 'BOWLER', id)],
  };
}

function complete(state: MatchState, innings: LocalInnings, reason = 'MANUAL') {
  innings.endReason = reason;
  innings.status = 'COMPLETED';
  innings.pendingBatsmanRole = null;
  if (innings.inningsNumber === 1) {
    state.match.firstInningsRuns = innings.runs;
    state.match.firstInningsWickets = innings.wickets;
    state.match.target = innings.runs + 1;
  } else {
    const result = calculateResult({
      battingFirstTeam: innings.bowlingTeamName, battingSecondTeam: innings.battingTeamName,
      firstInningsRuns: (state.match.target ?? ((state.match.firstInningsRuns ?? 0) + 1)) - 1,
      secondInningsRuns: innings.runs, secondInningsWickets: innings.wickets, wicketsAvailable: (state.match.playersPerSide ?? 11) - 1,
    });
    Object.assign(state.match, result, { status: 'COMPLETED' });
  }
}

const creditedDismissals = ['BOWLED', 'CAUGHT', 'CAUGHT_AND_BOWLED', 'LBW', 'STUMPED', 'HIT_WICKET'];
const noBallDismissals = ['RUN_OUT', 'OBSTRUCTING_FIELD', 'HIT_BALL_TWICE'];
const wideDismissals = ['RUN_OUT', 'OBSTRUCTING_FIELD', 'STUMPED', 'HIT_WICKET'];

export function deliveryFor(action: ScoringAction): Delivery {
  if (action.kind === 'DELIVERY' && action.delivery) return { ...action.delivery };
  const runs = action.kind === 'SCORE' ? action.runs ?? -1 : 0;
  const wide = action.kind === 'WIDE', noBall = action.kind === 'NO_BALL';
  if (!['SCORE', 'WICKET', 'WIDE', 'NO_BALL'].includes(action.kind)) throw new Error('Choose a delivery outcome.');
  return {
    batRuns: runs, wides: Number(wide), noBalls: Number(noBall), byes: 0, legByes: 0, penalties: 0,
    completedRuns: runs === 4 || runs === 6 ? 0 : runs, boundary: runs === 4 ? 4 : runs === 6 ? 6 : 0,
    legal: !wide && !noBall, faced: !wide,
    dismissal: action.kind === 'WICKET' ? { type: 'BOWLED', batter: 'STRIKER' } : undefined,
  };
}

function validateDelivery(d: Delivery, freeHit: boolean) {
  for (const value of [d.batRuns, d.wides, d.noBalls, d.byes, d.legByes, d.penalties, d.fieldingPenalty ?? 0, d.completedRuns]) {
    if (!Number.isInteger(value) || value < 0 || value > 999) throw new Error('Enter valid whole runs from 0 to 999.');
  }
  if (d.noBalls > 1 || (d.wides && (d.noBalls || d.batRuns || d.byes || d.legByes)) ||
      [d.batRuns, d.byes, d.legByes].filter(Boolean).length > 1) throw new Error('Choose compatible run and extra types.');
  if (![0, 4, 6].includes(d.boundary) || d.boundary > d.batRuns) throw new Error('The boundary must be included in bat runs.');
  const physicalRuns = d.batRuns + d.byes + d.legByes + Math.max(0, d.wides - 1);
  if (d.completedRuns > physicalRuns) throw new Error('Completed runs cannot exceed the runs scored.');
  if (d.penalties % 5 !== 0 || (d.fieldingPenalty ?? 0) % 5 !== 0) throw new Error('Penalty runs must be a multiple of five.');
  const type = d.dismissal?.type;
  if (type === 'TIMED_OUT') throw new Error('Record timed out when choosing the incoming batter.');
  if (type && ![...creditedDismissals, ...noBallDismissals, 'TIMED_OUT', 'RETIRED_OUT', 'RETIRED_HURT'].includes(type)) throw new Error('Choose a recognised dismissal.');
  if (d.dismissal && !['STRIKER', 'NON_STRIKER'].includes(d.dismissal.batter)) throw new Error('Choose the dismissed batter.');
  const standalone = type === 'RETIRED_HURT' || type === 'RETIRED_OUT';
  if (standalone || d.dead) {
    if (physicalRuns || d.wides || d.noBalls || d.boundary || (d.dead && type)) throw new Error('Record a dead ball or retirement separately.');
    d.legal = false; d.faced = false;
  } else {
    d.legal = !d.wides && !d.noBalls && d.legal;
    d.faced = !d.wides && (d.legal || !!d.noBalls);
    if (!d.legal && !d.wides && !d.noBalls && physicalRuns) throw new Error('Record completed runs on a delivery.');
    if (!d.legal && !d.wides && !d.noBalls && type !== 'RUN_OUT' && !d.penalties && !d.fieldingPenalty) throw new Error('Choose a legal delivery or a non-delivery event.');
  }
  if (d.shotZone && (!shotZones.includes(d.shotZone) || !d.faced || (!d.batRuns && type !== 'CAUGHT' && type !== 'CAUGHT_AND_BOWLED'))) {
    throw new Error('Choose a valid shot direction for a scoring shot or catch.');
  }
  if (type && !standalone) {
    if ((d.noBalls || freeHit) && !noBallDismissals.includes(type)) throw new Error('This dismissal is not allowed on a no-ball or free hit.');
    if (d.wides && !wideDismissals.includes(type)) throw new Error('This dismissal is not allowed on a wide.');
    if (creditedDismissals.includes(type) && d.dismissal?.batter !== 'STRIKER') throw new Error('Only the striker can be dismissed this way.');
    if (type === 'CAUGHT' || type === 'STUMPED') { if ((d.dismissal?.fielders?.length ?? 0) !== 1) throw new Error('Choose one credited fielder or wicketkeeper.'); }
    if (creditedDismissals.includes(type) && physicalRuns) throw new Error('Completed runs cannot be scored with this dismissal.');
  }
}

export function checkCompletion(state: MatchState, innings: LocalInnings) {
  if (innings.inningsNumber === 2 && innings.runs >= (state.match.target ?? Number.MAX_SAFE_INTEGER)) complete(state, innings, 'TARGET_REACHED');
  else if (innings.wickets >= (state.match.playersPerSide ?? 11) - 1) complete(state, innings, 'ALL_OUT');
  else if (innings.completedOvers >= (innings.effectiveOvers ?? state.match.oversLimit)) complete(state, innings, 'OVERS_COMPLETE');
}

function swap(striker: LocalPlayer, partner: LocalPlayer) {
  const role = striker.activeRole;
  striker.activeRole = partner.activeRole;
  partner.activeRole = role;
}

/** Mutates an in-memory transaction snapshot. No SQL, network, or React dependencies. */
export function applyScoring(state: MatchState, innings: LocalInnings, action: ScoringAction, id: IdFactory, now: string) {
  if (innings.inningsNumber !== state.match.currentInnings) throw new Error('Only the current innings can be changed.');
  if (innings.status !== 'IN_PROGRESS') throw new Error('This innings has finished. Undo its last action to correct it.');
  if (action.kind === 'END_INNINGS') { complete(state, innings); return; }
  if (action.kind === 'ABANDON') {
    innings.status = 'COMPLETED'; innings.endReason = 'ABANDONED'; innings.pendingBatsmanRole = null;
    Object.assign(state.match, { status: 'COMPLETED', winner: null, result: 'Match abandoned - no result' });
    return;
  }
  if (action.kind === 'REVISE_TARGET') {
    const overs = action.overs ?? -1;
    if (!Number.isInteger(overs) || overs < 1 || overs > state.match.oversLimit || overs * 6 < innings.completedOvers * 6 + innings.ballsInCurrentOver) throw new Error('Enter a valid revised over limit.');
    if (innings.inningsNumber === 2) {
      if (!Number.isInteger(action.target) || action.target! < 1) throw new Error('Enter the official revised target.');
      state.match.target = action.target!;
    }
    innings.effectiveOvers = overs;
    checkCompletion(state, innings);
    return;
  }
  if (action.kind === 'TIMED_OUT') {
    if (!innings.pendingBatsmanRole) throw new Error('Timed out applies to an incoming batter.');
    const name = playerName(action.playerName ?? '');
    checkSquad(state, innings.battingTeamName, name);
    if (innings.players.some(p => p.playerType === 'BATSMAN' && p.playerName.toLowerCase() === name.toLowerCase())) throw new Error('Choose an incoming batter who has not batted.');
    if (innings.players.filter(p => p.playerType === 'BATSMAN').length >= (state.match.playersPerSide ?? 11)) throw new Error('All squad members have batted.');
    const player = newPlayer(innings.id, name, innings.pendingBatsmanRole, id);
    player.isOut = true; player.dismissal = 'timed out'; player.activeRole = null;
    innings.players.push(player);
    innings.wickets++;
    const partner = innings.players.find(p => p.activeRole === 'STRIKER' || p.activeRole === 'NON_STRIKER');
    const bowler = innings.players.find(p => p.activeRole === 'BOWLER');
    innings.ballEvents.push({
      id: id(), inningsId: innings.id, sequence: (innings.ballEvents.at(-1)?.sequence ?? 0) + 1,
      overNumber: innings.completedOvers + 1, ballNumber: innings.ballsInCurrentOver + 1,
      batsmanId: player.id, batsmanName: name, nonStrikerId: partner?.id ?? null, nonStrikerName: partner?.playerName ?? null, bowlerId: bowler?.id ?? null,
      bowlerName: bowler?.playerName ?? '', runs: 0, eventType: 'WICKET', createdAt: now,
      delivery: { batRuns: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0, completedRuns: 0, boundary: 0, legal: false, faced: false, dismissal: { type: 'TIMED_OUT', batter: 'STRIKER' }, dismissedName: name, bowlerWicket: false },
    });
    checkCompletion(state, innings);
    return;
  }
  if (action.kind === 'NEW_BATSMAN') {
    if (!innings.pendingBatsmanRole) throw new Error('A replacement batsman is not needed.');
    const name = playerName(action.playerName ?? '');
    checkSquad(state, innings.battingTeamName, name);
    const existing = innings.players.find(p => p.playerType === 'BATSMAN' && p.playerName.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!existing.retired || existing.isOut) throw new Error('This batsman has already batted. Choose a different player.');
      existing.retired = false; existing.dismissal = null; existing.activeRole = innings.pendingBatsmanRole;
    } else {
      if (innings.players.filter(p => p.playerType === 'BATSMAN').length >= (state.match.playersPerSide ?? 11)) throw new Error('All squad members have batted. Return a retired batter or end the innings.');
      innings.players.push(newPlayer(innings.id, name, innings.pendingBatsmanRole, id));
    }
    innings.pendingBatsmanRole = null;
    return;
  }
  if (action.kind === 'CHANGE_BOWLER') {
    if (!action.replacement && (!innings.completedOvers || innings.ballsInCurrentOver !== 0)) throw new Error('Change the bowler at the end of an over.');
    const name = playerName(action.playerName ?? '');
    checkSquad(state, innings.bowlingTeamName, name);
    const lastLegal = innings.ballEvents.findLast(event => event.delivery?.legal ?? !['WIDE', 'NO_BALL'].includes(event.eventType));
    if (state.match.bowlerOversLimit && innings.ballsInCurrentOver === 0 && innings.completedOvers && lastLegal?.bowlerName.toLowerCase() === name.toLowerCase()) throw new Error('Choose a different bowler for consecutive overs.');
    const existing = innings.players.find(p => p.playerType === 'BOWLER' && p.playerName.toLowerCase() === name.toLowerCase());
    if (state.match.bowlerOversLimit && (existing?.ballsBowled ?? 0) >= state.match.bowlerOversLimit * 6) throw new Error('This bowler has reached the over limit.');
    for (const player of innings.players) if (player.activeRole === 'BOWLER') player.activeRole = null;
    if (existing) existing.activeRole = 'BOWLER';
    else innings.players.push(newPlayer(innings.id, name, 'BOWLER', id));
    return;
  }
  const striker = innings.players.find(p => p.activeRole === 'STRIKER');
  const partner = innings.players.find(p => p.activeRole === 'NON_STRIKER');
  const bowler = innings.players.find(p => p.activeRole === 'BOWLER');
  if (innings.pendingBatsmanRole) throw new Error('Add the next batsman before scoring.');
  if (!striker || !partner) throw new Error('Set up the active batsmen before scoring.');
  if (action.kind === 'SWAP_STRIKE') { swap(striker, partner); return; }
  if (!bowler) throw new Error('Choose the bowler for the next over.');
  const d = deliveryFor(action);
  validateDelivery(d, !!innings.freeHit);
  if (d.legal && state.match.bowlerOversLimit && bowler.ballsBowled >= state.match.bowlerOversLimit * 6) throw new Error('This bowler has reached the over limit. Replace the bowler.');
  const total = d.batRuns + d.wides + d.noBalls + d.byes + d.legByes + d.penalties;
  const dismissed = d.dismissal?.batter === 'NON_STRIKER' ? partner : striker;
  const type = d.dismissal?.type;
  const wicket = !!type && type !== 'RETIRED_HURT';
  d.dismissedName = type ? dismissed.playerName : undefined;
  d.bowlerWicket = !!type && creditedDismissals.includes(type);
  if (d.dismissal?.fielders) {
    d.dismissal = { ...d.dismissal, fielders: [...new Set(d.dismissal.fielders.map(playerName))] };
    for (const fielder of d.dismissal.fielders ?? []) checkSquad(state, innings.bowlingTeamName, fielder);
  }
  const types: Record<number, string> = { 0: 'DOT', 1: 'ONE', 2: 'TWO', 3: 'THREE', 4: 'FOUR', 6: 'SIX' };
  innings.ballEvents.push({
    id: id(), inningsId: innings.id, sequence: (innings.ballEvents.at(-1)?.sequence ?? 0) + 1,
    overNumber: innings.completedOvers + 1, ballNumber: innings.ballsInCurrentOver + 1,
    batsmanId: striker.id, batsmanName: striker.playerName, nonStrikerId: partner.id, nonStrikerName: partner.playerName, bowlerId: bowler.id,
    bowlerName: bowler.playerName, runs: total, eventType: wicket ? 'WICKET' : d.wides ? 'WIDE' : d.noBalls ? 'NO_BALL' : types[d.batRuns] ?? 'DOT', createdAt: now, delivery: d,
  });
  innings.runs += total;
  if (d.fieldingPenalty) {
    if (innings.inningsNumber === 1) state.match.pendingPenaltyRuns = (state.match.pendingPenaltyRuns ?? 0) + d.fieldingPenalty;
    else {
      const first = state.innings.find(item => item.inningsNumber === 1);
      if (!first) throw new Error('First innings missing.');
      first.runs += d.fieldingPenalty;
      first.awardedPenaltyRuns = (first.awardedPenaltyRuns ?? 0) + d.fieldingPenalty;
      state.match.firstInningsRuns = first.runs;
      state.match.target = (state.match.target ?? first.runs + 1 - d.fieldingPenalty) + d.fieldingPenalty;
    }
  }
  striker.runs += d.batRuns;
  if (d.faced) striker.ballsFaced++;
  bowler.runsConceded += d.batRuns + d.wides + d.noBalls;
  if (d.legal) {
    bowler.ballsBowled++;
    innings.ballsInCurrentOver++;
  }
  const overEnded = innings.ballsInCurrentOver === 6;
  if (d.completedRuns % 2 && (!type || !creditedDismissals.includes(type))) swap(striker, partner);
  if (overEnded) {
    innings.ballsInCurrentOver = 0; innings.completedOvers++;
    swap(striker, partner); bowler.activeRole = null;
  }
  if (type) {
    dismissed.isOut = wicket;
    dismissed.retired = type === 'RETIRED_HURT';
    dismissed.dismissal = [type.replaceAll('_', ' ').toLowerCase(), d.bowlerWicket ? 'b ' + bowler.playerName : '', ...(d.dismissal?.fielders ?? [])].filter(Boolean).join(' · ');
    if (wicket) innings.wickets++;
    if (d.bowlerWicket) bowler.wicketsTaken++;
    if (type === 'RUN_OUT' && d.nextBatterRole && d.nextBatterRole !== dismissed.activeRole) swap(striker, partner);
    innings.pendingBatsmanRole = dismissed.activeRole as 'STRIKER' | 'NON_STRIKER';
    dismissed.activeRole = null;
  }
  if (d.noBalls && state.match.freeHitEnabled) innings.freeHit = true;
  else if (d.legal) innings.freeHit = false;
  checkCompletion(state, innings);
}

export function takeSnapshot(state: MatchState, innings: LocalInnings): UndoSnapshot {
  const { runs, wickets, completedOvers, ballsInCurrentOver, pendingBatsmanRole, status, freeHit, effectiveOvers, endReason, awardedPenaltyRuns } = innings;
  const match = state.match;
  return JSON.parse(JSON.stringify({
    innings: { runs, wickets, completedOvers, ballsInCurrentOver, pendingBatsmanRole, status, freeHit, effectiveOvers, endReason, awardedPenaltyRuns },
    match: { status: match.status, currentInnings: match.currentInnings, firstInningsRuns: match.firstInningsRuns,
      firstInningsWickets: match.firstInningsWickets, target: match.target, winner: match.winner, result: match.result, pendingPenaltyRuns: match.pendingPenaltyRuns },
    otherInnings: state.innings.filter(item => item.id !== innings.id).map(item => ({ id: item.id, runs: item.runs, awardedPenaltyRuns: item.awardedPenaltyRuns })),
    players: innings.players, sequence: innings.ballEvents.at(-1)?.sequence ?? 0,
  })) as UndoSnapshot;
}
export function restoreSnapshot(state: MatchState, innings: LocalInnings, snapshot: UndoSnapshot) {
  Object.assign(innings, { freeHit: false, effectiveOvers: null, endReason: null, awardedPenaltyRuns: null }, snapshot.innings);
  Object.assign(state.match, { pendingPenaltyRuns: null }, snapshot.match);
  for (const item of snapshot.otherInnings ?? []) {
    const other = state.innings.find(i => i.id === item.id);
    if (other) { other.runs = item.runs; other.awardedPenaltyRuns = item.awardedPenaltyRuns; }
  }
  innings.players = snapshot.players;
  innings.ballEvents = innings.ballEvents.filter(event => event.sequence <= snapshot.sequence);
}
