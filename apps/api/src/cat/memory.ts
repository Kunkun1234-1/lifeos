import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { MemoryState, Memory } from "@/lib/cat-memory";

export async function getMemory(userId: string): Promise<MemoryState> {
  const row = await prisma.catMemory.findUnique({ where: { userId } });
  return row ? { enabled: row.enabled, revision: row.revision, entries: row.entries as Memory[] }
    : { enabled: true, revision: 0, entries: [] };
}

export class MemoryConflict extends Error {}
export const changed = () => Response.json({ error: "记忆已变化，请核对后重试。" }, { status: 409 });

// A concurrent pause, edit or clear must win over stale automatic extraction.
export async function writeMemory(db: Prisma.TransactionClient, userId: string, state: MemoryState) {
  const { revision, enabled, entries } = state;
  const update = revision === 0
    ? await db.catMemory.createMany({ data: [{ userId, enabled, entries }], skipDuplicates: true })
    : await db.catMemory.updateMany({ where: { userId, revision }, data: { enabled, entries, revision: { increment: 1 } } });
  if (!update.count) throw new MemoryConflict();
  return { ...state, revision: revision + 1 };
}
