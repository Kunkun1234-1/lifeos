const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { DEFAULTS, cleanConfig, parseLink, cleanTimer, fitBounds } = require('../config.cjs');
const source = readFileSync(require.resolve('../renderer/countdown.js'), 'utf8');
const { createCountdown, formatCountdown } = vm.runInNewContext(source + ';({createCountdown,formatCountdown})', { window: {} });

test('countdown uses wall time, pauses, restores and completes once', () => {
  let now = 1000, completions = 0;
  const clock = createCountdown({ now: () => now, onComplete: () => completions++ });
  clock.setMinutes(1); clock.start(); now += 12345;
  assert.equal(clock.pause().remaining, 47655);
  now += 80000; assert.equal(clock.snapshot().remaining, 47655);
  clock.start(); const saved = clock.snapshot(); now += 10000;
  const restored = createCountdown({ now: () => now, saved, onComplete: () => completions++ });
  assert.equal(restored.snapshot().remaining, 37655);
  now += 100000; assert.equal(restored.snapshot().status, 'completed');
  restored.snapshot(); assert.equal(completions, 1);
  restored.select('rest'); assert.equal(restored.snapshot().remaining, 300000);
  assert.equal(formatCountdown(59999), '01:00');
});
test('window config updates preserve a running timer; changing current duration resets it', () => {
  const clock = createCountdown(); clock.start();
  clock.configureDurations({ work: 25, rest: 8 });
  assert.equal(clock.snapshot().status, 'running');
  clock.configureDurations({ work: 40, rest: 8 });
  assert.equal(clock.snapshot().status, 'idle');
  assert.equal(clock.snapshot().remaining, 2400000);
  for (const invalid of [0, 181, 1.2, NaN]) assert.throws(() => clock.setMinutes(invalid));
});
test('deep links reject other schemes/actions and sanitize config', () => {
  for (const raw of ['https://companion', 'lifeos-pet://evil', 'lifeos-pet://companion/evil', 'lifeos-pet://companion?action=exec', 'lifeos-pet://companion?action=configure&config=bad']) assert.equal(parseLink(raw), null);
  assert.equal(parseLink('lifeos-pet://companion?action=show').config, null);
  const result = parseLink('lifeos-pet://companion?action=configure&config=' + encodeURIComponent(JSON.stringify({ size: 420, workMinutes: 0, restMinutes: 10, alwaysOnTop: false, arbitraryPath: '/etc' })));
  assert.deepEqual(result.config, { ...DEFAULTS, size: 420, restMinutes: 10, alwaysOnTop: false });
  assert.deepEqual(cleanConfig({ size: Infinity, clickThrough: 'false' }), DEFAULTS);
});
test('invalid saved timers rejected; off-screen windows recovered including negative monitors', () => {
  assert.equal(cleanTimer({phase:'work', status:'running', durations:{work:25, rest:5}, remaining:1500000, deadline:'oops'}), null);
  assert.deepEqual(fitBounds({x:9000,y:-3000}, {x:-1920,y:25,width:1920,height:1055}, 560), {x:-560,y:25,width:560,height:437});
  assert.deepEqual(fitBounds(null, {x:0,y:0,width:300,height:200}, 560), {x:0,y:0,width:300,height:200});
});

test('settings open beside the pet and stay within the active display', () => {
  const { settingsBounds } = require('../config.cjs');
  const cases = [
    [{x:1029,y:134,width:560,height:437}, {x:0,y:25,width:1704,height:970}],
    [{x:0,y:100,width:560,height:437}, {x:0,y:25,width:1704,height:970}],
    [{x:-600,y:100,width:560,height:437}, {x:-1920,y:25,width:1920,height:1055}],
    [{x:0,y:1000,width:600,height:468}, {x:0,y:0,width:800,height:1600}],
  ];
  for (const [pet, area] of cases) {
    const panel = settingsBounds(pet, area);
    assert.ok(panel.x >= area.x && panel.y >= area.y);
    assert.ok(panel.x + panel.width <= area.x + area.width && panel.y + panel.height <= area.y + area.height);
    const overlap = Math.max(0, Math.min(panel.x + panel.width, pet.x + pet.width) - Math.max(panel.x, pet.x)) * Math.max(0, Math.min(panel.y + panel.height, pet.y + pet.height) - Math.max(panel.y, pet.y));
    assert.equal(overlap, 0);
  }
});

test('shared companion timer converts cleanly between web and desktop pet formats', () => {
  const { webCompanionToPetTimer, petTimerToWebCompanion, cleanWebUrl, fitMainBounds, cleanTodaySummary } = require('../config.cjs');
  const now = 1_700_000_000_000;
  const petRunning = webCompanionToPetTimer({
    phase: 'work',
    status: 'running',
    endsAt: now + 600_000,
    remainingMs: 600_000,
    round: 2,
    workMinutes: 30,
    restMinutes: 10,
  }, now);
  assert.equal(petRunning.phase, 'work');
  assert.equal(petRunning.status, 'running');
  assert.equal(petRunning.durations.work, 30);
  assert.equal(petRunning.durations.rest, 10);
  assert.equal(petRunning.deadline, now + 600_000);

  const webBack = petTimerToWebCompanion(petRunning, { round: 2, roundDay: '2023-11-14', prevStatus: 'idle' }, now);
  assert.equal(webBack.timer.status, 'running');
  assert.equal(webBack.timer.endsAt, now + 600_000);
  assert.equal(webBack.config.workMinutes, 30);

  const completed = petTimerToWebCompanion(
    { phase: 'work', status: 'completed', remaining: 0, deadline: null, durations: { work: 25, rest: 5 } },
    { round: 1, roundDay: webBack.timer.roundDay, prevStatus: 'running' },
    now,
  );
  assert.equal(completed.timer.status, 'finished');
  assert.equal(completed.timer.round, 2);

  const clock = createCountdown({ now: () => now });
  clock.hydrate(petRunning);
  assert.equal(clock.snapshot().status, 'running');
  assert.equal(clock.snapshot().durations.work, 30);

  assert.equal(cleanWebUrl('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(cleanWebUrl('file:///etc/passwd'), null);
  const mainRect = fitMainBounds(null, { x: 0, y: 25, width: 1920, height: 1055 });
  assert.ok(mainRect.width >= 960 && mainRect.width <= 1440);
  assert.deepEqual(cleanTodaySummary({ pendingCount: 3, topTasks: [{ id: '1', title: 'Write tests' }] }), {
    pendingCount: 3,
    topTasks: [{ id: '1', title: 'Write tests' }],
  });
});
