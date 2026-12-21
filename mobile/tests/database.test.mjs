import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createCricketRepository } from '../src/cricket/repository.ts';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTestDatabase } from './helpers/sqlite.mjs';
import { migrate, migrations } from '../src/database/migrations.ts';

test('migrations preserve records across reopen, enforce relationships and rollback', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kirkit-db-'));
  const path = join(dir, 'scores.db');
  let db;
  try {
    db = await openTestDatabase(path);
    await db.transaction(tx => tx.runAsync('INSERT INTO teams VALUES (?,?,?)', 't', 'Tigers', 'tigers'));
    await db.transaction(tx => migrate(tx, 'account-a'));
    await assert.rejects(db.transaction(tx => tx.runAsync('INSERT INTO players(id,teamId,name,nameKey) VALUES (?,?,?,?)', 'p', 'missing', 'A', 'a')));
    await assert.rejects(db.transaction(async tx => {
      await tx.runAsync('INSERT INTO teams VALUES (?,?,?)', 'bad', 'Rollback', 'rollback');
      throw new Error('Simulated interrupted write');
    }));
    db.close(); db = undefined;
    db = await openTestDatabase(path);
    assert.equal((await db.transaction(tx => tx.getAllAsync('SELECT * FROM teams'))).length, 1);
    await assert.rejects(db.transaction(tx => migrate(tx, 'other-account')), /another account/);
    await assert.rejects(db.transaction(async tx => {
      await tx.execAsync('PRAGMA user_version=999');
      await migrate(tx, 'account-a');
    }), /newer app/);
  } finally { db?.close(); await rm(dir, { recursive: true, force: true }); }
});


test('version 1 saved scores migrate without losing historical no-ball or undo facts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kirkit-v1-'));
  const path = join(dir, 'scores.db');
  let db;
  try {
    const v1 = new DatabaseSync(path);
    try {
      v1.exec(migrations[0].sql);
      v1.exec("PRAGMA user_version=1; INSERT INTO metadata VALUES ('ownerId','account-a');");
      v1.exec("INSERT INTO matches(id,team1Name,team2Name,oversLimit,battingFirstTeam,currentInnings,status,createdAt,updatedAt) VALUES ('m','A','B',2,'A',1,'IN_PROGRESS','2026-01-01','2026-01-01');");
      v1.exec("INSERT INTO innings(id,matchId,inningsNumber,battingTeamName,bowlingTeamName,runs,wickets,completedOvers,ballsInCurrentOver,status) VALUES ('i','m',1,'A','B',1,0,0,0,'IN_PROGRESS');");
      v1.exec("INSERT INTO player_innings(id,inningsId,playerName,playerType,activeRole,runs,ballsFaced,runsConceded,ballsBowled,wicketsTaken,isOut) VALUES ('p','i','P','BATSMAN','STRIKER',0,0,0,0,0,0),('q','i','Q','BATSMAN','NON_STRIKER',0,0,0,0,0,0);");
      v1.exec("INSERT INTO player_innings(id,inningsId,playerName,playerType,activeRole,runsConceded,runs,ballsFaced,ballsBowled,wicketsTaken,isOut) VALUES ('b','i','Bowler','BOWLER','BOWLER',1,0,0,0,0,0);");
      v1.exec("INSERT INTO ball_events(id,inningsId,sequence,overNumber,ballNumber,batsmanId,batsmanName,nonStrikerName,bowlerName,runs,eventType,createdAt) VALUES ('e','i',1,1,1,'p','P','Q','Bowler',1,'NO_BALL','2026-01-01');");
    } finally { v1.close(); }
    db = await openTestDatabase(path);
    const repo = createCricketRepository(db, randomUUID);
    const before = await repo.getInnings('i');
    assert.equal(before.runs, 1);
    assert.equal(before.players.find(p => p.id === 'p').ballsFaced, 1);
    await repo.perform('i', { kind: 'SCORE', runs: 1 }, { requestId: randomUUID() });
    const match = await repo.getMatch('m');
    assert.equal(match.innings[0].scorecard.batting.find(p => p.id === 'p').balls, 2);
    assert.equal(match.innings[0].runs, 2);
    await repo.perform('i', { kind: 'UNDO' }, { requestId: randomUUID() });
    assert.equal((await repo.getInnings('i')).runs, 1);
  } finally { db?.close(); await rm(dir, { recursive: true, force: true }); }
});
