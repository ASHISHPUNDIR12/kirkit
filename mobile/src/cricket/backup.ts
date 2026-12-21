import { matchParticipants, publicationSnapshot } from './publication.ts';
import type { LocalDatabase, SqlConnection } from '../database/types.ts';
import type { IdFactory } from './models.ts';
import { loadMatch, put, saveMatch } from '../database/store.ts';
import { diffRows, patchRows, rowsOf, stateFromRows, type BackupDocument, type BackupPatch, type BackupReceipt, type BackupRows } from '../../../backend/src/cricket-core/backup.ts';

async function capture(tx: SqlConnection, matchId: string): Promise<BackupRows> {
  const state = await loadMatch(tx, matchId);
  const rows: BackupRows = { 'match:main': state.match };
  for (const innings of state.innings) {
    const { players, ballEvents, ...summary } = innings;
    rows['innings:' + innings.id] = summary;
    players.forEach((player, order) => { rows['player:' + player.id] = { ...player, order }; });
    for (const ball of ballEvents) rows['ball:' + ball.id] = ball;
    const opener = await tx.getFirstAsync<{ inningsId: string; setup: string }>('SELECT * FROM innings_openers WHERE inningsId=?', innings.id);
    if (opener) rows['opener:' + innings.id] = opener;
  }
  for (const action of await tx.getAllAsync<{ id: string }>('SELECT * FROM match_actions WHERE matchId=?', matchId)) rows['action:' + action.id] = action;
  await matchParticipants(tx, state, publicationSnapshot(state));
  for (const link of await tx.getAllAsync<{ side: number; nameKey: string }>('SELECT * FROM match_player_links WHERE matchId=?', matchId)) rows['link:' + link.side + ':' + link.nameKey] = link;
  const publication = await tx.getFirstAsync<{ isPublic: number; lastSyncedRevision: number | null }>('SELECT isPublic,lastSyncedRevision FROM match_publications WHERE matchId=?', matchId);
  if (publication) rows['publication:main'] = { isPublic: Boolean(publication.isPublic) };
  for (const teamId of [state.match.team1Id, state.match.team2Id]) {
    if (!teamId) continue;
    const team = await tx.getFirstAsync<{ id: string }>('SELECT * FROM teams WHERE id=?', teamId);
    if (team) rows['team:' + teamId] = team;
    for (const player of await tx.getAllAsync<{ id: string }>('SELECT * FROM players WHERE teamId=?', teamId)) rows['roster:' + player.id] = player;
  }
  return rows;
}

type SyncRow = { revision: number | null; baseline: string | null; pending: string | null; lastError: string | null };

export function createBackupRepository(db: LocalDatabase, id: IdFactory) {
  return {
    pendingBackupIds: () => db.transaction(async tx => (await tx.getAllAsync<{ id: string }>(
      'SELECT m.id FROM matches m LEFT JOIN backup_sync b ON m.id=b.matchId WHERE b.revision IS NULL OR b.revision<m.revision OR b.pending IS NOT NULL ORDER BY m.updatedAt')).map(row => row.id)),
    prepareBackup: (matchId: string): Promise<BackupPatch | null> => db.transaction(async tx => {
      const sync = await tx.getFirstAsync<SyncRow>('SELECT * FROM backup_sync WHERE matchId=?', matchId);
      if (sync?.pending) return JSON.parse(sync.pending);
      const rows = await capture(tx, matchId);
      const revision = Number(rows['match:main'].revision);
      if (sync?.revision != null && sync.revision >= revision) return null;
      const baseline: BackupRows = sync?.baseline ? JSON.parse(sync.baseline) : {};
      const patch: BackupPatch = { version: 1, matchId, revision, baseRevision: sync?.revision ?? null, ...diffRows(baseline, rows) };
      await tx.runAsync('INSERT INTO backup_sync(matchId,pending) VALUES (?,?) ON CONFLICT(matchId) DO UPDATE SET pending=excluded.pending', matchId, JSON.stringify(patch));
      return patch;
    }),
    acknowledgeBackup: (patch: BackupPatch, receipt: BackupReceipt) => db.transaction(async tx => {
      const sync = await tx.getFirstAsync<SyncRow>('SELECT * FROM backup_sync WHERE matchId=?', patch.matchId);
      if (!sync?.pending || JSON.stringify(patch) !== sync.pending || receipt.revision !== patch.revision) throw new Error('Invalid backup receipt.');
      const baseline = patchRows(sync.baseline ? JSON.parse(sync.baseline) : {}, patch);
      await tx.runAsync('UPDATE backup_sync SET revision=?,baseline=?,pending=NULL,lastError=NULL WHERE matchId=?', receipt.revision, JSON.stringify(baseline), patch.matchId);
      if (receipt.publication) {
        const p = receipt.publication;
        await tx.runAsync('UPDATE match_publications SET shareCode=?,lastSyncedRevision=?,lastSyncedAt=?,lastSyncedPublic=?,lastError=NULL WHERE matchId=?', p.shareCode,p.revision,p.updatedAt,Number(p.isPublic),patch.matchId);
      }
    }),
    backupError: (matchId: string, error: string, discardRejectedPatch = false) => db.transaction(async tx => {
      await tx.runAsync('UPDATE backup_sync SET lastError=?,pending=CASE WHEN ? THEN NULL ELSE pending END WHERE matchId=?', error.slice(0,300), Number(discardRejectedPatch), matchId);
      await tx.runAsync('UPDATE match_publications SET lastError=? WHERE matchId=?', error.slice(0,300), matchId);
    }),
    backupStatus: () => db.transaction(async tx => tx.getFirstAsync<{ total: number; pending: number; error: string | null }>(
      'SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN b.revision IS NULL OR b.revision<m.revision THEN 1 ELSE 0 END),0) AS pending, MAX(b.lastError) AS error FROM matches m LEFT JOIN backup_sync b ON b.matchId=m.id')),
    restoreBackup: (document: BackupDocument, keepBoth = false) => db.transaction(async tx => {
      const state = stateFromRows(document.rows), matchId = state.match.id;
      if (state.match.revision !== document.revision) throw new Error('Backup revision mismatch.');
      const existing = await tx.getFirstAsync<{ revision: number }>('SELECT revision FROM matches WHERE id=?', matchId);
      const sync = await tx.getFirstAsync<SyncRow>('SELECT * FROM backup_sync WHERE matchId=?', matchId);
      if (existing && existing.revision === document.revision && sync?.revision === existing.revision) return 'unchanged';
      const conflict = existing && (!sync || sync.pending || existing.revision !== sync.revision || existing.revision > document.revision);
      if (conflict && !keepBoth) return 'conflict';
      if (conflict) {
        // Preserve the complete divergent scorebook as a new private match,
        // including its correction history. Never publish the copy automatically.
        const local = await capture(tx,matchId);
        const localState = stateFromRows(local);
        const mapping = new Map<string,string>([[matchId,id()]]);
        for (const inning of localState.innings) {
          mapping.set(inning.id,id());
          for (const player of inning.players) mapping.set(player.id,id());
          for (const ball of inning.ballEvents) mapping.set(ball.id,id());
        }
        for (const link of rowsOf(local,'link')) if (link.participantId) mapping.set(String(link.participantId),id());
        for (const action of rowsOf(local,'action')) {
          mapping.set(String(action.id),id());
          if (typeof action.snapshot === 'string') {
            const snapshot = JSON.parse(action.snapshot);
            for (const player of snapshot.players ?? []) if (!mapping.has(player.id)) mapping.set(player.id,id());
          }
        }
        const remap = (value: unknown): unknown => {
          if (typeof value === 'string') return mapping.get(value) ?? value;
          if (Array.isArray(value)) return value.map(remap);
          if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,remap(entry)]));
          return value;
        };
        const copy = remap(localState) as typeof localState;
        await saveMatch(tx,copy);
        for (const action of rowsOf(local,'action')) {
          const record = remap(action) as Record<string,unknown>;
          for (const key of ['fingerprint','snapshot']) if (typeof record[key] === 'string') {
            try { record[key] = JSON.stringify(remap(JSON.parse(String(record[key])))); } catch { /* Historical receipts may contain opaque fingerprints. */ }
          }
          await put(tx,'match_actions',record);
        }
        for (const opener of rowsOf(local,'opener')) await tx.runAsync('INSERT INTO innings_openers(inningsId,setup) VALUES (?,?)',mapping.get(String(opener.inningsId))!,String(opener.setup));
        for (const link of rowsOf(local,'link')) await tx.runAsync('INSERT INTO match_player_links(matchId,side,nameKey,name,phone,email,participantId) VALUES (?,?,?,?,?,?,COALESCE(?,lower(hex(randomblob(16)))))',copy.match.id,Number(link.side),String(link.nameKey),String(link.name),link.phone ? String(link.phone) : null,link.email ? String(link.email) : null, mapping.get(String(link.participantId)) ?? null);
      }
      for (const team of rowsOf(document.rows, 'team')) {
        await tx.runAsync('INSERT OR IGNORE INTO teams(id,name,nameKey) VALUES (?,?,?)', String(team.id),String(team.name),String(team.nameKey));
        if (!await tx.getFirstAsync('SELECT id FROM teams WHERE id=? AND nameKey=?', String(team.id),String(team.nameKey))) throw new Error('A saved team has a conflicting identity.');
      }
      for (const player of rowsOf(document.rows, 'roster')) {
        await tx.runAsync('INSERT OR IGNORE INTO players(id,teamId,name,nameKey,phone,email) VALUES (?,?,?,?,?,?)', String(player.id),String(player.teamId),String(player.name),String(player.nameKey),player.phone ? String(player.phone) : null,player.email ? String(player.email) : null);
        if (!await tx.getFirstAsync('SELECT id FROM players WHERE id=? AND teamId=? AND nameKey=?', String(player.id),String(player.teamId),String(player.nameKey))) throw new Error('A saved player has a conflicting identity.');
        if (player.email) await tx.runAsync('UPDATE players SET email=? WHERE id=? AND email IS NULL AND NOT EXISTS (SELECT 1 FROM players other WHERE other.teamId=? AND other.email=? AND other.id!=?)',String(player.email),String(player.id),String(player.teamId),String(player.email),String(player.id));
      }
      if (existing) {
        await tx.runAsync('DELETE FROM match_actions WHERE matchId=?', matchId);
        await tx.runAsync('DELETE FROM ball_events WHERE inningsId IN (SELECT id FROM innings WHERE matchId=?)', matchId);
        await tx.runAsync('DELETE FROM player_innings WHERE inningsId IN (SELECT id FROM innings WHERE matchId=?)', matchId);
        await tx.runAsync('DELETE FROM innings WHERE matchId=?', matchId);
        await tx.runAsync('DELETE FROM match_player_links WHERE matchId=?', matchId);
        await tx.runAsync('DELETE FROM match_publications WHERE matchId=?', matchId);
      }
      await saveMatch(tx,state);
      for (const action of rowsOf(document.rows,'action')) await put(tx,'match_actions',action);
      for (const opener of rowsOf(document.rows,'opener')) await tx.runAsync('INSERT INTO innings_openers(inningsId,setup) VALUES (?,?)',String(opener.inningsId),String(opener.setup));
      for (const link of rowsOf(document.rows,'link')) await tx.runAsync('INSERT INTO match_player_links(matchId,side,nameKey,name,phone,email,participantId) VALUES (?,?,?,?,?,?,COALESCE(?,lower(hex(randomblob(16)))))',matchId,Number(link.side),String(link.nameKey),String(link.name),link.phone ? String(link.phone) : null,link.email ? String(link.email) : null, link.participantId ? String(link.participantId) : null);
      const p = document.publication;
      if (p) await tx.runAsync('INSERT INTO match_publications(matchId,isPublic,shareCode,lastSyncedRevision,lastSyncedAt,lastSyncedPublic) VALUES (?,?,?,?,?,?)',matchId,Number(p.isPublic),p.shareCode,p.revision,p.updatedAt,Number(p.isPublic));
      await tx.runAsync('INSERT INTO backup_sync(matchId,revision,baseline) VALUES (?,?,?) ON CONFLICT(matchId) DO UPDATE SET revision=excluded.revision,baseline=excluded.baseline,pending=NULL,lastError=NULL',matchId,document.revision,JSON.stringify(document.rows));
      return conflict ? 'copied' : 'restored';
    }),
  };
}
