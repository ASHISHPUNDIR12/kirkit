import type { Scorecard } from './api.ts';

type MatchForRatings = {
  team1Name: string; team2Name: string; oversLimit: number; result: string | null;
  status: string; winner?: string | null;
  innings: { battingTeamName: string; bowlingTeamName: string; scorecard: Scorecard }[];
};
type Rating = { name: string; team: string; batting: number; bowling: number; fielding: number; runs: number; wickets: number };
const round = (value: number) => Number(value.toFixed(2));

export function calculateMatchRatings(match: MatchForRatings) {
  const rates = new Map<string, Rating>();
  function player(team: string, name: string) {
    const key = JSON.stringify([team, name.toLowerCase()]);
    const row = rates.get(key) ?? { name, team, batting: 0, bowling: 0, fielding: 0, runs: 0, wickets: 0 };
    rates.set(key, row);
    return row;
  }
  // Transparent limited-overs ratings, derived directly from recorded scorecards.
  const wicketsValue = (match.oversLimit <= 7 ? 12 : match.oversLimit <= 12 ? 14 : match.oversLimit <= 16 ? 16 : match.oversLimit <= 20 ? 18 : match.oversLimit <= 26 ? 20 : match.oversLimit <= 40 ? 22 : match.oversLimit <= 50 ? 25 : 27) / 10;
  const maidenEquivalent = match.oversLimit <= 7 ? 1 : match.oversLimit <= 26 ? 2 : match.oversLimit <= 50 ? 3 : 6;
  for (const inning of match.innings) {
    const card = inning.scorecard;
    const battingRuns = card.batting.reduce((sum, row) => sum + row.runs, 0);
    const battingBalls = card.batting.reduce((sum, row) => sum + row.balls, 0);
    const battingPace = battingBalls ? battingRuns / battingBalls : 0;
    for (const row of card.batting) {
      const rating = player(inning.battingTeamName, row.name);
      rating.runs += row.runs;
      rating.batting += (row.runs + Math.max(0, row.runs - battingPace * row.balls)) / 10;
    }
    const bowlingRuns = card.bowling.reduce((sum, row) => sum + row.runs, 0);
    const legalBalls = (overs: string) => { const [complete, remainder] = overs.split('.').map(Number); return complete * 6 + (remainder || 0); };
    const bowlingBalls = card.bowling.reduce((sum, row) => sum + legalBalls(row.overs), 0);
    const bowlingPace = bowlingBalls ? bowlingRuns / bowlingBalls : 0;
    for (const row of card.bowling) {
      const rating = player(inning.bowlingTeamName, row.name);
      rating.wickets += row.wickets;
      rating.bowling += row.wickets * wicketsValue + (row.maidens ?? 0) * wicketsValue / maidenEquivalent + Math.max(0, bowlingPace * legalBalls(row.overs) - row.runs) / 10;
    }
    for (const row of card.fielding ?? []) {
      player(inning.bowlingTeamName, row.name).fielding += wicketsValue * (0.2 * (row.catches + row.stumpings) + row.runOuts);
    }
  }
  const rankings = [...rates.values()].map(row => ({ ...row, batting: round(row.batting), bowling: round(row.bowling), fielding: round(row.fielding), total: round(row.batting + row.bowling + row.fielding) }))
    .filter(row => row.total > 0).sort((a, b) => b.total - a.total || b.bowling - a.bowling || b.batting - a.batting || a.name.localeCompare(b.name));
  const bestBatter = [...rankings].filter(row => row.batting > 0).sort((a,b) => b.batting - a.batting || b.runs - a.runs)[0] ?? null;
  const bestBowler = [...rankings].filter(row => row.bowling > 0).sort((a,b) => b.bowling - a.bowling || b.wickets - a.wickets)[0] ?? null;
  const winner = match.winner ?? [match.team1Name, match.team2Name].sort((a,b) => b.length - a.length).find(team => match.result?.startsWith(team + ' won by ')) ?? null;
  const completed = match.status === 'COMPLETED' && (winner || match.result === 'Match tied');
  const top = rankings.slice(0, 3);
  const playerOfMatch = completed ? top.find(row => row.team === winner) ?? top[0] ?? null : null;
  const fighter = completed && winner ? top.find(row => row.team !== winner && row !== playerOfMatch) ?? null : null;
  return { rankings, bestBatter, bestBowler, playerOfMatch, fighter };
}
