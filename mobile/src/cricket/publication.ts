import type { LocalDatabase, SqlConnection } from '../database/types.ts';
import { loadMatch } from '../database/store.ts';
import type { ScoreJournal } from '../../../backend/src/cricket-core/journal.ts';
import type { MatchState, StoredAction } from './models.ts';
import { normalizePhone } from './phone.ts';
import { normalizePlayerEmail } from '../../../backend/src/cricket-core/playerEmail.ts';
import type { MyProfile, MatchParticipant, PublicationDetails, PublicationPayload, PublicationReceipt, PublicationSnapshot, PublicationStatus } from '../types/publication.ts';

import { publicationSnapshot } from '../../../backend/src/cricket-core/publication.ts';
export { publicationSnapshot };

export function participantsForSnapshot(snapshot: PublicationSnapshot): Omit<MatchParticipant, 'phone'>[] {
  const players = new Map<string, Omit<MatchParticipant, 'phone'>>();
  function add(side: 1 | 2, name: string) {
    if (!name) return;
    const key = `${side}:${name.toLowerCase()}`;
    if (!players.has(key)) players.set(key, { side, name });
  }
  for (const name of snapshot.team1Squad ?? []) add(1, name);
  for (const name of snapshot.team2Squad ?? []) add(2, name);
  for (const inning of snapshot.innings) {
    const side = inning.battingTeamName === snapshot.team1Name ? 1 : 2;
    for (const player of inning.scorecard.batting) add(side, player.name);
    for (const player of inning.scorecard.bowling) add(side === 1 ? 2 : 1, player.name);
    for (const player of inning.scorecard.fielding ?? []) add(side === 1 ? 2 : 1, player.name);
  }
  return [...players.values()].sort((a,b) => a.side - b.side || a.name.localeCompare(b.name));
}

async function readStatus(tx: SqlConnection, matchId: string): Promise<PublicationStatus | null> {
  const row = await tx.getFirstAsync<PublicationStatus>('SELECT * FROM match_publications WHERE matchId=?', matchId);
  return row ? { ...row, isPublic: Boolean(row.isPublic), lastSyncedPublic: Boolean(row.lastSyncedPublic) } : null;
}

// Match links are snapshots: changing a roster's phone later does not silently
// move previously recorded performances to a different identity.
export async function matchParticipants(tx: SqlConnection, state: MatchState, snapshot: PublicationSnapshot): Promise<MatchParticipant[]> {
  const players = participantsForSnapshot(snapshot);
  const links = await tx.getAllAsync<{ side: number; nameKey: string; phone: string | null; email: string | null; participantId: string }>('SELECT side,nameKey,phone,email,participantId FROM match_player_links WHERE matchId=?', state.match.id);
  const roster = new Map<string, { phone: string | null; email: string | null }>();
  for (const side of [1, 2] as const) {
    const teamId = side === 1 ? state.match.team1Id : state.match.team2Id;
    if (!teamId) continue;
    const rows = await tx.getAllAsync<{ nameKey: string; phone: string | null; email: string | null }>('SELECT nameKey,phone,email FROM players WHERE teamId=? AND (phone IS NOT NULL OR email IS NOT NULL)', teamId);
    for (const row of rows) roster.set(`${side}:${row.nameKey}`, row);
  }
  const usedPhones = new Set(links.flatMap(link => link.phone ? [link.phone] : []));
  const usedEmails = new Set(links.flatMap(link => link.email ? [link.email] : []));
  const result: MatchParticipant[] = [];
  for (const player of players) {
    const nameKey = player.name.toLowerCase(), existing = links.find(link => link.side === player.side && link.nameKey === nameKey);
    if (existing) { result.push({ ...player, phone: existing.phone, email: existing.email, participantId: existing.participantId }); continue; }
    const candidate = roster.get(`${player.side}:${nameKey}`);
    const phone = candidate?.phone && !usedPhones.has(candidate.phone) ? candidate.phone : null;
    const email = candidate?.email && !usedEmails.has(candidate.email) ? candidate.email : null;
    if (phone) usedPhones.add(phone);
    if (email) usedEmails.add(email);
    const identity = await tx.getFirstAsync<{ id: string }>('SELECT lower(hex(randomblob(16))) AS id');
    if (!identity) throw new Error('Unable to allocate a player identity.');
    await tx.runAsync('INSERT INTO match_player_links(matchId,side,nameKey,name,phone,email,participantId) VALUES (?,?,?,?,?,?,?)', state.match.id, player.side, nameKey, player.name, phone, email, identity.id);
    result.push({ ...player, phone, email, participantId: identity.id });
  }
  return result;
}

export function createPublicationRepository(db: LocalDatabase, clock: () => string) {
  async function details(tx: SqlConnection, matchId: string): Promise<PublicationDetails> {
    const state = await loadMatch(tx, matchId);
    return { matchId, team1Name: state.match.team1Name, team2Name: state.match.team2Name, revision: state.match.revision,
      participants: await matchParticipants(tx, state, publicationSnapshot(state)), publication: await readStatus(tx, matchId) };
  }
  async function bumpRevision(tx: SqlConnection, matchId: string) {
    await tx.runAsync('UPDATE matches SET revision=revision+1,updatedAt=? WHERE id=?', clock(), matchId);
  }
  return {
    getPublication: (matchId: string) => db.transaction(tx => details(tx, matchId)),
    setMatchPlayerPhone: (matchId: string, side: 1 | 2, name: string, value: string) => db.transaction(async tx => {
      const current = await details(tx, matchId);
      const player = current.participants.find(p => p.side === side && p.name.toLowerCase() === name.toLowerCase());
      if (!player) throw new Error('Choose someone who participated in this match.');
      const phone = value.trim() ? normalizePhone(value) : null;
      if (value.trim() && !phone) throw new Error('Enter a valid phone number with country code.');
      if (phone && current.participants.some(p => p.phone === phone && (p.side !== side || p.name.toLowerCase() !== name.toLowerCase()))) throw new Error('This number is already linked to another player in this match.');
      if (phone !== player.phone) {
        // A retracted participant may still have a historical link. A scorer's
        // explicit reassignment is allowed only when no current participant uses it.
        if (phone) await tx.runAsync('UPDATE match_player_links SET phone=NULL WHERE matchId=? AND phone=?', matchId, phone);
        await tx.runAsync('UPDATE match_player_links SET phone=? WHERE matchId=? AND side=? AND nameKey=?', phone, matchId, side, player.name.toLowerCase());
        await bumpRevision(tx, matchId);
      }
      return details(tx, matchId);
    }),
    setMatchPlayerEmail: (matchId: string, side: 1 | 2, name: string, value: string) => db.transaction(async tx => {
      const current = await details(tx, matchId);
      const player = current.participants.find(p => p.side === side && p.name.toLowerCase() === name.toLowerCase());
      if (!player) throw new Error('Choose someone who participated in this match.');
      const email = value.trim() ? normalizePlayerEmail(value) : null;
      if (value.trim() && !email) throw new Error('Enter a valid email address.');
      if (email && current.participants.some(p => p.email === email && (p.side !== side || p.name.toLowerCase() !== name.toLowerCase()))) throw new Error('This email is already linked to another player in this match.');
      if (email !== (player.email ?? null)) {
        if (email) await tx.runAsync('UPDATE match_player_links SET email=NULL WHERE matchId=? AND email=?', matchId, email);
        await tx.runAsync('UPDATE match_player_links SET email=? WHERE matchId=? AND side=? AND nameKey=?', email, matchId, side, player.name.toLowerCase());
        if (email) await tx.runAsync('INSERT OR IGNORE INTO match_publications(matchId,isPublic) VALUES (?,0)', matchId);
        await bumpRevision(tx, matchId);
      }
      return details(tx, matchId);
    }),
    setPublicationVisibility: (matchId: string, isPublic: boolean) => db.transaction(async tx => {
      const current = await details(tx, matchId);
      if (!current.publication) {
        await tx.runAsync('INSERT INTO match_publications(matchId,isPublic) VALUES (?,?)', matchId, Number(isPublic));
        await bumpRevision(tx, matchId);
      } else if (current.publication.isPublic !== isPublic) {
        await tx.runAsync('UPDATE match_publications SET isPublic=?,lastError=NULL WHERE matchId=?', Number(isPublic), matchId);
        await bumpRevision(tx, matchId);
      }
      return details(tx, matchId);
    }),
    pendingPublicationIds: () => db.transaction(async tx => {
      const rows = await tx.getAllAsync<{ matchId: string }>('SELECT p.matchId FROM match_publications p JOIN matches m ON p.matchId=m.id WHERE p.lastSyncedRevision IS NULL OR p.lastSyncedRevision < m.revision ORDER BY m.updatedAt');
      return rows.map(row => row.matchId);
    }),
    publicationPayload: (matchId: string): Promise<PublicationPayload | null> => db.transaction(async tx => {
      const publication = await readStatus(tx, matchId);
      if (!publication) return null;
      const state = await loadMatch(tx, matchId);
      if (publication.lastSyncedRevision !== null && publication.lastSyncedRevision >= state.match.revision) return null;
      const match = publicationSnapshot(state);
      const players = await matchParticipants(tx, state, match);
      const journal: ScoreJournal = { version: 1, bowlerOversLimit: state.match.bowlerOversLimit, freeHitEnabled: state.match.freeHitEnabled, innings: [] };
      let replayable = true;
      for (const inning of state.innings) {
        const opener = await tx.getFirstAsync<{ setup: string }>('SELECT setup FROM innings_openers WHERE inningsId=?', inning.id);
        if (!opener) { replayable = false; break; }
        const actions = await tx.getAllAsync<StoredAction>("SELECT * FROM match_actions WHERE inningsId=? AND undoneAt IS NULL AND kind NOT IN ('UNDO','REWIND','EDIT_DELIVERY') ORDER BY revision", inning.id);
        journal.innings.push({ setup: JSON.parse(opener.setup), commands: actions.map(row => ({ id: row.requestId, revision: row.revision, createdAt: row.createdAt, action: JSON.parse(row.fingerprint).action })) });
      }
      return { ...(replayable ? { journal } : {}), baseRevision: publication.lastSyncedRevision, localMatchId: matchId, revision: state.match.revision, isPublic: publication.isPublic, match,
        participants: players.map(p => ({ side: p.side, name: p.name, participantId: p.participantId })),
        links: players.flatMap<PublicationPayload['links'][number]>(p => p.email ? [{ side: p.side, name: p.name, email: p.email }] : p.phone ? [{ side: p.side, name: p.name, phone: p.phone }] : []) };
    }),
    acknowledgePublication: (matchId: string, receipt: PublicationReceipt) => db.transaction(async tx => {
      await tx.runAsync('UPDATE match_publications SET shareCode=?,lastSyncedRevision=?,lastSyncedAt=?,lastSyncedPublic=?,lastError=NULL WHERE matchId=? AND (lastSyncedRevision IS NULL OR lastSyncedRevision<=?)',
        receipt.shareCode, receipt.revision, receipt.updatedAt, Number(receipt.isPublic), matchId, receipt.revision);
    }),
    recordPublicationError: (matchId: string, error: string) => db.transaction(async tx => {
      await tx.runAsync('UPDATE match_publications SET lastError=? WHERE matchId=?', error.slice(0, 300), matchId);
    }),
    getCachedProfile: () => db.transaction(async tx => {
      const row = await tx.getFirstAsync<{ value: string }>("SELECT value FROM metadata WHERE key='cricketProfile'");
      return row ? JSON.parse(row.value) as MyProfile : null;
    }),
    cacheProfile: (profile: MyProfile) => db.transaction(async tx => {
      await tx.runAsync("INSERT INTO metadata(key,value) VALUES ('cricketProfile',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(profile));
    }),
  };
}
