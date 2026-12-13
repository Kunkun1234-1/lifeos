import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { noteValidationError } from "../apps/api/src/app/api/notes/validation";
import { mcpInputSchema } from "../apps/api/src/mcp/input-schema";
import {
  HabitCreateSchema,
  HabitUpdateSchema,
  NoteCreateSchema,
  NoteUpdateSchema,
  PrincipleUpdateSchema,
  ProjectUpdateSchema,
  RewardItemSchema,
  RewardItemUpdateSchema,
  RoutineCreateSchema,
  RoutineUpdateSchema,
} from "../src/lib/validators";

test("PATCH preserves omitted fields in REST and MCP requests", () => {
  for (const [schema, patch] of [
    [NoteUpdateSchema, { title: "改名" }],
    [HabitUpdateSchema, { title: "散步" }],
    [RoutineUpdateSchema, { title: "阅读" }],
    [PrincipleUpdateSchema, { archived: true }],
    [ProjectUpdateSchema, { title: "新计划" }],
    [RewardItemUpdateSchema, { name: "周末" }],
  ] as const) {
    assert.deepEqual(schema.parse(patch), patch);
    const action = z.intersection(schema.extend({ id: z.string() }), z.object({ idempotencyKey: z.string() }));
    const request = { ...patch, id: "item", idempotencyKey: "request" };
    const args = mcpInputSchema(action).parse(request);
    assert.deepEqual(action.parse(args), request);
  }
});

test("PATCH accepts explicit clears and rejects invalid input", () => {
  const cleared = { body: "", tags: [], pinned: false, sourceUrl: null };
  assert.deepEqual(NoteUpdateSchema.parse(cleared), cleared);
  assert.equal(HabitUpdateSchema.safeParse({ direction: "bad" }).success, false);
  assert.equal(RoutineUpdateSchema.safeParse({ daysOfWeek: [7] }).success, false);
  assert.equal(RewardItemUpdateSchema.safeParse({ costGold: -1 }).success, false);

  const invalid = NoteUpdateSchema.safeParse({ tags: [""] });
  assert(!invalid.success);
  const response = noteValidationError(invalid.error);
  assert.match(response.error, /^tags: /);
  assert.ok("tags" in response.details.fieldErrors);
});

test("creation still applies defaults and enforces cross-field rules", () => {
  const note = NoteCreateSchema.parse({ title: "标题" });
  assert.equal(note.body, "");
  assert.deepEqual(note.tags, []);
  assert.equal(note.pinned, false);
  assert.equal(HabitCreateSchema.parse({ title: "散步" }).direction, "positive");
  assert.deepEqual(RoutineCreateSchema.parse({ title: "阅读" }).daysOfWeek, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(RewardItemSchema.safeParse({ name: "周末" }).success, false);
  assert.equal(RewardItemSchema.parse({ name: "周末", costGold: 10 }).weight, 1);
});
