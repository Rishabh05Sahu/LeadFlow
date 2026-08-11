-- AlterTable
ALTER TABLE "organizations"
  ADD COLUMN "voiceAgentName" TEXT,
  ADD COLUMN "voiceId" TEXT,
  ADD COLUMN "voiceLanguages" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "voiceAssistantId" TEXT;
