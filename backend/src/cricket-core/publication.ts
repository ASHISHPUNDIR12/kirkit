import type { MatchState } from './models.ts';
import { calculateScorecard, deliveryLabel } from './scorecard.ts';
import type { PublicationSnapshot } from './publicationTypes.ts';

export function publicationSnapshot(state: MatchState): PublicationSnapshot {
  const m = state.match;
  return {
    ground: m.ground ?? undefined, ballType: m.ballType ?? undefined, pitchType: m.pitchType ?? undefined,
    matchFormat: m.matchFormat ?? undefined, scheduledAt: m.scheduledAt ?? undefined, wagonWheelEnabled: m.wagonWheelEnabled ?? undefined,
    team1Name: m.team1Name, team2Name: m.team2Name, oversLimit: m.oversLimit, playersPerSide: m.playersPerSide,
    team1Squad: m.team1Squad, team2Squad: m.team2Squad, tossWinner: m.tossWinner, tossDecision: m.tossDecision,
    status: m.status, createdAt: m.createdAt, result: m.result, target: m.target, currentInnings: m.currentInnings as 1 | 2,
    innings: state.innings.map(i => ({
      inningsNumber: i.inningsNumber as 1 | 2, battingTeamName: i.battingTeamName, bowlingTeamName: i.bowlingTeamName,
      runs: i.runs, wickets: i.wickets, completedOvers: i.completedOvers, ballsInCurrentOver: i.ballsInCurrentOver,
      status: i.status, awardedPenaltyRuns: i.awardedPenaltyRuns, effectiveOvers: i.effectiveOvers, endReason: i.endReason,
      scorecard: calculateScorecard(i),
      deliveries: i.ballEvents.map(e => ({
        sequence: e.sequence, overNumber: e.overNumber, ballNumber: e.ballNumber, batsmanName: e.batsmanName,
        bowlerName: e.bowlerName, runs: e.runs, label: deliveryLabel(e), eventType: e.eventType,
        ...(e.delivery?.shotZone ? { shotZone: e.delivery.shotZone, batRuns: e.delivery.batRuns } : {}),
      })),
    })),
  };
}

