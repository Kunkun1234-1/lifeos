CREATE TABLE "CatMemory" (
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "entries" JSONB NOT NULL DEFAULT '[]',
    CONSTRAINT "CatMemory_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "CatMemory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
