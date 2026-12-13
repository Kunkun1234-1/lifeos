"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  Armchair, ArrowDown, ArrowUp, Box, Check, ChevronLeft, CircleAlert, Coins, Crosshair,
  Grid2X2, Hammer, House, Minus, MousePointer2, Package, PackageOpen, Plus, Redo2,
  RotateCw, ShoppingBag, TreePine, Undo2, X,
} from "lucide-react";
import { HOME_ITEM_CATALOG, getHomeItemDef, type HomeItemDef } from "@lifeos/domain";
import { useHomeData } from "../home-data-context";
import {
  arrange, available, blocked, conflict, definition, isWall, originOf, placeAt, put, snapNear, suggest, turn, worldOf, type Piece,
} from "./layout";
import type { Furnishings } from "./furnishings";
import type { World } from "./navigation";
import s from "./build-room.module.css";

type Props={editor:Furnishings;finish:(message?:string)=>void};
const filters={all:"全部",floor:"地面",surface:"桌面",wall:"墙面"} as const;
const names:Record<string,string>={
  core_lounge_sofa:"沙发与茶几",core_sleep_bed:"原木单人床",core_bookshelf_notes:"原木书柜",
  core_finance_desk:"记账岛台",core_courtyard_stroll:"观景长椅",core_courtyard_workout:"运动垫",
  decor_checker_rug:"棋盘格地毯",decor_window_tree:"窗边绿植",decor_shiba_cushion:"柯基软垫",
  surface_cube_lamp:"暖光方灯",surface_book_stack:"精装书堆",wall_cork_board:"软木日程板",
  wall_pixel_art:"像素挂画",surface_mecha_figure:"机甲手办",decor_garden_fountain:"积木小喷泉",
  decor_floor_lamp:"落地阅读灯",decor_telescope:"天文望远镜",surface_coffee_set:"手冲咖啡",
};
const name=(d:HomeItemDef)=>names[d.itemKey]||d.name;
const thumb=(key:string)=>({backgroundImage:"url(/models/sky-home/items/"+key+".webp)"});
const same=(a:Piece[],b:Piece[])=>JSON.stringify(a)===JSON.stringify(b);
type Step={list:Piece[];id?:string};
type Gesture={pointer:number;x:number;y:number;hit:ReturnType<Furnishings["pick"]>;drag:boolean;piece?:Piece;next?:Piece};

export function BuildRoom({editor,finish}:Props){
  const {placements,homeItems,gold,isDemo,isHomeOfflineFallback,pendingOps,buyHomeItem,updatePlacements}=useHomeData();
  const initial=useRef(placements);
  const [draft,setDraft]=useState(placements);
  const [past,setPast]=useState<Step[]>([]);
  const [future,setFuture]=useState<Step[]>([]);
  const [id,select]=useState<string>();
  const [shop,setShop]=useState(false);
  const [filter,setFilter]=useState<keyof typeof filters>("all");
  const [area,setArea]=useState(editor.world());
  const [flat,setFlat]=useState(false);
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState("");
  const [buy,setBuy]=useState<HomeItemDef>();
  const [leave,setLeave]=useState(false);
  const [preview,setPreview]=useState<Piece>();
  const [zoomTo,setZoomTo]=useState("");
  const gesture=useRef<Gesture|null>(null);
  const gridEl=useRef<HTMLDivElement>(null);
  const active=preview??draft.find(a=>a.instanceId===id);
  const def=active && definition(active);
  const free=useMemo(()=>{
    const selected=draft.find(a=>a.instanceId===id);
    return selected?available(selected,draft,area):[];
  },[draft,id,area]);
  useLayoutEffect(()=>editor.guides(free.filter(f=>f.p.gridX!==active?.gridX || f.p.gridZ!==active?.gridZ ||
    f.p.parentInstanceId!==active?.parentInstanceId)),[editor,free,active]);
  const invalid=active?conflict(active,draft):"";
  const origin=active && originOf(active);
  const dirty=!same(initial.current,draft);
  const waiting=busy || pendingOps.shop || pendingOps.layout;
  const changed=!same(initial.current,placements);
  const owned=homeItems.map(item=>({item,def:getHomeItemDef(item.itemKey)}));
  const visible=(d:HomeItemDef)=>filter==="all" || filter===d.surfaceType;
  const goods=HOME_ITEM_CATALOG.filter(d=>d.priceGold>0 && visible(d));
  const inventory=owned.flatMap(({item,def:d})=>{
    if(!d || !visible(d))return [];
    const placed=draft.filter(a=>a.itemKey===d.itemKey);
    return [...(item.quantity>placed.length?[{d,placed:undefined as Piece|undefined,count:item.quantity-placed.length}]:[]),
      ...placed.map(p=>({d,placed:p,count:0}))];
  }).sort((a,b)=>b.count-a.count);
  const disabled=waiting || !!buy || leave;
  const wall=active && isWall(active);
  function overview(w:World,top=false){
    setArea(w);setFlat(top);editor.overview(w,top);
  }
  function switchArea(w:World){
    if(invalid)return;
    select(undefined);setNote("");overview(w);
  }
  function commit(list:Piece[],nextId?:string){
    if(!same(draft,list)){
      setPast([...past.slice(-39),{list:draft,id}]);
      setFuture([]);
      setDraft(list);
    }
    select(nextId);setNote("");
  }
  function restore(redo=false){
    const stack=redo?future:past;
    const next=stack.at(-1);
    if(!next)return;
    (redo?setPast:setFuture)([...(redo?past:future),{list:draft,id}]);
    (redo?setFuture:setPast)(stack.slice(0,-1));
    setDraft(next.list);select(next.id);setNote("");
    const chosen=next.list.find(a=>a.instanceId===next.id);
    if(chosen && worldOf(chosen,next.list)!==area)overview(worldOf(chosen,next.list));
  }
  function change(p:Piece){
    commit(put(draft,p),p.instanceId);
  }
  function choose(p:Piece,focus=false){
    if(invalid && p.instanceId!==id)return;
    const w=worldOf(p,draft);
    if(w!==area)overview(w);
    select(p.instanceId);setNote("");
    if(focus){setZoomTo(p.instanceId);setFlat(false);}
  }
  function insert(d:HomeItemDef){
    const w=d.category==="outdoor"?"island":d.surfaceType==="floor"?area:"studio";
    const item=suggest(d.itemKey,draft,w);
    if(!item){
      setNote("物品留在背包中，请先腾出合适的位置");
      return;
    }
    overview(w);
    change(item);
    if(d.surfaceType!=="floor")setZoomTo(item.instanceId);
  }
  function transfer(){
    if(!active)return;
    const next=area==="studio"?"island":"studio";
    const choices=available(active,draft,next);
    const target=snapNear(active,next==="island"?{x:1.8,y:3}:{x:5.6,y:4},choices,Infinity);
    if(!target){
      setNote("没有合适的空位，请先旋转或腾出空间");
      return;
    }
    overview(next);
    change(target);
  }
  function stow(){
    if(!active || active.isCoreFurniture)return;
    commit(draft.filter(a=>a.instanceId!==active.instanceId && a.parentInstanceId!==active.instanceId));
    setNote("已收回「"+name(definition(active))+"」");
  }
  function rotate(){
    if(!active)return;
    const p=turn(active);
    change(p);
    if(isWall(p))setZoomTo(p.instanceId);
  }
  function relocate(){
    if(!active)return;
    const current=editor.current().frames.find(a=>a.p.instanceId===id);
    if(!current)return;
    let p=active;
    for(let i=0;i<4;i++){
      const choices=i===0?free:available(p,draft,area);
      const next=snapNear(p,current,choices,Infinity);
      if(next){
        change(next);overview(area);
        if(isWall(next))setZoomTo(next.instanceId);
        return;
      }
      p=turn(p);
    }
    setNote("没有可用的空位");
  }
  function exit(){
    if(dirty)setLeave(true);
    else finish();
  }
  async function save(){
    if(waiting || invalid)return;
    if(!dirty){finish();return;}
    if(changed){setNote("其他页面已更新布局，请退出后重新布置");return;}
    const error=blocked(arrange(draft));
    if(error){setNote(error);return;}
    setBusy(true);
    try{
      const result=await updatePlacements(draft);
      if(result.ok)finish(isHomeOfflineFallback?"布局已保存到本机":isDemo?"体验布局已保存":"家园布局已保存");
      else setNote(result.error??"保存失败，请重试");
    }catch{setNote("保存失败，草稿已保留");}
    finally{setBusy(false);}
  }
  async function purchase(){
    if(!buy || waiting || gold<buy.priceGold)return;
    setBusy(true);
    try{
      const result=await buyHomeItem(buy.itemKey,1);
      setBuy(undefined);
      if(!result.ok){setNote(result.error??"购买失败，请重试");return;}
      setShop(false);
      setFilter("all");
      insert(buy);
    }catch{setBuy(undefined);setNote("购买未确认，请检查背包");}
    finally{setBusy(false);}
  }

  useLayoutEffect(()=>{
    editor.show(preview?put(draft,preview):draft,preview?.instanceId??id,!!invalid);
    if(zoomTo)editor.focus(zoomTo);
  },[draft,editor,id,invalid,preview,zoomTo]);
  useEffect(()=>{
    if(!zoomTo)return;
    const timer=window.setTimeout(()=>setZoomTo(""),0);
    return ()=>window.clearTimeout(timer);
  },[zoomTo]);
  useEffect(()=>{if(gridEl.current)gridEl.current.scrollTop=0;},[filter,shop]);
  useEffect(()=>{
    function unload(e:BeforeUnloadEvent){if(dirty){e.preventDefault();e.returnValue="";}}
    function key(e:KeyboardEvent){
      if(waiting || e.repeat || e.isComposing)return;
      if(e.key==="Escape"){
        if(buy)setBuy(undefined);
        else if(leave)setLeave(false);
        else if(invalid)restore();
        else if(active)select(undefined);
        else exit();
        return;
      }
      if(buy || leave)return;
      if(e.key.toLowerCase()==="z" && (e.metaKey || e.ctrlKey)){e.preventDefault();restore(e.shiftKey);return;}
      if(e.ctrlKey || e.metaKey || e.altKey)return;
      if(e.key.toLowerCase()==="r")rotate();
      if(e.key==="Delete" || e.key==="Backspace"){e.preventDefault();stow();}
    }
    window.addEventListener("keydown",key);
    window.addEventListener("beforeunload",unload);
    return ()=>{window.removeEventListener("keydown",key);window.removeEventListener("beforeunload",unload);};
  });
  function begin(e:PointerEvent<HTMLDivElement>){
    if(!e.isPrimary || e.button!==0 || disabled)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const hit=editor.pick(e.clientX,e.clientY);
    const obj=draft.find(p=>p.instanceId===hit.id);
    const piece=invalid || active?.surfaceType==="surface"?active:obj??active;
    gesture.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,hit,piece,drag:false};
  }
  function move(g:Gesture,x:number,y:number){
    const target=editor.pick(x,y);
    const p=g.piece;
    if(!p){
      if(g.drag)editor.pan(g.hit.point,target.point);
      return;
    }
    let host=target.id;
    let point=target.point;
    if(p.surfaceType==="surface"){
      const hit=draft.find(a=>a.instanceId===host);
      host=hit?.parentInstanceId??host;
      point=target.target;
      if(!host){setNote("点选书桌、岛台、茶几、书柜或床头柜");return;}
    }
    if(p.surfaceType==="floor" && g.drag && p.instanceId===g.hit.id){
      const current=arrange(draft).frames.find(f=>f.p.instanceId===p.instanceId)!;
      point={x:current.x+target.point.x-g.hit.point.x,y:current.y+target.point.y-g.hit.point.y};
    }
    if(isWall(p))point=editor.wallPoint(p);
    const aligned=(id===p.instanceId && p.surfaceType!=="surface")?
      snapNear(p,point,free,isWall(p)?1.1:.79):undefined;
    const next=aligned??placeAt(p,area,point,arrange(draft),host);
    if(p.surfaceType==="surface" && !next.parentInstanceId){setNote("请选有承载面的家具");return;}
    g.next=next;
    setPreview(next);
  }
  function drag(e:PointerEvent<HTMLDivElement>){
    const g=gesture.current;
    if(!g || g.pointer!==e.pointerId)return;
    if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>5)g.drag=true;
    if(g.drag)move(g,e.clientX,e.clientY);
  }
  function end(e:PointerEvent<HTMLDivElement>){
    const g=gesture.current;
    if(!g || g.pointer!==e.pointerId)return;
    gesture.current=null;
    const hit=g.hit.id && draft.find(a=>a.instanceId===g.hit.id);
    if(!g.drag){
      if(active && wall)move(g,e.clientX,e.clientY);
      else if(hit && (!active || active.surfaceType!=="surface" || hit.surfaceType==="surface") && !invalid)choose(hit);
      else if(active)move(g,e.clientX,e.clientY);
      else setNote("");
    }
    if(g.next)change(g.next);
    setPreview(undefined);
  }

  return <section className={s.build} aria-label="布置家园" data-testid="build-shop-panel" data-area={area}
    data-selection={active?.itemKey} data-valid={!invalid}>
    <div className={s.viewport} aria-label="三维布置区域" data-testid="build-viewport"
      onPointerDown={begin} onPointerMove={drag} onPointerUp={end}
      onPointerCancel={()=>{gesture.current=null;setPreview(undefined);}}
      onWheel={e=>editor.zoom(Math.exp(-e.deltaY*.0016))}/>
    <header className={s.header}>
      <div className={s.title}>
        <button aria-label="退出布置" disabled={disabled} onClick={exit}><ChevronLeft/></button>
        <b><Hammer/>家园布置</b>
        <small>{isDemo?"体验":isHomeOfflineFallback?"本机":"同步"}</small>
      </div>
      <div className={s.tools}>
        <button aria-label="撤销" title="撤销" onClick={()=>restore()} disabled={!past.length || disabled}><Undo2/></button>
        <button aria-label="重做" title="重做" onClick={()=>restore(true)} disabled={!future.length || disabled}><Redo2/></button>
        <button data-testid="build-finish" className={s.save} disabled={disabled || !!invalid} onClick={save}>
          <Check/>{waiting?"处理中":dirty?"保存布置":"完成"}</button>
      </div>
    </header>
    <div className={s.switch}>
      {(["studio","island"] as const).map(w=><button key={w} aria-pressed={area===w} disabled={!!invalid || disabled}
        onClick={()=>switchArea(w)}>{w==="studio"?<House/>:<TreePine/>}{w==="studio"?"室内":"庭院"}</button>)}
    </div>
    <div className={s.lens}>
      <button title="放大" aria-label="放大" onClick={()=>editor.zoom(1.25)}><Plus/></button>
      <button title="缩小" aria-label="缩小" onClick={()=>editor.zoom(.8)}><Minus/></button>
      <button title="切换俯视" aria-label="切换俯视" aria-pressed={flat} onClick={()=>overview(area,!flat)}>{flat?<Box/>:<Grid2X2/>}</button>
      <button title="回到全景" aria-label="回到全景" onClick={()=>overview(area)}><Crosshair/></button>
    </div>
    <aside className={s.cabinet}>
      <header><strong><Armchair/>家具</strong>
        <span aria-label="可用金币"><Coins/>{gold.toLocaleString("zh-CN")}</span></header>
      <nav className={s.tabs}>
        <button aria-pressed={!shop} onClick={()=>{setShop(false);setNote("");}}><Package/>我的背包</button>
        <button aria-pressed={shop} onClick={()=>{setShop(true);setNote("");}}><ShoppingBag/>家具商店</button>
      </nav>
      <div className={s.filter}>
        {(Object.keys(filters) as (keyof typeof filters)[]).map(k=><button key={k} aria-pressed={k===filter} onClick={()=>setFilter(k)}>{filters[k]}</button>)}
      </div>
      <div className={s.grid} ref={gridEl}>
        {shop && goods.map(d=><button key={d.itemKey} data-testid={"shop-"+d.itemKey} disabled={!!invalid || disabled} onClick={()=>setBuy(d)}>
          <i style={thumb(d.itemKey)}/><strong>{name(d)}</strong>
          <span className={s.price} data-short={gold<d.priceGold}><Coins/>{d.priceGold}</span>
        </button>)}
        {!shop && inventory.map(({d,placed,count})=><button key={placed?.instanceId??d.itemKey}
          data-testid={placed?"placed-"+placed.instanceId:"stock-"+d.itemKey}
          disabled={!!invalid || disabled} aria-pressed={!!placed && placed.instanceId===id}
          onClick={()=>placed?choose(placed,true):insert(d)}>
          <i style={thumb(d.itemKey)}/><strong>{name(d)}</strong>
          <span data-stock={!placed}>{placed?(worldOf(placed,draft)==="studio"?"室内":"庭院"):"可摆放 ×"+count}</span>
        </button>)}
        {!(shop?goods:inventory).length && <p className={s.empty}>这里还没有家具</p>}
      </div>
    </aside>
    <div className={s.bottom}>
      {(invalid || note) && <p aria-live="polite" data-error={!!invalid} className={s.notice}><CircleAlert/>{invalid || note}</p>}
      {active && def?<div className={s.selection}>
        <div className={s.info}><i style={thumb(active.itemKey)}/><div><strong>{name(def)}</strong>
          <small>{wall?"点墙面换位置":active.surfaceType==="surface"?"点选承载家具":"拖至亮点处"} · {active.rotation}°</small></div></div>
        <div className={s.actions}>
          {active.surfaceType==="floor" && (!active.isCoreFurniture || active.itemKey.startsWith("core_courtyard")) && !invalid &&
            <button disabled={disabled} onClick={transfer}>{area==="studio"?"移到庭院":"移到室内"}</button>}
          {invalid && <button onClick={relocate} disabled={disabled}>找空位</button>}
          {origin && active.isCoreFurniture && !same([active],[origin]) && !invalid && <button disabled={disabled}
            onClick={()=>{const p={...origin,instanceId:active.instanceId};change(p);overview(worldOf(p,draft));}}>归位</button>}
          {wall && <>
            <button aria-label="升高" disabled={active.gridY>=5 || disabled} onClick={()=>change({...active,gridY:active.gridY+1})}><ArrowUp/></button>
            <button aria-label="降低" disabled={active.gridY<=1 || disabled} onClick={()=>change({...active,gridY:active.gridY-1})}><ArrowDown/></button>
          </>}
          <button disabled={disabled} aria-label={wall?"换墙":"旋转"} onClick={rotate}><RotateCw/>{wall?"换墙":"旋转"}</button>
          {!active.isCoreFurniture && <button disabled={disabled} onClick={stow}><PackageOpen/>收回</button>}
          <button disabled={disabled} className={s.done} onClick={()=>invalid?restore():select(undefined)}
            aria-label={invalid?"取消移动":"完成选择"}>{invalid?<X/>:<Check/>}</button>
        </div>
      </div>:!note && <p className={s.helper}><MousePointer2/>拖动家具调整位置，点击物品进行编辑</p>}
    </div>
    {(buy || leave) && <div className={s.scrim} onClick={e=>{if(e.target===e.currentTarget && !waiting){setBuy(undefined);setLeave(false);}}}>
      <div role="dialog" aria-modal="true" aria-label={buy?"确认购买":"退出布置"} className={s.confirm}>
        {buy && <i style={thumb(buy.itemKey)}/>}
        <h2>{buy?buy.name:"放弃本次布置？"}</h2>
        <p>{buy?buy.description:"未保存的移动会撤销，已经购买的物品仍在背包中。"}</p>
        {buy && <small>{filters[buy.surfaceType]} · {gold<buy.priceGold?"还差 "+(buy.priceGold-gold)+" 金币":"购买后剩余 "+(gold-buy.priceGold)+" 金币"}{(isDemo || isHomeOfflineFallback)?" · 仅本机":""}</small>}
        <footer>
          <button disabled={waiting} onClick={()=>{setBuy(undefined);setLeave(false);}}>{buy?"取消":"继续布置"}</button>
          {buy?<button className={s.save} disabled={waiting || gold<buy.priceGold} onClick={purchase}><Coins/>{buy.priceGold} 购买</button>:
            <button disabled={waiting} className={s.save} onClick={()=>finish()}>放弃更改</button>}
        </footer>
      </div>
    </div>}
  </section>;
}
