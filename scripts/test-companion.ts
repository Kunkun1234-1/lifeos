// Unit tests for src/lib/companion.ts timer reducers + config schema.
// Run: npm run test:companion
import {
  CompanionConfigSchema,
  defaultCompanionConfig,
  formatMMSS,
  idleTimer,
  pauseTimer,
  resetTimer,
  resumeTimer,
  startTimer,
  switchPhase,
  tickTimer,
} from "../src/lib/companion";

let failures = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) {
    failures++;
    console.log(`FAIL ${label}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`);
  } else {
    console.log(`ok   ${label}`);
  }
}

const config = { ...defaultCompanionConfig(), workMinutes: 25, restMinutes: 5 };
const t0 = 1_000_000;

// --- start / tick ---
let timer = startTimer(idleTimer(t0), config, t0);
eq(timer.status, "running", "start → running");
eq(timer.endsAt, t0 + 25 * 60_000, "start endsAt = now + 25min");
eq(timer.remainingMs, 25 * 60_000, "start remaining");

timer = tickTimer(timer, t0 + 60_000);
eq(timer.remainingMs, 24 * 60_000, "tick 1min → remaining 24min");

timer = tickTimer(timer, t0 + 25 * 60_000 + 1);
eq(timer.status, "finished", "tick past end → finished");
eq(timer.round, 1, "work finish → round 1");

// finished work → switch to rest
timer = switchPhase(timer, t0 + 26 * 60_000);
eq(timer.phase, "rest", "switchPhase → rest");
eq(timer.status, "idle", "switchPhase → idle");

timer = startTimer(timer, config, t0 + 30 * 60_000);
eq(timer.endsAt, t0 + 30 * 60_000 + 5 * 60_000, "rest endsAt = +5min");
timer = tickTimer(timer, t0 + 36 * 60_000);
eq(timer.status, "finished", "rest finished");
eq(timer.round, 1, "rest finish does NOT increment round");

// --- pause / resume keeps remaining exactly ---
let t2 = startTimer(idleTimer(t0), config, t0);
t2 = pauseTimer(t2, t0 + 10 * 60_000);
eq(t2.status, "paused", "pause → paused");
eq(t2.remainingMs, 15 * 60_000, "paused remaining = 15min");
eq(t2.endsAt, null, "paused endsAt null");
// resume later — paused remaining must be preserved exactly
t2 = resumeTimer(t2, t0 + 500_000);
eq(t2.endsAt, t0 + 500_000 + 15 * 60_000, "resume endsAt = now + remaining");
t2 = tickTimer(t2, t0 + 500_000 + 15 * 60_000 + 1);
eq(t2.status, "finished", "resumed finish");

// pause when already past end → finished
let t3 = startTimer(idleTimer(t0), config, t0);
t3 = pauseTimer(t3, t0 + 26 * 60_000);
eq(t3.status, "finished", "pause after end → finished");

// --- reset ---
t3 = resetTimer(t3, t0 + 99_000);
eq(t3.status, "idle", "reset → idle");
eq(t3.endsAt, null, "reset endsAt null");

// --- day rollover ---
let t4 = idleTimer(t0);
t4 = { ...t4, round: 4, roundDay: "2024-01-01" };
const nextDay = new Date("2024-01-02T08:00:00").getTime();
t4 = tickTimer(t4, nextDay);
eq(t4.round, 0, "new day → round reset");
eq(t4.roundDay, "2024-01-02", "roundDay updated");

// --- schema clamps / catch ---
const parsed = CompanionConfigSchema.parse({
  workMinutes: 999,
  restMinutes: -3,
  floating: { enabled: true, side: "bogus", y: 400 },
});
eq(parsed.workMinutes, 999 <= 180 ? 999 : 25, "workMinutes clamp → 25");
eq(parsed.restMinutes, 5, "restMinutes invalid → default 5");
eq(parsed.floating.side, "left", "floating.side invalid → left");
eq(parsed.floating.y, 62, "floating.y out of range → default 62");
const parsed2 = CompanionConfigSchema.parse({ workMinutes: 10, restMinutes: 3 });
eq(parsed2.workMinutes, 10, "valid workMinutes kept");
eq(parsed2.liveActivity, true, "liveActivity default true");
eq(CompanionConfigSchema.parse("garbage").workMinutes, 25, "garbage → defaults");

// --- formatMMSS ---
eq(formatMMSS(0), "00:00", "fmt 0");
eq(formatMMSS(61_000), "01:01", "fmt 61s");
eq(formatMMSS(25 * 60_000), "25:00", "fmt 25min");
eq(formatMMSS(-500), "00:00", "fmt negative → 00:00");

console.log(failures === 0 ? "ALL PASS" : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
