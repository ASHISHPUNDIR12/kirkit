import type { ScoreJournal } from './journal.ts';
import type { MatchDetails, Scorecard, MatchMetadata, ShotZone } from './api.ts';

export type MatchParticipant = { participantId?: string; side: 1 | 2; name: string; phone: string | null; email?: string | null };
export type PublicationStatus = {
  matchId: string; isPublic: boolean; shareCode: string | null; lastSyncedRevision: number | null;
  lastSyncedAt: string | null; lastSyncedPublic: boolean; lastError: string | null;
};
export type PublicationDetails = {
  matchId: string; team1Name: string; team2Name: string; revision: number;
  participants: MatchParticipant[]; publication: PublicationStatus | null;
};
export type PublicationSnapshot = MatchMetadata & {
  team1Name: string; team2Name: string; oversLimit: number; playersPerSide?: number | null;
  team1Squad?: string[] | null; team2Squad?: string[] | null;
  tossWinner?: string | null; tossDecision?: 'BAT' | 'BOWL' | null;
  status: MatchDetails['status']; createdAt: string; result: string | null; target: number | null; currentInnings: 1 | 2;
  innings: {
    inningsNumber: 1 | 2; battingTeamName: string; bowlingTeamName: string;
    runs: number; wickets: number; completedOvers: number; ballsInCurrentOver: number;
    status: 'IN_PROGRESS' | 'COMPLETED'; effectiveOvers?: number | null; awardedPenaltyRuns?: number | null;
    endReason?: string | null; scorecard: Scorecard;
    deliveries: { sequence: number; overNumber: number; ballNumber: number; batsmanName: string; bowlerName: string; runs: number; label: string; eventType: string; shotZone?: ShotZone; batRuns?: number }[];
  }[];
};
export type PublicationPayload = { journal?: ScoreJournal; baseRevision?: number | null; participants?: { side: 1 | 2; name: string; participantId?: string }[]; localMatchId: string; revision: number; isPublic: boolean; match: PublicationSnapshot; links: { side: 1 | 2; name: string; phone?: string; email?: string }[] };
export type PublicationReceipt = { shareCode: string; revision: number; isPublic: boolean; updatedAt: string };
export type PlayerMetrics = {
  battingInnings: number; runs: number; ballsFaced: number; dismissals: number; fours: number; sixes: number;
  highest: number; highestNotOut: boolean; fifties: number; hundreds: number; ducks: number;
  bowlingInnings: number; ballsBowled: number; wickets: number; runsConceded: number; maidens: number;
  catches: number; stumpings: number; runOuts: number;
};
export type CareerStats = PlayerMetrics & {
  matches: number; notOuts: number; battingAverage: number | null; battingStrikeRate: number | null;
  economy: number | null; bowlingAverage: number | null; bowlingStrikeRate: number | null; bestBowling: { wickets: number; runs: number } | null;
};
export type CareerBreakdown = { category: 'ball' | 'overs' | 'format'; value: string; stats: CareerStats };
export type MyProfile = {
  profile: { id: string; displayName: string; phoneLast4?: string | null; verifiedAt: string | null; approvedAt?: string | null } | null;
  stats: CareerStats | null;
  breakdowns?: CareerBreakdown[];
  matches: { id: string; team1Name: string; team2Name: string; result: string | null; date: string; shareCode: string | null; metrics: PlayerMetrics; ballType?: string | null; oversLimit?: number | null; matchFormat?: string | null }[];
};
