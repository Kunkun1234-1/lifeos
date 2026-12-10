const api = window.desktopPet;
const notice = document.querySelector('#message');
let currentTimer = null;
let editingDurations = false;
function report(error) { notice.textContent = error.message || '未能保存，请重试。'; }
function paintClock() {
  const t = currentTimer;
  if (!t) return;
  const remaining = t.status === 'running' ? Math.max(0, t.deadline - Date.now()) : t.remaining;
  const seconds = Math.ceil(remaining / 1000);
  document.querySelector('#clock').textContent = `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;
  document.querySelector('#toggle-timer').textContent = t.status === 'running' && remaining > 0 ? '暂停计时' : t.status === 'paused' ? '继续计时' : '开始计时';
  document.querySelectorAll('.phase button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.control === t.phase)));
}
const sizeInput = document.querySelector('#size');
function paintFill() {
  sizeInput.style.setProperty('--fill', ((sizeInput.value - sizeInput.min) / (sizeInput.max - sizeInput.min) * 100) + '%');
}
function update({config, timer}) {
  sizeInput.value = config.size; paintFill();
  document.querySelector('#size-value').textContent = `${config.size} px`;
  for (const key of ['alwaysOnTop','allWorkspaces','clickThrough','launchAtLogin']) document.getElementById(key).checked = config[key];
  if (!editingDurations) {
    document.querySelector('#work-minutes').value = config.workMinutes;
    document.querySelector('#rest-minutes').value = config.restMinutes;
  }
  currentTimer = timer; paintClock();
}
async function configure(patch) {
  try { await api.configure(patch); notice.textContent = '已保存，桌宠已同步更新。'; }
  catch (error) { report(error); update(await api.read()); }
}
api.onState(update);
api.read().then(update).catch(report);
setInterval(paintClock, 250);
sizeInput.oninput = event => {
  paintFill();
  document.querySelector('#size-value').textContent = `${event.target.value} px`;
  configure({size:Number(event.target.value)});
};
for (const key of ['alwaysOnTop','allWorkspaces','clickThrough','launchAtLogin']) document.getElementById(key).onchange = event => configure({[key]:event.target.checked});
document.querySelector('#durations').oninput = () => { editingDurations = true; };
document.querySelector('#durations').onsubmit = event => {
  event.preventDefault(); editingDurations = false;
  configure({workMinutes:document.querySelector('#work-minutes').valueAsNumber, restMinutes:document.querySelector('#rest-minutes').valueAsNumber});
};
document.querySelectorAll('[data-control]').forEach(button => { button.onclick = () => api.control(button.dataset.control).catch(report); });
document.querySelector('#motion').onchange = event => api.control(event.target.value).catch(report);
document.querySelector('#reset-position').onclick = () => api.resetPosition().catch(report);
document.querySelector('#open-project').onclick = () => api.openProject().catch(report);

document.querySelector('#open-ai').onclick = () => api.openAI('translate').catch(report);
