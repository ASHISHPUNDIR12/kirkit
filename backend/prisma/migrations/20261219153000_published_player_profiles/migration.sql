CREATE TABLE "PlayerProfile" (
  "id" TEXT NOT NULL,
  "phoneKey" TEXT NOT NULL,
  "phoneLast4" TEXT NOT NULL,
  "displayName" TEXT,
  "claimedById" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlayerProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlayerProfile_phoneKey_key" ON "PlayerProfile" ("phoneKey");
CREATE UNIQUE INDEX "PlayerProfile_claimedById_key" ON "PlayerProfile" ("claimedById");
ALTER TABLE "PlayerProfile" ADD CONSTRAINT "PlayerProfile_claimedById_fkey" FOREIGN KEY ("claimedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PhoneClaim" (
  "userId" TEXT NOT NULL,
  "phoneKey" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PhoneClaim_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "PhoneClaim" ADD CONSTRAINT "PhoneClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PublishedMatch" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "localMatchId" TEXT NOT NULL,
  "shareCode" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "isPublic" BOOLEAN NOT NULL DEFAULT false,
  "status" "MatchStatus" NOT NULL,
  "snapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PublishedMatch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PublishedMatch_shareCode_key" ON "PublishedMatch" ("shareCode");
CREATE UNIQUE INDEX "PublishedMatch_ownerId_localMatchId_key" ON "PublishedMatch" ("ownerId", "localMatchId");
CREATE INDEX "PublishedMatch_ownerId_updatedAt_idx" ON "PublishedMatch" ("ownerId", "updatedAt");
ALTER TABLE "PublishedMatch" ADD CONSTRAINT "PublishedMatch_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PublishedParticipant" (
  "matchId" TEXT NOT NULL,
  "side" INTEGER NOT NULL,
  "nameKey" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "profileId" TEXT,
  "metrics" JSONB NOT NULL,
  CONSTRAINT "PublishedParticipant_pkey" PRIMARY KEY ("matchId", "side", "nameKey"),
  CONSTRAINT "PublishedParticipant_side_check" CHECK ("side" IN (1, 2))
);
CREATE INDEX "PublishedParticipant_profileId_idx" ON "PublishedParticipant" ("profileId");
ALTER TABLE "PublishedParticipant" ADD CONSTRAINT "PublishedParticipant_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "PublishedMatch" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishedParticipant" ADD CONSTRAINT "PublishedParticipant_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "PlayerProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
