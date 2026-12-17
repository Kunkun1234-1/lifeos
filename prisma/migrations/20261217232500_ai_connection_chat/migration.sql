-- CreateTable
CREATE TABLE "AiConnection" (
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "endpoint" TEXT,
    "model" TEXT,
    "sealedKey" TEXT,

    CONSTRAINT "AiConnection_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "CatConversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "turns" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatConversation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatConversation_userId_updatedAt_idx" ON "CatConversation"("userId", "updatedAt");

-- AddForeignKey
ALTER TABLE "AiConnection" ADD CONSTRAINT "AiConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatConversation" ADD CONSTRAINT "CatConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

