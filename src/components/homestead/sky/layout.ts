import type { HomePlacementDTO as Piece, HomeZoneId, HomeRotation } from "@lifeos/contracts";
import { createDefaultHomeLayout, getHomeItemDef, getRotatedFootprint, validatePlacementCandidate } from "@lifeos/domain";
import { doors, fixed, ground, route, starts, type Rect, type Spot, type WalkMap, type World } from "./navigation";
import { activities, destinations } from "./activities";

export type { Piece };
export type Transform = Spot & { up:number; yaw:number; world:World };
export type Frame = Transform & { p:Piece; w:number; d:number; h:number; bounds:Rect; original:boolean };
export type Layout = ReturnType<typeof arrange>;
export const starter = createDefaultHomeLayout();
export const definition=(p:Piece)=>getHomeItemDef(p.itemKey)!;
export const grid = {
  studio:{x:.3,y:-3.7,sx:.7,sy:.7,rows:22,offset:10},
  island:{x:-10.6,y:-2.4,sx:.82,sy:1,rows:10,offset:0},
};
type Anchor=[x:number,y:number,width:number,depth:number,height:number,up?:number];
export const anchors:Record<string,Anchor>={
  core_desk_study:[3.5,10.65,5.82,2.4,2.36],
  core_finance_desk:[12.45,8.05,4.56,2.7,1.74],
  core_bookshelf_notes:[7.22,11.69,1.31,.51,4.23],
  core_lounge_sofa:[7.1,7.05,1.8,4.6,1.5],
  core_sleep_bed:[1.78,2.45,3.23,3.07,1.29],
  core_courtyard_workout:[2.67,-1.12,3.08,1.52,.078],
  core_courtyard_stroll:[4.2,6.16,2.33,.93,1.16],
  decor_checker_rug:[4.285,7.297,3.6,3.6,.06],
  decor_shiba_cushion:[10.95,.55,1.16,1,.16,.085],
  "starter-window-tree-left":[.728,4.66,1.22,1.22,2.55],
  "starter-window-tree-right":[.643,9.68,1.22,1.22,2.55],
  wall_cork_board:[.091,2.08,2.25,.22,1.85,2.42],
  wall_pixel_art:[2.42,11.89,1.22,.17,1.13,2.27],
};
export const originOf=(p:Piece)=>starter.find(s=>s.instanceId===p.instanceId && s.itemKey===p.itemKey)
  ?? starter.find(s=>s.itemKey===p.itemKey);
export function original(p:Piece){
  const s=originOf(p);
  return !!s && p.gridX===s.gridX && p.gridZ===s.gridZ && p.gridY===s.gridY &&
    p.parentInstanceId===s.parentInstanceId && (p.surfaceType!=="wall" || p.rotation===s.rotation);
}
export const isWall=(p:Piece)=>p.surfaceType==="wall";
export function footprint(p:Piece){
  const d=definition(p);
  const {rotatedWidthCells:w,rotatedDepthCells:h}=getRotatedFootprint(d.widthCells,d.depthCells,p.rotation);
  return {w,h};
}
export function worldOf(p:Piece,list:Piece[]):World{
  if(p.surfaceType==="surface"){
    const parent=list.find(s=>s.instanceId===p.parentInstanceId);
    return parent?worldOf(parent,list):"studio";
  }
  if(p.itemKey==="core_courtyard_workout" && original(p))return "studio";
  return p.gridZ<10?"island":"studio";
}
export function local(t:Transform, dx:number,dy:number,up=0){
  const c=Math.cos(t.yaw),s=Math.sin(t.yaw);
  return {x:t.x+c*dx-s*dy,y:t.y+s*dx+c*dy,up:t.up+up};
}
export function fromBind(f:Frame,x:number,y:number,h=0){
  const a=anchors[f.p.itemKey];
  return local(f,x-a[0],y-a[1],h);
}
function bounds(t:Transform,w:number,d:number):Rect{
  if(Math.abs(Math.sin(t.yaw))>.5)[w,d]=[d,w];
  return [t.x-w/2,t.x+w/2,t.y-d/2,t.y+d/2];
}
export const overlap=([x,r,y,t]:Rect,[a,b,c,d]:Rect,pad=0)=>x<b+pad && r>a-pad && y<d+pad && t>c-pad;
function frame(p:Piece,t:Transform,w:number,d:number,h:number):Frame{
  return {...t,p,w,d,h,bounds:bounds(t,w,d),original:original(p)};
}
export function baseFrame(p:Piece):Frame{
  const def=definition(p), s=originOf(p);
  const a=anchors[s?.instanceId??""] ?? anchors[p.itemKey];
  const world=worldOf(p,[]), g=grid[world];
  const {w,h}=footprint(p);
  let x=g.x+(p.gridX+w/2)*g.sx,y=g.y+(p.gridZ-g.offset+h/2)*g.sy,up=0;
  const yaw=(p.rotation-(isWall(p)?0:s?.rotation??0))*Math.PI/180;
  if(isWall(p)){
    x=p.rotation===0?.3+(p.gridX+def.widthCells/2)*.7:p.rotation===90?.18:15.67;
    y=p.rotation===0?11.79:11.7-(p.gridZ-10+def.widthCells/2)*.7;
    up=.36+.535*p.gridY+(a?.[4]??def.heightM)/2;
  }
  if(a && original(p)){x=a[0];y=a[1];up=a[5]??0;}
  else if(!isWall(p) && world==="studio" && x>9.75 && x<15.27 && y>-.4 && y<5.12)up=.085;
  else if(world==="island")up=ground(world,x,y)??0;
  const scale=p.itemKey==="decor_telescope"?.82:.65;
  return frame(p,{x,y,up,yaw,world},a?.[2]??def.widthCells*scale,a?.[3]??def.depthCells*scale,a?.[4]??def.heightM);
}

// Table coordinates are local. The same socket follows its parent on a move or turn.
function socket(host:Frame,i:number,j:number):[number,number,number]{
  switch(host.p.itemKey){
    case "core_desk_study":return [[-2.34,-1.91,-1.46,1.67,2.22][i],-.01+.39*j,1.064];
    case "core_sleep_bed":return [-1.4+.196*i,.8+.145*(4-j),.79];
    case "core_finance_desk":return [[-.92,.86,1.77][i],.52+j*.49,1.26];
    case "core_bookshelf_notes":return [-.44+i*.29,-.12+.19*j,3.47];
    default:return [-.54+.28*i,-2.19+.239*j,.673];
  }
}
export function onSurface(p:Piece,host:Frame):Frame{
  const [x,y,h]=socket(host,p.gridX,p.gridZ);
  let at=local(host,x,y,h);
  if(original(p)){
    const pos=p.itemKey==="surface_book_stack"?[1.274,11.193,1.063]:
      host.p.itemKey==="core_sleep_bed"?[.73,3.53,.78]:[7.174,5.273,.666];
    at=fromBind(host,pos[0],pos[1],pos[2]);
  }
  const light=p.itemKey==="surface_cube_lamp";
  return frame(p,{...at,yaw:host.yaw+p.rotation*Math.PI/180,world:host.world},light?.47:.36,light?.47:.34,light?.71:definition(p).heightM);
}
export function placeAt(p:Piece,world:World,point:Spot,layout:Layout,hostId?:string):Piece{
  if(isWall(p)){
    const side=p.rotation!==0;
    return {...p,gridX:side?(p.rotation===90?0:21):Math.round((point.x-.3)/.7-definition(p).widthCells/2),
      gridZ:side?10+Math.round((11.7-point.y)/.7-definition(p).widthCells/2):10};
  }
  if(p.surfaceType==="surface"){
    const host=layout.frames.find(f=>f.p.instanceId===hostId);
    if(!host || definition(host.p).supportedSurfaceHeightM===undefined)return {...p,parentInstanceId:null};
    const candidates=sockets(p,host);
    const distance=(a:Piece)=>{
      const f=onSurface(a,host);
      return Math.hypot(point.x-f.x,point.y-f.y);
    };
    return candidates.sort((a,b)=>distance(a)-distance(b))[0];
  }
  const {w,h}=footprint(p),g=grid[world];
  const q={...p,gridX:Math.round((point.x-g.x)/g.sx-w/2),gridZ:g.offset+Math.round((point.y-g.y)/g.sy-h/2)};
  const result={...q,gridZ:Math.max(g.offset,Math.min(g.offset+g.rows-h,q.gridZ))};
  const origin=originOf(p);
  if(origin && worldOf(origin,[])===world){
    const a=baseFrame(origin);
    if(Math.hypot(a.x-point.x,a.y-point.y)<.45)return {...origin,instanceId:p.instanceId,rotation:p.rotation};
  }
  return result;
}
function sockets(p:Piece,host:Frame){
  const def=definition(host.p);
  return Array.from({length:def.widthCells*def.depthCells},(_,n)=>({...p,parentInstanceId:host.p.instanceId,
    gridX:n%def.widthCells,gridZ:Math.floor(n/def.widthCells)}));
}
export function put(list:Piece[],p:Piece){
  return list.some(old=>old.instanceId===p.instanceId)?list.map(old=>old.instanceId===p.instanceId?p:old):[...list,p];
}
export function turn(p:Piece){
  if(isWall(p)){
    const r=p.rotation===0?90:p.rotation===90?270:0;
    const axis=p.rotation===0?p.gridX:p.gridZ-10;
    return {...p,rotation:r as HomeRotation,gridZ:r===0?10:10+axis,gridX:r===0?axis:r===90?0:21};
  }
  return {...p,rotation:((p.rotation+90)%360) as HomeRotation};
}

function collision(f:Frame):Rect[]{
  const regions:Rect[]=[];
  const add=(x:number,y:number,w:number,d:number)=>{
    const t=fromBind(f,x,y);
    regions.push(bounds({...f,...t},w+.56,d+.56));
  };
  switch(f.p.itemKey){
    case "core_desk_study":add(3.5,11.15,5.82,1.35);add(3.85,9.98,1.06,1.06);break;
    case "core_sleep_bed":add(1.78,2.01,3.23,2.05);add(.72,3.51,.92,.92);break;
    case "core_lounge_sofa":add(7.27,7.78,1.45,3.2);add(6.96,5.3,1.5,1.03);break;
    case "core_finance_desk":add(12.45,8.53,4.56,1.76);for(const x of [10.98,12.45,13.92])add(x,7.07,.76,.72);break;
    default:regions.push(bounds(f,f.w+.52,f.d+.52));
  }
  return regions;
}
export function arrange(list:Piece[]){
  const frames=list.filter(p=>p.surfaceType!=="surface").map(baseFrame);
  const plan:WalkMap={studio:{solid:[],rugs:[]},island:{solid:[],rugs:[]}};
  for(const f of frames){
    if(isWall(f.p))continue;
    const area=plan[f.world];
    if(definition(f.p).walkable)area.rugs.push({bounds:f.bounds,top:f.up+f.h});
    else area.solid.push(...collision(f));
  }
  for(const p of list){
    if(p.surfaceType!=="surface")continue;
    const host=frames.find(f=>f.p.instanceId===p.parentInstanceId);
    if(host)frames.push(onSurface(p,host));
  }
  const zones=new Map<HomeZoneId,Frame>();
  for(const f of frames){
    const zone=definition(f.p).zoneId;
    if(zone)zones.set(zone,f);
  }
  return {frames,plan,zones};
}
type Destination=Spot & {world:World};
const accessPoints=new WeakMap<Layout,Map<HomeZoneId,Destination>>();
export function approach(layout:Layout,zone:HomeZoneId):Destination{
  const known=accessPoints.get(layout)??new Map<HomeZoneId,Destination>();
  if(known.has(zone))return known.get(zone)!;
  const f=layout.zones.get(zone);
  const world=f?.world??activities.find(a=>a.zone===zone)!.world;
  const fallback={world,...destinations[zone]};
  if(!f)return fallback;
  const {x,y}=destinations[zone];
  const preferred:Spot=zone==="courtyard_stroll"?local(f,-1.65,-.91):
    zone==="lounge_sofa"?local(f,-1.56,.1):f.original && !f.yaw?{x,y}:zone==="courtyard_workout"?f:
    zone==="sleep_bed"?local(f,.59,1.32):
    zone==="desk_study"?local(f,.36,-1.84):local(f,0,-f.d/2-.6);
  const options=[preferred];
  for(const side of [-1,1]){
    options.push(local(f,0,side*(f.d/2+.58)),local(f,side*(f.w/2+.58),0));
  }
  for(const side of [-1,1])for(const t of [-.34,.34]){
    options.push(local(f,t*f.w,side*(f.d/2+.62)),local(f,side*(f.w/2+.62),t*f.d));
  }
  const found=options.find(a=>ground(world,a.x,a.y,layout.plan)!==undefined &&
    route(world,starts[world],a,layout.plan).length>0);
  const target=found?{world,x:found.x,y:found.y}:{world,x:preferred.x,y:preferred.y};
  known.set(zone,target);
  accessPoints.set(layout,known);
  return target;
}
export function nearby(layout:Layout,world:World,x:number,y:number){
  let best=Infinity, zone:HomeZoneId|null=null;
  for(const [id,f] of layout.zones){
    if(f.world!==world)continue;
    const [l,r,b,t]=f.bounds;
    const target=approach(layout,id);
    const distance=Math.min(Math.hypot(x-target.x,y-target.y), .14+Math.hypot(Math.max(0,l-x,x-r),Math.max(0,b-y,y-t)));
    if(distance<.83 && distance<best){best=distance;zone=id;}
  }
  return zone;
}


// The server validates ownership and its shared grid. Check the actual loft too:
// the large built-ins, island edges and the approaches to all activities.
function shapesForFixed(f:Frame):Rect[]{
  return definition(f.p).walkable?[f.bounds]:collision(f).map(([l,r,b,t]):Rect=>[l+.26,r-.26,b+.26,t-.26]);
}
export function conflict(p:Piece,list:Piece[],layout=arrange(put(list,p))):string{
  const check=validatePlacementCandidate(p,list,p.instanceId);
  if(!check.valid)return check.reason??"这个位置无法放置";
  if(!list.some(a=>p.instanceId===a.instanceId) && list.length>=200)return "已达到 200 件摆放上限";
  const f=layout.frames.find(a=>a.p.instanceId===p.instanceId);
  if(!f)return "先点选有承载面的家具";
  const d=definition(p);
  const [l,r,b,t]=f.bounds;
  if(p.surfaceType==="surface"){
    const parent=layout.frames.find(a=>a.p.instanceId===p.parentInstanceId);
    if(parent?.p.itemKey==="core_desk_study" && ((p.gridX===2 && p.gridZ===1) || (p.gridX===4 && p.gridZ>0) || (p.gridX===3 && p.gridZ>0)))return "这里有电脑或台灯";
    if(parent?.p.itemKey==="core_bookshelf_notes" && (p.gridX===1 || p.gridX===2))return "请避开书架顶的绿植";
    if(parent?.p.itemKey==="core_desk_study" && p.gridX===2 && p.gridZ===2)return "这里有台灯";
    const other=layout.frames.find(a=>a!==f && a.p.parentInstanceId===p.parentInstanceId && overlap(a.bounds,f.bounds,-.05));
    if(other)return "离"+definition(other.p).name+"太近了";
    return "";
  }
  if(isWall(p)){
    if(original(p))return "";
    if(p.rotation===90 && t>3.68 && b<10.73)return "这里是落地窗，请换一段墙面";
    if(p.rotation===0){
      if((l<2.97 && f.up+f.h/2>1.58) || (r>2.82 && l<6.12 && f.up+f.h/2>2.43)
        || (r>10.23 && l<14.65) || (r>14.5 && f.up+f.h/2>1.94))return "请避开吊柜、画框和窗户";
      if(r>6.5 && l<7.93 && layout.zones.get("bookshelf_notes")?.original)return "请避开书柜";
    }
    if(p.rotation===90 && b<-.2 && f.up-f.h/2<2.46)return "这里有健身器材";
    if(p.rotation===270 && f.up-f.h/2<1.75)return "请挂到沙发上方";
    if(p.rotation===0 && r>7.96 && l<10.21 && f.up-f.h/2<3.22)return "这里有高柜";
    const other=layout.frames.find(a=>a!==f && isWall(a.p) && a.p.rotation===p.rotation &&
      Math.abs(a.up-f.up)<(a.h+f.h)/2 && overlap(f.bounds,a.bounds,.15));
    return other?"与其他挂饰重叠":"";
  }
  if(f.world==="island" && p.isCoreFurniture && !p.itemKey.startsWith("core_courtyard"))return "这组家具需要摆在室内";
  if(f.world==="studio"){
    if(l<-.04 || r>15.92 || b< -3.93 || t>12.02)return "超出室内范围";
    if(overlap(f.bounds,[4.9,7.1,-4,-1.21]))return "请留出入口通道";
    if(!f.original || f.yaw){
      if(fixed.some(rect=>shapesForFixed(f).some(shape=>overlap(shape,rect,-.28))))return "这里有固定家具";
      if(f.h>2.3 && t>11.46 && l<6.23)return "上方有吊柜";
    }
    if(!d.walkable && shapesForFixed(f).some(a=>overlap(a,[3.56,4.28,4.29,5.02])))return "请留出人物出发的位置";
  }else{
    if(overlap(f.bounds,[-4.91,-1.99,-2.5,1.59]) || overlap(f.bounds,[5,8.4,1.45,4.16]))return "请留出门口和楼梯";
    for(let x=l;x<r+.25;x+=.25)for(let y=b;y<t+.25;y+=.25){
      const h=ground("island",Math.min(x,r),Math.min(y,t));
      if(h===undefined || Math.abs(h-f.up)>.1)return "请选择平坦的草地，避开树木和悬崖";
    }
  }
  const shapes=shapesForFixed;
  const other=layout.frames.find(o=>o.world===f.world && f!==o && o.p.surfaceType==="floor" &&
    !!definition(o.p).walkable===!!d.walkable && shapes(f).some(a=>shapes(o).some(z=>overlap(a,z,-.065))));
  return other?"与「"+definition(other.p).name+"」重叠":"";
}

export function blocked(layout:Layout){
  for(const world of ["studio","island"] as const){
    const door=doors[world];
    const entry={x:door.x,y:door.y-door.sign*(world==="studio"?1.69:1.27)};
    if(!route(world,starts[world],entry,layout.plan).length || !route(world,entry,door,layout.plan).length)return "请留出进出房屋的通道";
    for(const goal of world==="island"?[{x:-7.75,y:-6.62},{x:11.1,y:2.42}]:[]){
      if(!route(world,entry,goal,layout.plan).length)return "请留出通往草地和观星台的路线";
    }
  }
  for(const [zone,f] of layout.zones){
    const target=approach(layout,zone);
    if(!route(f.world,starts[f.world],target,layout.plan).length)return "请留出通往「"+definition(f.p).name+"」的路线";
  }
  return "";
}

export function suggest(itemKey:string,list:Piece[],world:World):Piece | undefined{
  const d=getHomeItemDef(itemKey)!;
  const unused=starter.find(a=>a.itemKey===itemKey && !list.some(b=>b.instanceId===a.instanceId));
  const p:Piece={instanceId:unused?.instanceId??(typeof crypto!=="undefined" && crypto.randomUUID?crypto.randomUUID():"f-"+Date.now()),itemKey,
    isCoreFurniture:d.isCoreFurniture,surfaceType:d.surfaceType,parentInstanceId:null,gridX:0,gridZ:10,gridY:d.surfaceType==="wall"?3:0,rotation:0};
  const options:Piece[]=[];
  if(isWall(p)){
    for(const rotation of [90,270,0] as const)for(const gridY of [3,4,5,2,1])for(const i of Array.from({length:22},(_,k)=>(k+(rotation===90?16:11))%22))
      options.push({...p,rotation,gridY,gridX:rotation===0?i:rotation===90?0:21,gridZ:rotation===0?10:10+i});
  }else if(p.surfaceType==="surface"){
    for(const host of arrange(list).frames){
      if(definition(host.p).supportedSurfaceHeightM!==undefined)
        options.push(...sockets(p,host).sort((a,b)=>Math.abs(a.gridX-2)-Math.abs(b.gridX-2)));
    }
  }else{
    const g=grid[world];
    const score=(q:Piece)=>Math.hypot(q.gridX-(world==="island"?15:7),q.gridZ-(world==="island"?4:20));
    for(let z=0;z<g.rows;z++)for(let x=0;x<22;x++)options.push({...p,gridX:x,gridZ:z+g.offset});
    options.sort((a,b)=>score(a)-score(b));
  }
  return options.find(a=>worldOf(a,list)===world && !conflict(a,list));
}


export function available(p:Piece,list:Piece[],area:World){
  if(p.surfaceType==="surface"){
    return arrange(list).frames.flatMap(h=>h.world===area && definition(h.p).supportedSurfaceHeightM!==undefined?sockets(p,h):[])
      .filter(a=>!conflict(a,list)).map(a=>arrange(put(list,a)).frames.find(f=>f.p.instanceId===a.instanceId)!);
  }
  const g=grid[area];
  const frames:Frame[]=[];
  for(let z=0;z<(isWall(p)?1:g.rows);z++)for(let x=0;x<22;x++){
    const a=isWall(p)?{...p,gridX:p.rotation===0?x:p.rotation===90?0:21,gridZ:p.rotation===0?10:10+x}:
      {...p,gridX:x,gridZ:g.offset+z};
    if(worldOf(a,list)===area && !conflict(a,list))frames.push(baseFrame(a));
  }
  return frames;
}
export function snapNear(p:Piece,point:Spot,spots:Frame[],range:number){
  let best:Piece|undefined;
  for(const f of spots){
    if(f.p.rotation!==p.rotation)continue;
    const delta=Math.hypot(point.x-f.x,point.y-f.y);
    if(delta<range){best=f.p;range=delta;}
  }
  return best;
}
