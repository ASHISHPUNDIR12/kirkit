import { createHash, randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { prisma } from "./database.js";
import { serializableTransaction } from "./transaction.js";
import type { PublicationInput } from "../utils/publicationSchema.js";
import { normalizePhone, phoneKey, emailKey } from "../utils/playerIdentity.js";
import { normalizePlayerEmail } from "../cricket-core/playerEmail.js";
import { Prisma } from "../generated/prisma/client.js";
import { participantsFor, participantKey, PublicationError, careerStats, type PlayerMetrics } from "./publishedStats.js";
import { invalidatePublicScoreCache } from "./publicScoreCache.js";

import { replayJournal } from '../cricket-core/journal.js';

export class PublicationConflict extends Error {}

export function validateJournal(input: PublicationInput) {
  if (input.journal) {
    try {
      const supplied = input.match;
      const replayed = replayJournal({ ...supplied, id: input.localMatchId, revision: input.revision,
        battingFirstTeam: supplied.innings[0]?.battingTeamName ?? null,
        team1Id: null, team2Id: null, updatedAt: supplied.createdAt,
        team1Squad: supplied.team1Squad ?? undefined, team2Squad: supplied.team2Squad ?? undefined,
        playersPerSide: supplied.playersPerSide ?? undefined,
        tossWinner: supplied.tossWinner ?? null, tossDecision: supplied.tossDecision ?? null,
        firstInningsRuns: null, firstInningsWickets: null, winner: null,
      }, input.journal);
      // IDs in the projection are generated locally. Compare sporting facts and
      // preserve the existing display IDs for compatibility with old links.
      const normalize = (value: unknown): unknown => Array.isArray(value) ? value.map(normalize) :
        value !== null && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([key, entry]) => key !== 'id' && entry != null).sort(([a],[b]) => a.localeCompare(b)).map(([key, entry]) => [key, normalize(entry)])) : value;
      if (JSON.stringify(normalize(replayed)) !== JSON.stringify(normalize(supplied))) throw new Error('Score does not agree with the delivery journal.');
    } catch (error) { throw new PublicationError(error instanceof Error ? error.message : 'Invalid score journal.'); }
  }
}

export async function publishScorebook(ownerId: string, input: PublicationInput, fromBackup = false) {
  validateJournal(input);
  const participants = participantsFor(input.match);
  const keys = new Set(participants.map(p => participantKey(p.side, p.name)));
  const participantIds = new Map<string,string>();
  const seenIds = new Set<string>();
  for (const participant of input.participants ?? []) {
    const key = participantKey(participant.side,participant.name);
    if (!keys.has(key) || participantIds.has(key) || (participant.participantId && seenIds.has(participant.participantId))) throw new PublicationError('Invalid match participant identity.');
    if (participant.participantId) { participantIds.set(key,participant.participantId); seenIds.add(participant.participantId); }
  }
  const links = new Map<string, { phoneKey?: string; phoneLast4?: string; emailKey?: string }>();
  const usedIdentities = new Set<string>();
  for (const link of input.links) {
    const key = participantKey(link.side, link.name);
    const email = link.email ? normalizePlayerEmail(link.email) : null;
    const phone = !link.email && link.phone ? normalizePhone(link.phone) : null;
    if (!keys.has(key) || (!email && !phone) || links.has(key)) throw new PublicationError("A player link is invalid for this match.");
    const hashed = email ? emailKey(email) : phoneKey(phone!);
    if (usedIdentities.has(hashed)) throw new PublicationError("One identity cannot identify two players in the same match.");
    usedIdentities.add(hashed);
    links.set(key, email ? { emailKey: hashed } : { phoneKey: hashed, phoneLast4: phone!.slice(-4) });
  }
  const fingerprint = createHash("sha256").update(JSON.stringify({ match: input.match, isPublic: input.isPublic, links: [...links.entries()].sort(([a],[b]) => a.localeCompare(b)) })).digest("hex");
  const result = await serializableTransaction(async tx => {
    const key = { ownerId_localMatchId: { ownerId, localMatchId: input.localMatchId } };
    const previous = await tx.publishedMatch.findUnique({ where: key });
    if (!fromBackup && await tx.scorebookBackup.findUnique({ where:key, select:{revision:true} })) throw new PublicationConflict("This match has been upgraded. Update the app and restore the latest scorebook.");

    if (previous && input.revision < previous.revision) throw new PublicationConflict("A newer scorebook revision has already been published.");
    if (previous && input.revision === previous.revision) {
      if (previous.fingerprint !== fingerprint) throw new PublicationConflict("This revision has different saved scores. Refresh the local scorebook.");
      return { shareCode: previous.shareCode, revision: previous.revision, isPublic: previous.isPublic, updatedAt: previous.updatedAt };
    }
    if (previous && input.baseRevision !== undefined && input.baseRevision !== previous.revision) throw new PublicationConflict("Another device has updated this match. Restore the latest scorebook before scoring.");
    if (previous?.journalVersion && !input.journal) throw new PublicationConflict("This scorebook requires the versioned scoring journal.");
    const data = {
      journalVersion: input.journal?.version,
      revision: input.revision, fingerprint, isPublic: input.isPublic, status: input.match.status,
      snapshot: input.match,
    };
    const row = previous
      ? await tx.publishedMatch.update({ where: { id: previous.id }, data })
      : await tx.publishedMatch.create({ data: { ...data, ownerId, localMatchId: input.localMatchId, shareCode: randomBytes(18).toString("base64url") } });
    const identities = [...links.values()];
    if (identities.length) await tx.playerProfile.createMany({ data: identities, skipDuplicates: true });
    const profiles = identities.length ? await tx.playerProfile.findMany({ where: { OR: [
      { phoneKey: { in: identities.flatMap(p => p.phoneKey ? [p.phoneKey] : []) } },
      { emailKey: { in: identities.flatMap(p => p.emailKey ? [p.emailKey] : []) } },
    ] }, select: { id: true, phoneKey: true, emailKey: true } }) : [];
    const profilesByIdentity = new Map(profiles.map(profile => [profile.emailKey ?? profile.phoneKey, profile.id]));
    // A revised scorecard replaces the match contribution in the same transaction.
    // Undo, corrections and repeated uploads never add a second career record.
    const existing = await tx.publishedParticipant.findMany({ where: { matchId: row.id } });
    for (const old of existing) {
      if (!keys.has(participantKey(old.side,old.name))) await tx.publishedParticipant.delete({ where: { matchId_side_nameKey: { matchId: row.id,side:old.side,nameKey:old.nameKey } } });
    }
    const existingByKey = new Map(existing.map(p => [participantKey(p.side,p.name),p]));
    for (const participant of participants) {
      const key = participantKey(participant.side,participant.name);
      const linked = links.get(key), old = existingByKey.get(key);
      const participantId = participantIds.get(key) ?? old?.participantId ?? null;
      if (old?.participantId && participantId !== old.participantId) throw new PublicationConflict("A participant identity changed. Restore the scorebook.");
      const profileId = linked ? profilesByIdentity.get(linked.emailKey ?? linked.phoneKey ?? null) ?? null : null;
      const data = { name:participant.name, participantId, profileId, metrics: participant.metrics };
      if (old && old.profileId === profileId && old.participantId === participantId && old.name === participant.name && isDeepStrictEqual(old.metrics, data.metrics)) continue;
      await tx.publishedParticipant.upsert({ where:{matchId_side_nameKey:{matchId:row.id,side:participant.side,nameKey:participant.nameKey}}, create:{...data,matchId:row.id,side:participant.side,nameKey:participant.nameKey},update:data });
    }
    return { shareCode: row.shareCode, revision: row.revision, isPublic: row.isPublic, updatedAt: row.updatedAt };
  });
  invalidatePublicScoreCache(result.shareCode);
  return result;
}

export async function readMyProfile(userId: string) {
  const [account, legacy] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, displayName: true } }),
    prisma.playerProfile.findUnique({ where: { claimedById: userId }, select: { id: true, displayName: true, phoneLast4: true, verifiedAt: true, approvedAt: true } }),
  ]);
  const legacyProfile = legacy?.verifiedAt || legacy?.approvedAt ? legacy : null;
  if (!account.emailVerifiedAt && !legacyProfile) return { profile: null, stats: null, matches: [] };
  const emailProfile = account.emailVerifiedAt ? await prisma.playerProfile.findUnique({ where: { emailKey: emailKey(account.email) }, select: { id: true } }) : null;
  const ids = [...new Set([legacyProfile?.id, emailProfile?.id].filter((id): id is string => !!id))];
  const profile = { id: legacyProfile?.id ?? emailProfile?.id ?? userId, displayName: account.displayName ?? legacyProfile?.displayName ?? account.email.split('@')[0]!,
    phoneLast4: legacyProfile?.phoneLast4 ?? null, verifiedAt: account.emailVerifiedAt ?? legacyProfile?.verifiedAt ?? null, approvedAt: legacyProfile?.approvedAt ?? null };
  // Only extract the profile's metrics and match metadata, avoiding full delivery
  // journals for a player who has years of scored matches.
  type Performance = {
    id: string; team1Name: string; team2Name: string; result: string | null; date: string;
    shareCode: string | null; metrics: PlayerMetrics; ballType: string | null; oversLimit: string | null; matchFormat: string | null;
  };
  const performances = ids.length ? await prisma.$queryRaw<Performance[]>`
    SELECT m.id, m.snapshot->>'team1Name' AS "team1Name", m.snapshot->>'team2Name' AS "team2Name",
      m.snapshot->>'result' AS result, COALESCE(m.snapshot->>'scheduledAt', m.snapshot->>'createdAt') AS date,
      CASE WHEN m."isPublic" THEN m."shareCode" ELSE NULL END AS "shareCode",
      p.metrics, m.snapshot->>'ballType' AS "ballType", m.snapshot->>'oversLimit' AS "oversLimit",
      m.snapshot->>'matchFormat' AS "matchFormat"
    FROM "PublishedParticipant" p JOIN "PublishedMatch" m ON m.id = p."matchId"
    WHERE p."profileId" IN (${Prisma.join(ids)}) AND m.status = 'COMPLETED'
  ` : [];
  const stats = careerStats(performances.map(performance => performance.metrics));
  const groups = new Map<string, { category: 'ball' | 'overs' | 'format'; value: string; metrics: PlayerMetrics[] }>();
  for (const performance of performances) {
    const values = [['ball', performance.ballType], ['overs', performance.oversLimit], ['format', performance.matchFormat]] as const;
    for (const [category, value] of values) {
      if (!value) continue;
      const key = category + ':' + value;
      const group = groups.get(key) ?? { category, value, metrics: [] };
      group.metrics.push(performance.metrics);
      groups.set(key, group);
    }
  }
  const breakdowns = [...groups.values()].map(group => ({ category: group.category, value: group.value, stats: careerStats(group.metrics) }));
  const matches = performances.sort((a,b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 50).map(performance => ({
    ...performance, oversLimit: performance.oversLimit ? Number(performance.oversLimit) : null,
  }));
  return { profile, stats, matches, breakdowns };
}
