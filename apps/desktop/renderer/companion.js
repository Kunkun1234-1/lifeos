/* Fixed-camera 2.5D sprite compositor. Source PNGs remain unmodified. */
const payload=window.COMPANION_ASSETS;
const {easeBetween: easeMotion, gesture: motionGesture, walkingPose: walkAt} = window.petMotion;
const canvas=document.querySelector('#pet');
const ctx=canvas.getContext('2d');
const widget=document.querySelector('#widget');
const SIZE={width:1000,height:780};
const states={
 idle:{label:'安静陪伴',detail:'慢呼吸，偶尔眨眨眼。',duration:0},
 typing:{label:'陪你专注',detail:'小手轻敲键盘，狗狗在身边打盹。',duration:0},
 music:{label:'听歌轻晃',detail:'跟着心里的节拍，轻轻晃一晃。',duration:0},
 gaming:{label:'玩游戏',detail:'握着手柄按键，跟着游戏节奏左右倾身。',duration:0},
 stroll:{label:'和小狗散步',detail:'小狗在前面带路，走到尽头再一起转身。',duration:0},
 stretching:{label:'伸懒腰休息',detail:'闭上眼睛，举起双手慢慢舒展。',duration:0},
 sleep:{label:'一起小憩',detail:'闭上眼睛，把节奏慢下来。',duration:0},
 wave:{label:'和你招手',detail:'抬手打个招呼，然后回到安静陪伴。',duration:4.5},
 reward:{label:'完成一件事',detail:'轻轻雀跃一下，今天又前进了一点。',duration:4.5},
 dog:{label:'小狗撒娇',detail:'小狗轻轻探身，尾巴摇一摇。',duration:4},
};
let mode='idle',elapsed=0,time=0,paused=false,last=0,assets={},ready=false,auto=false;
let strength=1,autoElapsed=0,timerLastPaint=0,needsRender=true;
const timerKey='lifeos.desktop-companion.timer.v1';
let savedTimer=null;
try{savedTimer=JSON.parse(localStorage.getItem(timerKey)||'null');}catch{}
let timerNotice='设置好时间，我们一起慢慢来。';
let timerCompletionPending=null;
let rewardToast='';
let rewardToastHandle=null;
const countdown=createCountdown({saved:savedTimer,onComplete:phase=>{timerCompletionPending=phase;}});
function persistTimer(){const state=countdown.snapshot();try{localStorage.setItem(timerKey,JSON.stringify(state));}catch{}window.desktopPet?.saveTimer(state).catch(console.error);}
function timerUI(){
 const s=countdown.snapshot(),isWork=s.phase==='work';
 if(timerCompletionPending){
  const completed=timerCompletionPending;timerCompletionPending=null;
  timerNotice=completed==='work'?'工作时间到，休息一下吧。':'休息结束，准备好再开始。';
  auto=false;document.querySelector('#auto').checked=false;
  if(ready){paused=reduced;play(completed==='work'?'reward':'wave');}
  const bell=document.querySelector('#clock');bell.classList.remove('ringing');void bell.offsetWidth;bell.classList.add('ringing');
  persistTimer();
 }
 const label=isWork?'工作':'休息';
 if(s.status==='completed')timerNotice=isWork?'工作时间到，休息一下吧。':'休息结束，准备好再开始。';
 const clockText=formatCountdown(s.remaining);
 document.querySelector('#countdown').textContent=clockText;
 document.querySelector('#timer-label').textContent=label;
 document.querySelector('#timer-message').textContent=timerNotice;
 document.querySelector('#timer-start').textContent=s.status==='running'?'暂停计时':s.status==='paused'?'继续计时':s.status==='completed'?'再来一轮':'开始计时';
 const clock=document.querySelector('#clock');clock.dataset.phase=s.phase;clock.dataset.status=s.status;
 const statusText=({idle:'待开始',running:'进行中',paused:'已暂停',completed:'时间到'}[s.status]);
 clock.setAttribute('aria-label',label+'倒计时 '+clockText+' '+statusText);
 document.querySelector('#clock-start').setAttribute('aria-label',document.querySelector('#timer-start').textContent);
 document.querySelector('#clock-start').title=document.querySelector('#timer-start').textContent;
 document.querySelector('#clock-phase').title=label+' · '+statusText+'，点击切换工作/休息';
 document.querySelector('#clock-announcement').textContent=rewardToast||(s.status==='completed'?timerNotice:'');
 document.querySelector('#timer-progress').style.transform='scaleX('+(1-s.remaining/s.total)+')';
 for(const button of document.querySelectorAll('[data-phase]'))if(button.tagName==='BUTTON')button.setAttribute('aria-pressed',String(button.dataset.phase===s.phase));
 window.companionPreview.timer={...s,display:clockText};
}
window.__petApplyExternalTimer=external=>{
 if(!external)return;
 const prev=countdown.snapshot();
 const next=countdown.hydrate(external);
 try{localStorage.setItem(timerKey,JSON.stringify(next));}catch{}
 const field=document.querySelector('#timer-minutes');
 if(field&&document.activeElement!==field)field.value=next.durations[next.phase];
 if(next.status==='running'&&(prev.status!=='running'||prev.phase!==next.phase)){
  timerNotice=next.phase==='work'?'专心做一件事，我陪着你。':'放松一下，计时交给我。';
  if(ready){auto=false;document.querySelector('#auto').checked=false;paused=reduced;play(next.phase==='work'?'typing':'sleep');}
 }else if(next.status==='paused'&&prev.status==='running'){
  timerNotice='已暂停，随时可以继续。';
 }else if(next.status==='completed'&&prev.status!=='completed'){
  timerNotice=next.phase==='work'?'工作时间到，休息一下吧。':'休息结束，准备好再开始。';
  if(ready){paused=reduced;play(next.phase==='work'?'reward':'wave');}
 }else if(next.status==='idle'&&prev.status!=='idle'){
  timerNotice='已重置到设定时长。';
 }
 timerUI();
};
window.__petCelebrate=info=>{
 const parts=[];
 if(info&&typeof info.label==='string'&&info.label.trim())parts.push(info.label.trim().slice(0,22));
 if(info&&Number.isFinite(info.xp)&&info.xp>0)parts.push('+'+Math.round(info.xp)+' XP');
 if(info&&Number.isFinite(info.gold)&&info.gold>0)parts.push('+'+Math.round(info.gold)+' G');
 rewardToast=parts.length?parts.join(' · '):'太棒了！又前进了一步';
 clearTimeout(rewardToastHandle);
 rewardToastHandle=setTimeout(()=>{rewardToast='';timerUI();},4500);
 if(ready){auto=false;document.querySelector('#auto').checked=false;paused=reduced;play('reward');}
 timerUI();
};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
paused=reduced;
// Irregular but deterministic blink schedule; every third blink is a double.
const blinkTimes=[];let blinkPeriod=2.5;
{let a=0;for(const gap of [3.6,5.4,4.2,6.3,3.8,5.0,4.6,3.3,5.9,4.4]){a+=gap;blinkTimes.push(a);}blinkPeriod+=a;}
function blinking(t){
 const local=t%blinkPeriod;
 for(let i=0;i<blinkTimes.length;i++){
  const s=blinkTimes[i];
  if(local>=s&&local<s+.15)return true;
  if(i%3===2&&local>=s+.24&&local<s+.37)return true;
 }
 return false;
}
// Squash-and-stretch impulse after a click: a decaying spring lasting ~.8 s.
let pokeBoyAt=-1,pokeDogAt=-1;
const poke=t=>t<0||time-t>.8?0:Math.exp(-(time-t)*7)*Math.sin((time-t)*20);
// Pick up the whole stage a little while it is dragged across the desktop.
const stage=document.querySelector('#stage');
let lift=0,liftV=0,liftTarget=0,tilt=0,tiltV=0,dragVX=0,stageTransform='none';
function stageSpring(dt){
 if(reduced){if(stageTransform){stageTransform='';stage.style.transform='';}return;}
 const pressed=liftTarget>0;
 const k=pressed?160:120,c=pressed?18:11.5;
 liftV+=((liftTarget-lift)*k-liftV*c)*dt;lift+=liftV*dt;
 const tiltTarget=pressed?Math.max(-.035,Math.min(.035,dragVX*3e-5)):0;
 tiltV+=((tiltTarget-tilt)*120-tiltV*14)*dt;tilt+=tiltV*dt;
 const settled=liftTarget===0&&Math.abs(lift)<.001&&Math.abs(liftV)<.001&&Math.abs(tilt)<.0005&&Math.abs(tiltV)<.0005;
 const transform=settled?'none':`translateY(${(-6*lift).toFixed(3)}px) scale(${(1+.022*lift).toFixed(4)}) rotate(${tilt.toFixed(4)}rad)`;
 if(transform!==stageTransform){stageTransform=transform;stage.style.transform=transform;}
}
function ui(){
 needsRender=true;
 const state=states[mode];
 document.querySelector('#title').textContent=state.label;
 document.querySelector('#detail').textContent=state.detail;
 document.querySelectorAll('[data-action]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.action===mode)));
 document.querySelector('#pause').textContent=paused?'继续动作':'暂停动作';
 window.companionPreview.state=mode;window.companionPreview.paused=paused;
}
let outgoingFrame = null;
let transitionStart = 0;
let outgoingClock = null;
let clockAnchor = null;
const CROSSFADE = .38;
function play(next) {
 if (!Object.hasOwn(states, next)) return;
 if (rigReady && RIG_MODES.has(mode) && RIG_MODES.has(next)) {
  // Same rig on both sides: blend poses instead of crossfading pixels.
  poseFromBoy = lastBoyPose; poseFromDog = lastDogPose; poseBlendStart = time;
  outgoingFrame = null;
 } else if (ready && !paused && !reduced && canvas.width && clockAnchor) {
  outgoingFrame ??= document.createElement('canvas');
  outgoingFrame.width = canvas.width;
  outgoingFrame.height = canvas.height;
  outgoingFrame.getContext('2d').drawImage(canvas, 0, 0);
  transitionStart = time;
  outgoingClock = {...clockAnchor};
 } else {
  outgoingFrame = null;
 }
 mode = next; elapsed = 0; autoElapsed = 0;
 ui();
}
window.companionPreview={ready:false,state:mode,paused,play,
 freeze:t=>{freezeAt=t;poseFromBoy=null;poseFromDog=null;},
 // Sample the pose functions at an exact time without disturbing playback.
 sample:t=>{const ot=time,oe=elapsed;time=elapsed=t;const p={boy:boyPose(1,1),dog:dogPose(1,1)};time=ot;elapsed=oe;return p;}};
document.querySelector('#timer-minutes').value=countdown.snapshot().durations[countdown.snapshot().phase];
for(const button of document.querySelectorAll('button[data-phase]'))button.onclick=()=>{
 if(countdown.snapshot().phase===button.dataset.phase)return;
 const s=countdown.select(button.dataset.phase);
 document.querySelector('#timer-minutes').value=s.durations[s.phase];
 timerNotice=s.phase==='work'?'工作倒计时已准备好。':'休息倒计时已准备好。';
 play(s.phase==='work'?'typing':'sleep');persistTimer();timerUI();
};
document.querySelector('#timer-minutes').onchange=e=>{
 try{countdown.setMinutes(e.target.value);timerNotice='时长已更新，点击开始计时。';e.target.setCustomValidity('');persistTimer();}
 catch(error){e.target.setCustomValidity(error.message);e.target.reportValidity();}
 timerUI();
};
document.querySelector('#timer-minutes').oninput=e=>e.target.setCustomValidity('');
document.querySelector('#timer-start').onclick=()=>{
 const field=document.querySelector('#timer-minutes');
 if(!field.checkValidity()){document.querySelector('#settings').showModal();field.reportValidity();return;}
 const configured=countdown.snapshot();
 if(Number(field.value)!==configured.durations[configured.phase])countdown.setMinutes(field.value);
 const before=countdown.snapshot();
 if(before.status==='running'){countdown.pause();timerNotice='已暂停，随时可以继续。';}
 else{
  const s=countdown.start();timerNotice=s.phase==='work'?'专心做一件事，我陪着你。':'放松一下，计时交给我。';
  auto=false;document.querySelector('#auto').checked=false;paused=reduced;play(s.phase==='work'?'typing':'sleep');
 }
 persistTimer();timerUI();
};
document.querySelector('#timer-reset').onclick=()=>{countdown.reset();timerNotice='已重置到设定时长。';persistTimer();timerUI();};
document.querySelector('#clock-art').src=payload['timer-shell'];
document.querySelector('#clock-start').onclick=()=>document.querySelector('#timer-start').click();
document.querySelector('#clock-reset').onclick=()=>document.querySelector('#timer-reset').click();
document.querySelector('#clock-phase').onclick=()=>document.querySelector('button[data-phase="'+(countdown.snapshot().phase==='work'?'rest':'work')+'"]').click();
const settings=document.querySelector('#settings');
document.querySelector('#settings-open').onclick=()=>settings.showModal();
document.querySelector('#settings-close').onclick=()=>settings.close();
document.querySelector('#export-close').onclick=()=>document.querySelector('#export-dialog').close();
let savedSize=560;
try{const n=Number(localStorage.getItem('lifeos.desktop-companion.size.v1'));if(n>=320&&n<=800)savedSize=n;}catch{}
function setSize(value){
 document.documentElement.style.setProperty('--widget-size',value+'px');
 document.querySelector('#widget-size').value=value;document.querySelector('#size-label').textContent=value;
 needsRender=true;clampPosition();
}
function clampPosition(){
 if(widget.style.transform!=='none')return;
 const r=widget.getBoundingClientRect();
 widget.style.left=Math.max(0,Math.min(innerWidth-r.width,r.left))+'px';
 widget.style.top=Math.max(0,Math.min(innerHeight-r.height,r.top))+'px';
}
addEventListener('resize',()=>{clampPosition();needsRender=true;});
setSize(savedSize);
document.querySelector('#widget-size').oninput=e=>{setSize(e.target.value);try{localStorage.setItem('lifeos.desktop-companion.size.v1',e.target.value);}catch{}};
for(const [id,state] of Object.entries(states)){
 const b=document.createElement('button');b.dataset.action=id;b.disabled=true;
 b.innerHTML=`<span>${state.label}</span><small>${state.duration?'轻互动':'循环陪伴'}</small>`;
 b.onclick=()=>play(id);document.querySelector('#actions').append(b);
}
function load(name,src){return new Promise((resolve,reject)=>{
 const im=new Image();im.onload=()=>{
  if (name.startsWith('turn-')) {
   resolve([name, {im, x:0, y:0, w:im.width, h:im.height}]);
   return;
  }
  // Calculate alpha bounds without writing, cropping or altering the supplied PNG.
  const scratch=document.createElement('canvas');scratch.width=im.width;scratch.height=im.height;
  const sc=scratch.getContext('2d',{willReadFrequently:true});sc.drawImage(im,0,0);
  const p=sc.getImageData(0,0,im.width,im.height).data;
  let x0=im.width,y0=im.height,x1=0,y1=0;
  for(let y=0;y<im.height;y++)for(let x=0;x<im.width;x++)if(p[(y*im.width+x)*4+3]>30){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  if(x1<=x0||y1<=y0){reject(new Error(name+' 是空图层'));return;}
  let source = im;
  const padded = ['stretch', 'gamer', 'trotting-dog'].includes(name);
  const gutter = padded ? Math.ceil(im.width * .12) : 0;
  if (gutter) {
   source = document.createElement('canvas');
   source.width = im.width + gutter * 2; source.height = im.height + gutter * 2;
   source.getContext('2d').drawImage(im, gutter, gutter);
  }
  resolve([name,{im:source,x:x0+gutter,y:y0+gutter,w:x1-x0+1,h:y1-y0+1}]);
 };im.onerror=()=>reject(new Error(name+' 加载失败'));im.src=src;
});}
function draw(name,x,bottom,width,{angle=0,scaleY=1,alpha=1,offsetY=0,deform=null}={}){
 const a=assets[name];if(!a)return;
 // Boy pose PNGs share the same canvas registration; a raised hand must not rescale the head.
 const basis=name.startsWith('boy')?assets.boy:a;
 const ratio=width/basis.w,k=basis.im.width/a.im.width;
 const dx=-width/2-basis.x*ratio,dy=-(basis.y+basis.h)*ratio;
 ctx.save();ctx.globalAlpha*=alpha;ctx.translate(x+width/2,bottom+offsetY);ctx.rotate(angle);ctx.scale(1,scaleY);
 const sprite=deform?window.warpSprite(a.im,deform,basis,ratio,k):a.im;
 ctx.drawImage(sprite,dx,dy,a.im.width*k*ratio,a.im.height*k*ratio);
 ctx.restore();
}
function glyph(text,x,y,size,alpha,color){
 ctx.save();ctx.globalAlpha*=alpha;ctx.font=size+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.lineJoin='round';ctx.lineWidth=Math.max(5,size*.19);ctx.strokeStyle='#fff7ea';ctx.strokeText(text,x,y);
 ctx.fillStyle=color;ctx.fillText(text,x,y);ctx.restore();
}
// One cycle per item: rise ~70px with a gentle sway, scale in, fade out.
function floaters(items,alphaScale){
 for(const p of items){
  const phase=(time*p.rate+p.offset)%1;
  const alpha=easeMotion(phase,0,.15)*(1-easeMotion(phase,.7,1))*alphaScale;
  if(alpha<=0)continue;
  const x=p.x+Math.sin(phase*6.283+p.sway)*7+(p.driftX||0)*phase;
  const y=p.y-phase*(p.rise||70);
  const size=(p.size+phase*(p.grow||0))*(.6+.4*easeMotion(phase,0,.15));
  glyph(p.g,x,y,size,alpha,p.color);
 }
}
// Mirror each sprite about its own center so turning never swaps their positions.
const clockElement = document.querySelector('#clock');
function placeClock(centerX, bottom) {
 if (outgoingFrame && outgoingClock) {
  const mix = easeMotion(time - transitionStart, 0, CROSSFADE);
  centerX = outgoingClock.centerX + (centerX - outgoingClock.centerX) * mix;
  bottom = outgoingClock.bottom + (bottom - outgoingClock.bottom) * mix;
 }
 clockAnchor = {centerX, bottom};
 const center = (centerX / SIZE.width * 100).toFixed(3) + '%';
 const base = (bottom / SIZE.height * 100).toFixed(3) + '%';
 if (clockElement.style.getPropertyValue('--clock-center') !== center) clockElement.style.setProperty('--clock-center', center);
 if (clockElement.style.getPropertyValue('--clock-base') !== base) clockElement.style.setProperty('--clock-base', base);
}
// Solve a part rotation that places a pivot-relative point (dx,dy) at the
// horizontal offset fx: x(r) = dx*cos(r) - dy*sin(r) = R*cos(th+r), so
// r = ±acos(fx/R) - th; pick the branch nearer 0 for continuity.
const solveRot = (dx, dy, fx) => {
 const R = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
 const a = Math.acos(Math.max(-1, Math.min(1, fx / R)));
 const r1 = a - th, r2 = -a - th;
 return Math.abs(r1) < Math.abs(r2) ? r1 : r2;
};
// Stroll rig poses. Offsets are in source pixels: the walker art is 1.8x the
// old 257x400 logical space the walk cycle maths was written in.
function walkerPose(pose) {
 const beat = pose.steps * Math.PI;
 const swing = Math.sin(beat) * pose.speed * strength;
 const lift = pose.speed * strength;
 const settle = 3.6 * (1 - Math.cos(beat * 2)) * lift;
 // Stance/swing cycle: during the stance fraction of each step the planted
 // foot's offset shrinks at exactly the body's travel rate (one step = 65
 // canvas px = 102 src px at ratio .637), so the foot doesn't skate.
 // During the swing fraction it arcs forward to the next plant point.
 const STEP = 65 / .637;
 // The planted foot's world x is position + dx*cos(r) - dy*sin(r); solveRot
 // puts the contact exactly at the wanted offset fx (zero slip in stance).
 const legCycle = (ph, dx, dy) => {
  const u = ph - Math.floor(ph);
  let fx, fy;
  if (u < .6) { fx = 42 - STEP * u; fy = 0; }          // planted: cancels travel
  else { const q = (u - .6) / .4, q2 = q * q, q3 = q2 * q;
   // Hermite swing: position −20→42 with slope −STEP at BOTH ends, so the
   // foot touches down and lifts off already moving at ground speed — a
   // near-ground foot then has zero world slip, like real gait.
   fx = (42 - STEP * .6) * (2 * q3 - 3 * q2 + 1) - STEP * .4 * (q3 - 2 * q2 + q) + 42 * (-2 * q3 + 3 * q2) - STEP * .4 * (q3 - q2);
   fy = 26 * Math.sin(Math.PI * Math.max(0, Math.min((q - .1) / .8, 1))); }
  return [solveRot(dx, dy, fx) * strength, fy * strength];
 };
 const [rNear, fNear] = legCycle(pose.steps, 84, 157), [rFar, fFar] = legCycle(pose.steps + .5, -61, 155);
 const lyFar = -(settle + fFar), lyNear = -(settle + fNear + 2);
 // Ground constraint: the lower foot's lowest point stays on the ground line
 // (src y 720). Foot bottoms measured from the leg part bitmaps relative to
 // their hip pivots (202,562)/(239,562).
 const fy = (rot, ly, dx, dy) => 562 + dx * Math.sin(rot) + dy * Math.cos(rot) + ly;
 const low = Math.max(fy(rFar, lyFar, -61, 155), fy(rNear, lyNear, 84, 157));
 const sink = Math.max(-10, Math.min(10, 720 - low));
 const P = {};
 P.torso = {y: settle + sink, rot: .009 * swing};
 P.legFar = {rot: rFar, y: lyFar};
 P.legNear = {rot: rNear, y: lyNear};
 P.armFar = {rot: .22 * swing, y: -settle * .5};
 P.armNear = {rot: -.22 * swing, y: -settle * .5};
 P.head = {y: -3.6 * lift * Math.sin(beat - .45), rot: .012 * swing};
 return P;
}
function trotDogPose(pose) {
 const phase = pose.steps * Math.PI * 1.5;
 const swing = Math.sin(phase) * pose.speed * strength;
 const lift = pose.speed * strength;
 const P = {};
 P.body = {rot: swing * .02, y: -8 * Math.sin(phase) ** 2 * lift};
 P.head = {rot: swing * .045, y: -5 * Math.abs(Math.sin(phase - .3)) * lift};
 P.earL = {rot: .18 * Math.sin(phase - .7) * lift};
 P.earR = {rot: -.18 * Math.sin(phase - .7) * lift};
 P.tail = {rot: (.2 * Math.sin(phase * 1.2 - .4) + .05 * Math.sin(time * 1.4)) * lift};
 // Same stance/swing cycle as the walker (one step = 65 canvas px = 170 src
 // px at ratio .383): the planted foot cancels the body's travel exactly.
 // Leg cycles run at 1.5x the body step, so each leg cycle spans STEP/1.5
 // src px of travel and the planted foot cancels that.
 const STEP = 65 / .383, CADENCE = 1.5, LEG_TRAVEL = STEP / CADENCE;
 const legCycle = (ph, dx, dy, liftAmp) => {
  const u = ph - Math.floor(ph);
  let fx, fy;
  if (u < .6) { fx = 45 - LEG_TRAVEL * u; fy = 0; }
  else { const q = (u - .6) / .4;
   const q2 = q * q, q3 = q2 * q;
   fx = (45 - LEG_TRAVEL * .6) * (2 * q3 - 3 * q2 + 1) - LEG_TRAVEL * .4 * (q3 - 2 * q2 + q) + 45 * (-2 * q3 + 3 * q2) - LEG_TRAVEL * .4 * (q3 - q2);
   fy = liftAmp * Math.sin(Math.PI * Math.max(0, Math.min((q - .1) / .8, 1))); }
  return [solveRot(dx, dy, fx) * strength, fy * strength];
 };
 // Trot cadence: 1.5 leg cycles per body step (was steps*PI*1.5 rad).
 const [rFront, fFront] = legCycle(pose.steps * 1.5, 61, 101, 30), [rBack, fBack] = legCycle(pose.steps * 1.5 + .5, 53, 106, 50);
 const lyFront = -fFront + 10, lyBack = -fBack;
 // Same ground constraint as the walker: lowest foot on the ground (y 522),
 // foot offsets measured from the leg bitmaps relative to their pivots.
 const fy = (rot, ly, py, dx, dy) => py + dx * Math.sin(rot) + dy * Math.cos(rot) + ly;
 const low = Math.max(fy(rFront, lyFront, 365, 61, 101), fy(rBack, lyBack, 400, 53, 106));
 const sink = Math.max(-6, Math.min(6, 522 - low));
 P.body.y += sink;
 P.legFront = {rot: rFront, y: lyFront};
 P.legBack = {rot: rBack, y: lyBack};
 return P;
}

function drawStroll() {
 const boy = walkAt(elapsed, .16);
 const dog = walkAt(elapsed);
 const dogArt = assets['trotting-dog'];
 placeClock(510 + dog.position, 558 - 220 * dogArt.h / dogArt.w - 34);
 // Turn = squash-flip, not the ghosted transition frames: the side rig squashes
 // to a sliver with a hop, the sheet's clean front frame pops in, then the rig
 // un-squashes already mirrored. Frames 0/8/16 are the only clean cells
 // (~2.5% semi-alpha vs ~20% on the ghosted frames), so frame 8 is the front.
 function facing(pose, center, turnSheet, paint) {
  ctx.save();
  ctx.translate(center + pose.position, 0);
  const turned = pose.turn > .5;
  if (pose.turn > 0 && pose.turn < 1) {
   const progress = pose.direction > 0 ? pose.turn : 1 - pose.turn;
   if (progress < .42) {
    const q = progress / .42;
    ctx.save();
    ctx.translate(0, -6 * Math.sin(q * Math.PI));
    ctx.scale(pose.direction * (1 - .5 * easeMotion(q, 0, 1)), 1);
    paint();
    ctx.restore();
   } else if (progress < .62) {
    const q = (progress - .42) / .2;
    const sheet = assets[turnSheet].im;
    const width = sheet.width / 9, height = sheet.height / 2;
    ctx.save();
    ctx.scale(.5 + .5 * easeMotion(q, 0, 1), 1 + .06 * Math.sin(q * Math.PI));
    ctx.translate(0, -6 * Math.sin(q * Math.PI));
    ctx.drawImage(sheet, 8 * width, 0, width, height, -width / 2, 40, width, height);
    ctx.restore();
   } else {
    const q = (progress - .62) / .38;
    ctx.save();
    ctx.translate(0, -4 * Math.sin(q * Math.PI));
    ctx.scale(-pose.direction * (.5 + .5 * easeMotion(q, 0, 1)), 1);
    paint();
    ctx.restore();
   }
  } else {
   ctx.scale(turned ? -pose.direction : pose.direction, 1);
   paint();
  }
  ctx.restore();
 }
 facing(boy, 212.5, 'turn-walker', () => {
  if (rigReady) rig.draw(ctx, 'walker', walkerPose(boy),
   {x: -147.5, bottom: 540, width: 295, basis: rig.chars.walker.bounds});
  else draw('walker', -147.5, 540, 295);
 });
 facing(dog, 510, 'turn-dog', () => {
  if (rigReady) rig.draw(ctx, 'trotDog', trotDogPose(dog),
   {x: -110, bottom: 558, width: 220, basis: rig.chars.trotDog.bounds});
  else draw('trotting-dog', -110, 558, 220);
 });
}

/* --- Cut-out rig: desk modes animate parts around pivots instead of mesh warps. --- */
const rig=window.petRig||null;
let rigReady=false;
const RIG_MODES=new Set(['idle','typing','music','sleep','wave','reward','dog']);
let lastBoyPose=null,lastDogPose=null,poseFromBoy=null,poseFromDog=null,poseBlendStart=-1;
const POSE_BLEND=.35;
let pointer=null; // canvas-space pointer drives the gaze while hovering
let freezeAt=null; // test hook: pin time/elapsed to an exact value
// Deterministic pseudo-random for saccades and keystrokes (stable across frames).
function hash(n){const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);}
const GAZE_POINTS=[[0,0],[3,0],[-3,0],[0,-2],[2,-1],[-2,-1],[0,0],[2,1]];
function gazeTarget(){
 if(pointer)return[Math.max(-4,Math.min(4,(pointer.x-357)/55)),Math.max(-3,Math.min(3,(pointer.y-300)/55))];
 return GAZE_POINTS[Math.floor(hash(Math.floor(time/2.1))*GAZE_POINTS.length)];
}
// Typing: bursts of 3-7 alternating-hand keystrokes separated by short pauses.
const KEY_PERIOD=14.2,keyTimes=[];
{let t=.4,hand=0;while(t<KEY_PERIOD){const burst=3+Math.floor(hash(t*7.3)*5);for(let i=0;i<burst&&t<KEY_PERIOD;i++){keyTimes.push({t,hand});hand=1-hand;t+=.16+hash(t*13.7)*.14;}t+=.45+hash(t*17.1)*.8;}}
function keyPress(hand){
 let m=0;const local=time%KEY_PERIOD;
 for(const k of keyTimes){if(k.hand!==hand)continue;const d=local-k.t;if(d>=0&&d<.18){const v=Math.sin(Math.PI*d/.18);if(v>m)m=v;}}
 return m;
}
// Keystroke travel in source px: a small lift off the key, then a fast strike
// and rebound. ~24 src px reads as a real press at the default window size.
function pressY(hand){
 let y=0;const local=time%KEY_PERIOD;
 for(const k of keyTimes){if(k.hand!==hand)continue;const d=local-k.t;
  if(d<0||d>=.22)continue;
  const v=d<.05?-7*(d/.05):d<.13?-7+31*((d-.05)/.08):24*(1-(d-.13)/.09);
  if(Math.abs(v)>Math.abs(y))y=v;
 }
 return y;
}
// Blink envelope: 0..1 with ~50 ms edges, same deterministic schedule as blinking().
function blinkAmt(t){
 const local=t%blinkPeriod;let m=0;
 const env=(s,e)=>{if(local<s||local>e)return 0;return Math.min(1,Math.min(local-s,e-local)/.05);};
 for(let i=0;i<blinkTimes.length;i++){const s=blinkTimes[i];m=Math.max(m,env(s,s+.17));if(i%3===2)m=Math.max(m,env(s+.24,s+.40));}
 return m;
}
function boyPose(amp,intro){
 const breathe=Math.sin(time*.95)*amp;
 const boyPoke=poke(pokeBoyAt),boySquash=1-.035*boyPoke;
 let closed=blinkAmt(time);
 let [gx,gy]=gazeTarget();
 const P={body:{sy:(1+breathe*.004)*boySquash,y:3*boyPoke}};
 let headRot=Math.sin(time*.45)*.005*amp,headY=-breathe*1.5;
 if(mode==='typing'){
  const nod=motionGesture(time%6.7,4.2,4.45,4.9,5.3);
  headRot+=nod*.02*amp;headY+=nod*14*amp;
  if(!pointer){gx=1.5;gy=1.5;}
  P.handL={rot:-.02-.09*keyPress(0)*amp,y:pressY(0)*amp};
  P.handR={rot:.02+.09*keyPress(1)*amp,y:pressY(1)*amp};
 }
 if(mode==='music'){
  const beat=Math.sin(time*10.47);
  P.body.rot=Math.sin((time-.3)*10.47)*.008*amp;
  headRot+=beat*.065*amp;headY-=8*Math.abs(Math.sin(time*5.24))*amp;
  closed=Math.max(closed,motionGesture(time%9.7,4,4.15,5.6,5.8));
 }
 if(mode==='sleep'){
  closed=1;
  headRot+=.05*intro;headY+=14*intro;
  P.body.sy=(1+Math.sin(time*.65)*.006*amp)*boySquash;
  const jerk=motionGesture(time%8.3,6.9,7.05,7.5,7.9);
  headRot-=.045*jerk*intro;headY-=13*jerk*intro;
 }
 if(mode==='wave'){
  const antic=motionGesture(elapsed,0,.05,.12,.35);
  const up=easeMotion(elapsed,.12,.6),down=easeMotion(elapsed,3.5,3.95);
  const raise=up-down,w=motionGesture(elapsed,.6,.68,3.3,3.45);
  const wrist=Math.sin((elapsed-.6)*6.98)*w*strength;
  const armRot=.95-1.1*up+1.1*down-.09*wrist;
  // Hard swap: semi-alpha arms ghost against each other, and rotations above
  // ~.2 swing the hand across the face. The raised arm only appears once it
  // has rotated clear of the head; handL lifts off the keys until the cut.
  const raised=raise>0&&armRot<.2?1:0;
  const lift=raise>0?Math.min(up/.6,1):0;
  P.body.rot=-.03*antic*strength;
  P.armRaised={alpha:raised,rot:armRot};
  P.handRaised={alpha:raised,rot:.31*wrist};
  P.sleeveWave={alpha:raised};
  P.handL={alpha:1-raised,y:-22*lift*(1-raised),rot:-.1*lift*(1-raised)};
  P.boyRim={alpha:1-raised};
  headRot-=.05*raised;gx=-1;gy=-1;
 }
 if(mode==='reward'){
  const crouch=motionGesture(elapsed,.12,.43,.48,.70);
  const jump=motionGesture(elapsed,.48,.78,.81,1.14);
  const land=motionGesture(elapsed,1.04,1.22,1.26,1.61);
  const pump=motionGesture(elapsed,.55,.7,1.25,1.5);
  // Hard swap like the wave; reuse the raised-hand pose with a small pump
  // oscillation (rot -.9 rendered as a handless beige block). The body part
  // contains the laptop, so the jump is expressed with head and squash only.
  const raised=pump>.15?1:0;
  P.body.sy=(1-.05*crouch+.045*jump-.035*land)*boySquash;
  P.body.y=-2*jump*strength+3*boyPoke;
  P.armRaised={alpha:raised,rot:-.12-.1*Math.sin(elapsed*9)*raised};
  P.handRaised={alpha:raised,rot:.2*Math.sin(elapsed*9+1)*raised};
  P.sleeveWave={alpha:raised};
  P.handL={alpha:1-raised,y:-16*pump*(1-raised)};
  P.boyRim={alpha:1-raised};
  headRot-=.045*jump;headY-=14*jump;gy=-2;
 }
 if(mode==='dog'){
  const env=Math.sin(Math.PI*Math.min(elapsed/states.dog.duration,1))**2;
  headRot+=.025*env*strength;if(!pointer){gx=3;gy=0;}
 }
 P.head={rot:headRot,y:headY};
 const eyeAlpha=closed>.5?0:1;
 P.eyeL={x:gx,y:gy,sy:1-.9*closed,alpha:eyeAlpha};
 P.eyeR={x:gx,y:gy,sy:1-.9*closed,alpha:eyeAlpha};
 P.eyesClosed={alpha:closed};
 return P;
}
// Gaming: the pad steers in irregular bursts, hands mash small dips, the body
// and head lean after it, and a "win" bounce lands about every 6 s.
function gamerPose(amp){
 const breathe=Math.sin(time*.95)*amp;
 const boyPoke=poke(pokeBoyAt),boySquash=1-.035*boyPoke;
 const closed=blinkAmt(time);
 let [gx,gy]=gazeTarget();
 const sequence=elapsed%4.4;
 const steer=motionGesture(sequence,0,.85,1.8,2.7);
 const steerLag=motionGesture((sequence-.3+4.4)%4.4,0,.85,1.8,2.7);
 const left=motionGesture(sequence,.92,1.01,1.05,1.23)+motionGesture(sequence,1.36,1.46,1.52,1.75);
 const right=motionGesture(sequence,1.15,1.24,1.28,1.50)+motionGesture(sequence,2.24,2.38,2.44,2.73);
 const mash=left+right;
 const win=motionGesture(elapsed%6.2,5.5,5.68,5.92,6.1);
 const P={};
 // The body part contains the laptop/desk items, so the win bounce lives in
 // the head and the pad; the body only squashes.
 P.body={rot:-.012*steerLag*strength,sy:(1+breathe*.004)*boySquash-.06*win,y:3*boyPoke-2*win*strength};
 P.pad={rot:(.105*steer+.03*Math.sin(time*2.9))*strength,y:3*mash*strength-14*win};
 P.head={rot:.07*steerLag*strength+Math.sin(time*.45)*.005*amp-.05*win,y:-breathe*1.5-14*win*strength};
 const eyeAlpha=closed>.5?0:1;
 P.eyeL={x:gx,y:gy,sy:1-.9*closed,alpha:eyeAlpha};
 P.eyeR={x:gx,y:gy,sy:1-.9*closed,alpha:eyeAlpha};
 return P;
}
// Stretching: arms start lowered, reach with a small anticipation dip, hold
// overhead swaying with the body leaning and the head tilted, then relax.
function stretchPose(amp){
 const breathe=Math.sin(time*.95)*amp;
 const boyPoke=poke(pokeBoyAt),boySquash=1-.035*boyPoke;
 const phase=elapsed%7.8;
 const reach=motionGesture(phase,.45,2.1,4.2,6.35)*strength;
 const antic=motionGesture(phase,0,.22,.4,.95)*strength;
 const swayOsc=Math.sin(phase*1.55);
 // Arms never lower: the art has no hair/background behind the raised arms,
 // so motion stays within ~10 degrees of the overhead pose. The body carries
 // the stretch: a small anticipation dip, then a tall reach with a side lean.
 const P={};
 P.armL={rot:(-.02*antic+.045*swayOsc)*reach,y:3*boyPoke-2*reach};
 P.armR={rot:(.02*antic-.045*swayOsc)*reach,y:3*boyPoke-2*reach};
 P.body={rot:.07*swayOsc*reach,sy:(.99+reach*.04+breathe*.003-.012*antic)*boySquash,y:3*boyPoke-4*reach*strength+2*antic};
 P.head={rot:.05*swayOsc*reach-.02*reach,y:-breathe*1.5-4*reach+2*antic};
 return P;
}
function dogPose(amp,intro){
 const dogBreathe=Math.sin(time*1.25+1.3)*amp;
 const dogPoke=poke(pokeDogAt),dogSquash=1-.035*dogPoke;
 const P={body:{sy:(1+dogBreathe*.004)*dogSquash,y:3*dogPoke}};
 // Resting sway plus an occasional single-ear twitch.
 const flick=motionGesture(time%7.3,5.5,5.85,6.5,6.9);
 P.tail={rot:Math.sin(time*1.1)*.05*amp};
 P.head={rot:Math.sin(time*.5)*.008*amp};
 if(flick>0)P.earR={rot:-.3*flick*amp};
 if(mode==='sleep'){P.body.sy=(1+Math.sin(time*.55)*.005*amp)*dogSquash;P.earL={rot:.06*intro};P.earR={rot:-.06*intro};}
 if(mode==='wave'||mode==='reward'){
  // The dog reacts a beat after the boy: perked ears, quick tail wag.
  const react=motionGesture(elapsed,.45,.7,3.2,3.8);
  P.tail.rot+=Math.sin(elapsed*14)*.2*react;
  P.earL={rot:(P.earL?.rot||0)-.12*react};
  P.earR={rot:(P.earR?.rot||0)-.12*react};
 }
 if(mode==='dog'){
  const dip=motionGesture(elapsed,0,.05,.1,.2);
  const lift=motionGesture(elapsed,.1,.35,3.4,3.9);
  const wag=motionGesture(elapsed,.25,.4,3.3,4);
  const tap=motionGesture(elapsed,.8,.9,1.2,1.4)+motionGesture(elapsed,1.7,1.8,2.1,2.3);
  P.head={rot:.09*lift*strength,y:6*dip-26*lift*strength};
  P.earL={rot:.3*lift};
  P.earR={rot:-.3*lift};
  P.tail.rot+=Math.sin(elapsed*16)*.28*wag*strength;
  P.pawL={rot:-.06*tap,y:-6*tap*strength};
 }
 return P;
}
function drawRigged(amp,intro,drawBoy=true,drawDog=true){
 let bp=drawBoy?boyPose(amp,intro):null,dp=drawDog?dogPose(amp,intro):null;
 if(poseFromBoy&&time-poseBlendStart<POSE_BLEND){
  const t=easeMotion(time-poseBlendStart,0,POSE_BLEND);
  if(bp)bp=rig.blend('deskBoy',poseFromBoy,bp,t);
  if(dp)dp=rig.blend('lyingDog',poseFromDog,dp,t);
 }else poseFromBoy=null;
 if(bp){lastBoyPose=bp;rig.draw(ctx,'deskBoy',bp,{x:147,bottom:539,width:393,basis:assets.boy});}
 if(dp){lastDogPose=dp;rig.draw(ctx,'lyingDog',dp,{x:626,bottom:541,width:310,basis:assets.dog});}
}

function render(){
 const dpr=Math.min(devicePixelRatio||1,2);const r=canvas.getBoundingClientRect();
 if(canvas.width!==Math.round(r.width*dpr)||canvas.height!==Math.round(r.height*dpr)){canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);}
 ctx.setTransform(canvas.width/SIZE.width,0,0,canvas.height/SIZE.height,0,0);ctx.clearRect(0,0,SIZE.width,SIZE.height);
 if(!ready)return;
 // Looping oscillators run on global time, so ease every amplitude in on a mode change.
 const intro=easeMotion(elapsed,0,.6);
 const amp=strength*intro;
 const breathe=Math.sin(time*.95)*amp;
 const dogBreathe=Math.sin(time*1.25+1.3)*amp;
 const env=states[mode].duration?Math.sin(Math.PI*Math.min(elapsed/states[mode].duration,1))**2:1;
 const boyPoke=poke(pokeBoyAt),dogPoke=poke(pokeDogAt);
 const boySquash=1-.035*boyPoke,dogSquash=1-.035*dogPoke;
 let boyAngle=0,boyY=1.5*boyPoke,boyScale=(1+breathe*.004)*boySquash,dogAngle=0,dogY=1.5*dogPoke;
 if(mode==='idle'){boyAngle=Math.sin(time*.45)*.003*intro;boyY-=.6*(Math.sin(time*.95)*.5+.5)*amp;}
 if(mode==='music'){boyAngle=Math.sin(time*1.9)*.012*amp;boyY+=Math.sin(time*3.8)*.8*amp;dogAngle=Math.sin(time*1.9+.8)*.004*amp;}
 if(mode==='typing'){boyY+=Math.sin(time*8)*.7*amp;boyAngle=Math.sin(time*2.3)*.002*amp;}
 if(mode==='sleep'){boyAngle=.025*intro;boyScale=(1+Math.sin(time*.65)*.005*amp)*boySquash;}
 if(mode==='wave'){boyAngle=Math.sin(time*4)*.009*env*strength;}
 if (mode === 'reward') {
  const crouch = motionGesture(elapsed, .12, .43, .48, .70);
  const jump = motionGesture(elapsed, .48, .78, .81, 1.14);
  const land = motionGesture(elapsed, 1.04, 1.22, 1.26, 1.61);
  boyScale -= (.022 * crouch + .016 * land) * strength;
  boyY = -14 * jump * strength;
  dogY = -6 * motionGesture(elapsed, .72, .98, 1.03, 1.37) * strength;
 }
 if(mode==='dog'){dogAngle=Math.sin(time*3)*.015*env*strength;dogY=-Math.abs(Math.sin(time*2))*2*env*strength;boyAngle=-.007*env;}
 // All positions use the same virtual canvas; no perspective or camera drift.
 const blink=blinking(time);
 const boyAsset=mode==='sleep'?'boy-sleep':(mode==='wave'||mode==='reward')?'boy-wave':blink?'boy-sleep':'boy';
 const weight=(u,v,x,y,sx,sy)=>Math.exp(-(((u-x)/sx)**2+((v-y)/sy)**2));
 let handDeform=null,tailDeform=null;
 if(mode==='typing')handDeform=(u,v)=>({x:0,y:amp*(-2*Math.sin(time*9)*weight(u,v,.34,.94,.16,.12)-2*Math.sin(time*9+Math.PI)*weight(u,v,.66,.94,.16,.12))});
 if (mode === 'wave' || mode === 'reward') {
  const wave = motionGesture(elapsed, .12, .67, 2.45, 3.42) * strength;
  handDeform = (u,v) => {
   const hand = weight(u,v,.02,.62,.20,.18) * wave;
   return {x: 11 * hand * Math.sin(elapsed * 6.7), y: -3 * hand * Math.cos(elapsed * 6.7)};
  };
 }
 if(mode==='dog'||mode==='music'||mode==='reward')tailDeform=(u,v)=>({x:Math.sin(time*7)*4*amp*weight(u,v,.9,.4,.12,.30),y:Math.sin(time*7)*2*amp*weight(u,v,.9,.4,.12,.30)});
 if(mode==='idle'||mode==='typing'||mode==='sleep'){
  // The resting dog flicks its tail once in a while.
  const flick=motionGesture(time%7.3,5.5,5.85,6.5,6.9);
  if(flick>0)tailDeform=(u,v)=>({x:Math.sin(time*13)*5*flick*amp*weight(u,v,.9,.4,.12,.30),y:Math.sin(time*13)*2.5*flick*amp*weight(u,v,.9,.4,.12,.30)});
 }
 if (mode === 'stroll') {
  drawStroll();
 } else {
  placeClock(781, 541 - 310 * assets.dog.h / assets.dog.w - 24);
  if (mode === 'gaming') {
   if (rigReady) rig.draw(ctx, 'gamer', gamerPose(amp, intro),
    {x: 105, bottom: 535, width: 353, basis: rig.chars.gamer.bounds});
   else draw('gamer', 105, 535, 353, {angle: boyAngle, scaleY: boyScale, offsetY: boyY});
  } else if (mode === 'stretching') {
   if (rigReady) rig.draw(ctx, 'stretch', stretchPose(amp, intro),
    {x: 70, bottom: 539, width: 510, basis: rig.chars.stretch.bounds});
   else draw('stretch', 70, 539, 510, {angle: boyAngle, scaleY: boyScale, offsetY: boyY});
  } else if (rigReady && RIG_MODES.has(mode)) {
   drawRigged(amp,intro,true,false);
  } else {
   draw(boyAsset,147,539,393,{angle:boyAngle,scaleY:boyScale,offsetY:boyY,deform:handDeform});
  }
 if (rigReady) drawRigged(amp,intro,false,true);
 else draw('dog',626,541,310,{angle:dogAngle,scaleY:(1+dogBreathe*.004)*dogSquash,offsetY:dogY,deform:tailDeform});
 draw('foreground',42,594,916);
 }
 // Floating particles replace the old grey bubbles; all deterministic from time.
 if(mode==='music')floaters([
  {g:'♪',x:566,y:242,rate:.21,offset:0,sway:0,size:36,rise:90,color:'#b5894f'},
  {g:'♫',x:612,y:250,rate:.21,offset:.33,sway:2.2,size:44,rise:90,color:'#b5894f'},
  {g:'♪',x:590,y:236,rate:.21,offset:.62,sway:4.1,size:32,rise:90,color:'#b5894f'},
 ],intro);
 if(mode==='sleep')floaters([
  {g:'z',x:588,y:238,rate:.16,offset:0,sway:1.2,size:28,grow:20,color:'#8fa07a',driftX:52},
  {g:'z',x:604,y:248,rate:.16,offset:.4,sway:3.6,size:26,grow:17,color:'#8fa07a',driftX:44},
 ],intro);
 if(mode==='reward'){
  for(let i=0;i<7;i++){
   const start=.45+i*.07,p=(elapsed-start)/.9;
   if(p<=0||p>=1)continue;
   const spark=i%2===0;
   const a=(-200+i*(220/6))*Math.PI/180;
   const radius=215+50*p;
   glyph(spark?'✦':'♥',335+Math.cos(a)*radius,205+Math.sin(a)*radius-26*p,spark?22+(i*7)%13:28,(1-p)*intro,spark?'#e3b363':'#e58b7b');
  }
 }
 if(mode==='dog')floaters([
  {g:'♥',x:612,y:300,driftX:-18,rate:.3,offset:0,sway:.8,size:30,color:'#e58b7b'},
  {g:'♥',x:634,y:296,driftX:-24,rate:.3,offset:.5,sway:3.9,size:26,color:'#e58b7b'},
 ],intro);
 // Blend premultiplied colors so stationary artwork stays opaque throughout a change.
 if (outgoingFrame) {
  const blend = easeMotion(time - transitionStart, 0, CROSSFADE);
  if (blend >= 1 || paused) {
   outgoingFrame = null;
  } else {
   ctx.save();
   ctx.globalCompositeOperation = 'destination-in';
   ctx.fillStyle = 'rgba(0,0,0,' + blend + ')';
   ctx.fillRect(0, 0, SIZE.width, SIZE.height);
   ctx.globalCompositeOperation = 'lighter';
   ctx.globalAlpha = 1 - blend;
   ctx.drawImage(outgoingFrame, 0, 0, SIZE.width, SIZE.height);
   ctx.restore();
  }
 }
 // Compact live readout for browser checks; no pixel buffers exposed.
 window.companionPreview.elapsed=elapsed;window.companionPreview.width=canvas.width;
}
document.querySelector('#pause').onclick=()=>{paused=!paused;ui();};
document.querySelector('#strength').oninput=e=>{strength=Number(e.target.value);needsRender=true;};
document.querySelector('#auto').onchange=e=>{auto=e.target.checked;autoElapsed=0;};
document.querySelector('#save').onclick=async()=>{
 await document.fonts.ready;render();
 const output=document.createElement('canvas');output.width=1000;output.height=780;
 const c=output.getContext('2d');c.drawImage(canvas,0,0,1000,780);
 const board = canvas.getBoundingClientRect();
 const badge = clockElement.getBoundingClientRect();
 const a = assets['timer-shell'];
 const w = badge.width / board.width * SIZE.width, h = badge.height / board.height * SIZE.height;
 const x = (badge.left - board.left) / board.width * SIZE.width;
 const y = (badge.top - board.top) / board.height * SIZE.height;
 c.drawImage(a.im,a.x,a.y,a.w,a.h,x,y,w,h);
 const s=countdown.snapshot();c.fillStyle=s.phase==='work'?'#75492f':'#56684b';c.textAlign='center';c.textBaseline='middle';
 c.font='600 16px system-ui';c.fillText(s.phase==='work'?'工作':'休息',x+w*.47,y+h*.29);
 c.font='39px PetDigits';c.fillText(formatCountdown(s.remaining),x+w*.47,y+h*.47);
 c.fillStyle='#84613e38';c.beginPath();c.roundRect(x+w*.16,y+h*.60,w*.63,5,3);c.fill();
 c.fillStyle=s.phase==='work'?'#75492f':'#56684b';c.beginPath();c.roundRect(x+w*.16,y+h*.60,w*.63*(1-s.remaining/s.total),5,3);c.fill();
 // Use the rendered button artwork for export so it matches the live clock at every size.
 for (const icon of clockElement.querySelectorAll('.physical-button svg')) {
  const rect = icon.getBoundingClientRect();
  c.save();
  c.translate((rect.left - board.left) * SIZE.width / board.width, (rect.top - board.top) * SIZE.height / board.height);
  c.scale(rect.width * SIZE.width / board.width / 24, rect.height * SIZE.height / board.height / 24);
  c.fillStyle = c.strokeStyle = '#75492f';
  for (const path of icon.querySelectorAll('path')) {
   const pathStyle = getComputedStyle(path);
   if (pathStyle.display === 'none' || Number(pathStyle.opacity) < .5) continue;
   const shape = new Path2D(path.getAttribute('d'));
   if (path.getAttribute('fill') !== 'none') c.fill(shape);
   if (path.hasAttribute('stroke')) {
    c.lineWidth = Number(path.getAttribute('stroke-width'));
    c.lineCap = path.getAttribute('stroke-linecap') || 'butt';
    c.stroke(shape);
   }
  }
  c.restore();
 }
 const url=output.toDataURL('image/png');document.querySelector('#export-image').src=url;
 document.querySelector('#export-download').href=url;
 document.querySelector('#export-download').download=`companion-${mode}.png`;
 document.querySelector('#export-dialog').showModal();
};
let drag=null,suppressClick=false;
canvas.addEventListener('pointerdown',e=>{
 if(e.button!==0)return;e.preventDefault();const r=widget.getBoundingClientRect();drag={x:e.clientX,y:e.clientY,screenX:e.screenX,screenY:e.screenY,left:r.left,top:r.top,moved:false};canvas.setPointerCapture(e.pointerId);window.desktopPet?.drag('start');
});
canvas.addEventListener('pointermove',e=>{
 if(!drag)return;const dx=window.desktopPet?e.screenX-drag.screenX:e.clientX-drag.x,dy=window.desktopPet?e.screenY-drag.screenY:e.clientY-drag.y;
 if(Math.hypot(dx,dy)<4&&!drag.moved)return;
 drag.moved=true;liftTarget=1;
 const now=performance.now();
 if(drag.pt){const instant=(e.clientX-drag.px)/Math.max(now-drag.pt,1)*1000;dragVX=dragVX*.75+instant*.25;}
 drag.px=e.clientX;drag.pt=now;
 if(window.desktopPet){window.desktopPet.drag('move',{x:dx,y:dy});return;}widget.style.transform='none';
 widget.style.left=Math.max(0,Math.min(innerWidth-widget.offsetWidth,drag.left+dx))+'px';
 widget.style.top=Math.max(0,Math.min(innerHeight-widget.offsetHeight,drag.top+dy))+'px';
});
canvas.addEventListener('pointerup',()=>{if(drag?.moved)suppressClick=true;drag=null;liftTarget=0;dragVX=0;window.desktopPet?.drag('end');});
canvas.addEventListener('pointermove',e=>{
 if(drag)return;const r=canvas.getBoundingClientRect();
 pointer={x:(e.clientX-r.left)/r.width*1000,y:(e.clientY-r.top)/r.height*780};
});
canvas.addEventListener('pointerleave',()=>{pointer=null;});
canvas.addEventListener('pointercancel',()=>{drag=null;suppressClick=false;liftTarget=0;dragVX=0;window.desktopPet?.drag('end');});
canvas.addEventListener('click',event=>{
 if(suppressClick){suppressClick=false;return;}
 if(!ready)return;const rect=canvas.getBoundingClientRect();const x=(event.clientX-rect.left)/rect.width*1000;
 const distance = walkAt(elapsed).position;
 const tappedDog = mode === 'stroll' ? x >= 400 + distance : x > 600;
 play(tappedDog ? 'dog' : 'wave');
 if(tappedDog)pokeDogAt=time;else pokeBoyAt=time;
});
canvas.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();play('wave');pokeBoyAt=time;}});
document.querySelector('#clock').addEventListener('animationend',e=>{if(e.animationName==='ring')e.currentTarget.classList.remove('ringing');});
document.addEventListener('visibilitychange',()=>{last=performance.now();});
function tick(now){
 // Render on every animation frame; dt carries the real elapsed time.
 const dt = Math.min((now - last) / 1000, .1);
 last = now;
 if(!document.hidden){
  if(now-timerLastPaint>200){timerUI();timerLastPaint=now;}
  if(!paused&&ready){
   if(freezeAt==null){time+=dt;elapsed+=dt;autoElapsed+=dt;}
   else{time=freezeAt;elapsed=freezeAt;}
   if(auto&&autoElapsed>7){const ids=Object.keys(states);play(ids[(ids.indexOf(mode)+1)%ids.length]);}
   else if(!auto&&states[mode].duration&&elapsed>=states[mode].duration)play('idle');
  }if(!paused||needsRender){render();needsRender=false;}
  stageSpring(dt);
 }requestAnimationFrame(tick);
}
Promise.all([Promise.all(Object.entries(payload).map(([name,src])=>load(name,src))),rig?rig.load():Promise.resolve()]).then(([items])=>{
 assets=Object.fromEntries(items);ready=true;rigReady=!!rig;window.companionPreview.ready=true;
 stage.classList.add('enter');
 window.companionPreview.assets=Object.fromEntries(items.map(([n,a])=>[n,{width:a.w,height:a.h}]));
 document.querySelectorAll('button,input').forEach(e=>e.disabled=false);
 document.querySelector('#status').textContent='透明分层素材 · '+Object.keys(states).length+' 种陪伴状态 · 可离线打开';
 const restored=countdown.snapshot();
 if(restored.status==='running'||restored.status==='paused'){
  play(restored.phase==='work'?'typing':'sleep');
  timerNotice=restored.status==='running'?'已恢复进行中的倒计时。':'已恢复暂停的倒计时。';
 }
 ui();
}).catch(e=>{document.querySelector('#status').textContent='素材加载失败：'+e.message;console.error(e);});
ui();requestAnimationFrame(tick);
