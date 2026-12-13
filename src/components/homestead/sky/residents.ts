import * as T from "three";
import {approach,fromBind,type Layout} from "./layout";
import { starts, ground, doors, canStep, atDoor, route, type World, type Spot } from "./navigation";

// The GLB keeps each bevel batch on the same pivot. Collect all parts of a
// joint together before animating it so the fingers, shoes and fringe follow.
export function residents(studio: T.Group, shadowTexture: T.Texture) {
  const body = new T.Group();
  body.position.set(3.92, 0, -4.65);
  body.name = "Traveller";
  studio.add(body);
  const head = new T.Group();
  const eyes: T.Object3D[] = [];
  const headPivot = studio.children.find(p => p.name.startsWith("Fringe"))!;
  head.position.copy(headPivot.position);
  studio.add(head);
  body.attach(head);
  const ears: T.Object3D[] = [];
  const tails: T.Object3D[] = [];
  const limbs: [T.Object3D, number][] = [];
  const baseYaw = .79;
  const hinge = new T.Vector3(Math.cos(baseYaw), 0, -Math.sin(baseYaw));
  for (const part of [...studio.children]) {
    const name = part.name;
    if (/^Ears/.test(name)) ears.push(part);
    if (/^Wag/.test(name)) tails.push(part);
    if (/^(Fringe|Eyes)/.test(name)) {
      head.attach(part);
      if (name.startsWith("Eyes")) eyes.push(part);
      continue;
    }
    if (!/^(Arm|Leg|Hoodie)/.test(name)) continue;
    body.attach(part);
    if (/^(Leg|Arm)/.test(name)) {
      limbs.push([part, (/Left/.test(name) ? 1 : -1) * (/Arm/.test(name) ? -1 : 1)]);
    }
  }

  const puppy = new T.Group();
  puppy.name = "Biscuit";
  puppy.position.set(1.344,.711,-1.897);
  for(const part of [...studio.children]) {
    if (/^(Biscuit|Ears|Wag)/.test(part.name)) puppy.attach(part);
  }
  studio.add(puppy);
  const bed=puppy.position.clone();
  let layout:Layout|undefined;
  const pivot=new T.Vector3(0,1,0);
  const landing=new T.Vector3(2.63,0,-3.98);
  const sofa=new T.Vector3(5.31,.06,-6.23);
  let visit=0;
  function align(next:Layout){
    layout=next;
    const f=next.zones.get("sleep_bed");
    if(f){
      const a=fromBind(f,1.344,1.897,.711);
      const b=approach(next,"sleep_bed");
      bed.set(a.x,a.up,-a.y);
      landing.set(b.x,ground(b.world,b.x,b.y,next.plan)??0,-b.y);
      puppy.position.copy(bed);
      puppy.rotation.y=f.yaw;
      visit=0;
    }
    const s=next.zones.get("lounge_sofa");
    if(s){
      const t=approach(next,"lounge_sofa");
      sofa.set(t.x,ground(t.world,t.x,t.y,next.plan)??0,-t.y);
    }
    stop();
    if(!seated && !resting && ground(world,p.x,-p.z,next.plan)===undefined)reset(world);
  }
  function dogTick(dt:number) {
    if(visit<=0)return;
    visit=Math.max(0,visit-dt);
    const time=Math.min(visit,12-visit);
    const progress=T.MathUtils.smoothstep(time,.75,2);
    const jump=T.MathUtils.smoothstep(time,0,.75);
    puppy.position.copy(bed).lerp(landing,jump).lerp(sofa,progress);
    puppy.position.y+=.56*Math.sin(Math.PI*jump)+.084*Math.abs(Math.sin(6*Math.PI*progress));
    puppy.rotation.y=(layout?.zones.get("sleep_bed")?.yaw??0)*(1-jump)+jump*(visit<2 ? -.83 : 1.94-1.45*progress);
  }

  // Pivot axes stay in the bind orientation even as the player turns.
  const sideways = new T.Vector3(Math.sin(baseYaw), 0, Math.cos(baseYaw));
  const nod = new T.Quaternion();
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.18, .86),
    new T.MeshBasicMaterial({
      map: shadowTexture, transparent: true, color: 0x29130e, opacity: .65, depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.raycast = () => {};
  studio.add(shadow);

  const soles = [-1,1].map(direction => {
    const mesh = new T.Mesh(new T.PlaneGeometry(.42,.55),shadow.material);
    mesh.rotation.x = -Math.PI/2;
    mesh.raycast = () => {};
    studio.add(mesh);
    return {mesh,direction};
  });

  const actor = new T.Group();
  actor.name = "Walker";
  actor.add(body,shadow,...soles.map(s=>s.mesh));
  let world:World = "island";
  const keys = new Set<string>();
  const joystick = new T.Vector2();
  let waypoints:Spot[] = [];
  let stride = 0;
  let swing = 0;
  let level = 0;
  let resting = false;
  let seated = false;
  let happy = 0;
  const sleepPose=new T.Quaternion().setFromEuler(new T.Euler(-Math.PI/2,-baseYaw,Math.PI/2,"XZY"));
  const velocity = new T.Vector3();
  const p=body.position;

  function stop(){
    keys.clear();
    joystick.set(0,0);
    waypoints=[];
  }
  function place(w:World,x:number,y:number,yaw:number) {
    world=w;
    level=ground(w,x,y,layout?.plan) ?? 0;
    p.set(x,level,-y);
    body.rotation.set(0,yaw-baseYaw,0);
    waypoints=[];
  }
  function reset(w:World) {
    stop();
    swing = 0;
    const start=starts[w];
    place(w,start.x,start.y,start.yaw);
  }
  reset(world);
  function cross() {
    // Preserve heading and held keys. The short landing on the other side
    // prevents a second crossing until the player walks back to the door.
    const door=doors[world];
    const next=world==="island"?"studio":"island";
    const exit=doors[next];
    place(next,exit.x+T.MathUtils.clamp(p.x-door.x,-.36,.36),
      exit.y-exit.sign*(next==="studio" ? 1.69 : 1.27),body.rotation.y+baseYaw);
  }
  function walkTo(dest:Spot) {
    waypoints=route(world,{x:p.x,y:-p.z},dest,layout?.plan);
    return waypoints.length>0;
  }

  function tick(camera: T.Camera, t: number, dt: number) {
    dogTick(dt);
    if(seated){
      const desk=layout?.zones.get("desk_study");
      if(desk){
        const t=fromBind(desk,3.845,10.124,.207);
        p.set(t.x,t.up,-t.y);
      }else p.set(3.845,.207,-10.124);
      body.rotation.set(0,Math.PI-baseYaw+(desk?.yaw??0),0);
      head.rotation.set(0,.071*Math.sin(t*1.4),0);
      head.quaternion.multiply(nod.setFromAxisAngle(hinge,.088+.021*Math.sin(t*3.1)));
      for(const [limb,direction] of limbs){
        const motion=limb.name.startsWith("Arm") ? -1.41 + direction*.078*Math.sin(t*13) : -1.13;
        limb.quaternion.setFromAxisAngle(hinge,motion);
      }
      for(const eye of eyes)eye.scale.y=Math.min(1,.11+Math.abs((t%4.6)-2)*10);
      return;
    }
    if(resting) {
      const f=layout?.zones.get("sleep_bed");
      const q=f?fromBind(f,2.97,2.517,1.146):{x:2.97,y:2.517,up:1.146};
      body.position.set(q.x,q.up+.009*Math.sin(t*2),-q.y);
      body.quaternion.setFromAxisAngle(pivot,f?.yaw??0).multiply(sleepPose);
      for(const eye of eyes)eye.scale.y=.09;
      for(const [limb] of limbs)limb.quaternion.identity();
      head.rotation.set(0,0,0);
      return;
    }
    happy=Math.max(0,happy-dt);
    const move = velocity.set(0,0,0);
    let limit = dt * (keys.has("shift") ? 4.35 : 2.86);
    if (keys.size>Number(keys.has("shift")) || joystick.lengthSq()>0) {
      const forward = camera.getWorldDirection(new T.Vector3());
      forward.y = 0;
      forward.normalize();
      const right = new T.Vector3(-forward.z, 0, forward.x);
      move.addScaledVector(forward, joystick.y + Number(keys.has("w")) - Number(keys.has("s")));
      move.addScaledVector(right, joystick.x + Number(keys.has("d")) - Number(keys.has("a")));
      move.clampLength(0,1);
    } else if (waypoints.length) {
      const goal=waypoints[0];
      move.set(goal.x-p.x,0,-goal.y-p.z);
      if(move.length()<=limit) {
        limit=move.length();
        waypoints.shift();
      }
      move.normalize();
    }
    const oldX=p.x, oldZ=p.z;
    move.multiplyScalar(limit);
    const n=Math.ceil(move.length()/.08);
    for(let i=0;i<n;i++){
      const from={x:p.x,y:-p.z};
      const to={x:p.x+move.x/n,y:-p.z-move.z/n};
      if(canStep(world,from,to,layout?.plan)) p.set(to.x,p.y,-to.y);
      else if(canStep(world,from,{x:to.x,y:from.y},layout?.plan)) p.x=to.x;
      else if(canStep(world,from,{x:from.x,y:to.y},layout?.plan)) p.z=-to.y;
    }
    const distance = Math.hypot(p.x-oldX,p.z-oldZ);
    if (distance < .00001 && dt>0) waypoints=[];
    else if (distance>0) {
      const targetYaw = Math.atan2(p.x-oldX, p.z-oldZ) - baseYaw;
      const delta = targetYaw - body.rotation.y;
      body.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt*15));
    }
    if (atDoor(world,p.x,-p.z)) cross();
    swing = T.MathUtils.damp(swing, distance > 0 ? 1 : 0, 15, dt);
    stride += distance * 5.55;
    const y = ground(world,p.x,-p.z,layout?.plan) ?? level;
    level = T.MathUtils.damp(level,y,27,dt);
    const step = Math.sin(stride) * swing;
    p.y = level + .056 * Math.abs(step) + .171 * Math.sin(Math.PI * happy / .46);
    shadow.position.set(p.x, y + .005, p.z);
    const yaw = body.rotation.y + baseYaw;
    for (const {mesh,direction} of soles) {
      const x = direction * .127;
      const z = .05 - direction * .27 * step;
      mesh.position.set(p.x + Math.cos(yaw)*x + Math.sin(yaw)*z, y + .006,
                        p.z - Math.sin(yaw)*x + Math.cos(yaw)*z);
      mesh.rotation.set(-Math.PI/2,yaw,0,"YXZ");
    }
    for (const [limb, direction] of limbs) {
      const arm = limb.name.startsWith("Arm");
      const motion = happy>0 && arm ? 1.28*Math.sin(Math.PI*happy/.46) : arm ? .42 * step + .027 * Math.sin(t * 1.9) * (1 - swing) : .53 * step;
      limb.quaternion.setFromAxisAngle(hinge, direction * motion);
    }
    head.rotation.set(0, .11 * Math.sin(t * 1.21) * (1 - swing), 0);
    head.quaternion.multiply(nod.setFromAxisAngle(hinge, .019 * Math.sin(t * 1.9)));
    head.quaternion.multiply(nod.setFromAxisAngle(sideways, .036 * Math.sin(t * .87)));
    const blink = Math.min(1, Math.abs((t % 4.65) - 3.22) / .102);
    for (const eye of eyes) eye.scale.y = .08 + .92 * blink * blink;

    ears.forEach(part => part.rotation.y = .15 * Math.sin(t * 1.32));
    tails.forEach(part => part.rotation.y = .57 * Math.sin(t * 8.3));
  }

  return {
    tick, actor, reset, stop, walkTo, align,
    face(yaw:number){body.rotation.y=yaw-baseYaw;},
    celebrate(){happy=.46;},
    callDog(){if(!visit)visit=12;},
    typeAtDesk(value:boolean){
      if(value===seated)return;
      seated=value;
      shadow.visible=!value && !resting;
      soles.forEach(({mesh})=>{mesh.visible=shadow.visible;});
      if(!seated){
        const t=layout?approach(layout,"desk_study"):{world:"studio" as const,x:3.85,y:8.76};
        place(t.world,t.x,t.y,Math.PI+(layout?.zones.get("desk_study")?.yaw??0));
      }
    },
    rest(value:boolean){
      if(resting===value)return;
      resting=value;
      shadow.visible=!resting;
      soles.forEach(({mesh})=>{mesh.visible=!resting;});
      reset("studio");
    },
    position:p,
    world:()=>world,
    yaw:()=>body.rotation.y,
    heading:()=>body.rotation.y+baseYaw,
    navigating:()=>waypoints.length>0,
    groundY:()=>level,
    toDoor:()=>walkTo({x:doors[world].x,y:doors[world].y+doors[world].sign*.06}),
    stick(x:number,y:number) {
      joystick.set(x,y);
      waypoints=[];
    },
    key(key: string, down: boolean) {
      if (down) {
        keys.add(key);
        if(key!=="shift") waypoints=[];
      } else keys.delete(key);
    },
  };
}
