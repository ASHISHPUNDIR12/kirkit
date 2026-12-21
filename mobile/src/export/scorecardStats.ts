import type { MatchDetails } from '../types/api';
import { calculateScorecard } from '../cricket/scorecard.ts';

/** Match details normally include canonical statistics. Older scorecard-only
 * exports can be reconstructed from the recorded rows and delivery history. */
export function scorecardPdfStats(innings: MatchDetails['innings'][number]) {
  if (innings.players.length) return { batting: innings.scorecard.batting, bowling: innings.scorecard.bowling };
  const batting = innings.scorecard.batting.map(p => ({
    id: p.id, playerName: p.name, playerType: 'BATSMAN', runs: p.runs, ballsFaced: p.balls,
    ballsBowled: 0, runsConceded: 0, wicketsTaken: 0, isOut: p.isOut, dismissal: p.dismissal,
  }));
  const bowling = innings.scorecard.bowling.map(p => {
    const [overs, balls] = p.overs.split('.').map(Number);
    return { id: p.id, playerName: p.name, playerType: 'BOWLER', runs: 0, ballsFaced: 0,
      ballsBowled: overs * 6 + (balls || 0), runsConceded: p.runs, wicketsTaken: p.wickets, isOut: false };
  });
  const card = calculateScorecard({ ...innings, players: [...batting, ...bowling] });
  return { batting: card.batting.map((p, index) => ({ ...p, fours: innings.scorecard.batting[index].fours, sixes: innings.scorecard.batting[index].sixes })), bowling: card.bowling };
}
