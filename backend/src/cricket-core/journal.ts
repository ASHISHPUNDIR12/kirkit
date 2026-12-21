import type { StartMatchInput } from './api.ts';
import type { LocalMatch, MatchState, ScoringAction } from './models.ts';
import { applyScoring, checkCompletion, newInnings } from './engine.ts';
import { publicationSnapshot } from './publication.ts';

export type ScoreJournal = {
  version: 1;
  bowlerOversLimit?: number | null;
  freeHitEnabled?: boolean | null;
  innings: { setup: Omit<StartMatchInput, 'battingFirstTeam'>; commands: { id: string; revision: number; action: ScoringAction; createdAt: string }[] }[];
};

/** Replay effective commands from the opening lineup. Corrections replace the
 * affected commands; the original action receipts remain in the private backup. */
export function replayJournal(match: LocalMatch, journal: ScoreJournal) {
  let sequence = 0;
  const id = () => 'replay-' + (++sequence);
  const state: MatchState = {
    match: { ...match, status: 'CREATED', currentInnings: 1, firstInningsRuns: null, firstInningsWickets: null,
      target: null, winner: null, result: null, pendingPenaltyRuns: null,
      bowlerOversLimit: journal.bowlerOversLimit, freeHitEnabled: journal.freeHitEnabled ?? false },
    innings: [],
  };
  let revision = 0;
  for (const [index, stream] of journal.innings.entries()) {
    const number = (index + 1) as 1 | 2;
    const first = state.innings[0];
    if (number === 2 && (!first || first.status !== 'COMPLETED' || state.match.status !== 'IN_PROGRESS')) throw new Error('Invalid innings transition.');
    const battingTeam = number === 1 ? match.battingFirstTeam : first.bowlingTeamName;
    if (!battingTeam || ![match.team1Name, match.team2Name].includes(battingTeam)) throw new Error('Invalid batting team.');
    const inning = newInnings(state, number, battingTeam, stream.setup, id);
    if (number === 2) inning.effectiveOvers = first.effectiveOvers;
    state.innings.push(inning);
    state.match.currentInnings = number;
    state.match.status = 'IN_PROGRESS';
    checkCompletion(state, inning);
    for (const command of stream.commands) {
      if (command.revision <= revision || command.revision > match.revision) throw new Error('Invalid command order.');
      revision = command.revision;
      applyScoring(state, inning, command.action, id, command.createdAt);
    }
  }
  return publicationSnapshot(state);
}
