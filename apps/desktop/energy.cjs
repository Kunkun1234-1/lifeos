const fs = require('node:fs/promises');
const path = require('node:path');
const {execFile} = require('node:child_process');

function connectionCode(raw) {
  return typeof raw === 'string' ? /^lifeos-pet:\/\/connect\/?\?code=([\w-]{43})$/.exec(raw)?.[1] : undefined;
}

function promptFor(snapshot, {start, completed, active, idle, mounted}) {
  if (snapshot.quiet) return;
  const {minute, current: e, overall, top3, todayCore} = snapshot;
  if (completed === 'work') return {kind:'work', action:'stretching', text:'专注结束，起来喝水休息一下吧。这一轮感觉如何？'};
  if (completed === 'rest') return {kind:'rest', action:'wave', text:'休息结束，准备好开始下一轮了吗？'};
  if ((start || mounted) && Math.min(e.mind, e.body) < 25) return {
    kind:'low', action:'stroll', text:`${e.mind <= e.body ? '思维' : '身体'}只剩 ${Math.min(e.mind,e.body)}%，先和小狗散步 15 分钟吧。`,
  };
  if (active) return;
  if (minute >= 1290 && (overall < 45 || !snapshot.coreRemaining)) return {
    kind:'close', action:'sleep', text:`今天完成了 ${todayCore} 项核心任务，写两句反思就收工吧。`,
  };
  if (minute >= 540 && minute < 1080 && e.mind >= 75 && idle >= 1800000 && top3[0]) return {
    kind:'peak', action:'typing', text:`思维 ${e.mind}%，试试专注推进《${(snapshot.active || top3[0]).slice(0,28)}》？`,
  };
}

function createEnergy({app, safeStorage, send, getTimer, dialog}) {
  const origin = app.isPackaged ? 'https://lifeos-api-nine.vercel.app' : 'http://127.0.0.1:4000';
  const filename = path.join(app.getPath('userData'), 'energy-device-v1');
  const helper = app.isPackaged ? path.join(process.resourcesPath,'selection-reader') : path.join(__dirname,'native/bin/selection-reader');
  let token, interval, lastActivity = Date.now(), previous, feedback, sequence = 0;
  const cooldown = new Map();
  async function request(route, body, auth = token) {
    const res = await fetch(origin+'/api/desktop-pet/'+route, {
      method:body ? 'POST':'GET', redirect:'error', signal:AbortSignal.timeout(9000),
      headers:{'Content-Type':'application/json', ...(auth && {Authorization:'Bearer '+auth})},
      body:body && JSON.stringify(body),
    });
    if (res.status === 401 && auth && token === auth) {
      token = null;
      previous = null;
      feedback = null;
      await fs.unlink(filename).catch(()=>{});
    }
    if (!res.ok) throw new Error('Device request failed');
    return res.json();
  }
  function meeting() {
    if (process.platform !== 'darwin') return Promise.resolve(false);
    return new Promise(resolve => execFile(helper,['--meeting'],{timeout:2000},(error,out) => resolve(!!error || out.trim() !== 'no')));
  }
  async function poll(change = {}) {
    if (!token) return;
    const ticket = ++sequence;
    const timer = getTimer();
    const active = timer?.status === 'running' || timer?.status === 'paused';
    if (active || change.completed) lastActivity = Date.now();
    if (change.completed === 'work' && change.deadline) {
      feedback = {deadline:change.deadline, minutes:timer.durations.work};
      await request('feedback', feedback).catch(()=>{});
    }
    const snapshot = await request('snapshot');
    if (ticket !== sequence || !token) return;
    if (snapshot.current.mind < 75 || snapshot.minute < 540 || snapshot.minute >= 1080) lastActivity = Date.now();
    const mounted = previous && snapshot.heavyCount > 0 && snapshot.heavy !== previous.heavy;
    previous = snapshot;
    const notice = promptFor(snapshot, {...change, active, mounted, idle:Date.now()-Math.max(lastActivity,snapshot.lastCompletion || 0)});
    if (!notice || Date.now() < (cooldown.get(notice.kind) || 0) || await meeting()) return;
    if (ticket !== sequence || !token) return;
    if (send(notice) && !change.completed) cooldown.set(notice.kind, Date.now()+5400000);
  }
  const refresh = change => void poll(change).catch(()=>{});
  return {
    async start() {
      interval = setInterval(refresh,60000);
      try {
        const stored = await fs.readFile(filename);
        const {result} = await safeStorage.decryptStringAsync(stored);
        if (!token && /^[\w-]{43}$/.test(result)) { token = result; refresh(); }
      } catch { /* No device paired yet. */ }
    },
    stop() { clearInterval(interval); sequence++; token = null; },
    async connect(code) {
      const choice = await dialog.showMessageBox({type:'question', buttons:['取消','连接'], defaultId:0, cancelId:0,
        message:'连接发起配对的 LifeOS 账户？', detail:'仅在你刚刚从设置页发起连接时继续。桌宠可读取精力、推荐任务和提交专注体感。'});
      if (choice.response !== 1) return;
      if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('安全存储不可用');
      const result = await request('exchange',{code},null);
      if (!/^[\w-]{43}$/.test(result.token)) throw new Error('无效连接');
      const encrypted = await safeStorage.encryptStringAsync(result.token);
      await fs.mkdir(path.dirname(filename),{recursive:true});
      await fs.writeFile(filename+'.tmp',encrypted,{mode:0o600});
      await fs.rename(filename+'.tmp',filename);
      previous = null;
      feedback = null;
      token = result.token;
      refresh();
    },
    transition(before,after) {
      if (!after || (before?.status === after.status && before?.phase === after.phase)) return;
      const completed = before?.status === 'running' && after.status === 'completed' ? after.phase : null;
      refresh({completed,deadline:before?.deadline,start:after.status === 'running' && after.phase === 'work'});
    },
    async feedback(value) {
      if (!token || !feedback || !['great','normal','tired'].includes(value)) return;
      const input = feedback;
      feedback = null;
      await request('feedback',{...input,feedback:value});
    },
  };
}
module.exports = {createEnergy,connectionCode,promptFor};
