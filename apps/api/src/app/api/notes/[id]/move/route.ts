import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { noteMoveVersion } from "@/lib/note-tree-version";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { NoteMoveSchema } from "@/lib/validators";
import {
  NOTE_MAX_DEPTH,
  getNoteDepth,
  serializeNote,
  wouldCreateNoteCycle,
} from "@/lib/notes";
import { noteValidationError } from "../../validation";

type Params = { params: Promise<{ id: string }> };

const NOTE_INCLUDE = {
  area: { select: { id: true, name: true, icon: true, color: true } },
  project: { select: { id: true, title: true } },
  goal: { select: { id: true, objective: true } },
};

function makeGetParentId(tx: Prisma.TransactionClient, userId: string) {
  return async (noteId: string) => {
    const row = await tx.note.findFirst({
      where: { id: noteId, userId, deletedAt: null },
      select: { parentId: true },
    });
    return row?.parentId;
  };
}

export async function POST(req: Request, { params }: Params) {
  const userId = await getCurrentUserId();
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = NoteMoveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      noteValidationError(parsed.error),
      { status: 400 }
    );
  }

  const { parentId: nextParentId, position: requestedPosition } = parsed.data;

  const stale = () => NextResponse.json(
    { error: "页面或目标目录已变化，请重新核对后再移动。" }, { status: 409 }
  );
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.note.findFirst({
        where: { id, userId, deletedAt: null },
        select: { parentId: true, updatedAt: true },
      });
      if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

      const parent = nextParentId ? await tx.note.findFirst({
        where: { id: nextParentId, userId, archived: false, deletedAt: null },
        select: { updatedAt: true },
      }) : null;
      if (nextParentId && !parent) {
        return NextResponse.json({ error: "父页面不存在或不属于你" }, { status: 400 });
      }
      const expected = req.headers.get("If-Match");
      const version = noteMoveVersion(existing.updatedAt.toISOString(), parent?.updatedAt.toISOString());
      if (expected && expected !== "*" && expected !== JSON.stringify(version)) return stale();

      const getParentId = makeGetParentId(tx, userId);
      if (await wouldCreateNoteCycle(getParentId, id, nextParentId)) {
        return NextResponse.json({ error: "不能将页面移动到自身或其子页面下" }, { status: 400 });
      }
      const parentDepth = await getNoteDepth(getParentId, nextParentId);
      if (parentDepth + 1 >= NOTE_MAX_DEPTH) {
        return NextResponse.json(
          { error: `页面嵌套最多 ${NOTE_MAX_DEPTH} 层` }, { status: 400 }
        );
      }

      // Sibling positions are ordering metadata. Renumbering must not mark
      // unrelated pages as edited or invalidate pending content confirmations.
      const reorder = async (parentId: string | null, insert: boolean) => {
        const siblings = await tx.note.findMany({
          where: { userId, parentId, id: { not: id }, archived: false, deletedAt: null },
          orderBy: [{ position: "asc" }, { id: "asc" }],
          select: { id: true, position: true },
        });
        const at = insert ? Math.min(requestedPosition, siblings.length) : siblings.length;
        const changes = siblings.flatMap((sibling, i) => {
          const position = i < at ? i : i + 1;
          return position === sibling.position ? [] : [{ id: sibling.id, position }];
        });
        if (changes.length) {
          // One parameterized update touches position alone, leaving Prisma's
          // @updatedAt intact even when a large folder changes position.
          await tx.$executeRaw`
            UPDATE "Note" AS n SET "position" = changed.position
            FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS changed(id text, position integer)
            WHERE n.id = changed.id AND n."userId" = ${userId}
              AND n."parentId" IS NOT DISTINCT FROM ${parentId}::text
              AND NOT n.archived AND n."deletedAt" IS NULL
          `;
        }
        return at;
      };
      if (existing.parentId !== nextParentId) await reorder(existing.parentId, false);
      const position = await reorder(nextParentId, true);
      const updated = await tx.note.update({
        where: { id, userId, deletedAt: null },
        data: { position, parentId: nextParentId },
        include: NOTE_INCLUDE,
      });
      return NextResponse.json(serializeNote(updated));
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // For raw statements Prisma exposes PostgreSQL's serialization and
      // deadlock codes under P2010 rather than the normal transaction code.
      const conflict = error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code));
      if (conflict || error.code === "P2034" || error.code === "P2025") return stale();
    }
    if (error instanceof Error && error.message === "CYCLE") {
      return NextResponse.json({ error: "页面树结构异常" }, { status: 400 });
    }
    throw error;
  }
}
