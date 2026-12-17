import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { anchors, baseline, calibrate, initialProfile, isCore, level, needsRecovery, overall, presets, rankEnergy, settle, significant } from "@lifeos/domain/energy";
import { energyClock } from "@lifeos/domain/energy-log";
import { CalibrationSchema, type Candidate } from "@lifeos/contracts/energy";
import { TaskUpdateSchema } from "@lifeos/contracts/tasks";
import { curve, learn } from "../src/lib/energy-insights";
import type { EnergyLog } from "@prisma/client";

const base = { mind: 80, body: 60, drive: 80 };
assert.equal(overall(base), 74);
assert.deepEqual(anchors.map(level), [1,2,3,4,5]);
assert.deepEqual([0,29,30,49,50,69,70,84,85,100].map(level), [1,1,2,2,3,3,4,4,5,5]);
assert.equal(CalibrationSchema.safeParse({}).success, false);
assert.equal(CalibrationSchema.safeParse({ mind: 41 }).success, false);
assert.deepEqual(calibrate(base,{ sleepQuality:"great", mind:40 }), { mind:40, body:72, drive:92 });
assert.equal(significant(base,{ ...base, drive:95 }), true);
assert(!isCore(presets.light) && isCore(presets.heavy));
assert.deepEqual(settle(base, presets.heavy,"great"), {mind:62,body:56,drive:97});
assert.deepEqual(settle(base, presets.heavy,"tired"), {mind:45,body:53,drive:73});
assert.deepEqual(settle(base, presets.recharge,"great"), {mind:98,body:75,drive:100});
assert.equal(initialProfile("午休").energyCategory,"recovery");
assert.equal(initialProfile("未命名","STR").energyCategory,"physical");
const now = new Date("2026-12-16T20:00:00Z");
const user = { timezone:"Asia/Singapore", energyMind:20, energyBody:40, energyDrive:95, energyUpdatedAt:new Date(now.getTime()-60000),
  energySleepDate:"2026-12-16", energySleepQuality:"poor", energyChronotypeJson:"{}" };
assert(!energyClock(user,user.energyUpdatedAt).sleepDue);
assert.equal(energyClock(user,now).current.mind,baseline(240).mind);
assert(energyClock(user,now).sleepDue);
assert(baseline(600).mind > baseline(780).mind);
assert(baseline(1200,"poor").mind < baseline(1200).mind - 15);
const tasks: Candidate[] = Object.entries(presets).map(([id, profile]) => ({
  id, ...profile, status:"TODO", title:id, priority:2, xpReward:10, strategic:false, createdAt:0,
  dueAt:null, dueToday:false, routineId:null, scheduledDate:null, scheduledStart:null, scheduledEnd:null,
}));
assert.equal(rankEnergy(base,tasks)[0].id,"heavy");
assert.equal(rankEnergy({...base, drive:30},tasks)[0].id,"light");
assert(["physical","light"].includes(rankEnergy({...base,mind:40},tasks)[0].id));
assert(needsRecovery({mind:20,body:20,drive:100}));
assert(!needsRecovery({mind:20,body:90,drive:80}));
assert(!rankEnergy(base,[{...tasks[0],status:"DONE"}]).length);
for (const schedule of [
  {scheduledDate:"2026-02-29",routineId:"a"}, {scheduledDate:"2026-12-17",scheduledStart:600,scheduledEnd:550},
  {scheduledDate:"2026-12-17",routineId:"a",scheduledStart:540,scheduledEnd:555},
]) assert(!TaskUpdateSchema.safeParse({schedule}).success);
const log = { source:"manual_calibrate", createdAt:new Date("2026-12-17T04:30:00Z"), hourSlot:10,
  mindBefore:80, bodyBefore:70, driveBefore:60, mindAfter:40, bodyAfter:70, driveAfter:60 } as EnergyLog;
const rhythm = learn([log], "2026-12", {month:"",offsets:{},costs:{}});
assert.equal(rhythm.offsets[10].mind,-8);
const day = curve([log],rhythm,660,null,"Asia/Kolkata");
assert.equal(day.length,37);
assert.equal(day[8].actual?.mind,40);
assert.equal(day[11].actual,null);
assert(day[11].forecast.mind < day[11].predicted.mind);
const batch = Array.from({length:500},(_,i)=>({...tasks[i%tasks.length],id:String(i)}));
const times = Array.from({length:50},()=>{const t=performance.now();rankEnergy(base,batch);return performance.now()-t;}).sort((a,b)=>a-b);
console.log("Energy model checks passed. L1 500 tasks p95",times[47].toFixed(2),"ms");
