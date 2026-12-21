ALTER TABLE "PlayerProfile" ALTER COLUMN "phoneKey" DROP NOT NULL;
ALTER TABLE "PlayerProfile" ALTER COLUMN "phoneLast4" DROP NOT NULL;
ALTER TABLE "PlayerProfile" ADD COLUMN "emailKey" TEXT;
CREATE UNIQUE INDEX "PlayerProfile_emailKey_key" ON "PlayerProfile"("emailKey");
