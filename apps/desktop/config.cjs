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
