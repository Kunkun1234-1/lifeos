"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BedDouble, Box, ChevronRight, Coins, DoorOpen, Dumbbell, Eye, FolderKanban,
  Footprints, Hammer, LayoutDashboard, Map, Maximize, Monitor, Moon, Pause,
  Play, Settings2, Sun, Timer, X, Zap,
} from "lucide-react";
import type { HomeZoneId } from "@lifeos/contracts";
import { useHome3DStore } from "@/stores/home-3d";
import { useHomeData } from "../home-data-context";
import { BuildRoom } from "./build-room";
import { openScene, shots, type View } from "./scene";
import { GamePanels, zones, type Panel } from "./game-panels";
import type { World } from "./navigation";
import { useStick } from "./use-stick";
import styles from "./game-home.module.css";

const models={island:"/models/sky-home/island.glb",studio:"/models/sky-home/studio.glb?v=furniture-1"};
type Controller=NonNullable<Awaited<ReturnType<typeof openScene>>>;

function Clock(){
  const [time,setTime]=useState(()=>new Date());
  useEffect(()=>{
    const timer=window.setInterval(()=>setTime(new Date()),10000);
    return ()=>clearInterval(timer);
  },[]);
  return <time className={styles.clock}>
    {time.toLocaleDateString("zh-CN",{month:"numeric",day:"numeric",weekday:"short"})}
    <b>{time.toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",hour12:false})}</b>
  </time>;
}

function CompanionBar(){
  const mode=useHome3DStore(s=>s.companionMode);
  const remaining=useHome3DStore(s=>s.pomodoroSecondsLeft);
  const running=useHome3DStore(s=>s.pomodoroRunning);
  const toggle=useHome3DStore(s=>s.togglePomodoroPause);
  const stop=useHome3DStore(s=>s.stopCompanionMode);
  if(mode==="none")return null;
  const timer=mode==="pomodoro";
  const time=[Math.floor(remaining/60),remaining%60].map(n=>String(n).padStart(2,"0")).join(":");
  return <div className={styles.companion} data-testid="hud-companion-bar">
    {timer?<Timer/>:mode==="nap"?<Moon/>:<Footprints/>}
    <strong>{timer?(remaining?"专注 "+time:"专注完成"):mode==="nap"?"晚安小憩":"庭院漫步"}</strong>
    {timer && remaining>0 && <button aria-label={running?"暂停计时":"继续计时"} onClick={toggle}>{running?<Pause/>:<Play/>}</button>}
    <button aria-label="结束陪伴" onClick={stop}><X/></button>
  </div>;
}

export default function GameHome(){
  const canvas=useRef<HTMLCanvasElement>(null);
  const scene=useRef<Controller|null>(null);
  const [status,setStatus]=useState<"loading"|"ready"|"error">("loading");
  const [retry,setRetry]=useState(0);
  const [view,setView]=useState<View>("welcome");
  const [world,setWorld]=useState<World>("studio");
  const [near,setNear]=useState<HomeZoneId|null>(null);
  const [panel,setPanel]=useState<Panel|null>(null);
  const [project,setProject]=useState("");
  const [hidden,setHidden]=useState(false);
  const {user,resin,gold,isDemo,tasksTodo,isLoading,projects,placements}=useHomeData();
  const building=useHome3DStore(s=>s.buildMode);
  const [editing,setEditing]=useState<Controller["furniture"]>(null);
  const [saved,setSaved]=useState("");
  const zone=useHome3DStore(s=>s.activeZone);
  const mode=useHome3DStore(s=>s.companionMode);
  const pose=mode==="stroll" || mode==="nap" ? mode : null;
  const lighting=useHome3DStore(s=>s.lightingPreview);
  const night=pose==="nap" || lighting==="night";
  const outside=world==="island";
  const following=view==="follow";
  const modal=!!(panel || zone);
  const {thumb,steer,release}=useStick((x,y)=>scene.current?.stick(x,y));

  const open=useCallback((id:HomeZoneId,projectId="")=>{
    setPanel(null);
    setHidden(false);
    setProject(projectId);
    useHome3DStore.getState().openZone(id);
  },[]);
  function close(){
    setPanel(null);
    useHome3DStore.getState().closeZone();
  }
  function shot(next:View,reset=false){
    close();
    scene.current?.frameShot(next,reset);
  }
  function dashboard(){useHome3DStore.getState().setViewMode("2d");}
  function painted(){useHome3DStore.getState().setHomeStyle("painted");}
  function build(){
    release();
    const api=scene.current;
    if(!api?.furniture)return;
    api.edit(true);
    setSaved("");
    setEditing(api.furniture);
    useHome3DStore.getState().setBuildMode(true);
  }
  function endBuild(message=""){
    scene.current?.edit(false,!!message);
    setEditing(null);
    useHome3DStore.getState().setBuildMode(false);
    setSaved(message);
  }
  useEffect(()=>{
    if(!saved)return;
    const timer=window.setTimeout(()=>setSaved(""),2400);
    return ()=>window.clearTimeout(timer);
  },[saved]);
  useLayoutEffect(()=>{
    if(status==="ready" && !building)scene.current?.applyLayout(placements);
  },[placements,status,building]);
  function lightingToggle(){useHome3DStore.getState().setLightingPreview(night?"day":"night");}

  useEffect(()=>{
    const abort=new AbortController();
    const node=canvas.current!;
    const {signal}=abort;
    function failed(error:unknown){
      if(!signal.aborted){
        console.error("3D 家园加载失败",error);
        setEditing(null);
        useHome3DStore.getState().setBuildMode(false);
        setStatus("error");
        abort.abort();
      }
    }
    node.addEventListener("webglcontextlost",failed,{signal});
    const key=(e:KeyboardEvent)=>{
      if(e.key==="Escape" && !document.querySelector("dialog[open]"))setHidden(false);
    };
    window.addEventListener("keydown",key,{signal});
    openScene(node,models,(next,w)=>{setView(next);setWorld(w);},signal,{
      open, nearby:setNear,
    }).then(api=>{
      if(!api || signal.aborted)return;
      scene.current=api;
      const hash=location.hash.slice(1);
      const initial=Object.hasOwn(shots,hash) && hash!=="nap" && hash!=="work" ? hash as View : "welcome";
      if(hash==="follow")api.frameShot("follow");
      else {
        if(hash==="boy")api.frameShot("studio");
        api.frameShot(initial,true);
      }
      setStatus("ready");
    }).catch(failed);
    return ()=>{abort.abort();scene.current=null;};
  },[open,retry]);
  useEffect(()=>{
    if(status!=="ready")return;
    scene.current?.light(night);
    scene.current?.companion(pose);
    if(pose){
      setPanel(null);
      useHome3DStore.getState().clearPendingNavZone();
    }
  },[night,pose,status]);
  useEffect(()=>{
    if(status==="ready" && !building)scene.current?.block(modal);
  },[status,modal,building]);
  useEffect(()=>{
    if(status==="ready")scene.current?.projects?.(projects);
  },[projects,status]);
  useEffect(()=>useHome3DStore.subscribe((state,prev)=>{
    if(state.companionMode==="pomodoro" && prev.companionMode!=="pomodoro"){
      state.closeZone();
      scene.current?.frameShot("work");
    }
    if(prev.companionMode==="pomodoro" && state.companionMode==="none" && view==="work"){
      scene.current?.frameShot("welcome",true);
    }
    if(state.callShibaSignal!==prev.callShibaSignal){
      const api=scene.current;
      state.closeZone();
      api?.frameShot("welcome",true);
      api?.callDog();
    }
    if(state.boyReactionSignal!==prev.boyReactionSignal && state.boyReactionSignal?.expression==="happy"){
      scene.current?.celebrate();
    }
  }),[view]);

  return <div className={styles.home} data-sky={world} data-view={view} data-status={status} data-night={night} data-build={building}>
    <canvas key={retry} ref={canvas} className={styles.scene} aria-label="云上家园三维场景" />
    {status!=="ready" ? <div className={styles.loading} role="status">
      <Box size={36}/><strong>{status==="loading"?"正在布置云上家园…":"暂时无法显示 3D 家园"}</strong>
      {status==="error" && <button onClick={()=>{setStatus("loading");setRetry(n=>n+1);}}>重新加载</button>}
      <button onClick={painted}>打开手绘家园</button><button onClick={dashboard}>返回数据看板</button>
    </div> : <>
      {building && editing && <BuildRoom editor={editing} finish={endBuild}/>}
      {saved && !modal && <div role="status" className={styles.saved}>{saved}</div>}
      {!building && !hidden && !modal && <div className={styles.hud}>
        <header className={styles.top}>
          <div className={styles.profile}>
            <button data-testid="hud-switch-2d" aria-label="返回数据看板" title="返回数据看板" onClick={dashboard}><LayoutDashboard/></button>
            <button disabled={!!pose} className={styles.identity} aria-label="我的成长" onClick={()=>setPanel("profile")}>
              <span><b>{outside?"浮岛庭院":"云上家园"}</b><small>{isDemo?"体验":user.name}</small></span>
              <span className={styles.level}>Lv. {user.level}<i><u style={{width:(100*Math.min(1,user.levelProgress))+"%"}}/></i></span>
            </button>
          </div>
          <div className={styles.tools}>
            <div className={styles.resources}>
              <Clock/>
              <button disabled={!!pose} aria-label="财务管理" onClick={()=>open("finance_desk")} title="金币与财务"><Coins/>{isLoading?"…":gold.toLocaleString("zh-CN")}</button>
              <span aria-label="体力" title="体力"><Zap/>{isLoading?"…":resin.current}<small>/{resin.max}</small></span>
            </div>
            {!pose && <button onClick={lightingToggle} aria-label={night?"切换到白天":"切换到夜晚"}>{night?<Sun/>:<Moon/>}</button>}
            {!pose && <button aria-label="家园设置" title="家园设置" onClick={()=>setPanel("settings")}><Settings2/></button>}
          </div>
        </header>
        <CompanionBar/>
        {!pose && <>
          <div className={styles.context}>
            {near && view!=="work" && <button className={styles.near} onClick={()=>open(near)}><kbd>R</kbd>{zones[near].title}<ChevronRight/></button>}
            <button className={styles.door} data-testid="hud-enter-cottage" onClick={()=>scene.current?.doorway()}>
              <DoorOpen/>{outside?"进屋":"出门"}<kbd aria-hidden="true">E</kbd>
            </button>
          </div>
          {following && <div aria-label="移动摇杆" className={styles.stick} onPointerDown={steer}
            onPointerMove={steer} onLostPointerCapture={release} onPointerUp={release} onPointerCancel={release}>
            <span ref={thumb}/>
          </div>}
          <div className={styles.base}>
            <div className={styles.camera}>
              <button aria-label={following?"切换全景":"跟随人物"} onClick={()=>shot(following?world:"follow")}>
                {following?<Maximize/>:<Footprints/>}{following?"全景":"跟随"}<kbd aria-hidden="true">F</kbd>
              </button>
              <span>WASD 行走 · 拖动转向</span>
            </div>
            <nav className={styles.actions} aria-label="家园活动">
              <button aria-label="深度输出" onClick={()=>open("desk_study")}><Monitor/>深度输出{tasksTodo.length>0 && <small>{tasksTodo.length}</small>}</button>
              <button onClick={()=>open("courtyard_workout")}><Dumbbell/>运动</button>
              <button onClick={()=>open("lounge_sofa")}><BedDouble/>休息</button>
            </nav>
            <nav className={styles.shortcuts} aria-label="家园工具">
              <button onClick={()=>setPanel("projects")}><FolderKanban/>项目</button>
              <button onClick={()=>setPanel("map")}><Map/>区域</button>
              <button data-testid="hud-build-mode" aria-label="布置家具" disabled={isLoading} onClick={build}><Hammer/>布置</button>
            </nav>
          </div>
        </>}
      </div>}
      {hidden && <button className={styles.reveal} aria-label="显示界面" onClick={()=>setHidden(false)}><Eye/></button>}
      {modal && <GamePanels key={zone||panel} panel={panel} zone={zone} project={project}
        close={close} open={open} switchPanel={setPanel} shot={shot} painted={painted}
        visit={id=>{close();scene.current?.visit(id);}}
        hide={()=>{release();close();setHidden(true);}} dashboard={dashboard}/>}
    </>}
  </div>;
}
