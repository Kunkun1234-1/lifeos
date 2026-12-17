-- AlterTable
ALTER TABLE "User" ADD COLUMN     "energyBody" INTEGER NOT NULL DEFAULT 70,
ADD COLUMN     "energyChronotypeJson" TEXT NOT NULL DEFAULT '{}',
ADD COLUMN     "energyDrive" INTEGER NOT NULL DEFAULT 70,
ADD COLUMN     "energyMind" INTEGER NOT NULL DEFAULT 70,
ADD COLUMN     "energySleepDate" TEXT,
ADD COLUMN     "energySleepQuality" TEXT,
ADD COLUMN     "energyUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "aiRankReason" TEXT,
ADD COLUMN     "bodyDelta" INTEGER NOT NULL DEFAULT -5,
ADD COLUMN     "driveDelta" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "energyCategory" TEXT NOT NULL DEFAULT 'execution',
ADD COLUMN     "energySource" TEXT NOT NULL DEFAULT 'default',
ADD COLUMN     "estimatedMinutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "mindDelta" INTEGER NOT NULL DEFAULT -15,
ADD COLUMN     "routineId" TEXT,
ADD COLUMN     "scheduledDate" TEXT,
ADD COLUMN     "scheduledEnd" INTEGER,
ADD COLUMN     "scheduledStart" INTEGER;

-- CreateTable
CREATE TABLE "EnergyLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "hourSlot" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT,
    "feedback" TEXT,
    "mindBefore" INTEGER NOT NULL,
    "mindAfter" INTEGER NOT NULL,
    "predictedMind" INTEGER,
    "bodyBefore" INTEGER NOT NULL,
    "bodyAfter" INTEGER NOT NULL,
    "predictedBody" INTEGER,
    "driveBefore" INTEGER NOT NULL,
    "driveAfter" INTEGER NOT NULL,
    "predictedDrive" INTEGER,
    "overallAfter" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnergyLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EnergyLog_userId_localDate_idx" ON "EnergyLog"("userId", "localDate");

-- CreateIndex
CREATE INDEX "EnergyLog_userId_createdAt_idx" ON "EnergyLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "EnergyLog_userId_source_sourceId_idx" ON "EnergyLog"("userId", "source", "sourceId");

-- AddForeignKey
ALTER TABLE "EnergyLog" ADD CONSTRAINT "EnergyLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_routineId_fkey" FOREIGN KEY ("routineId") REFERENCES "Routine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

