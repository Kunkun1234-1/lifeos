// Plan coordinates match the Blender drawings. +y is north, or -z in Three.
export type World = "studio" | "island";
export type Spot = { x: number; y: number };
export type Rect = [number, number, number, number];
export type WalkMap = Record<World,{solid:Rect[];rugs:{bounds:Rect;top:number}[]}>;

export const doors = {
  island: { x: -3.35, y: .83, sign: 1 },
  studio: { x: 6, y: -3.52, sign: -1 },
};
export const starts = {
  island: { x: -3.35, y: -1.52, yaw: Math.PI },
  studio: { x: 3.92, y: 4.65, yaw: .79 },
};

// Footprints include clearance for shoulders and the rucksack.
const furniture: Rect[] = [
  [0,3.68,.68,3.34], [0,1.58,3.21,10.4], [.22,6.69,10.15,12], [3,4.72,9.12,10.5],
  [6.29,8.14,11,12], [6.22,8.37,5.82,10.78], [5.87,8.06,4.43,6], [6.7,8,3.52,4.59],
  [0,1.035,-4,-.365], [1.17,3.55,-3.54,-1.91], // weight rack and rolled mat
  [6.84,8.1,-4,-2.7], [7.85,12.46,-4,-2.63], [14.25,15.91,-4,-2.17],
  [8.25,16,10.18,12], [9.84,15.06,7.32,9.75],
  ...[10.98,12.45,13.92].map((x):Rect=>[x-.68,x+.68,6.38,7.58]),
  [8.68,10.24,.06,5.02], [8.87,10.18,-.795,.56], [11.07,13.2,1.55,4.39],
  [13.13,15.62,-.44,5.47], [11.96,13.38,-.22,1.65], [13.64,15.4,-1.59,-.09],
  [14.35,15.82,5.09,6.49],
];
// Only architectural and built-in pieces remain fixed in the furnished scene.
export const fixed: Rect[] = [
  [0,1.49,5.32,8.15], [0,1.28,8.15,9.08],
  [6.7,8,3.52,4.59], [6.56,7.9,9.56,10.77],
  ...furniture.slice(8,14), ...furniture.slice(18),
];
const obstacles: Rect[] = [
  [-7.1,.43,.96,7.41], [-8.03,-6.5,1.28,6.98], [-6.42,-5.19,.15,1.45],
  [-1.48,.22,.06,1.44], [-9.34,-5.43,-3,-1.94], [-2.99,2.99,-3,-1.89],
  [3.14,6.13,-3,.85], [5.87,8.44,-.63,.74], [-11,-10.29,.77,6.37],
  [-10.99,-9.87,.09,1.39], [1.27,2.94,5.42,7.19], [5.79,6.8,7.17,8.3],
  [-6.87,-5.73,7.09,8.3], [.48,1.71,3.07,4.28], [-8.56,-7.32,4.02,5.25],
  [-8.94,-7.24,-1.89,-.69], [1.34,2.6,-2.1,-1.38], [3.83,5.2,4.21,5.34],
  [-2.1,-.94,-7.16,-5.97], [-9.26,-8.08,-6.53,-5.35], [-6.64,-5.35,-6.48,-5.38],
  [-1.72,-.31,-8.11,-7.17], [-10.75,-9.24,-7,-5.69],
  [9.11,10.13,2.68,4.89], [12.2,13.25,2.68,4.89], [10.05,12.24,3.31,4.8],
];

function clear(rects: Rect[],x:number,y:number) {
  return !rects.some(([x1,x2,y1,y2])=>x>x1 && x<x2 && y>y1 && y<y2);
}

export function ground(world:World,x:number,y:number,plan?:WalkMap): number | undefined {
  const current=plan?.[world];
  if(current && !clear(current.solid,x,y))return;
  const rug=current?.rugs.find(({bounds:[l,r,b,t]})=>x>l && x<r && y>b && y<t);
  if(rug)return rug.top;
  if (world==="studio") {
    if (x<.42 || x>15.58 || y< -3.69 || y>11.57 || !clear(plan?fixed:furniture,x,y)) return;
    if (!plan && x>2.46 && x<6.11 && y>5.48 && y<9.1) return .06;
    if (x>9.75 && x<15.25 && y>-.4 && y<5.12) return .084;
    if (!plan && x>1.13 && x<4.21 && y>-1.88 && y<-.36) return .078;
    return x>4.94 && x<7.06 && y< -2.5 ? .052 : 0;
  }
  if (!clear(obstacles,x,y)) return;
  // Outer edges of the two terraces and the timber observatory.
  if (y< -2.44) {
    if (x> -5.26 && x< -3.12 && y>= -5.92) {
      if (y>= -2.8) return Math.abs(x+3.35)<.9 ? .05 : 0;
      const step=Math.min(7,1+Math.floor((-2.8-y)/.4));
      return step===7 ? -2.30 : -2.35*step/7+.036;
    }
    if (x< -9.42 || x>1.01 || y> -3.19 || y< -8.02 || (x< -8 && y< -6.59)) return;
    if (x>= -5.61 && x<= -2.8 && y> -5.9) return;
    return x< -3.27 && y> -7.63 && y< -5.61 && (x> -5.15 || y< -5.82) ? -2.3 : -2.35;
  }
  if (x>5.18 && x<9.13 && y>1.76 && y<3.84) {
    if (x<=5.6) return .045;
    return x>=8.4 ? 2.487 : Math.floor((x-5.6)/.4)*2.25/7+.30;
  }
  if (x>=9.13 && x<=13.16 && y>=.83 && y<=4.79) return 2.487;
  if (x< -10.79 || x>8 || y>8.01 || (x>5.25 && x<8.4 && y>1.08 && y<4.52)) return;
  if (Math.abs(x+3.35)<1.04 && y>.63 && y<1.45) return .22;
  return (Math.abs(y+.8)<.92 && x>=-6.44 && x<2.34) ||
    (Math.abs(x+3.35)<.93 && y<1.45) || (Math.abs(x-1.75)<.91 && y>-.5 && y<3.02) ||
    (x>=2.2 && x<5.55 && Math.abs(y-2.78)<.9) ? .05 : 0;
}

export function atDoor(world:World,x:number,y:number) {
  const door=doors[world];
  return Math.abs(x-door.x)<.56 && (y-door.y)*door.sign>=0 && Math.abs(y-door.y)<.25;
}

// A short step cannot climb a cliff, even when a tap destination is on the
// other side. Use the same clearance test for walking and tap pathfinding.
export function canStep(world:World,from:Spot,to:Spot,plan?:WalkMap) {
  const a=ground(world,from.x,from.y,plan), b=ground(world,to.x,to.y,plan);
  return a!==undefined && b!==undefined && Math.abs(a-b)<.42;
}

function segment(world:World,a:Spot,b:Spot,plan?:WalkMap) {
  const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)*12);
  let prev=a;
  for(let i=1;i<=n;i++){
    const next={x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n};
    if(!canStep(world,prev,next,plan)) return false;
    prev=next;
  }
  return true;
}

// Breadth-first on a 20 cm grid, then eliminate bends with line of sight.
// Runs on tap only. Anchor the grid to the start so a wall cannot trap it.
export function route(world:World,start:Spot,end:Spot,plan?:WalkMap):Spot[] {
  if (ground(world,end.x,end.y,plan)===undefined) return [];
  if (segment(world,start,end,plan)) return [end];
  const queue=[start], parents=[-1];
  const seen=new Set([0]);
  for(let i=0;i<queue.length;i++) {
    const here=queue[i];
    if(Math.hypot(here.x-end.x,here.y-end.y)<.31 && segment(world,here,end,plan)){
      const path=[end];
      let last=end;
      for(let k=i;parents[k]>=0;k=parents[k]){
        if(!segment(world,queue[parents[k]],last,plan)){
          last=queue[k];
          path.push(last);
        }
      }
      return path.reverse();
    }
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const next={x:here.x+.2*dx,y:here.y+.2*dy};
      const key=Math.round((next.x-start.x)*5)*512+Math.round((next.y-start.y)*5);
      if(seen.has(key) || !canStep(world,here,next,plan)) continue;
      seen.add(key);
      queue.push(next);
      parents.push(i);
    }
  }
  return [];
}
