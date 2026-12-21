import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/database/migrations.ts';
import { createCricketRepository } from '../src/cricket/repository.ts';

function memoryDb(ownerId = 'owner-1') {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  const conn = {
    execAsync: async (sql) => { raw.exec(sql); },
    runAsync: async (sql, ...params) => { raw.prepare(sql).run(...params); },
    getFirstAsync: async (sql, ...params) => raw.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql, ...params) => raw.prepare(sql).all(...params),
  };
  let seq = 0;
  const db = {
    transaction: async (work) => {
      raw.exec('BEGIN IMMEDIATE');
      try { const result = await work(conn); raw.exec('COMMIT'); return result; }
      catch (err) { raw.exec('ROLLBACK'); throw err; }
    },
    conn,
    close: () => raw.close(),
  };
  return {
    db,
    id: () => `id-${++seq}`,
    init: () => db.transaction((tx) => migrate(tx, ownerId)),
  };
}

test('getMatchPage reports real syncState across LOCAL, PENDING, SYNCED, and ERROR', async () => {
  const h = memoryDb();
  await h.init();
  const repo = createCricketRepository(h.db, h.id, () => '2026-12-21T10:00:00.000Z');
  const match = await repo.createMatch({ team1Name: 'A', team2Name: 'B', oversLimit: 2 });

  // Newly created match has no backup_sync row -> LOCAL
  let page = await repo.getMatchPage('all');
  assert.equal(page.matches[0].syncState, 'LOCAL');

  // Pending backup patch -> PENDING
  const patch = await repo.prepareBackup(match.id);
  assert.ok(patch);
  page = await repo.getMatchPage('all');
  assert.equal(page.matches[0].syncState, 'PENDING');

  // Acknowledged matching revision -> SYNCED
  await repo.acknowledgeBackup(patch, { revision: patch.revision, publication: null });
  page = await repo.getMatchPage('all');
  assert.equal(page.matches[0].syncState, 'SYNCED');

  // New action increments match.revision -> PENDING again
  const started = await repo.startMatch(match.id, { battingFirstTeam: 'A', strikerName: 'P1', nonStrikerName: 'P2', bowlerName: 'B1' });
  await repo.perform(started.innings[0].id, { kind: 'SCORE', runs: 4 }, { requestId: 'r-1' });
  page = await repo.getMatchPage('all');
  assert.equal(page.matches[0].syncState, 'PENDING');

  // Backup error recorded -> ERROR
  await repo.backupError(match.id, 'Network timeout', false);
  page = await repo.getMatchPage('all');
  assert.equal(page.matches[0].syncState, 'ERROR');
  h.db.close();
});

test('free-hit rejects bowled dismissal, allows run-out, and clears after legal ball', async () => {
  const h = memoryDb();
  await h.init();
  const repo = createCricketRepository(h.db, h.id, () => '2026-12-21T10:00:00.000Z');
  const match = await repo.createMatch({ team1Name: 'Tigers', team2Name: 'Lions', oversLimit: 2, freeHitEnabled: true });
  const started = await repo.startMatch(match.id, { battingFirstTeam: 'Tigers', strikerName: 'Aman', nonStrikerName: 'Rohan', bowlerName: 'Vikram' });
  const innId = started.innings[0].id;

  // No-ball triggers free hit
  let board = await repo.perform(innId, { kind: 'DELIVERY', delivery: {
    batRuns: 0, wides: 0, noBalls: 1, byes: 0, legByes: 0, penalties: 0, completedRuns: 0, boundary: 0, legal: false, faced: true,
  } }, { requestId: 'nb-1' });
  assert.equal(board.freeHit, true);
  assert.equal(board.runs, 1);

  // Bowled on free hit is rejected without mutating score
  await assert.rejects(() => repo.perform(innId, { kind: 'DELIVERY', delivery: {
    batRuns: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0, completedRuns: 0, boundary: 0, legal: true, faced: true,
    dismissal: { type: 'BOWLED', batter: 'STRIKER', fielders: [] },
  } }, { requestId: 'bad-bowled' }));
  board = await repo.getInnings(innId);
  assert.equal(board.wickets, 0);
  assert.equal(board.freeHit, true);

  // Run-out IS allowed on free hit and consumes the free hit
  board = await repo.perform(innId, { kind: 'DELIVERY', delivery: {
    batRuns: 1, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0, completedRuns: 1, boundary: 0, legal: true, faced: true,
    dismissal: { type: 'RUN_OUT', batter: 'NON_STRIKER', fielders: ['Dev'] },
  } }, { requestId: 'ro-1' });
  assert.equal(board.wickets, 1);
  assert.equal(board.freeHit, false);
  // Odd completed run swaps ends, so the dismissed non-striker vacates STRIKER end.
  assert.equal(board.pendingBatsmanRole, 'STRIKER');
  h.db.close();
});

test('dead ball, retired hurt, idempotency, stale revision, and tie result work end-to-end', async () => {
  const h = memoryDb();
  await h.init();
  const repo = createCricketRepository(h.db, h.id, () => '2026-12-21T10:00:00.000Z');
  const match = await repo.createMatch({ team1Name: 'Alpha', team2Name: 'Beta', oversLimit: 1, playersPerSide: 3 });
  const started = await repo.startMatch(match.id, { battingFirstTeam: 'Alpha', strikerName: 'A1', nonStrikerName: 'A2', bowlerName: 'B1' });
  const inn1 = started.innings[0].id;

  // Dead ball adds no runs, no legal ball
  let board = await repo.perform(inn1, { kind: 'DELIVERY', delivery: {
    batRuns: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0, completedRuns: 0, boundary: 0, legal: false, faced: false, dead: true,
  } }, { requestId: 'dead-1' });
  assert.equal(board.runs, 0);
  assert.equal(board.ballsInCurrentOver, 0);

  // Duplicate requestId returns existing state without double scoring
  const firstFour = await repo.perform(inn1, { kind: 'SCORE', runs: 4 }, { requestId: 'four-dup', revision: board.match.revision });
  const dupFour = await repo.perform(inn1, { kind: 'SCORE', runs: 4 }, { requestId: 'four-dup', revision: board.match.revision });
  assert.equal(firstFour.runs, 4);
  assert.equal(dupFour.runs, 4);

  // Reusing requestId with a different action throws
  await assert.rejects(() => repo.perform(inn1, { kind: 'SCORE', runs: 6 }, { requestId: 'four-dup' }));

  // Stale revision throws
  await assert.rejects(() => repo.perform(inn1, { kind: 'SCORE', runs: 2 }, { requestId: 'stale-1', revision: 0 }));

  // Retired hurt requires incoming batter without counting as wicket
  board = await repo.perform(inn1, { kind: 'DELIVERY', delivery: {
    batRuns: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0, completedRuns: 0, boundary: 0, legal: false, faced: false,
    dismissal: { type: 'RETIRED_HURT', batter: 'STRIKER', fielders: [] },
  } }, { requestId: 'ret-1' });
  assert.equal(board.wickets, 0);
  assert.equal(board.pendingBatsmanRole, 'STRIKER');
  board = await repo.perform(inn1, { kind: 'NEW_BATSMAN', playerName: 'A3' }, { requestId: 'sub-1' });

  // Finish innings 1 at 4/0
  board = await repo.perform(inn1, { kind: 'END_INNINGS' }, { requestId: 'end-1' });
  assert.equal(board.match.target, 5);

  // Chase ties at 4/0 after 6 legal balls
  const second = await repo.startSecondInnings(match.id, { strikerName: 'B1', nonStrikerName: 'B2', bowlerName: 'A1' });
  board = await repo.perform(second.id, { kind: 'SCORE', runs: 4 }, { requestId: 'ch-1' });
  for (let i = 0; i < 5; i++) {
    board = await repo.perform(second.id, { kind: 'SCORE', runs: 0 }, { requestId: `ch-dot-${i}` });
  }
  const done = await repo.getMatch(match.id);
  assert.equal(done.status, 'COMPLETED');
  assert.match(done.result ?? '', /tie/i);
  h.db.close();
});

test('abandoned match sets COMPLETED with no result and blocks further scoring', async () => {
  const h = memoryDb();
  await h.init();
  const repo = createCricketRepository(h.db, h.id, () => '2026-12-21T10:00:00.000Z');
  const match = await repo.createMatch({ team1Name: 'Rain FC', team2Name: 'Sun XI', oversLimit: 5 });
  const started = await repo.startMatch(match.id, { battingFirstTeam: 'Rain FC', strikerName: 'P1', nonStrikerName: 'P2', bowlerName: 'Q1' });
  const innId = started.innings[0].id;
  await repo.perform(innId, { kind: 'SCORE', runs: 6 }, { requestId: 'six-1' });
  const abandoned = await repo.perform(innId, { kind: 'ABANDON' }, { requestId: 'ab-1' });
  assert.equal(abandoned.match.status, 'COMPLETED');
  assert.match(abandoned.match.result ?? '', /abandon|no result/i);
  await assert.rejects(() => repo.perform(innId, { kind: 'SCORE', runs: 1 }, { requestId: 'after-ab' }));
  h.db.close();
});
