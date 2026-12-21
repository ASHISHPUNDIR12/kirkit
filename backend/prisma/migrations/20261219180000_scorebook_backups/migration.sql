CREATE TABLE "ScorebookBackup" (
    "ownerId" TEXT NOT NULL,
    "localMatchId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ScorebookBackup_pkey" PRIMARY KEY ("ownerId","localMatchId"),
    CONSTRAINT "ScorebookBackup_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ScorebookBackup_ownerId_updatedAt_idx" ON "ScorebookBackup"("ownerId","updatedAt");
