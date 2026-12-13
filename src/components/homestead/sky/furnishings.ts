import * as T from "three";
import { anchors, arrange, definition, isWall, originOf, starter, type Frame, type Piece } from "./layout";
import { accessory } from "./props";
import type { Spot, World } from "./navigation";

const prefab:Record<string,RegExp>={
  core_desk_study:/^(Desk(?!Books)|TaskChair)/,
  core_sleep_bed:/^Bed(?!Panel|Light)/,
  core_lounge_sofa:/^Reading(?!Plant|Light)/,
  core_bookshelf_notes:/^LibraryTower/,
  core_finance_desk:/^KitchenBar/,
  core_courtyard_workout:/^Fitness(?!Rack)/,
  decor_checker_rug:/^Wool/,
  "starter-window-tree-left":/^WindowseatPlantA/,
  "starter-window-tree-right":/^WindowseatPlantB/,
  wall_pixel_art:/^LibraryPrint/,
  wall_cork_board:/^BedPanel/,
  "starter-cube-lamp":/^ReadingLight/,
  "starter-cube-lamp-bed":/^BedLight/,
  surface_book_stack:/^DeskBooks/,
};
const mounts:Record<string,number[]>={
  "starter-cube-lamp":[7.174,5.273,.666],
  "starter-cube-lamp-bed":[.73,3.53,.78],
  surface_book_stack:[1.274,11.193,1.063],
};
export function splitFurniture(studio:T.Group){
  const pieces=new Map<string,T.Group>();
  for(const [key,match] of Object.entries(prefab)){
    const inst=new T.Group(), batch=new T.Group();
    const a=anchors[key], [x,y,z]=mounts[key]??[a[0],a[1],a[5]??0];
    for(const o of [...studio.children])if(match.test(o.name))batch.add(o);
    batch.position.set(-x,-z,y);
    inst.add(batch);
    if(key==="wall_cork_board")batch.parent!.rotation.y=-Math.PI/2;
    const wrapper=new T.Group();
    wrapper.add(inst);
    pieces.set(key,wrapper);
  }
  return pieces;
}

export function template(p:Piece){
  const key=originOf(p)?.instanceId;
  return key && prefab[key]?key:p.itemKey;
}
function dispose(group:T.Object3D){
  group.removeFromParent();
  group.traverse(o=>{
    if(o instanceof T.Mesh || o instanceof T.LineSegments){
      o.geometry.dispose();
      o.material.dispose();
    }
  });
}
export function furnish(worlds:Record<World,T.Group>,scene:T.Scene,canvas:HTMLCanvasElement,shadow:T.Texture){
  const parts=splitFurniture(worlds.studio);
  const instances=new Map<string,T.Group>();
  const camera=new T.OrthographicCamera(-1,1,1,-1,.03,140);
  const ray=new T.Raycaster();
  let area:World="studio", editing=false, overhead=false;
  let layout=arrange(starter);
  const center=new T.Vector3();
  let zoom=1, wallSide=0;
  const guide=new T.Group();
  scene.add(guide);
  const gridLines=new T.GridHelper(22,22,0xfff3cd,0xfff3cd);
  gridLines.material.transparent=true;
  gridLines.material.opacity=.23;
  gridLines.material.depthWrite=false;
  gridLines.position.set(8,.096,-4);
  gridLines.scale.setScalar(.7);
  const marker=new T.Group();
  const box=new T.BoxGeometry(1,1,1);
  const outline=new T.LineSegments(new T.EdgesGeometry(box),new T.LineBasicMaterial({transparent:true,opacity:.96,depthTest:false,depthWrite:false}));
  const foot=new T.Mesh(box,new T.MeshBasicMaterial({transparent:true,opacity:.29,depthTest:false,depthWrite:false}));
  foot.renderOrder=12;
  outline.renderOrder=13;
  marker.add(outline,foot);
  const hints=new T.InstancedMesh(new T.CircleGeometry(.083,12),
    new T.MeshBasicMaterial({color:0xc0ffe4,transparent:true,opacity:.92,depthWrite:false}),500);
  hints.count=0;
  hints.frustumCulled=false;
  guide.add(gridLines,marker,hints);
  guide.visible=false;

  function add(f:Frame){
    const key=template(f.p);
    // Old hand-drawn saves may have regenerated IDs for a lamp or plant.
    const shared=parts.get(key);
    const root=shared?.parent?shared.clone(true):shared??accessory(key);
    const zone=definition(f.p).zoneId;
    root.name=zone?"Station-"+zone:"Item-"+key;
    root.userData={instance:f.p.instanceId,zone,prefab:!!shared};
    if(!parts.has(key) && f.p.surfaceType==="floor" && !definition(f.p).walkable){
      const shade=new T.Mesh(new T.PlaneGeometry(f.w*1.5,f.d*1.45),new T.MeshBasicMaterial({
        map:shadow,color:0x39182b,transparent:true,opacity:.62,depthWrite:false,
      }));
      shade.rotation.x=-Math.PI/2;
      shade.position.y=.013;
      shade.raycast=()=>{};
      root.add(shade);
    }
    instances.set(f.p.instanceId,root);
    return root;
  }

  function show(list:Piece[],id?:string,error=false){
    layout=arrange(list);
    const present=new Set(layout.frames.map(f=>f.p.instanceId));
    for(const [key,node] of instances)if(!present.has(key)){
      node.removeFromParent();
      if(!node.userData.prefab)dispose(node);
      instances.delete(key);
    }
    marker.visible=false;
    for(const f of layout.frames){
      const root=instances.get(f.p.instanceId)??add(f);
      const group=worlds[f.world];
      if(root.parent!==group)group.add(root);
      root.position.set(f.x,f.up,-f.y);
      root.rotation.y=f.yaw;
      if(id!==f.p.instanceId)continue;
      const wall=isWall(f.p);
      const h=wall?f.h:Math.max(.14,Math.min(f.h,1.86));
      marker.visible=f.world===area;
      marker.position.set(f.x,f.up+(wall?0:h/2),-f.y);
      marker.rotation.y=f.yaw;
      outline.scale.set(f.w+.065,h+.02,f.d+.068);
      foot.scale.set(f.w+.046,wall?h:.062,wall?.08:f.d+.046);
      foot.position.set(0,wall?0:-h/2+.048,wall?.145:0);
      outline.material.color.setHex(error?0xff4d59:0x91ffcf);
      foot.material.color.setHex(error?0xff2436:0x39feb6);
    }
  }

  function frame(){
    const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
    const wide=area==="studio"?(overhead?19.3:24.85):32.4;
    const tall=area==="studio"?(overhead?21.6:27.1):27.2;
    const span=Math.max(tall,wide/aspect)/zoom;
    camera.left=-span*aspect/2;camera.right=-camera.left;
    camera.top=span/2;camera.bottom=-camera.top;
    const dir=overhead?[0,50,.001]:wallSide===90?[45,19,9]:wallSide===270?[-45,19,9]:
      wallSide===360?[4,21,43]:[14,36,26];
    camera.position.copy(center).add(new T.Vector3(...dir));
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    gridLines.visible=area==="studio";
  }
  function overview(next:World,flat=false){
    area=next;overhead=flat;wallSide=0;zoom=1;
    if(area==="studio")center.set(8,1.58,-4);
    else center.set(.8,.87,.28);
    frame();
  }
  function focus(id:string){
    const f=layout.frames.find(a=>a.p.instanceId===id);
    if(!f)return;
    area=f.world;overhead=false;
    wallSide=isWall(f.p)?f.p.rotation||360:0;
    center.set(f.x,f.up+(isWall(f.p)?0:f.h*.33),-f.y);
    zoom=Math.min(4.9,17/Math.max(4,f.w+2,f.d+2));
    frame();
  }
  function pick(x:number,y:number){
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((x-r.left)*2/r.width-1,1-(y-r.top)*2/r.height),camera);
    const objects=[...instances.values()].filter(obj=>obj.parent===worlds[area]);
    const hit=ray.intersectObjects(objects,true).find(h=>h.object instanceof T.Mesh);
    let obj=hit?.object;
    while(obj && !obj.userData.instance)obj=obj.parent??undefined;
    const pos=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3())!;
    const point={x:pos.x,y:-pos.z};
    const target=hit?{x:hit.point.x,y:-hit.point.z}:point;
    return {id:obj?.userData.instance as string|undefined,point,target};
  }
  show(starter);
  return {
    show,overview,focus,pick,camera,frame,
    wallPoint(p:Piece){
      const n=p.rotation===0?new T.Vector3(0,0,1):new T.Vector3(1,0,0);
      const offset=p.rotation===0?11.79:p.rotation===90?-.18:-15.67;
      const t=ray.ray.intersectPlane(new T.Plane(n,offset),new T.Vector3())??ray.ray.at(50,new T.Vector3());
      return {x:t.x,y:-t.z};
    },
    guides(spots:Frame[]){
      hints.count=spots.length;
      const m=new T.Matrix4();
      spots.forEach((f,i)=>{
        if(isWall(f.p))m.makeRotationY(f.yaw).setPosition(f.x+.19*Math.sin(f.yaw),f.up,-f.y+.19*Math.cos(f.yaw));
        else m.makeRotationX(-Math.PI/2).setPosition(f.x,f.up+(f.p.surfaceType==="surface"?.04:.134),-f.y);
        hints.setMatrixAt(i,m);
      });
      hints.instanceMatrix.needsUpdate=true;
    },
    current:()=>layout,active:()=>editing,world:()=>area,
    start(w:World){editing=guide.visible=true;overview(w);},
    end(){editing=guide.visible=false;},
    zoom(factor:number){zoom=T.MathUtils.clamp(zoom*factor,.74,6);frame();},
    pan(a:Spot,b:Spot){
      center.x+=a.x-b.x;center.z+=b.y-a.y;
      center.x=T.MathUtils.clamp(center.x,area==="studio"?0:-11,16);
      center.z=T.MathUtils.clamp(center.z,-12,8);
      frame();
    },
    dispose(){
      for(const obj of parts.values())if(!obj.parent)dispose(obj);
    },
  };
}
export type Furnishings=ReturnType<typeof furnish>;
