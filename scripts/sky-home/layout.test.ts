import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { HOME_ITEM_CATALOG, validateFullHomeLayout } from "@lifeos/domain";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  approach, arrange, available, blocked, conflict, fromBind, nearby,
  put, starter, suggest, turn, type Piece,
} from "../../src/components/homestead/sky/layout";
import { accessory } from "../../src/components/homestead/sky/props";
import { splitFurniture,template } from "../../src/components/homestead/sky/furnishings";
import { ground } from "../../src/components/homestead/sky/navigation";

const owned=Object.fromEntries(HOME_ITEM_CATALOG.map(d=>[d.itemKey,d.starterQuantity || 1]));
function verify(list:Piece[]){
  const result=validateFullHomeLayout(list,owned);
  assert.ok(result.valid,result.error);
  const a=arrange(list);
  assert.equal(a.frames.length,list.length);
  assert.equal(blocked(a),"");
  for(const p of list)assert.equal(conflict(p,list,a),"",p.itemKey);
  for(const [zone] of a.zones){
    const dest=approach(a,zone);
    assert.equal(nearby(a,dest.world,dest.x,dest.y),zone);
  }
  return a;
}
test("All 30 items have model geometry, matching icons, and routable placements",async()=>{
  const glb=await readFile("public/models/sky-home/studio.glb");
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer,"");
  const parts=splitFurniture(scene);
  verify(starter);
  let list=starter;
  for(const d of HOME_ITEM_CATALOG){
    await readFile("public/models/sky-home/items/"+d.itemKey+".webp");
    if(!d.priceGold)continue;
    const p=suggest(d.itemKey,list,d.category==="outdoor"?"island":"studio");
    assert.ok(p,d.itemKey);
    list=put(list,p);
  }
  verify(list);
  for(const p of list){
    const object=parts.get(template(p))??accessory(p.itemKey);
    const box=new T.Box3().setFromObject(object);
    assert.ok(!box.isEmpty() && Number.isFinite(box.min.y),p.itemKey);
  }
});
test("A rotated desk carries books, shifts its seat and clears the previous floor",()=>{
  const desk=starter.find(p=>p.itemKey==="core_desk_study")!;
  const rotated=turn(desk);
  assert.ok(conflict(rotated,starter));
  const next=available(rotated,starter,"studio").at(-1)!;
  assert.ok(next);
  const a=verify(put(starter,next.p));
  const f=a.zones.get("desk_study")!;
  const books=a.frames.find(f=>f.p.itemKey==="surface_book_stack")!;
  const expected=fromBind(f,1.274,11.193,1.063);
  assert.equal(books.x,expected.x);
  assert.equal(books.y,expected.y);
  assert.equal(books.yaw,Math.PI/2);
  const chair=fromBind(f,3.845,10.124,.207);
  assert.equal(ground("studio",chair.x,chair.y,a.plan),undefined);
  assert.notEqual(ground("studio",1.5,11,a.plan),undefined);
});
test("Block the front door, wall glazing and occupied surfaces before saving",()=>{
  const plant=starter.find(p=>p.itemKey==="decor_window_tree")!;
  assert.ok(conflict({...plant,gridX:8,gridZ:12},starter));
  const poster=starter.find(p=>p.itemKey==="wall_cork_board")!;
  assert.ok(conflict({...poster,gridZ:15},starter));
  const book=starter.find(p=>p.itemKey==="surface_book_stack")!;
  assert.ok(conflict({...book,instanceId:"another"},starter));
  const lamp=suggest("decor_floor_lamp",starter,"studio")!;
  const bed=starter.find(p=>p.itemKey==="core_sleep_bed")!;
  verify(put(put(starter,lamp),turn(bed)));
});
