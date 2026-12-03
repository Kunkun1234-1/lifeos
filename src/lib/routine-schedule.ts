import { dayOfWeek } from "./date";

export const SCHEDULE_META_KEY = "__lifeosSchedule";
export type ScheduleKind = "recurring" | "single";

export type ScheduleMeta = {
  [SCHEDULE_META_KEY]: true;
  purpose?: "calendar";
  kind: ScheduleKind;
  startTime: string;
  endTime: string;
  date?: string;
  startDate?: string;
  endDate?: string;
  note?: string;
};

export type DecodedNotes = { meta: ScheduleMeta | null; note: string };

/** Validate an actual civil date, not merely the string shape. */
export function isScheduleDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= lengths[month - 1];
}

export function validScheduleRange(startDate: string, endDate: string) {
  return (!startDate || isScheduleDate(startDate))
    && (!endDate || isScheduleDate(endDate))
    && (!startDate || !endDate || startDate <= endDate);
}

export function decodeNotes(raw: string | null | undefined): DecodedNotes {
  if (!raw) return { meta: null, note: "" };
  try {
    const parsed = JSON.parse(raw) as Partial<ScheduleMeta>;
    if (
      parsed &&
      parsed[SCHEDULE_META_KEY] === true &&
      (parsed.kind === "recurring" || parsed.kind === "single") &&
      typeof parsed.startTime === "string" &&
      typeof parsed.endTime === "string"
    ) {
      return {
        meta: {
          [SCHEDULE_META_KEY]: true,
          ...(parsed.purpose === "calendar" ? { purpose: "calendar" as const } : {}),
          kind: parsed.kind,
          startTime: parsed.startTime,
          endTime: parsed.endTime,
          ...(typeof parsed.date === "string" ? { date: parsed.date } : {}),
          ...(parsed.kind === "recurring" && isScheduleDate(parsed.startDate) ? { startDate: parsed.startDate } : {}),
          ...(parsed.kind === "recurring" && isScheduleDate(parsed.endDate) ? { endDate: parsed.endDate } : {}),
          ...(typeof parsed.note === "string" ? { note: parsed.note } : {}),
        },
        note: typeof parsed.note === "string" ? parsed.note : "",
      };
    }
  } catch {}
  return { meta: null, note: raw };
}

export function encodeNotes(meta: ScheduleMeta) {
  return JSON.stringify(meta);
}

export function parseRoutineDays(raw?: string) {
  try {
    const parsed = JSON.parse(raw ?? "");
    if (Array.isArray(parsed) && parsed.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) {
      return parsed as number[];
    }
  } catch {}
  return [0, 1, 2, 3, 4, 5, 6];
}

export function routineMatchesDate(routine: { notes?: string | null; daysOfWeek?: string }, selectedDate: string) {
  const decoded = decodeNotes(routine.notes);
  if (decoded.meta?.kind === "single") return decoded.meta.date === selectedDate;
  if (decoded.meta?.kind === "recurring") {
    if (decoded.meta.startDate && selectedDate < decoded.meta.startDate) return false;
    if (decoded.meta.endDate && selectedDate > decoded.meta.endDate) return false;
  }
  return parseRoutineDays(routine.daysOfWeek).includes(dayOfWeek(selectedDate));
}

