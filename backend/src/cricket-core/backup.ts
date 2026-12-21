import type { MatchState, StoredAction } from './models.ts';
import type { ScoreJournal } from './journal.ts';
import type { PublicationReceipt } from './publicationTypes.ts';

export type BackupRecord = Record<string, unknown>;
export type BackupRows = Record<string, BackupRecord>;
export type BackupPatch = { version: 1; matchId: string; revision: number; baseRevision: number | null; upserts: BackupRows; removals: string[] };
export type BackupReceipt = { revision: number; publication: PublicationReceipt | null };
export type BackupDocument = { revision: number; rows: BackupRows; publication: PublicationReceipt | null };

export function patchRows(baseline: BackupRows, patch: BackupPatch): BackupRows {
  const rows = { ...baseline };
  for (const key of patch.removals) delete rows[key];
  for (const [key, row] of Object.entries(patch.upserts)) rows[key] = row;
  return rows;
}

export function diffRows(baseline: BackupRows, rows: BackupRows) {
  return {
    upserts: Object.fromEntries(Object.entries(rows).filter(([key, row]) => JSON.stringify(row) !== JSON.stringify(baseline[key]))),
    removals: Object.keys(baseline).filter(key => !Object.hasOwn(rows, key)),
  };
}

export function rowsOf(rows: BackupRows, table: string) {
  return Object.entries(rows).filter(([key]) => key.startsWith(table + ':')).map(([, row]) => row);
}

export function stateFromRows(rows: BackupRows): MatchState {
  const match = rows['match:main'] as MatchState['match'];
  const innings = (rowsOf(rows, 'innings') as MatchState['innings']).sort((a,b) => a.inningsNumber - b.inningsNumber);
  return { match, innings: innings.map(inning => ({ ...inning,
    players: (rowsOf(rows, 'player') as MatchState['innings'][number]['players']).filter(p => p.inningsId === inning.id).sort((a,b) => Number((a as BackupRecord).order) - Number((b as BackupRecord).order)),
    ballEvents: (rowsOf(rows, 'ball') as MatchState['innings'][number]['ballEvents']).filter(e => e.inningsId === inning.id).sort((a,b) => a.sequence - b.sequence),
  })) };
}

export function journalFromRows(rows: BackupRows, state: MatchState): ScoreJournal | undefined {
  const journal: ScoreJournal = { version: 1, bowlerOversLimit: state.match.bowlerOversLimit, freeHitEnabled: state.match.freeHitEnabled, innings: [] };
  for (const inning of state.innings) {
    const opener = rows['opener:' + inning.id];
    if (!opener) return undefined;
    const actions = (rowsOf(rows, 'action') as StoredAction[]).filter(a => a.inningsId === inning.id && !a.undoneAt && !['UNDO','REWIND','EDIT_DELIVERY'].includes(a.kind)).sort((a,b) => a.revision - b.revision);
    journal.innings.push({ setup: JSON.parse(String(opener.setup)), commands: actions.map(row => ({ id: row.requestId, revision: row.revision, createdAt: row.createdAt, action: JSON.parse(row.fingerprint).action })) });
  }
  return journal;
}
