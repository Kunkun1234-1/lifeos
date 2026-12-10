import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { extractWikiLinks, matchesNoteLink } from "@/lib/notes/markdown";
import { serializeNoteTreeNode } from "@/lib/notes";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  const { id } = await params;
  const note = await prisma.note.findFirst({ where: { id, userId, deletedAt: null }, select: { id: true, title: true } });
  if (!note) return NextResponse.json({ error: "页面不存在" }, { status: 404 });
  const candidates = await prisma.note.findMany({
    where: {
      userId, deletedAt: null, archived: false, id: { not: id },
      OR: [{ body: { contains: note.title, mode: "insensitive" } }, { body: { contains: id } }],
    },
    select: { id: true, parentId: true, position: true, icon: true, kind: true, title: true, pinned: true, archived: true, updatedAt: true, body: true },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json({ backlinks: candidates
    .filter((candidate) => extractWikiLinks(candidate.body).some((link) => matchesNoteLink(link, note)))
    .map(serializeNoteTreeNode) });
}
