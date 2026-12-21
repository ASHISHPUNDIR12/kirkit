CREATE TABLE "SignupChallenge" (
    "tokenHash" TEXT NOT NULL,
    "emailKey" TEXT NOT NULL,
    "phoneKey" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SignupChallenge_pkey" PRIMARY KEY ("tokenHash")
);
CREATE INDEX "SignupChallenge_expiresAt_idx" ON "SignupChallenge"("expiresAt");
