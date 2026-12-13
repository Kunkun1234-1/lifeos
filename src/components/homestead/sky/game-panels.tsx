import {useEffect,useRef} from "react";
import Link from "next/link";
import {
  ArrowUpRight, BedDouble, BookOpen, Camera, ChevronRight, Compass,
  Dumbbell, EyeOff, FolderKanban, Footprints, House, LayoutDashboard, Map as MapIcon,
  Monitor, Moon, Mountain, Paintbrush, PawPrint, RotateCcw, Settings2, Sofa, Sprout,
  Telescope, UserRound, Wallet, X, type LucideIcon,
} from "lucide-react";
import { getHomeZoneMeta } from "@lifeos/domain";
import type {HomeZoneId} from "@lifeos/contracts";
import {useHomeData} from "../home-data-context";
import {ROUTE_LABELS,ZoneContent} from "../zone-drawers";
import type {View} from "./scene";
import s from "./game-home.module.css";

type Entry={title:string;icon:LucideIcon;hint:string};
export const zones: Record<HomeZoneId,Entry>={
  desk_study:{title:"深度输出",icon:Monitor,hint:"书桌 · 待办与番茄专注"},
  courtyard_workout:{title:"运动",icon:Dumbbell,hint:"运动区 · 习惯与周期任务"},
  lounge_sofa:{title:"休息",icon:Sofa,hint:"客厅 · 音乐与柯基"},
  bookshelf_notes:{title:"笔记与复盘",icon:BookOpen,hint:"书架 · 记录灵感与回顾"},
  finance_desk:{title:"财务管理",icon:Wallet,hint:"餐厨岛台 · 账户与记账"},
  sleep_bed:{title:"日程与睡眠",icon:BedDouble,hint:"床铺 · 例行打卡与小憩"},
  courtyard_stroll:{title:"庭院散步",icon:Sprout,hint:"观星台 · 原则与决策"},
};
const panels={
  map:{title:"探索家园",icon:MapIcon,hint:"选择镜头或打开区域功能"},
  settings:{title:"家园设置",icon:Settings2,hint:"镜头、显示与操作"},
  projects:{title:"项目进度",icon:FolderKanban,hint:"选择项目，在书桌上推进待办"},
  profile:{title:"我的成长",icon:UserRound,hint:"等级、经验与目标"},
} satisfies Record<string,Entry>;
export type Panel=keyof typeof panels;
const cameras:[View,string,LucideIcon][]=[
  ["island","浮岛",Mountain],["studio","大平层",House],["lookout","观星台",Telescope],
  ["welcome","主视角",Camera],["boy","角色",UserRound],["puppy","柯基",PawPrint],
  ["inside","玄关",Compass],["desk","工作台",Monitor],["follow","跟随",Footprints],
];
type PanelProps={
  zone:HomeZoneId|null;panel:Panel|null;project:string;
  close:()=>void;open:(id:HomeZoneId,project?:string)=>void;
  switchPanel:(p:Panel)=>void;shot:(v:View,reset?:boolean)=>void;
  painted:()=>void;visit:(id:HomeZoneId)=>void;
  hide:()=>void;dashboard:()=>void;
};
export function GamePanels({zone,panel,close,open,project,switchPanel,shot,painted,visit,hide,dashboard}:PanelProps){
  const dialog=useRef<HTMLDialogElement>(null);
  const {isDemo,projects,user,goals}=useHomeData();
  const meta=zone?getHomeZoneMeta(zone):null;
  const {title,icon:Icon,hint}=zone?zones[zone]:panels[panel!];
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} className={s.sheet} data-testid={zone?"zone-drawer-"+zone:"home-panel-"+panel}
    aria-label={title} onCancel={close} onClick={e=>{if(e.target===dialog.current)close();}}>
    <div className={s.sheetBody}>
      <header className={s.sheetHead}>
        <div><Icon/></div>
        <div><h2>{title}</h2><p>{hint}</p></div>
        <button data-testid="zone-drawer-close" onClick={close} aria-label="关闭面板"><X/></button>
      </header>
      {zone && meta && <nav className={s.zoneLinks} aria-label="区域操作">
        <button onClick={()=>visit(zone)}><Footprints/>走过去</button>
        {!isDemo && [meta.defaultRoute,...meta.secondaryRoutes].map((route,i)=>
          <Link key={route} href={route} prefetch={false} onClick={close}
            data-testid={i===0?"zone-drawer-fullpage-link":undefined}>{ROUTE_LABELS[route]}<ArrowUpRight/></Link>)}
        {zone==="lounge_sofa" && <button onClick={()=>open("sleep_bed")}><Moon/>小憩</button>}
        {zone==="desk_study" && <button onClick={()=>open("bookshelf_notes")}><BookOpen/>笔记</button>}
      </nav>}
      <div className={s.scroll} data-demo={isDemo}>
        {zone && <ZoneContent zone={zone} projectId={project}/>}
        {panel==="map" && <>
          <h3>镜头</h3>
          <div className={s.presets}>
            {cameras.map(([id,label,Glyph])=><button key={id} onClick={()=>shot(id,id==="welcome")}><Glyph/>{label}</button>)}
          </div>
          <h3>功能区域</h3>
          <div className={s.list}>
            {(Object.keys(zones) as HomeZoneId[]).map(id=>{
              const {title,hint,icon:Glyph}=zones[id];
              return <button key={id} onClick={()=>open(id)}><Glyph/><span>{title}<small>{hint}</small></span><ChevronRight/></button>;
            })}
          </div>
        </>}
        {panel==="projects" && <>
          <div className={s.list}>
            {projects.map(p=>{
              const percent=p.taskCount?Math.min(100,Math.round(100*p.taskDoneCount/p.taskCount)):0;
              return <button key={p.id} onClick={()=>open("desk_study",p.id)}>
                <FolderKanban/><span>{p.title}<progress max="100" value={percent} aria-label={p.title+" 完成进度"}/>
                  <small>已完成 {p.taskDoneCount} / {p.taskCount} 项任务</small></span>
                <b>{percent}%</b><ChevronRight/></button>;
            })}
            {!projects.length && <p>暂时没有进行中的项目，可以先从书桌添加待办。</p>}
          </div>
          <button className={s.primary} onClick={()=>open("desk_study")}><Monitor/>查看全部待办</button>
          {!isDemo && <Link className={s.more} href="/projects" onClick={close}>管理全部项目<ArrowUpRight/></Link>}
        </>}
        {panel==="profile" && <>
          <section className={s.growth}>
            <h2>{user.name} · Lv. {user.level}</h2>
            <small>{user.class} · 累计 {user.totalXp} XP</small>
            <progress max={1} value={user.levelProgress} aria-label="等级进度"/>
            <span>{user.xpIntoLevel} / {user.xpForNext} XP</span>
          </section>
          <h3>我的目标</h3>
          <div className={s.list}>{goals.length?goals.map(goal=><div key={goal.id}>
            <Sprout/><span>{goal.objective}<small>{goal.keyResults.length} 个关键结果</small></span>
          </div>):<p>还没有设定目标</p>}</div>
          <button className={s.primary} onClick={()=>switchPanel("projects")}><FolderKanban/>查看项目进度</button>
          {!isDemo && <Link className={s.more} href="/goals" onClick={close}>管理目标<ArrowUpRight/></Link>}
        </>}
        {panel==="settings" && <>
          <div className={s.list}>
            <button onClick={()=>shot("welcome",true)}><RotateCcw/>重置视角和人物</button>
            <button onClick={hide}><EyeOff/><span>隐藏界面<small>按 Esc 或点右上角眼睛恢复</small></span></button>
            <button onClick={painted}><Paintbrush/>切换手绘家园</button>
            <button onClick={dashboard}><LayoutDashboard/>返回数据看板</button>
          </div>
          <h3>漫游操作</h3>
          <div className={s.guide}>
            <p>点击家具打开对应功能，点地面自动寻路。</p>
            <p>拖动转向，滚轮或双指缩放。触屏设备打开跟随后，可使用左侧摇杆。</p>
            <p>WASD 行走 · Shift 快跑 · F 跟随 / 全景</p>
            <p>E 进出房屋 · R 使用附近家具</p>
          </div>
          {isDemo && <p className={s.explain}>当前为体验模式，本地演示记录与正式账户分开保存。</p>}
        </>}
      </div>
    </div>
  </dialog>;
}
