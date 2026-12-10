/** Wall-clock countdown; independent from animation frames and tab visibility. */
function createCountdown({ now=()=>Date.now(), onComplete=()=>{}, saved=null }={}){
 const durations={work:25,rest:5};
 let phase='work',status='idle',remaining=25*60_000,deadline=null;
 const validMinutes=v=>Number.isInteger(v)&&v>=1&&v<=180;
 if(saved&&['work','rest'].includes(saved.phase)&&['idle','running','paused','completed'].includes(saved.status)){
  for(const name of ['work','rest'])if(validMinutes(saved.durations?.[name]))durations[name]=saved.durations[name];
  phase=saved.phase;
  const total=durations[phase]*60_000;
  if(Number.isFinite(saved.remaining)&&saved.remaining>=0&&saved.remaining<=total){
   remaining=saved.remaining;status=saved.status;
   if(status==='running'){
    if(Number.isFinite(saved.deadline)&&saved.deadline<=now()+total)deadline=saved.deadline;
    else {status='paused';deadline=null;}
   }
  }else remaining=total;
 }
 function tick(){
  if(status==='running'){
   remaining=Math.max(0,Math.min(durations[phase]*60_000,deadline-now()));
   if(remaining===0){status='completed';deadline=null;onComplete(phase);}
  }
 }
 function snapshot(){tick();return {phase,status,remaining,deadline,durations:{...durations},total:durations[phase]*60_000};}
 function reset(){remaining=durations[phase]*60_000;deadline=null;status='idle';return snapshot();}
 return {
  snapshot,reset,
  configureDurations(next){
   const changed=validMinutes(next[phase])&&next[phase]!==durations[phase];
   for(const name of ['work','rest'])if(validMinutes(next[name]))durations[name]=next[name];
   // Applying window settings must not reset an active countdown. Only a changed current duration does.
   if(changed)reset();return snapshot();
  },
  select(next){if(!['work','rest'].includes(next))throw new Error('Invalid timer phase');phase=next;return reset();},
  setMinutes(value){const n=Number(value);if(!validMinutes(n))throw new Error('时长请输入 1～180 的整数分钟');durations[phase]=n;return reset();},
  start(){tick();if(status==='running')return snapshot();if(remaining<=0)remaining=durations[phase]*60_000;deadline=now()+remaining;status='running';return snapshot();},
  pause(){tick();if(status==='running'){status='paused';deadline=null;}return snapshot();},
  hydrate(external){
   if(!external||!['work','rest'].includes(external.phase)||!['idle','running','paused','completed'].includes(external.status))return snapshot();
   for(const name of ['work','rest'])if(validMinutes(external.durations?.[name]))durations[name]=external.durations[name];
   phase=external.phase;
   const total=durations[phase]*60_000;
   status=external.status;
   if(status==='running'&&Number.isFinite(external.deadline)&&external.deadline<=now()+total+1000){
    deadline=external.deadline;
    remaining=Math.max(0,Math.min(total,deadline-now()));
   }else{
    deadline=null;
    remaining=Number.isFinite(external.remaining)?Math.max(0,Math.min(total,external.remaining)):total;
    if(status==='running')status='paused';
   }
   return snapshot();
  },
 };
}

function formatCountdown(milliseconds){
 const seconds=Math.max(0,Math.ceil(milliseconds/1000));
 return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}


window.createCountdown = createCountdown;
window.formatCountdown = formatCountdown;
