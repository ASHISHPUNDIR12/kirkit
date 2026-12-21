import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { prisma } from './database.js';
import { serializableTransaction } from './transaction.js';
import { patchRows, rowsOf, stateFromRows, journalFromRows, type BackupRows, type BackupPatch } from '../cricket-core/backup.js';
import { publicationSnapshot } from '../cricket-core/publication.js';
import { publicationSchema } from '../utils/publicationSchema.js';
import { PublicationConflict, publishScorebook, validateJournal } from './publicationService.js';
import { PublicationError, participantsFor, participantKey } from './publishedStats.js';

let encryptionKey: Buffer | undefined;
function key() {
  if (encryptionKey) return encryptionKey;
  const secret = process.env.SCOREBOOK_BACKUP_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('Scorebook backup encryption is not configured.');
  return encryptionKey = scryptSync(secret, 'kirkit-scorebook-backup-v1', 32);
}
function seal(rows: BackupRows, ownerId: string, matchId: string, revision: number) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(JSON.stringify([ownerId,matchId,revision])));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(rows)),cipher.final()]);
  return [iv,cipher.getAuthTag(),encrypted].map(value => value.toString('base64')).join('.');
}
function open(ciphertext: string, ownerId: string, matchId: string, revision: number): BackupRows {
  const [iv,tag,encrypted] = ciphertext.split('.').map(value => Buffer.from(value,'base64'));
  const decipher = createDecipheriv('aes-256-gcm',key(),iv);
  decipher.setAAD(Buffer.from(JSON.stringify([ownerId,matchId,revision])));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(encrypted),decipher.final()]).toString());
}
const receiptSelect = { shareCode: true, revision: true, isPublic: true, updatedAt: true } as const;

export async function saveBackup(ownerId: string, patch: BackupPatch) {
  const fingerprint = createHash('sha256').update(JSON.stringify(patch)).digest('hex');
  return serializableTransaction(async tx => {
    const identity = { ownerId, localMatchId: patch.matchId };
    const where = { ownerId_localMatchId: identity };
    const previous = await tx.scorebookBackup.findUnique({ where });
    const publication = await tx.publishedMatch.findUnique({ where, select: receiptSelect });
    if (previous && previous.revision === patch.revision && previous.fingerprint === fingerprint) return { revision: previous.revision, publication };
    if ((previous?.revision ?? null) !== patch.baseRevision || (previous && patch.revision <= previous.revision)) throw new PublicationConflict('Another device has saved this match. Restore the latest cloud copy; your local scores are kept.');
    if (publication && (publication.revision > patch.revision || (previous && publication.revision > previous.revision))) throw new PublicationConflict('A newer scorecard already exists.');
    const previousRows = previous ? open(previous.ciphertext,ownerId,patch.matchId,previous.revision) : undefined;
    const rows = patchRows(previousRows ?? {},patch);
    if (Object.keys(rows).length > 50000 || Buffer.byteLength(JSON.stringify(rows)) > 16 * 1024 * 1024) throw new PublicationError('Scorebook backup exceeds the supported size.');
    let input: ReturnType<typeof publicationSchema.parse> | undefined;
    try {
      const state = stateFromRows(rows);
      if (state.match.id !== patch.matchId || state.match.revision !== patch.revision) throw new Error('Backup revision mismatch.');
      const journal = journalFromRows(rows,state);
      if (previousRows && journalFromRows(previousRows,stateFromRows(previousRows)) && !journal) throw new Error('The versioned command journal is missing.');
      const inningsIds = new Set(state.innings.map(inning=>inning.id));
      if (state.innings.length > 2 || inningsIds.size !== state.innings.length || state.innings.some(inning=>inning.matchId !== patch.matchId)) throw new Error('Invalid innings references.');
      for (const [table, records] of Object.entries({ player:rowsOf(rows,'player'),ball:rowsOf(rows,'ball'),action:rowsOf(rows,'action'),opener:rowsOf(rows,'opener') })) {
        for (const record of records) {
          if (!inningsIds.has(String(record.inningsId))) throw new Error('Invalid innings record.');
          if (table === 'action' && record.matchId !== patch.matchId) throw new Error('Invalid action reference.');
        }
      }
      if (!rows['publication:main'] && !journal) {
        // Imported legacy matches may predate some calculation rules. Preserve
        // their original private scorebook even when it cannot be published.
        if (typeof state.match.team1Name !== 'string' || typeof state.match.team2Name !== 'string') throw new Error('Invalid match setup.');
      } else {
        const projection = publicationSnapshot(state);
        const participants = participantsFor(projection);
        const keys = new Set(participants.map(p => participantKey(p.side,p.name)));
        input = publicationSchema.parse({
          localMatchId: patch.matchId, revision: patch.revision, isPublic: rows['publication:main']?.isPublic ?? false,
          match: projection, journal,
          participants: rowsOf(rows,'link').filter(link => keys.has(participantKey(Number(link.side),String(link.name)))).map(link => ({ side: link.side, name: link.name, participantId: link.participantId ?? undefined })),
          links: rowsOf(rows,'link').filter(link => (link.email || link.phone) && keys.has(participantKey(Number(link.side),String(link.name)))).map(link => ({ side: link.side, name: link.name, ...(link.email ? { email: link.email } : { phone: link.phone }) })),
          baseRevision: publication?.revision ?? null,
        });
      }
    } catch { throw new PublicationError('The backup contains invalid cricket records.'); }
    // Only an explicitly published scorebook contributes to the public projection.
    // Validate new private journals with the same replay check before storing them.
    const result = rows['publication:main'] && input ? await publishScorebook(ownerId,input,true) : null;
    if (!rows['publication:main'] && publication) throw new PublicationConflict('Restore the existing publication settings before backing up this match.');
    if (!result && input?.journal) validateJournal(input);
    const data = { revision: patch.revision, ciphertext: seal(rows,ownerId,patch.matchId,patch.revision), fingerprint };
    await tx.scorebookBackup.upsert({ where, create: { ...identity,...data }, update: data });
    return { revision: patch.revision, publication: result };
  });
}

export async function listBackups(ownerId: string, after: string) {
  return prisma.scorebookBackup.findMany({ where: { ownerId, localMatchId: { gt: after } }, select: { localMatchId: true, revision: true }, orderBy: { localMatchId: 'asc' }, take: 100 });
}
export async function getBackup(ownerId: string, matchId: string) {
  return serializableTransaction(async tx => {
    const where = { ownerId_localMatchId: { ownerId, localMatchId: matchId } };
    const backup = await tx.scorebookBackup.findUnique({ where });
    if (!backup) return null;
    const publication = await tx.publishedMatch.findUnique({ where, select: receiptSelect });
    return { revision: backup.revision, rows: open(backup.ciphertext,ownerId,matchId,backup.revision), publication };
  });
}
