const DEFAULTS = Object.freeze({ size: 560, alwaysOnTop: true, allWorkspaces: true, clickThrough: true, launchAtLogin: false, workMinutes: 25, restMinutes: 5 });
function cleanConfig(input = {}, base = DEFAULTS) {
  const result = { ...base };
  if (!input || typeof input !== 'object') return result;
  for (const key of ['alwaysOnTop', 'allWorkspaces', 'clickThrough', 'launchAtLogin']) {
    if (typeof input[key] === 'boolean') result[key] = input[key];
  }
  for (const [key, min, max] of [['size', 320, 800], ['workMinutes', 1, 180], ['restMinutes', 1, 180]]) {
    if (Number.isInteger(input[key]) && input[key] >= min && input[key] <= max) result[key] = input[key];
  }
  return result;
}
function parseLink(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'lifeos-pet:' || url.hostname !== 'companion' || !['', '/'].includes(url.pathname)) return null;
    const action = url.searchParams.get('action') || 'show';
    if (!['show', 'configure'].includes(action)) return null;
    const config = action === 'configure' ? cleanConfig(JSON.parse(url.searchParams.get('config') || '{}')) : null;
    return { action, config };
  } catch { return null; }
}
function cleanTimer(input) {
  if (!input || !['work','rest'].includes(input.phase) || !['idle','running','paused','completed'].includes(input.status)) return null;
  const durations = input.durations;
  if (!durations || !['work','rest'].every(k => Number.isInteger(durations[k]) && durations[k] >= 1 && durations[k] <= 180)) return null;
  const total = durations[input.phase] * 60000;
  if (!Number.isFinite(input.remaining) || input.remaining < 0 || input.remaining > total) return null;
  if (input.status === 'running' && (!Number.isFinite(input.deadline) || input.deadline > Date.now() + total + 1000)) return null;
  return { phase: input.phase, status: input.status, remaining: input.remaining, deadline: input.status === 'running' ? input.deadline : null, durations: { work: durations.work, rest: durations.rest } };
}
function fitBounds(bounds, workArea, size = DEFAULTS.size) {
  const width = Math.min(size, workArea.width);
  const height = Math.min(Math.round(width * .78), workArea.height);
  return {
    x: Math.round(Math.max(workArea.x, Math.min(workArea.x + workArea.width - width, Number.isFinite(bounds?.x) ? bounds.x : workArea.x + workArea.width - width - 24))),
    y: Math.round(Math.max(workArea.y, Math.min(workArea.y + workArea.height - height, Number.isFinite(bounds?.y) ? bounds.y : workArea.y + workArea.height - height - 24))),
    width, height,
  };
}
module.exports = { DEFAULTS, cleanConfig, parseLink, cleanTimer, fitBounds };

// Place the non-modal settings window beside the pet, falling back above/below on narrow screens.
function settingsBounds(pet, area, dimensions = { width: 380, height: 670 }) {
  const width = Math.min(dimensions.width, area.width), height = Math.min(dimensions.height, area.height);
  const gap = 20;
  const candidates = [
    { x: pet.x - width - gap, y: pet.y },
    { x: pet.x + pet.width + gap, y: pet.y },
    { x: pet.x, y: pet.y - height - gap },
    { x: pet.x, y: pet.y + pet.height + gap },
  ].map(point => ({
    x: Math.max(area.x, Math.min(area.x + area.width - width, point.x)),
    y: Math.max(area.y, Math.min(area.y + area.height - height, point.y)), width, height,
  }));
  const overlap = b => Math.max(0, Math.min(b.x + b.width, pet.x + pet.width) - Math.max(b.x, pet.x)) * Math.max(0, Math.min(b.y + b.height, pet.y + pet.height) - Math.max(b.y, pet.y));
  return candidates.reduce((best, candidate) => overlap(candidate) < overlap(best) ? candidate : best);
}
module.exports.settingsBounds = settingsBounds;

// Anchor the compact speech bubble directly above the pet's head, keeping it inside the active display.
function bubbleBounds(pet, area, width = 340, height = 140) {
  const w = Math.min(width, area.width - 16);
  const h = Math.min(Math.max(68, Math.round(height)), Math.min(420, area.height - 24));
  // Pet's boy sits slightly left of center (~42% across the widget); anchor bubble centered over him.
  const petCenterX = pet.x + Math.round(pet.width * 0.48);
  const x = Math.round(Math.max(area.x + 8, Math.min(area.x + area.width - w - 8, petCenterX - w / 2)));
  // Place directly above the pet's head (top ~12% of the transparent pet canvas is empty headroom).
  const anchorBottom = pet.y + Math.round(pet.height * 0.14);
  let y = anchorBottom - h;
  let placement = 'above';
  if (y < area.y + 8) {
    // Near top of screen: float beside or below the pet instead of clipping off-screen.
    y = Math.min(area.y + area.height - h - 8, pet.y + pet.height - 16);
    placement = 'below';
  }
  return { x, y: Math.round(Math.max(area.y + 8, y)), width: w, height: h, placement };
}
module.exports.bubbleBounds = bubbleBounds;

const DEFAULT_WEB_URL = 'http://localhost:3000';
const PROD_WEB_URL = 'https://lifeos-topaz-chi.vercel.app';

function cleanWebUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.host) return null;
    return parsed.href.replace(/\/$/, '');
  } catch {
    return null;
  }
}

function fitMainBounds(bounds, workArea) {
  const defaultWidth = Math.min(1440, Math.max(960, Math.floor(workArea.width * 0.9)));
  const defaultHeight = Math.min(920, Math.max(680, Math.floor(workArea.height * 0.9)));
  const width = Math.min(workArea.width, Math.max(420, Number.isFinite(bounds?.width) ? Math.round(bounds.width) : defaultWidth));
  const height = Math.min(workArea.height, Math.max(560, Number.isFinite(bounds?.height) ? Math.round(bounds.height) : defaultHeight));
  const defaultX = workArea.x + Math.floor((workArea.width - width) / 2);
  const defaultY = workArea.y + Math.floor((workArea.height - height) / 2);
  const x = Math.round(Math.max(workArea.x, Math.min(workArea.x + workArea.width - width, Number.isFinite(bounds?.x) ? bounds.x : defaultX)));
  const y = Math.round(Math.max(workArea.y, Math.min(workArea.y + workArea.height - height, Number.isFinite(bounds?.y) ? bounds.y : defaultY)));
  return { x, y, width, height };
}

function localDayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function webCompanionToPetTimer(payload, now = Date.now()) {
  if (!payload || typeof payload !== 'object') return null;
  const phase = payload.phase === 'rest' ? 'rest' : payload.phase === 'work' ? 'work' : null;
  if (!phase) return null;
  const statusMap = { idle: 'idle', running: 'running', paused: 'paused', finished: 'completed' };
  const status = statusMap[payload.status];
  if (!status) return null;
  const work = Number.isInteger(payload.workMinutes) && payload.workMinutes >= 1 && payload.workMinutes <= 180 ? payload.workMinutes : DEFAULTS.workMinutes;
  const rest = Number.isInteger(payload.restMinutes) && payload.restMinutes >= 1 && payload.restMinutes <= 180 ? payload.restMinutes : DEFAULTS.restMinutes;
  const durations = { work, rest };
  const total = durations[phase] * 60000;
  let remaining = Number.isFinite(payload.remainingMs) ? Math.max(0, Math.min(total, Math.round(payload.remainingMs))) : total;
  if (status === 'idle' && remaining === 0) remaining = total;
  if (status === 'completed') remaining = 0;
  let deadline = null;
  if (status === 'running') {
    const endsAt = Number.isFinite(payload.endsAt) ? payload.endsAt : now + remaining;
    deadline = Math.min(now + total + 1000, Math.max(now, Math.round(endsAt)));
    remaining = Math.max(0, Math.min(total, deadline - now));
  }
  return cleanTimer({ phase, status, remaining, deadline, durations });
}

function petTimerToWebCompanion(petTimer, meta = {}, now = Date.now()) {
  const cleaned = cleanTimer(petTimer);
  if (!cleaned) return null;
  const statusMap = { idle: 'idle', running: 'running', paused: 'paused', completed: 'finished' };
  const today = localDayKey(now);
  let round = meta.roundDay === today && Number.isInteger(meta.round) && meta.round >= 0 ? meta.round : 0;
  if (cleaned.phase === 'work' && cleaned.status === 'completed' && meta.prevStatus !== 'completed') {
    round += 1;
  }
  const total = cleaned.durations[cleaned.phase] * 60000;
  const remainingMs = cleaned.status === 'idle' && cleaned.remaining >= total ? 0 : cleaned.remaining;
  return {
    timer: {
      phase: cleaned.phase,
      status: statusMap[cleaned.status],
      endsAt: cleaned.status === 'running' ? cleaned.deadline : null,
      remainingMs,
      round,
      roundDay: today,
      updatedAt: now,
    },
    config: {
      workMinutes: cleaned.durations.work,
      restMinutes: cleaned.durations.rest,
    },
  };
}

function cleanTodaySummary(input) {
  if (!input || typeof input !== 'object') return { pendingCount: 0, topTasks: [] };
  const pendingCount = Number.isInteger(input.pendingCount) && input.pendingCount >= 0 ? Math.min(999, input.pendingCount) : 0;
  const topTasks = Array.isArray(input.topTasks)
    ? input.topTasks
        .filter(item => item && typeof item.title === 'string' && item.title.trim())
        .slice(0, 5)
        .map(item => ({ id: typeof item.id === 'string' ? item.id.slice(0, 64) : '', title: item.title.trim().slice(0, 48) }))
    : [];
  return { pendingCount, topTasks };
}

Object.assign(module.exports, {
  DEFAULT_WEB_URL,
  PROD_WEB_URL,
  cleanWebUrl,
  fitMainBounds,
  localDayKey,
  webCompanionToPetTimer,
  petTimerToWebCompanion,
  cleanTodaySummary,
});
