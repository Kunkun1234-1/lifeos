import assert from "node:assert/strict";
import { buildNoteForest, countNoteDescendants } from "../src/lib/notes";
import type { NoteTreeNodeDTO } from "../src/lib/types";
import { NoteSaveQueue } from "../src/lib/notes/save-queue";
import { extractHeadings, extractWikiLinks, matchesNoteLink } from "../src/lib/notes/markdown";

async function main() {
  const writes: { id: string; patch: Record<string, unknown> }[] = [];
  let release: (() => void) | undefined;
  let fail = false;
  const queue = new NoteSaveQueue(async (id, patch) => {
    writes.push({ id, patch });
    if (writes.length === 1) await new Promise<void>((resolve) => { release = resolve; });
    if (fail) throw new Error("offline");
  });
  queue.enqueue("a", { body: "first" });
  const firstSave = queue.flush();
  await Promise.resolve();
  assert.equal(queue.saving, true);
  queue.enqueue("a", { body: "latest", title: "A" });
  queue.enqueue("b", { title: "B" });
  assert.deepEqual(queue.patchFor("a"), { body: "latest", title: "A" });
  assert.equal(queue.flush(), firstSave, "Flush joins the existing writer");
  release!();
  assert.equal(await firstSave, true);
  assert.deepEqual(writes, [
    { id: "a", patch: { body: "first" } },
    { id: "a", patch: { body: "latest", title: "A" } },
    { id: "b", patch: { title: "B" } },
  ]);
  assert.equal(queue.dirty, false);
  fail = true;
  queue.enqueue("a", { body: "offline edit" });
  assert.equal(await queue.flush(), false);
  assert.equal(queue.error, "offline");
  queue.enqueue("a", { body: "newer offline edit" });
  queue.enqueue("b", { body: "separate note" });
  fail = false;
  assert.equal(await queue.flush(), true);
  assert.deepEqual(writes.slice(-2), [
    { id: "a", patch: { body: "newer offline edit" } },
    { id: "b", patch: { body: "separate note" } },
  ]);
  assert.equal(queue.error, null);
  assert.deepEqual(extractWikiLinks('[[One]] [[Two#Heading|alias]] \\[\\[Three\\]\\] [note](/notes/note-id) `[[Ignore]]`\n```md\n[[Ignore too]]\n```'), ["One", "Two", "Three", "note-id"]);
  assert.equal(matchesNoteLink("ONE.md", { id: "a", title: "One" }), true);
  assert.deepEqual(extractHeadings('# Title\n```md\n## Example\n```\n## Second'), [{ level: 1, text: "Title", line: 0 }, { level: 2, text: "Second", line: 4 }]);
  const orphan = { id: "visible", parentId: "archived-parent", title: "Visible", position: 0, kind: "note", icon: null, pinned: false, archived: false, childCount: 0, updatedAt: "2026-01-01" } satisfies NoteTreeNodeDTO;
  assert.equal(buildNoteForest([orphan])[0].id, "visible", "An archived parent cannot hide a live child");
  assert.equal(countNoteDescendants([{ id: "a", parentId: "b" }, { id: "b", parentId: "a" }], "a"), 1);
  console.log("Notes workspace: serial writes, failure/retry isolation, Markdown links and outline passed");
}
void main();
