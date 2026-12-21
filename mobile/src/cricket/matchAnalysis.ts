import { eventOutcome } from './scorecard.ts';
import type { MatchDetails } from '../types/api.ts';

type Innings = MatchDetails['innings'][number];

export function analyzeInnings(innings: Innings) {
  const score = { runs: 0, balls: 0, wickets: 0 };
  const progression = [{ ...score }];
  const matchups = new Map<string, { batter: string; bowler: string; runs: number; balls: number; dots: number; fours: number; sixes: number; wickets: number }>();
  const distribution = { dots: 0, singles: 0, doubles: 0, triples: 0, fours: 0, sixes: 0, other: 0 };
  for (const event of [...innings.ballEvents].sort((a, b) => a.sequence - b.sequence)) {
    const outcome = eventOutcome(event);
    score.runs += event.runs;
    score.balls += Number(outcome.legal);
    score.wickets += Number(outcome.wicket);
    progression.push({ ...score });
    const delivery = event.delivery;
    const faced = delivery ? delivery.faced : event.eventType !== 'WIDE';
    const runs = delivery?.batRuns ?? (outcome.wides || outcome.noBalls ? 0 : event.runs);
    if (faced) {
      if (outcome.boundary === 4) distribution.fours++;
      else if (outcome.boundary === 6) distribution.sixes++;
      else if (runs === 0) distribution.dots++;
      else if (runs === 1) distribution.singles++;
      else if (runs === 2) distribution.doubles++;
      else if (runs === 3) distribution.triples++;
      else distribution.other++;
    }
    if (!event.batsmanName || !event.bowlerName) continue;
    const key = JSON.stringify([event.batsmanName, event.bowlerName]);
    const matchup = matchups.get(key) ?? { batter: event.batsmanName, bowler: event.bowlerName, runs: 0, balls: 0, dots: 0, fours: 0, sixes: 0, wickets: 0 };
    matchup.runs += runs;
    matchup.balls += Number(faced);
    matchup.dots += Number(faced && runs === 0);
    matchup.fours += Number(outcome.boundary === 4);
    matchup.sixes += Number(outcome.boundary === 6);
    matchup.wickets += Number(delivery ? !!delivery.bowlerWicket && delivery.dismissal?.batter === 'STRIKER' : event.eventType === 'WICKET');
    matchups.set(key, matchup);
  }
  // Fielding penalty awards can be posted after an innings has ended.
  if (innings.awardedPenaltyRuns) progression.push({ ...score, runs: score.runs + innings.awardedPenaltyRuns });
  return { progression, distribution, matchups: [...matchups.values()].filter(row => row.balls || row.runs || row.wickets) };
}
