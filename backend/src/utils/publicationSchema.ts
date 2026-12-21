import { z } from "zod";
import { shotZones } from "../cricket-core/api.js";
const name = z.string().trim().min(1).max(60);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const count = z.number().int().min(0).max(2147483647);
const rate = z.number().finite().nonnegative().nullable();
const overs = z.string().regex(/^\d+\.[0-5]$/);
const status = z.enum(["CREATED", "IN_PROGRESS", "COMPLETED"]);
const batting = z.object({ id, name, runs: count, balls: count, isOut: z.boolean(), fours: count, sixes: count, strikeRate: rate, dismissal: z.string().max(512).nullish() });
const bowling = z.object({ id, name, runs: count, wickets: count, overs, economy: rate, maidens: count.nullish(), average: rate.optional(), strikeRate: rate.optional() });
const fielding = z.object({ name, catches: count, stumpings: count, runOuts: count });
const card = z.object({
  extras: z.object({ wides: count, noBalls: count, byes: count.optional(), legByes: count.optional(), penalties: count.optional(), total: count }),
  runRate: rate,
  batting: z.array(batting).max(11), bowling: z.array(bowling).max(50), fielding: z.array(fielding).max(50).optional(),
  fallOfWickets: z.array(z.object({ wicket: count, runs: count, overs, playerName: name })).max(10),
  partnerships: z.array(z.object({ wicket: count, players: z.array(name).max(11), runs: count, balls: count, ended: z.boolean() })).max(1000),
  overs: z.array(z.object({ over: count, runs: count, wickets: count, legalBalls: count, extras: count, totalRuns: count, totalWickets: count })).max(10000),
});
const innings = z.object({
  inningsNumber: z.union([z.literal(1), z.literal(2)]), battingTeamName: name, bowlingTeamName: name,
  runs: count, wickets: count.max(10), completedOvers: count, ballsInCurrentOver: count.max(5), status: z.enum(["IN_PROGRESS", "COMPLETED"]),
  effectiveOvers: count.nullish(), endReason: z.string().max(60).nullish(), awardedPenaltyRuns: count.nullish(), scorecard: card,
  deliveries: z.array(z.object({ sequence: count, overNumber: count, ballNumber: count.max(6), batsmanName: z.string().max(60), bowlerName: z.string().max(60), runs: count, label: z.string().max(512), eventType: z.string().max(30), shotZone: z.enum(shotZones).optional(), batRuns: count.optional() })).max(10000),
});
const dismissal = z.object({ type: z.enum(['BOWLED','CAUGHT','CAUGHT_AND_BOWLED','LBW','STUMPED','HIT_WICKET','RUN_OUT','OBSTRUCTING_FIELD','HIT_BALL_TWICE','TIMED_OUT','RETIRED_OUT','RETIRED_HURT']), batter: z.enum(['STRIKER','NON_STRIKER']), fielders: z.array(name).max(11).optional() });
const delivery = z.object({
  shotZone: z.enum(shotZones).optional(),
  batRuns: count.max(999), wides: count.max(999), noBalls: count.max(999), byes: count.max(999), legByes: count.max(999),
  penalties: count.max(999), fieldingPenalty: count.max(999).optional(), completedRuns: count.max(999),
  boundary: z.union([z.literal(0),z.literal(4),z.literal(6)]), legal: z.boolean(), faced: z.boolean(), dead: z.boolean().optional(),
  dismissal: dismissal.optional(), nextBatterRole: z.enum(['STRIKER','NON_STRIKER']).optional(),
});
const journal = z.object({
  version: z.literal(1), bowlerOversLimit: count.min(1).nullish(), freeHitEnabled: z.boolean().nullish(),
  innings: z.array(z.object({
    setup: z.object({ strikerName: name, nonStrikerName: name, bowlerName: name }),
    commands: z.array(z.object({ id, revision: count.min(1), createdAt: z.string().max(64), action: z.object({
      kind: z.enum(['SCORE','WICKET','WIDE','NO_BALL','CHANGE_BOWLER','NEW_BATSMAN','END_INNINGS','DELIVERY','SWAP_STRIKE','REVISE_TARGET','ABANDON','TIMED_OUT']),
      runs: count.optional(), playerName: name.optional(), delivery: delivery.optional(), target: count.optional(), overs: count.optional(), replacement: z.boolean().optional(),
    }) })).max(20000),
  })).max(2),
});
export const publicationSchema = z.object({
  journal: journal.optional(),
  participants: z.array(z.object({ side: z.union([z.literal(1),z.literal(2)]), name, participantId: id.optional() })).max(100).optional(),
  baseRevision: count.nullish(),
  localMatchId: id,
  revision: count,
  isPublic: z.boolean(),
  match: z.object({
    ground: z.string().trim().max(120).nullish(), ballType: z.enum(['LEATHER','TENNIS','RUBBER','OTHER']).nullish(),
    pitchType: z.enum(['TURF','MATTING','CEMENT','OTHER']).nullish(), matchFormat: z.enum(['LIMITED_OVERS','BOX_CRICKET']).nullish(),
    scheduledAt: z.string().datetime().nullish(), wagonWheelEnabled: z.boolean().nullish(),
    team1Name: name, team2Name: name, oversLimit: count.min(1), playersPerSide: count.min(2).max(11).nullish(),
    team1Squad: z.array(name).max(11).nullish(), team2Squad: z.array(name).max(11).nullish(),
    tossWinner: name.nullish(), tossDecision: z.enum(["BAT", "BOWL"]).nullish(),
    status, createdAt: z.string().max(64), result: z.string().max(512).nullable(), target: count.nullable(),
    currentInnings: z.union([z.literal(1), z.literal(2)]), innings: z.array(innings).max(2),
  }),
  links: z.array(z.object({ side: z.union([z.literal(1), z.literal(2)]), name, phone: z.string().max(32).optional(), email: z.string().max(254).optional() })).max(100),
});
export type PublicationInput = z.infer<typeof publicationSchema>;
export type PublishedSnapshot = PublicationInput["match"];
