-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "autoCallNewLeads" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "callingHoursEnd" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "callingHoursStart" INTEGER NOT NULL DEFAULT 9,
ADD COLUMN     "voicePhoneNumberId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "organizations_voicePhoneNumberId_key" ON "organizations"("voicePhoneNumberId");

