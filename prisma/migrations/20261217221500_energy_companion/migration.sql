-- CreateTable
CREATE TABLE "DesktopCompanionToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceName" TEXT NOT NULL,
    "exchangeExpiresAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesktopCompanionToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnergySummary" (
    "userId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "summary" TEXT NOT NULL,

    CONSTRAINT "EnergySummary_pkey" PRIMARY KEY ("userId","period")
);

-- CreateIndex
CREATE INDEX "DesktopCompanionToken_userId_idx" ON "DesktopCompanionToken"("userId");

-- AddForeignKey
ALTER TABLE "DesktopCompanionToken" ADD CONSTRAINT "DesktopCompanionToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnergySummary" ADD CONSTRAINT "EnergySummary_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

