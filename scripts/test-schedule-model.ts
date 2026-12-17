import assert from "node:assert/strict";
import { createEventColors, eventColor, shortEventTitle } from "../src/app/routines/event-presentation";
import type { RoutineDTO, TaskDTO } from "../src/lib/types";
import {
  SCHEDULE_META_KEY,
  buildEntries,
  calendarDates,
  completionSummary,
  conflictIds,
  dayRows,
  decodeNotes,
  encodeNotes,
  routineMatchesDate,
  isScheduleDate,
  validScheduleRange,
  isCalendarSchedule,
  rangesOverlap,
  tasksForDate,
} from "../src/app/routines/schedule-model";

const daytime = Array.from({ length: 17 }, (_, i) => i + 6);
assert.deepEqual(dayRows([]).map(row => row.hour), daytime);
const timed = ["00:00", "02:15", "02:45", null, "23:30"].map(startTime => ({ startTime }));
const rows = dayRows(timed);
assert.deepEqual(rows.map(row => row.hour), [0, 2, ...daytime, 23]);
assert.deepEqual(rows.find(row => row.hour === 8)?.events, [timed[3]]);
assert.deepEqual(rows.flatMap(row => row.events), timed);

const baseRoutine: RoutineDTO = {
  id: "routine-1",
  title: "专注工作",
  notes: JSON.stringify({
    [SCHEDULE_META_KEY]: true,
    purpose: "calendar",
    kind: "single",
    date: "2026-07-11",
    startTime: "09:00",
    endTime: "10:30",
    note: "完成重构",
  }),
  daysOfWeek: "[6]",
  xpReward: 10,
  goldReward: 5,
  streakCurrent: 2,
  streakBest: 4,
  lastCompletedDate: null,
  areaId: null,
  area: null,
  completedToday: false,
};

const entries = buildEntries([
  baseRoutine,
  {
    ...baseRoutine,
    id: "routine-2",
    title: "评审",
    notes: JSON.stringify({
      [SCHEDULE_META_KEY]: true,
      purpose: "calendar",
      kind: "single",
      date: "2026-07-11",
      startTime: "10:00",
      endTime: "11:00",
    }),
  },
], "2026-07-11");

assert.equal(entries.length, 2);
assert.equal(entries[0].note, "完成重构");
assert.deepEqual([...conflictIds(entries)].sort(), ["routine-1", "routine-2"]);
assert.equal(rangesOverlap(9 * 60, 10 * 60, 8 * 60 + 30, 9 * 60 + 30), true);
assert.equal(rangesOverlap(9 * 60, 10 * 60, 10 * 60, 11 * 60), false);
assert.equal(decodeNotes("普通备注").note, "普通备注");
assert.equal(isCalendarSchedule({ meta: decodeNotes("每日散步").meta }), false);
assert.equal(isCalendarSchedule({
  meta: decodeNotes(JSON.stringify({
    [SCHEDULE_META_KEY]: true,
    kind: "recurring",
    startTime: "09:00",
    endTime: "10:00",
  })).meta,
}), false);
assert.equal(isCalendarSchedule(entries[0]), true);
assert.equal(calendarDates("2026-07-11").length, 42);
assert.deepEqual(completionSummary(entries, "2026-07-11", "2026-07-11", new Date(2026, 6, 11, 9, 30)), {
  done: 0,
  active: 1,
  pending: 1,
  rate: 0,
});

const task: TaskDTO = {
  id: "task-1",
  title: "检查日程页",
  notes: null,
  status: "TODO",
  boardPosition: 0,
  priority: 2,
  dueDate: "2026-07-11T00:00:00.000Z",
  xpReward: 10,
  goldReward: 5,
  areaId: null,
  area: null,
  projectId: null,
  project: null,
  milestoneId: null,
  milestone: null,
  completedAt: null,
  rewardClaimedAt: null,
  createdAt: "2026-07-10T00:00:00.000Z",
};

assert.deepEqual(tasksForDate([task], "2026-07-11").map((item) => item.id), ["task-1"]);
console.log("schedule model tests passed");

// Repeated schedules share a color across dates, independent of category.
const subjects = ["组会", "政治课", "英语三课程", "概率论", "嵌入式开发"];
assert.equal(new Set(subjects.map((title) => eventColor(title).dot)).size, subjects.length);
assert.equal(eventColor(" 英语三课程 "), eventColor("英语三课程"));
assert.equal(shortEventTitle("概率论"), "概率论");
assert.equal(shortEventTitle("概率论与数理统计"), "概率论与数…");
assert.equal(shortEventTitle("😀😀😀😀😀😀"), "😀😀😀😀😀…");

const titles = [...subjects, "一个非常长的自定义日程标题用于验证", "人工智能", "数据结构"];
const colors = createEventColors(titles);
const reversed = createEventColors([...titles].reverse());
assert.equal(new Set(titles.map((title) => colors(title).dot)).size, titles.length);
for (const title of titles) assert.equal(colors(title), reversed(title));

const recurringMeta = {
  [SCHEDULE_META_KEY]: true as const,
  purpose: "calendar" as const,
  kind: "recurring" as const,
  startTime: "09:00",
  endTime: "10:00",
  startDate: "2026-12-03",
  endDate: "2026-12-10",
  note: "课程",
};
const recurring = { ...baseRoutine, daysOfWeek: "[4]", notes: encodeNotes(recurringMeta) }; // Thursdays
assert.deepEqual(decodeNotes(recurring.notes).meta, recurringMeta);
assert.equal(routineMatchesDate(recurring, "2026-11-26"), false);
assert.equal(routineMatchesDate(recurring, "2026-12-03"), true);
assert.equal(routineMatchesDate(recurring, "2026-12-04"), false);
assert.equal(routineMatchesDate(recurring, "2026-12-10"), true);
assert.equal(routineMatchesDate(recurring, "2026-12-17"), false);
assert.equal(buildEntries([recurring], "2026-12-10").length, 1);
assert.equal(buildEntries([recurring], "2026-12-17").length, 0);
const legacy = { ...recurring, notes: encodeNotes({ ...recurringMeta, startDate: undefined, endDate: undefined }) };
assert.equal(routineMatchesDate(legacy, "2026-11-26"), true);
assert.equal(routineMatchesDate(legacy, "2027-01-07"), true);
assert.equal(routineMatchesDate({ ...legacy, notes: encodeNotes({ ...recurringMeta, startDate: undefined }) }, "2026-11-26"), true);
assert.equal(routineMatchesDate({ ...legacy, notes: encodeNotes({ ...recurringMeta, endDate: undefined }) }, "2027-01-07"), true);
assert.equal(routineMatchesDate(baseRoutine, "2026-07-18"), false);
assert.equal(routineMatchesDate({ daysOfWeek: "[4]", notes: "普通习惯" }, "2026-12-10"), true);
assert.equal(isScheduleDate("2028-02-29"), true);
assert.equal(isScheduleDate("2027-02-29"), false);
assert.equal(isScheduleDate("2026-13-01"), false);
assert.equal(validScheduleRange("2026-12-10", "2026-12-03"), false);
assert.equal(validScheduleRange("2026-12-03", "2026-12-03"), true);
assert.equal(validScheduleRange("2026-12-03", ""), true);
console.log("recurring schedule dates: inclusive boundaries, weekdays, legacy, optional end, validation passed");
