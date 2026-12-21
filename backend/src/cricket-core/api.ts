export type HealthResponse = {
  status: "ok" | "error";
  database: "connected" | "unavailable";
};

export type DismissalType = 'BOWLED' | 'CAUGHT' | 'CAUGHT_AND_BOWLED' | 'LBW' | 'STUMPED' | 'HIT_WICKET' | 'RUN_OUT' | 'OBSTRUCTING_FIELD' | 'HIT_BALL_TWICE' | 'TIMED_OUT' | 'RETIRED_OUT' | 'RETIRED_HURT';
export const shotZones = ['LONG_OFF', 'COVER', 'POINT', 'THIRD_MAN', 'FINE_LEG', 'SQUARE_LEG', 'MIDWICKET', 'LONG_ON'] as const;
export type ShotZone = typeof shotZones[number];
export type MatchMetadata = {
  ground?: string | null;
  ballType?: 'LEATHER' | 'TENNIS' | 'RUBBER' | 'OTHER' | null;
  pitchType?: 'TURF' | 'MATTING' | 'CEMENT' | 'OTHER' | null;
  matchFormat?: 'LIMITED_OVERS' | 'BOX_CRICKET' | null;
  scheduledAt?: string | null;
  wagonWheelEnabled?: boolean | null;
};
export type Delivery = {
  shotZone?: ShotZone;
  batRuns: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalties: number;
  fieldingPenalty?: number;
  completedRuns: number;
  boundary: 0 | 4 | 6;
  legal: boolean;
  faced: boolean;
  dead?: boolean;
  dismissal?: { type: DismissalType; batter: 'STRIKER' | 'NON_STRIKER'; fielders?: string[] };
  dismissedName?: string;
  nextBatterRole?: 'STRIKER' | 'NON_STRIKER';
  bowlerWicket?: boolean;
};
export type CreateMatchInput = MatchMetadata & {
  saveTeams?: boolean;
  playersPerSide?: number;
  bowlerOversLimit?: number | null;
  freeHitEnabled?: boolean;
  team1Squad?: string[];
  team2Squad?: string[];
  playerLinks?: { side: 1 | 2; name: string; phone?: string | null; email?: string | null }[];
  team1Id?: string | null;
  team2Id?: string | null;
  team1Name: string;
  team2Name: string;
  oversLimit: number;
};

export type Match = CreateMatchInput & {
  id: string;
  battingFirstTeam: string | null;
  status: "CREATED" | "IN_PROGRESS" | "COMPLETED";
  createdAt: string;
  result: string | null;
  tossWinner?: string | null;
  tossDecision?: 'BAT' | 'BOWL' | null;
};

export type MatchSyncState = 'SYNCED' | 'PENDING' | 'ERROR' | 'LOCAL';

export type MatchListItem = Match & {
  revision?: number;
  syncState?: MatchSyncState;
  scores: { battingTeamName: string; runs: number; wickets: number; completedOvers: number; ballsInCurrentOver: number }[];
};

export type StartMatchInput = {
  battingFirstTeam: string;
  tossWinner?: string | null;
  tossDecision?: 'BAT' | 'BOWL' | null;
  strikerName: string;
  nonStrikerName: string;
  bowlerName: string;
};
export type ExtraEventType = "WIDE" | "NO_BALL";

export type StartedMatch = Match & {
  currentInnings: number;
  innings: { id: string; inningsNumber: number }[];
};

export type ScoreboardInnings = {
  awardedPenaltyRuns?: number | null;
  freeHit?: boolean;
  effectiveOvers?: number | null;
  endReason?: string | null;
  canUndo: boolean;
  undoLabel: string | null;
  id: string;
  inningsNumber: number;
  battingTeamName: string;
  bowlingTeamName: string;
  runs: number;
  wickets: number;
  completedOvers: number;
  ballsInCurrentOver: number;
  pendingBatsmanRole: "STRIKER" | "NON_STRIKER" | null;
  status: "IN_PROGRESS" | "COMPLETED";
  players: {
    id: string;
    playerName: string;
    playerType: "BATSMAN" | "BOWLER";
    activeRole: "STRIKER" | "NON_STRIKER" | "BOWLER" | null;
    runs: number;
    ballsFaced: number;
    runsConceded: number;
    ballsBowled: number;
    wicketsTaken: number;
    isOut: boolean;
    dismissal?: string | null;
    retired?: boolean;
  }[];
  ballEvents: {
    id: string;
    sequence: number;
    overNumber: number;
    ballNumber: number;
    batsmanName: string;
    bowlerName: string;
    batsmanId?: string | null;
    nonStrikerName?: string | null;
    runs: number;
    eventType: string;
    delivery?: Delivery | null;
  }[];
  match: MatchMetadata & {
    id: string;
    revision: number;
    playersPerSide?: number;
    bowlerOversLimit?: number | null;
    freeHitEnabled?: boolean;
    team1Squad?: string[];
    team2Squad?: string[];
    team1Id: string | null;
    team2Id: string | null;
    team1Name: string;
    team2Name: string;
    oversLimit: number;
    currentInnings: number;
    status: "CREATED" | "IN_PROGRESS" | "COMPLETED";
    firstInningsRuns: number | null;
    firstInningsWickets: number | null;
    target: number | null;
    winner: string | null;
    result: string | null;
  };
};

export type MatchDetails = Match & {
  currentInnings: number;
  firstInningsRuns: number | null;
  firstInningsWickets: number | null;
  target: number | null;
  winner: string | null;
  innings: {
    id: string;
    inningsNumber: number;
    battingTeamName: string;
    bowlingTeamName: string;
    runs: number;
    wickets: number;
    completedOvers: number;
    ballsInCurrentOver: number;
    status: "IN_PROGRESS" | "COMPLETED";
    awardedPenaltyRuns?: number | null;
    effectiveOvers?: number | null;
    endReason?: string | null;
    scorecard: Scorecard;
    players: ScoreboardInnings["players"];
    ballEvents: ScoreboardInnings["ballEvents"];
  }[];
};

export type TeamStats = {
  played: number; won: number; lost: number; tied: number; noResult: number; inProgress: number;
  winPercentage: number | null;
  recentForm: ('W' | 'L' | 'T' | 'NR')[];
};
export type Team = { id: string; name: string; players: SavedPlayer[]; stats?: TeamStats };
export type SavedPlayer = { id: string; name: string; phone?: string | null; email?: string | null; stats: {
  matches: number; runs: number; ballsFaced: number; wickets: number;
  ballsBowled: number; runsConceded: number; strikeRate: number | null; economy: number | null; average: number | null;
  bowlingAverage?: number | null;
  bowlingStrikeRate?: number | null;
  catches?: number; stumpings?: number; runOuts?: number;
} };
export type Scorecard = {
  extras: { wides: number; noBalls: number; byes?: number; legByes?: number; penalties?: number; total: number };
  runRate: number | null;
  batting: { id: string; name: string; runs: number; balls: number; isOut: boolean; strikeRate: number | null; fours: number; sixes: number; dismissal?: string | null }[];
  bowling: { id: string; name: string; runs: number; wickets: number; overs: string; economy: number | null; maidens?: number | null; average?: number | null; strikeRate?: number | null }[];
  fielding?: { name: string; catches: number; stumpings: number; runOuts: number }[];
  overs: { over: number; runs: number; wickets: number; legalBalls: number; extras: number; totalRuns: number; totalWickets: number }[];
  fallOfWickets: { wicket: number; runs: number; overs: string; playerName: string }[];
  partnerships: { wicket: number; players: string[]; runs: number; balls: number; ended: boolean }[];
};
