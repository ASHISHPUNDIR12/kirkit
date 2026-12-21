import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openTestDatabase } from './helpers/sqlite.mjs';
import { createCricketRepository } from '../src/cricket/repository.ts';

test('offline player links and publication revisions survive restart and stale acknowledgements', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kirkit-publication-'));
  const path = join(dir, 'scores.db');
  let db;
  try {
    db = await openTestDatabase(path);
    let repo = createCricketRepository(db, randomUUID);
    const team = await repo.createTeam('Tigers');
    const player = await repo.addTeamPlayer(team.id, 'A', '98765 43210');
    await repo.addTeamPlayer(team.id, 'B');
    const match = await repo.createMatch({ team1Id: team.id, team1Name: 'Tigers', team2Name: 'Rangers', oversLimit: 2, playersPerSide: 2,
      team1Squad: ['A','B'], team2Squad: ['C','D'], playerLinks: [{ side: 2, name: 'C', phone: '+12025550124' }] });
    const started = await repo.startMatch(match.id, { battingFirstTeam: 'Tigers', strikerName: 'A', nonStrikerName: 'B', bowlerName: 'C' });
    const inningsId = started.innings[0].id;
    let details = await repo.getPublication(match.id);
    assert.equal(details.publication, null);
    assert.equal(details.participants.find(p => p.name === 'A').phone, '+919876543210');
    await repo.setTeamPlayerPhone(player.id, '+12025550125');
    assert.equal((await repo.getPublication(match.id)).participants.find(p => p.name === 'A').phone, '+919876543210');
    await assert.rejects(repo.setMatchPlayerPhone(match.id, 1, 'B', '+919876543210'), /already linked/);
    await repo.setMatchPlayerPhone(match.id, 1, 'B', '+12025550126');
    assert.deepEqual(await repo.pendingPublicationIds(), []);
    details = await repo.setPublicationVisibility(match.id, true);
    const first = await repo.publicationPayload(match.id);
    assert.ok(first);
    assert.equal(first.revision, details.revision);
    assert.equal(first.links.length, 3);
    assert.ok(!JSON.stringify(first.match).includes('+91'));
    await repo.perform(inningsId, { kind: 'SCORE', runs: 4 }, { requestId: randomUUID() });
    await repo.acknowledgePublication(match.id, { shareCode: 'a'.repeat(24), revision: first.revision, isPublic: true, updatedAt: '2026-12-19T00:00:00Z' });
    assert.deepEqual(await repo.pendingPublicationIds(), [match.id]);
    db.close(); db = undefined;
    db = await openTestDatabase(path); repo = createCricketRepository(db, randomUUID);
    const after = await repo.publicationPayload(match.id);
    assert.equal(after.match.innings[0].runs, 4);
    assert.ok(after.revision > first.revision);
    await repo.acknowledgePublication(match.id, { shareCode: 'a'.repeat(24), revision: after.revision, isPublic: true, updatedAt: '2026-12-19T00:00:00Z' });
    assert.deepEqual(await repo.pendingPublicationIds(), []);
    await repo.setPublicationVisibility(match.id, false);
    const privatePayload = await repo.publicationPayload(match.id);
    assert.equal(privatePayload.isPublic, false);
    assert.equal((await repo.getPublication(match.id)).publication.lastSyncedPublic, true);
  } finally { db?.close(); await rm(dir, { recursive: true, force: true }); }
});

test('phone variants reuse a player identity across teams and reject duplicate match participation', async () => {
  const db = await openTestDatabase();
  try {
    const repo = createCricketRepository(db, randomUUID);
    const team = await repo.createTeam('Tigers');
    const other = await repo.createTeam('Rangers');
    const player = await repo.addTeamPlayer(team.id, 'A', '09876543210');
    assert.equal(player.phone, '+919876543210');
    await assert.rejects(repo.addTeamPlayer(team.id, 'Alias', '91 98765 43210'), /already linked/);
    await assert.rejects(repo.addTeamPlayer(other.id, 'Alias', '0091 98765 43210'), /belongs to A/);
    const reused = await repo.addTeamPlayer(other.id, 'A', '+91 98765 43210');
    assert.equal(reused.phone, player.phone);
    await repo.addTeamPlayer(team.id, 'B');
    await repo.addTeamPlayer(other.id, 'C');
    await assert.rejects(repo.createMatch({ team1Id: team.id, team1Name: team.name, team2Id: other.id, team2Name: other.name, oversLimit: 2, playersPerSide: 2, team1Squad: ['A','B'], team2Squad: ['A','C'] }), /only one player/);
    assert.equal((await repo.getMatches()).length, 0);
    const match = await repo.createMatch({ team1Id: team.id, team1Name: team.name, team2Id: other.id, team2Name: other.name, oversLimit: 2 });
    await assert.rejects(repo.startMatch(match.id, { battingFirstTeam: team.name, strikerName: 'A', nonStrikerName: 'B', bowlerName: 'A' }), /already linked/);
    assert.equal((await repo.getMatch(match.id)).status, 'CREATED');
  } finally { db.close(); }
});

test('match setup saves new teams and phone-linked squads atomically for reuse', async () => {
  const db = await openTestDatabase();
  try {
    const repo = createCricketRepository(db, randomUUID);
    const match = await repo.createMatch({
      saveTeams: true, team1Name: 'New team', team2Name: 'Visitors', oversLimit: 5, playersPerSide: 2,
      team1Squad: ['A','B'], team2Squad: ['C','D'], playerLinks: [{ side: 1, name: 'A', phone: '+919876543210' }],
    });
    const teams = await repo.getTeams();
    assert.equal(teams.length, 2);
    assert.equal(teams.find(team => team.id === match.team1Id).players.find(player => player.name === 'A').phone, '+919876543210');
    assert.equal(teams.reduce((sum, team) => sum + team.players.length, 0), 4);
    await assert.rejects(repo.createMatch({
      saveTeams: true, team1Name: 'New team', team2Name: 'Other', oversLimit: 5, playersPerSide: 2,
      team1Squad: ['A','B'], team2Squad: ['Alias','Z'], playerLinks: [{ side: 2, name: 'Alias', phone: '+919876543210' }],
    }), /only one player|belongs to/);
    assert.equal((await repo.getTeams()).length, 2);
    const repeat = await repo.createMatch({ saveTeams: true, team1Name: 'new team', team2Name: 'Visitors', oversLimit: 5, playersPerSide: 2, team1Squad: ['A','B'], team2Squad: ['C','D'] });
    assert.equal(repeat.team1Id, match.team1Id);
    assert.equal((await repo.getPublication(repeat.id)).participants.find(player => player.name === 'A').phone, '+919876543210');
  } finally { db.close(); }
});

test('players entered during scoring of saved teams appear in team statistics', async () => {
  const db = await openTestDatabase();
  try {
    const repo = createCricketRepository(db, randomUUID);
    const match = await repo.createMatch({ saveTeams: true, team1Name: 'Openers', team2Name: 'Fielders', oversLimit: 2 });
    const started = await repo.startMatch(match.id, { battingFirstTeam: 'Openers', strikerName: 'New batter', nonStrikerName: 'Partner', bowlerName: 'New bowler' });
    const id = started.innings[0].id;
    await repo.perform(id, { kind: 'SCORE', runs: 4 }, { requestId: randomUUID() });
    await repo.perform(id, { kind: 'DELIVERY', delivery: { batRuns: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0, completedRuns: 0, boundary: 0, faced: true, legal: true, dismissal: { type: 'CAUGHT', batter: 'STRIKER', fielders: ['New fielder'] } } }, { requestId: randomUUID() });
    const teams = await repo.getTeams();
    assert.equal(teams.find(team => team.name === 'Openers').players.find(player => player.name === 'New batter').stats.runs, 4);
    assert.equal(teams.find(team => team.name === 'Fielders').players.find(player => player.name === 'New bowler').stats.wickets, 1);
    assert.equal(teams.find(team => team.name === 'Fielders').players.find(player => player.name === 'New fielder').stats.catches, 1);
  } finally { db.close(); }
});

test('first email assignment links previous unassigned scores privately and saves the email for future matches', async () => {
  const db = await openTestDatabase();
  try {
    const repo = createCricketRepository(db, randomUUID);
    const team = await repo.createTeam('Home');
    const player = await repo.addTeamPlayer(team.id, 'Rahul');
    const match = await repo.createMatch({team1Id:team.id,team1Name:team.name,team2Name:'Visitors',oversLimit:2,playersPerSide:2,team1Squad:['Rahul','Partner'],team2Squad:['Bowler','Keeper']});
    await repo.setTeamPlayerEmail(player.id, ' RAHUL@gmail.com ');
    const details = await repo.getPublication(match.id);
    assert.equal(details.publication.isPublic,false);
    assert.equal(details.participants.find(p=>p.name==='Rahul').email,'rahul@gmail.com');
    assert.equal((await repo.getTeams()).find(t=>t.id===team.id).players.find(p=>p.id===player.id).email,'rahul@gmail.com');
    const patch = await repo.prepareBackup(match.id);
    assert.equal(patch.upserts['link:1:rahul'].email,'rahul@gmail.com');
    assert.equal(patch.upserts['publication:main'].isPublic,false);
    await assert.rejects(repo.addTeamPlayer(team.id,'Alias','','rahul@gmail.com'),/already belongs/);
    await repo.setTeamPlayerEmail(player.id,'updated@gmail.com');
    assert.equal((await repo.getPublication(match.id)).participants.find(p=>p.name==='Rahul').email,'rahul@gmail.com');
  } finally { db.close(); }
});
