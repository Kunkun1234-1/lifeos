-- CreateTable
CREATE TABLE "UserHomeItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserHomeItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HomePlacement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "isCoreFurniture" BOOLEAN NOT NULL DEFAULT false,
    "surfaceType" TEXT NOT NULL DEFAULT 'floor',
    "parentInstanceId" TEXT,
    "gridX" INTEGER NOT NULL DEFAULT 0,
    "gridY" INTEGER NOT NULL DEFAULT 0,
    "gridZ" INTEGER NOT NULL DEFAULT 0,
    "rotation" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomePlacement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserHomeItem_userId_itemKey_key" ON "UserHomeItem"("userId", "itemKey");
CREATE INDEX "UserHomeItem_userId_unlockedAt_idx" ON "UserHomeItem"("userId", "unlockedAt");

-- CreateIndex
CREATE UNIQUE INDEX "HomePlacement_userId_instanceId_key" ON "HomePlacement"("userId", "instanceId");
CREATE INDEX "HomePlacement_userId_idx" ON "HomePlacement"("userId");
CREATE INDEX "HomePlacement_userId_itemKey_idx" ON "HomePlacement"("userId", "itemKey");

-- AddForeignKey
ALTER TABLE "UserHomeItem" ADD CONSTRAINT "UserHomeItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HomePlacement" ADD CONSTRAINT "HomePlacement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
