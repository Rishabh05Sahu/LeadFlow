-- AlterEnum
ALTER TYPE "CampaignStatus" ADD VALUE 'SCHEDULED' BEFORE 'RUNNING';

-- AlterTable
ALTER TABLE "call_campaigns" ADD COLUMN "scheduledFor" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "call_campaigns_status_scheduledFor_idx" ON "call_campaigns"("status", "scheduledFor");
