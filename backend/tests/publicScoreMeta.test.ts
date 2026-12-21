import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildScorecardMeta } from '../src/routes/publicScoreRoutes.js';
import type { PublicationSnapshot } from '../src/cricket-core/publicationTypes.js';

const baseInning = (
  battingTeamName: string,
  bowlingTeamName: string,
  runs: number,
  wickets: number,
  completedOvers: number,
  ballsInCurrentOver: number,
) =>
  ({
    inningsNumber: 1,
    battingTeamName,
    bowlingTeamName,
    runs,
    wickets,
    completedOvers,
    ballsInCurrentOver,
    status: 'IN_PROGRESS',
    deliveries: [],
    scorecard: {
      batting: [],
      bowling: [],
      extras: { total: 0, wides: 0, noBalls: 0 },
      fallOfWickets: [],
      partnerships: [],
      overs: [],
      runRate: null,
    },
  }) as unknown as PublicationSnapshot['innings'][number];

test('buildScorecardMeta formats live, chasing, and upcoming previews', () => {
  const live = buildScorecardMeta({
    team1Name: 'Tigers',
    team2Name: 'Lions',
    oversLimit: 10,
    status: 'IN_PROGRESS',
    currentInnings: 1,
    target: null,
    result: null,
    ground: 'Central Park',
    createdAt: '2026-01-01T00:00:00.000Z',
    innings: [baseInning('Tigers', 'Lions', 142, 4, 15, 2)],
  } as PublicationSnapshot);
  assert.equal(live.title, 'Tigers 142/4 (15.2) vs Lions — Kirkit');
  assert.equal(live.description, 'Live · 10 overs · Central Park');

  const chasing = buildScorecardMeta({
    team1Name: 'Tigers',
    team2Name: 'Lions',
    oversLimit: 10,
    status: 'IN_PROGRESS',
    currentInnings: 2,
    target: 143,
    result: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    innings: [
      baseInning('Tigers', 'Lions', 142, 4, 10, 0),
      baseInning('Lions', 'Tigers', 88, 2, 6, 3),
    ],
  } as PublicationSnapshot);
  assert.equal(chasing.title, 'Lions 88/2 (6.3) vs Tigers — Kirkit');
  assert.equal(chasing.description, 'Live · Target 143 · 1st inn: Tigers 142/4 (10.0)');

  const upcoming = buildScorecardMeta({
    team1Name: 'Tigers',
    team2Name: 'Lions',
    oversLimit: 8,
    status: 'CREATED',
    currentInnings: 1,
    target: null,
    result: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    innings: [],
  } as PublicationSnapshot);
  assert.equal(upcoming.title, 'Tigers vs Lions — Kirkit');
  assert.equal(upcoming.description, 'Upcoming · 8 overs');
});
