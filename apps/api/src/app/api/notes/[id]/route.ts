import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { NoteUpdateSchema } from "@/lib/validators";
import { treeChanged, treeFields } from "@/lib/note-tree-version";
import {
  NOTE_MAX_DEPTH,
  getNoteDepth,
  hasNoteWritableContent,
  normalizeNoteTitle,
  planNotePermanentDelete,
  planNoteSoftDelete,
  serializeNote,
  tagsToString,
  wouldCreateNoteCycle,
} from "@/lib/notes";
import { noteValidationError } from "../validation";

type Params = { params: Promise<{ id: string }> };

const NOTE_INCLUDE = {
  area: { select: { id: true, name: true, icon: true, color: true } },
  project: { select: { id: true, title: true } },
  goal: { select: { id: true, objective: true } },
};

function makeGetParentId(userId: string) {
  return async (noteId: string) => {
    const row = await prisma.note.findFirst({
      where: { id: noteId, userId, deletedAt: null },
      select: { parentId: true },
    });
    return row?.parentId;
  };
}

export async function GET(_req: Request, { params }: Params) {
  const userId = await getCurrentUserId();
  const { id } = await params;
  const note = await prisma.note.findFirst({
    where: { id, userId, deletedAt: null },
    include: NOTE_INCLUDE,
  });
  if (!note) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(serializeNote(note));
}

const NoteEdit = NoteUpdateSchema.extend({
  appendText: z.string().trim().min(1).max(8000).optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
});

export async function PATCH(req: Request, { params }: Params) {
  const userId = await getCurrentUserId();
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = NoteEdit.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      noteValidationError(parsed.error),
      { status: 400 }
    );
  }
  const data = parsed.data;

  const existing = await prisma.note.findFirst({
    where: { id, userId, deletedAt: null },
  });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const stale = () => NextResponse.json({ error: "这篇笔记在确认前有变化，请重新读取后再修改。" }, { status: 409 });
  if (data.expectedUpdatedAt && existing.updatedAt.toISOString() !== data.expectedUpdatedAt) return stale();
  if (data.appendText) {
    if (data.body !== undefined) return NextResponse.json({ error: "不能同时追加和替换正文。" }, { status: 400 });
    data.body = existing.body + (existing.body ? "\n\n" : "") + data.appendText;
    if (!NoteUpdateSchema.safeParse(data).success) {
      return NextResponse.json({ error: "追加后超出笔记长度限制，请另建笔记。" }, { status: 400 });
    }
  }

  const nextContent = {
    title: data.title === undefined ? existing.title : data.title,
    body: data.body === undefined ? existing.body : data.body,
    sourceTitle: data.sourceTitle === undefined ? existing.sourceTitle : data.sourceTitle,
    sourceUrl: data.sourceUrl === undefined ? existing.sourceUrl : data.sourceUrl,
  };
  const updatesContent =
    data.title !== undefined ||
    data.body !== undefined ||
    data.sourceTitle !== undefined ||
    data.sourceUrl !== undefined;
  if (updatesContent && !hasNoteWritableContent(nextContent)) {
    return NextResponse.json(
      { error: "请填写标题、正文或来源信息后再保存" },
      { status: 400 }
    );
  }

  if (data.parentId !== undefined && data.parentId !== existing.parentId) {
    const nextParentId = data.parentId;
    if (nextParentId) {
      const parent = await prisma.note.findFirst({
        where: { id: nextParentId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!parent) {
        return NextResponse.json({ error: "父页面不存在或不属于你" }, { status: 400 });
      }
    }

    const getParentId = makeGetParentId(userId);
    if (await wouldCreateNoteCycle(getParentId, id, nextParentId ?? null)) {
      return NextResponse.json({ error: "不能将页面移动到自身或其子页面下" }, { status: 400 });
    }

    try {
      const parentDepth = await getNoteDepth(getParentId, nextParentId ?? null);
      // parentDepth of null parent is -1 → child depth 0
      if (parentDepth + 1 >= NOTE_MAX_DEPTH) {
        return NextResponse.json(
          { error: `页面嵌套最多 ${NOTE_MAX_DEPTH} 层` },
          { status: 400 }
        );
      }
    } catch {
      return NextResponse.json({ error: "页面树结构异常" }, { status: 400 });
    }
  }

  // Verify ownership of any newly-linked cross-link IDs
  const ownership: Promise<unknown>[] = [];
  if (data.areaId) {
    ownership.push(
      prisma.area.findFirst({ where: { id: data.areaId, userId }, select: { id: true } })
    );
  }
  if (data.projectId) {
    ownership.push(
      prisma.project.findFirst({ where: { id: data.projectId, userId }, select: { id: true } })
    );
  }
  if (data.goalId) {
    ownership.push(
      prisma.goal.findFirst({ where: { id: data.goalId, userId }, select: { id: true } })
    );
  }
  const owned = await Promise.all(ownership);
  if (owned.some((v) => v === null)) {
    return NextResponse.json(
      { error: "Linked area/project/goal not found or not yours" },
      { status: 400 }
    );
  }

  const updated = await prisma.note.update({
    where: { id, userId, deletedAt: null, ...((data.expectedUpdatedAt || data.appendText) && { updatedAt: existing.updatedAt }) },
    data: {
      kind: data.kind,
      title: data.title === undefined ? undefined : normalizeNoteTitle(nextContent),
      body: data.body,
      parentId: data.parentId,
      position: data.position,
      icon: data.icon === undefined ? undefined : data.icon,
      coverUrl: data.coverUrl,
      sourceUrl: data.sourceUrl,
      sourceTitle: data.sourceTitle,
      author: data.author,
      tags: data.tags ? tagsToString(data.tags) : undefined,
      areaId: data.areaId,
      projectId: data.projectId,
      goalId: data.goalId,
      pinned: data.pinned,
      archived: data.archived,
    },
    include: NOTE_INCLUDE,
  }).catch(error => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return null;
    throw error;
  });
  if (!updated) return stale();
  return NextResponse.json(serializeNote(updated));
}

export async function DELETE(req: Request, { params }: Params) {
  const userId = await getCurrentUserId();
  const { id } = await params;
  const permanent = new URL(req.url).searchParams.get("permanent") === "1";

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.note.findFirst({
      where: { id, userId },
      select: { id: true, deletedAt: true },
    });
    if (!existing) return { status: "missing" as const };

    const all = await tx.note.findMany({
      where: { userId },
      select: treeFields,
    });

    if (permanent) {
      if (!existing.deletedAt) return { status: "active" as const };
      let deletedIds: string[];
      try {
        deletedIds = planNotePermanentDelete(all, id);
      } catch {
        return { status: "active-descendant" as const };
      }
      if (treeChanged(req, all, deletedIds)) return { status: "stale" as const };
      await tx.note.deleteMany({
        where: { userId, id: { in: deletedIds }, deletedAt: { not: null } },
      });
      return { status: "deleted" as const, deletedIds };
    }

    if (existing.deletedAt) return { status: "trashed" as const };
    const deletedIds = planNoteSoftDelete(all, id);
    if (treeChanged(req, all, deletedIds)) return { status: "stale" as const };
    const deletedAt = new Date();
    const deletionBatchId = randomUUID();
    await tx.note.updateMany({
      where: { userId, id: { in: deletedIds }, deletedAt: null },
      data: { deletedAt, deletionBatchId },
    });
    return { status: "deleted" as const, deletedIds };
  });

  if (result.status === "stale") {
    return NextResponse.json({ error: "所选页面或子页面有变化，请重新核对删除范围。" }, { status: 412 });
  }
  if (result.status === "missing") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (result.status === "active") {
    return NextResponse.json(
      { error: "活动页面不能永久删除，请先移入垃圾桶" },
      { status: 409 }
    );
  }
  if (result.status === "active-descendant") {
    return NextResponse.json(
      { error: "页面树中仍有活动页面，无法永久删除" },
      { status: 409 }
    );
  }
  if (result.status === "trashed") {
    return NextResponse.json(
      { error: "页面已在垃圾桶中" },
      { status: 409 }
    );
  }

  return NextResponse.json({
    ok: true,
    deletedIds: result.deletedIds,
    deletedSubtreeSize: result.deletedIds.length,
  });
}
