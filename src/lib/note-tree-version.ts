import { createHash } from "node:crypto";
import type { NoteTrashNode } from "./notes";

export const treeFields = {
  id: true, parentId: true, deletedAt: true, deletionBatchId: true, updatedAt: true,
} as const;

type Row = NoteTrashNode & { updatedAt: Date };

export function noteMoveVersion(source: string, parent?: string) {
  return source + "/" + (parent ?? "root");
}

// A folder's own timestamp does not change when a child is edited or moved.
// Bind the confirmation to the exact set of affected pages, not their contents.
export function noteTreeVersion(rows: Row[], affected: string[], detached: string[] = []) {
  const byId = new Map(rows.map(row => [row.id, row]));
  const values = [...affected].sort().map(id => {
    const row = byId.get(id)!;
    return [id, row.parentId, row.updatedAt, row.deletedAt, row.deletionBatchId];
  });
  return createHash("sha256").update(JSON.stringify([values, [...detached].sort()])).digest("hex");
}

export function treeChanged(request: Request, rows: Row[], affected: string[], detached?: string[]) {
  const expected = request.headers.get("If-Match");
  return expected !== null && expected !== "*" && expected !== JSON.stringify(noteTreeVersion(rows, affected, detached));
}
