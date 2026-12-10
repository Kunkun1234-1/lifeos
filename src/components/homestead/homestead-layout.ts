import dimensions from './homestead-scale.json';
import loft from './homestead-loft.json';
export {loft};
import plan from './homestead-site.json';
export const siteStretch=dimensions.siteStretch;
export const S = dimensions.planScale*siteStretch;
const scaled=(v:number)=>v*siteStretch;
const landmark=([x,y,z]:number[])=>[scaled(x),y,scaled(z)];
export const site={
  lawn:landmark(plan.lawn),porch:landmark(plan.porch),lookout:landmark(plan.lookout),
  mainStair:plan.mainStair.map(scaled),eastStair:plan.eastStair.map(scaled),
  observatory:plan.observatory.map(scaled),falls:plan.falls.map(scaled),
};
export function planPosition(x:number,y:number,z:number): [number,number,number] { return [x*S,y,z*S]; }
export const homeSpawn=planPosition(-1.28,2.4,.85);
export function insideCottage(x: number, z: number) {
  x/=S; z/=S;
  return x > -3.05 && x < 1.65 && z > -4.61 && z < -.42;
}
export const doorwayX = -.7*S;
export function doorwayDestination(inside: boolean) { return (inside ? .86 : -1.19)*S; }
export function cutawayOpacity(x: number, z: number) {
  if (insideCottage(x,z)) return 0;
  if (Math.abs(x-doorwayX) > .76*S || z < -.42*S) return 1;
  const t=Math.min(1, Math.max(0,(z/S+.42)/.82)); return t*t*(3-2*t);
}
type Point = {x: number; z: number; y: number};
function groundRoute(from: Point, to: Point): [number,number][] {
  const a=insideCottage(from.x,from.z), b=insideCottage(to.x,to.z);
  const world: [number,number][]=[];
  const tier=(p:Point)=>insideCottage(p.x,p.z)?2:p.y<1.5?1:p.y>3.02?3:2;
  const start=tier(from), finish=tier(to);
  const main: [number,number][]=[[site.mainStair[0],scaled(5.72)],[site.mainStair[0],scaled(2.16)]];
  const east: [number,number][]=[[scaled(10.52),site.eastStair[2]],[scaled(7),site.eastStair[2]],[scaled(5.5),scaled(2.18)]];
  if(a&&!b)world.push([doorwayX,-1.6*S],[doorwayX,.66*S]);
  if(start!==finish){
    if(start===1)world.push(...main);
    if(start===3)world.push(...east);
    world.push([scaled(-1.15),scaled(2.16)]);
    if(finish===1)world.push(...main.slice().reverse());
    if(finish===3)world.push(...east.slice().reverse());
  }
  if(!a&&b){
    if(start===2&&from.z<-.4*S)world.push([from.x,.77*S]);
    world.push([doorwayX,.66*S],[doorwayX,-1.3*S]);
  }
  world.push([to.x,to.z]); return world;
}
export const loftLanding={x:loft.stairEnd+1.06,y:loft.floor,z:loft.stairZ-2.25};
export const lowerLanding={x:doorwayX,y:loft.ground,z:-4.02};
export function onLoft(x:number,y:number,z:number){
  return insideCottage(x,z) && y>=loft.floor-.16;
}
function onFlight(p:Point){
  return p.y>loft.ground+.18 && p.y<loft.floor-.16 && Math.abs(p.z-loft.stairZ)<loft.stairWidth/2+.2 && p.x>=loft.stairStart-.15 && p.x<=loft.stairEnd+.15;
}
export function walkRoute(from:Point,to:Point):[number,number][]{
  const upper=onLoft(from.x,from.y,from.z),destUpper=onLoft(to.x,to.y,to.z);
  const flight=onFlight(from);
  if(!upper && !destUpper && !flight && !onFlight(to))return groundRoute(from,to);
  const {stairStart:a,stairEnd:b,stairZ:z}=loft;
  const top:[number,number]=[b+.53,z],bottom:[number,number]=[a-.24,z];
  const footAccess:[number,number][]=[[lowerLanding.x,lowerLanding.z],[a-.24,-4.02],bottom];
  // Use the landing to pass around the stair opening when crossing the upper floor.
  const upstairs=(p:Point):[number,number][]=>p.z<z-loft.stairWidth/2?
    [[b+.53,p.z],top]:p.x<a?[[p.x,z+1.05],[b+.53,z+1.05],top]:[top];
  if(onFlight(to)){
    if(flight)return [[to.x,to.z]];
    const path=upper?upstairs(from):[...groundRoute(from,lowerLanding),...footAccess];
    return [...path,[to.x,to.z]];
  }
  if(upper && destUpper){
    if(from.z<z-.8 && to.z<z-.8 || from.x>b+.25 && to.x>b+.25)return [[to.x,to.z]];
    return [...upstairs(from),...upstairs(to).reverse(),[to.x,to.z]];
  }
  if(destUpper){
    const lower=flight?[]:[...groundRoute(from,lowerLanding),...footAccess];
    return [...lower,top,...upstairs(to).reverse(),[to.x,to.z]];
  }
  return [...(flight?[]:upstairs(from)),bottom,...footAccess.slice(0,2).reverse(),...groundRoute(lowerLanding,to)];
}
export const furnishings = [
  [-.55,-3.99+1.49/S,'desk_study','书桌 · 开始专注'],[-2.35+1.23/S,-3.26,'sleep_bed','床铺 · 睡眠记录'],
  [1.10-.94/S,-1.68,'lounge_sofa','沙发 · 休息阅读'],[1.04,-4.16+.79/S,'bookshelf_notes','书架 · 翻阅笔记'],
  [.48-.70/S,-.94,'finance_desk','边桌 · 打开账本'],
] as const;

// Approach points sit on walkable floor in front of each furnishing, not at its mesh origin.
export function zoneApproach(zone:import('@lifeos/contracts').HomeZoneId):Point {
  if(zone==='courtyard_stroll')return {x:site.lookout[0],y:site.lookout[1],z:site.lookout[2]};
  if(zone==='courtyard_workout')return {x:scaled(-9.35),y:site.lawn[1],z:scaled(6.40)};
  const p=furnishings.find(([, ,id])=>zone===id)!;
  return {x:p[0]*S,y:2.52,z:p[1]*S};
}
export function routeToZone(from:Point,zone:import('@lifeos/contracts').HomeZoneId):[number,number][]{
  const to=zoneApproach(zone),route=walkRoute(from,to);
  if(!insideCottage(to.x,to.z))return route;
  route.pop();route.push([-.70*S,-2.1*S]);
  // Approach the back shelf from the right-hand side of the desk chair.
  if(zone==='bookshelf_notes')route.push([.40*S,-2.65*S],[.40*S,-3.58*S]);
  route.push([to.x,to.z]);return route;
}
