-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('RUNNING', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CampaignPauseReason" AS ENUM ('MANUAL', 'OUTSIDE_HOURS', 'NO_PROVIDER');

-- CreateEnum
CREATE TYPE "CampaignEntryStatus" AS ENUM ('QUEUED', 'DIALING', 'DONE', 'SKIPPED', 'FAILED');

-- CreateTable
CREATE TABLE "call_campaigns" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "startedById" UUID,
    "name" TEXT NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'RUNNING',
    "pauseReason" "CampaignPauseReason",
    "concurrency" INTEGER NOT NULL DEFAULT 3,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "call_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_campaign_entries" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "callId" UUID,
    "status" "CampaignEntryStatus" NOT NULL DEFAULT 'QUEUED',
    "reason" TEXT,
    "dialedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "call_campaign_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "call_campaigns_organizationId_createdAt_idx" ON "call_campaigns"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "call_campaigns_organizationId_status_idx" ON "call_campaigns"("organizationId", "status");

-- CreateIndex
CREATE INDEX "call_campaigns_status_idx" ON "call_campaigns"("status");

-- CreateIndex
CREATE INDEX "call_campaign_entries_campaignId_status_idx" ON "call_campaign_entries"("campaignId", "status");

-- CreateIndex
CREATE INDEX "call_campaign_entries_organizationId_idx" ON "call_campaign_entries"("organizationId");

-- CreateIndex
CREATE INDEX "call_campaign_entries_leadId_idx" ON "call_campaign_entries"("leadId");

-- CreateIndex
CREATE INDEX "call_campaign_entries_status_dialedAt_idx" ON "call_campaign_entries"("status", "dialedAt");

-- CreateIndex
CREATE UNIQUE INDEX "call_campaign_entries_campaignId_leadId_key" ON "call_campaign_entries"("campaignId", "leadId");

-- AddForeignKey
ALTER TABLE "call_campaigns" ADD CONSTRAINT "call_campaigns_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_campaigns" ADD CONSTRAINT "call_campaigns_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_campaign_entries" ADD CONSTRAINT "call_campaign_entries_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "call_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_campaign_entries" ADD CONSTRAINT "call_campaign_entries_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_campaign_entries" ADD CONSTRAINT "call_campaign_entries_callId_fkey" FOREIGN KEY ("callId") REFERENCES "calls"("id") ON DELETE SET NULL ON UPDATE CASCADE;
