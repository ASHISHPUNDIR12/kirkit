ALTER TABLE "PublishedMatch" ADD COLUMN "journalVersion" INTEGER;
ALTER TABLE "PublishedParticipant" ADD COLUMN "participantId" TEXT;
CREATE UNIQUE INDEX "PublishedParticipant_matchId_participantId_key" ON "PublishedParticipant"("matchId","participantId");
