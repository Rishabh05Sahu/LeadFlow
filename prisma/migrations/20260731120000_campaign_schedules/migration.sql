-- CreateTable
CREATE TABLE "campaign_schedules" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "createdById" UUID,
    "name" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "concurrency" INTEGER NOT NULL DEFAULT 3,
    "skipCalledWithinHours" INTEGER NOT NULL DEFAULT 0,
    "hour" INTEGER NOT NULL,
    "minute" INTEGER NOT NULL DEFAULT 0,
    "daysOfWeek" INTEGER[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "pausedReason" TEXT,
    "lastRunAt" TIMESTAMP(3),
    "nextRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "campaign_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "campaign_schedules_organizationId_createdAt_idx" ON "campaign_schedules"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "campaign_schedules_active_nextRunAt_idx" ON "campaign_schedules"("active", "nextRunAt");

-- AddForeignKey
ALTER TABLE "campaign_schedules" ADD CONSTRAINT "campaign_schedules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_schedules" ADD CONSTRAINT "campaign_schedules_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
