import type { PublishedSnapshot } from "../utils/publicationSchema.js";

export class PublicationError extends Error {}
export type PlayerMetrics = {
  battingInnings: number; runs: number; ballsFaced: number; dismissals: number;
  fours: number; sixes: number; highest: number; highestNotOut: boolean; fifties: number; hundreds: number; ducks: number;
  bowlingInnings: number; ballsBowled: number; wickets: number; runsConceded: number; maidens: number;
  catches: number; stumpings: number; runOuts: number;
};
export function emptyMetrics(): PlayerMetrics {
  return { battingInnings: 0, runs: 0, ballsFaced: 0, dismissals: 0, fours: 0, sixes: 0, highest: 0, highestNotOut: false, fifties: 0, hundreds: 0, ducks: 0,
    bowlingInnings: 0, ballsBowled: 0, wickets: 0, runsConceded: 0, maidens: 0, catches: 0, stumpings: 0, runOuts: 0 };
}
export type Participant = { side: 1 | 2; name: string; nameKey: string; metrics: PlayerMetrics };

export function participantKey(side: number, name: string) { return `${side}:${name.trim().toLowerCase()}`; }
const ballCount = (overs: string) => { const [complete, remainder] = overs.split(".").map(Number); return complete * 6 + remainder; };

export function participantsFor(match: PublishedSnapshot): Participant[] {
  if (match.team1Name.toLowerCase() === match.team2Name.toLowerCase()) throw new PublicationError("Match teams must be different.");
  if (!Number.isFinite(Date.parse(match.createdAt))) throw new PublicationError("Invalid match date.");
  const participants = new Map<string, Participant>();
  const sideOf = (team: string): 1 | 2 => {
    if (team === match.team1Name) return 1;
    if (team === match.team2Name) return 2;
    throw new PublicationError("An innings team is not part of the match.");
  };
  function player(side: 1 | 2, name: string) {
    const key = participantKey(side, name);
    let existing = participants.get(key);
    if (!existing) {
      existing = { side, name, nameKey: name.toLowerCase(), metrics: emptyMetrics() };
      participants.set(key, existing);
    }
    return existing.metrics;
  }
  for (const name of match.team1Squad ?? []) player(1, name);
  for (const name of match.team2Squad ?? []) player(2, name);
  const inningsNumbers = new Set<number>();
  const battingSides = new Set<number>();
  for (const inning of match.innings) {
    const battingSide = sideOf(inning.battingTeamName), bowlingSide = sideOf(inning.bowlingTeamName);
    if (battingSide === bowlingSide || inningsNumbers.has(inning.inningsNumber) || battingSides.has(battingSide)) throw new PublicationError("Invalid innings setup.");
    inningsNumbers.add(inning.inningsNumber); battingSides.add(battingSide);
    const card = inning.scorecard;
    const extraSum = card.extras.wides + card.extras.noBalls + (card.extras.byes ?? 0) + (card.extras.legByes ?? 0) + (card.extras.penalties ?? 0);
    if (extraSum !== card.extras.total || card.batting.reduce((total, row) => total + row.runs, extraSum) !== inning.runs) throw new PublicationError("The batting scorecard does not reconcile with the match total.");
    const legalBalls = inning.completedOvers * 6 + inning.ballsInCurrentOver;
    if (card.bowling.reduce((total, row) => total + ballCount(row.overs), 0) !== legalBalls) throw new PublicationError("The bowling scorecard does not reconcile with the legal balls.");
    if (card.bowling.reduce((total, row) => total + row.wickets, 0) > inning.wickets) throw new PublicationError("Bowler wickets exceed innings wickets.");
    if (card.bowling.reduce((total, row) => total + row.runs, 0) !== inning.runs - (card.extras.byes ?? 0) - (card.extras.legByes ?? 0) - (card.extras.penalties ?? 0)) throw new PublicationError("Bowler runs do not reconcile with the innings.");
    for (const row of card.batting) {
      const metrics = player(battingSide, row.name);
      if (metrics.battingInnings) throw new PublicationError("A batter is recorded twice in one innings.");
      metrics.battingInnings = 1; metrics.runs = row.runs; metrics.ballsFaced = row.balls; metrics.dismissals = Number(row.isOut);
      metrics.fours = row.fours; metrics.sixes = row.sixes; metrics.highest = row.runs; metrics.highestNotOut = !row.isOut;
      metrics.fifties = Number(row.runs >= 50 && row.runs < 100); metrics.hundreds = Number(row.runs >= 100); metrics.ducks = Number(row.isOut && row.runs === 0);
    }
    for (const row of card.bowling) {
      const metrics = player(bowlingSide, row.name);
      if (metrics.bowlingInnings) throw new PublicationError("A bowler is recorded twice in one innings.");
      metrics.bowlingInnings = 1; metrics.ballsBowled = ballCount(row.overs); metrics.runsConceded = row.runs;
      metrics.wickets = row.wickets; metrics.maidens = row.maidens ?? 0;
    }
    for (const row of card.fielding ?? []) {
      const metrics = player(bowlingSide, row.name);
      metrics.catches += row.catches; metrics.stumpings += row.stumpings; metrics.runOuts += row.runOuts;
    }
  }
  return [...participants.values()].sort((a, b) => a.side - b.side || a.nameKey.localeCompare(b.nameKey));
}

const rate = (numerator: number, denominator: number, multiplier = 1) => denominator ? Number((numerator * multiplier / denominator).toFixed(2)) : null;

export function careerStats(rows: PlayerMetrics[]) {
  const total = emptyMetrics();
  let bestBowling: { wickets: number; runs: number } | null = null;
  for (const row of rows) {
    total.battingInnings += row.battingInnings; total.runs += row.runs; total.ballsFaced += row.ballsFaced; total.dismissals += row.dismissals;
    total.fours += row.fours; total.sixes += row.sixes; total.fifties += row.fifties; total.hundreds += row.hundreds; total.ducks += row.ducks;
    if (row.battingInnings && (row.highest > total.highest || (row.highest === total.highest && row.highestNotOut))) {
      total.highest = row.highest; total.highestNotOut = row.highestNotOut;
    }
    total.bowlingInnings += row.bowlingInnings; total.ballsBowled += row.ballsBowled; total.wickets += row.wickets;
    total.runsConceded += row.runsConceded; total.maidens += row.maidens;
    if (row.bowlingInnings && (!bestBowling || row.wickets > bestBowling.wickets || (row.wickets === bestBowling.wickets && row.runsConceded < bestBowling.runs))) {
      bestBowling = { wickets: row.wickets, runs: row.runsConceded };
    }
    total.catches += row.catches; total.stumpings += row.stumpings; total.runOuts += row.runOuts;
  }
  return { matches: rows.length, ...total, notOuts: total.battingInnings - total.dismissals,
    battingAverage: rate(total.runs, total.dismissals), battingStrikeRate: rate(total.runs, total.ballsFaced, 100),
    economy: rate(total.runsConceded, total.ballsBowled, 6), bowlingAverage: rate(total.runsConceded, total.wickets),
    bowlingStrikeRate: rate(total.ballsBowled, total.wickets), bestBowling };
}
