import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { residents } from "../../src/components/homestead/sky/residents";
import { activities, activityAt, destinations } from "../../src/components/homestead/sky/activities";
import { atDoor, ground, type World } from "../../src/components/homestead/sky/navigation";

test("Door triggers, fall protection and furniture clearance",()=>{
  assert.equal(atDoor("island",-3.35,7.7),false);
  assert.equal(atDoor("island",-3.35,.85),true);
  assert.equal(atDoor("studio",6,-3.56),true);
  assert.equal(atDoor("studio",7,-3.56),false);
  assert.equal(ground("island",4.55,-2),undefined);
  assert.equal(ground("island",-2,-6.61),undefined);
  assert.equal(ground("studio",12.39,8.55),undefined);
  assert.equal(ground("studio",2,1.5),undefined);
  assert.equal(ground("studio",5,-4.02),undefined);
});

test("Walk the actual rig between all elevations, through both doors and around the loft",async()=>{
  const bytes=await readFile("public/models/sky-home/studio.glb");
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,"");
  const actor=residents(scene,new T.Texture());
  const camera=new T.PerspectiveCamera();
  const p=actor.position;
  let t=0;
  for(const dt of [1/60,1/30,.05]){
    actor.reset("island");
    const tick=()=>{
      const x=p.x,y=-p.z,w=actor.world();
      actor.tick(camera,t+=dt,dt);
      assert.ok(ground(actor.world(),p.x,-p.z)!==undefined);
      if(actor.world()===w)assert.ok(Math.hypot(x-p.x,y+p.z)<dt*4.36);
    };
    const go=(x:number,y:number)=>{
      assert.ok(actor.walkTo({x,y}),"No route to "+[x,y]);
      for(let i=0;i<22/dt && Math.hypot(p.x-x,p.z+y)>.001;i++)tick();
      assert.ok(Math.hypot(p.x-x,p.z+y)<.001,"Stuck at "+[p.x,-p.z]+" heading to "+[x,y]);
    };
    const cross=(dest:World)=>{
      assert.equal(actor.toDoor(),true);
      for(let i=0;i<25/dt && actor.world()!==dest;i++)tick();
      assert.equal(actor.world(),dest);
      for(let i=0;i<15;i++)tick();
      assert.equal(actor.world(),dest);
    };
    go(-8,-6.41);
    go(11.1,2.54);
    for(const {world,zone} of activities){
      if(world!=="island")continue;
      const {x,y}=destinations[zone];
      go(x,y);
      assert.equal(activityAt(world,p.x,-p.z),zone);
    }
    go(-3.35,7.8);
    cross("studio");
    go(2,-1.32);
    go(3.92,4.65);
    go(12.1,10);
    go(12.1,4.9);
    go(13,-2.1);
    for(const {world,zone} of activities){
      if(world!=="studio")continue;
      const {x,y}=destinations[zone];
      go(x,y);
      assert.equal(activityAt(world,p.x,-p.z),zone);
    }
    actor.typeAtDesk(true);
    actor.tick(camera,t+=dt,dt);
    actor.typeAtDesk(false);
    assert.equal(activityAt("studio",p.x,-p.z),"desk_study");
    actor.rest(true);
    actor.tick(camera,t+=dt,dt);
    actor.rest(false);
    cross("island");
    actor.key("s",true);
    for(let i=0;i<4/dt;i++)tick();
    assert.ok(p.z>=7.96 && p.z<=8.02);
    actor.key("s",false);
    actor.key("w",true);
    for(let i=0;i<5/dt && actor.world()==="island";i++)tick();
    assert.equal(actor.world(),"studio");
    actor.key("w",false);
    actor.stick(0,-1);
    for(let i=0;i<2/dt && actor.world()==="studio";i++)tick();
    assert.equal(actor.world(),"island");
  }
});
