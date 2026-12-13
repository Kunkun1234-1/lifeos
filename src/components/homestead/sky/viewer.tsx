"use client";

import { useEffect, useRef, useState } from "react";
import { useStick } from "./use-stick";
import {
  Box, ChevronLeft, EyeOff, House, Moon, Mountain, PawPrint, RotateCcw,
  Sun, Telescope, Monitor, Scan, Eye, UserRound, Footprints, DoorOpen,
} from "lucide-react";
import { openScene, type View } from "./scene";
import type { World } from "./navigation";
import styles from "./viewer.module.css";

const stops = [
  ["island", "浮岛", Mountain], ["lookout", "观星台", Telescope],
  ["studio", "大平层", House], ["follow", "跟随", Footprints], ["inside", "室内", Scan],
  ["boy", "角色", UserRound], ["desk", "工作台", Monitor], ["puppy", "柯基", PawPrint],
] as const;
const remote = {island:"/models/sky-home/island.glb",studio:"/models/sky-home/studio.glb"};
type Controller = Awaited<ReturnType<typeof openScene>>;

export default function Viewer({models = remote, standalone = false}:{
  models?: typeof remote; standalone?:boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useRef<Controller>(undefined);
  const [view, setView] = useState<View>("island");
  const [night, setNight] = useState(false);
  const [hide, setHide] = useState(false);
  const [status, setStatus] = useState<"loading"|"ready"|"error">("loading");
  const [world,setWorld]=useState<World>("island");
  const outside=world==="island";
  const following=view==="follow";
  const {thumb,steer,release}=useStick((x,y)=>controller.current?.stick(x,y));
  function select(next:View) {
    controller.current?.frameShot(next);
    release();
  }
  useEffect(()=>{
    const abort = new AbortController();
    openScene(canvas.current!,models,(next,w)=>{
      setView(next);
      setWorld(w);
    },abort.signal).then(api=>{
      if(!api || abort.signal.aborted) return;
      controller.current=api;
      const hash=window.location.hash.slice(1);
      const initial=stops.find(([id])=>id===hash);
      if(hash==="boy") api.frameShot("studio");
      if(initial) api.frameShot(initial[0]);
      setStatus("ready");
    }).catch(err=>{
      if(abort.signal.aborted) return;
      console.error(err);
      setStatus("error");
    });
    const escape = (e:KeyboardEvent)=>{ if(e.key==="Escape")setHide(false); };
    window.addEventListener("keydown",escape,{signal:abort.signal});
    return ()=>{controller.current=undefined;abort.abort();};
  },[models]);
  return (
    <div className={styles.viewer} data-sky={world} data-view={view} data-night={night} data-status={status}>
      <canvas ref={canvas} className={styles.canvas} aria-label="云上家园三维场景" />
      {status!=="ready" &&
        <div role="status" className={styles.message}>
          <Box size={34} strokeWidth={1.6} />
          {status==="error" ? "无法加载场景，请检查 WebGL 2 支持及模型文件" : "云上家园正在加载…"}
        </div>}
      {!hide && <div className={styles.corner}>
        {!standalone && <a aria-label="返回家园" href={new URLSearchParams(window.location.search).get("from")==="home"?"/":"/demo/home"}><ChevronLeft size={18}/></a>}
        <Box size={23} strokeWidth={1.9} /> {following?(outside?"浮岛庭院":"云上大平层"):"云上家园"}
      </div>}
      {status==="ready" && <>
        <div className={styles.tools}>
          {!hide && <>
            <button aria-label={night?"切换到白天":"切换到夜晚"} title={night?"白天":"夜晚"}
              onClick={()=>{controller.current?.light(!night);setNight(!night);}}>
              {night?<Sun/>:<Moon/>}
            </button>
            <button aria-label="重置视角和人物" title="重置视角和人物" onClick={()=>controller.current?.frameShot(view,true)}><RotateCcw/></button>
          </>}
          <button className={hide?styles.hiddenTool:""} aria-label={hide?"显示界面":"隐藏界面"} title={hide?"显示界面":"隐藏界面"} onClick={()=>{release();setHide(!hide);}}>{hide?<Eye/>:<EyeOff/>}</button>
        </div>
        {!hide && following && <>
          <div aria-label="移动摇杆" className={styles.stick}
            onPointerDown={steer} onPointerMove={steer} onLostPointerCapture={release}
            onPointerUp={release} onPointerCancel={release}><span ref={thumb}/></div>
          <button className={styles.door} onClick={()=>controller.current?.doorway()}>
            <DoorOpen size={19}/>{outside?"走进屋内":"走到户外"}<kbd aria-hidden="true">E</kbd>
          </button>
        </>}
        {!hide && <div className={styles.bottom}>
          <div className={styles.help}>
            <span className={styles.keys}>{following ?
              "WASD 行走 · Shift 快跑 · 拖动转向 · 滚轮缩放 · F 返回全景" :
              "拖动旋转 · 滚轮缩放 · 点击地面行走 · F 跟随人物"}</span>
            <span className={styles.touch}>{following ?
              "左侧摇杆行走 · 拖动转向 · 双指缩放" :
              "点地面行走 · 拖动旋转 · 双指缩放"}</span>
          </div>
          <nav className={styles.dock} aria-label="场景视角">
            {stops.map(([id,title,Icon])=>
              <button key={id} aria-pressed={view===id} onClick={()=>select(id==="follow" && following ? world : id)}><Icon />{title}</button>
            )}
          </nav>
        </div>}
      </>}
    </div>
  );
}
