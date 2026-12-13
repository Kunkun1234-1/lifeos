import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { furnish } from "./furnishings";
import { approach, fromBind, nearby as nearbyZone, type Piece } from "./layout";
import { residents } from "./residents";
import { doors, type World } from "./navigation";
import { followCamera } from "./follow";
import { projectScreen } from "./project-screen";
import { activities, activityAt, destinations, type Interactions } from "./activities";

type Point = [number,number,number];
type Shot = {
  eye: Point;
  target: Point;
  width: number;
  world: World;
  height: number;
};

// The coordinates below use the same metric, Z-up axes as the Blender sources.
// Width and height are the minimum visible spans at the orbit target.
export const shots = {
  welcome: {world:"studio",eye:[6.84,-1.8,2.18],target:[2.83,6.64,1.2],width:14.42,height:7.76},
  work: {world:"studio",eye:[6.84,7.86,2.92],target:[3.9,10.75,1.5],width:4.97,height:3.31},
  nap: {world:"studio",eye:[4.49,4.13,2.84],target:[1.78,2.11,.99],width:4.56,height:3.13},
  island: { world: "island", eye: [-32,-46,20], target:[0,0,-2.54], width:36.9, height:30.8 },
  lookout: { world: "island", eye:[1,-19,9], target:[9.1,1,2.67], width:16.7, height:10.6 },
  studio: { world: "studio", eye:[35,-32,31.52], target:[8,4,.18], width:26.9, height:22.5 },
  inside: { world: "studio", eye:[5.92,-2.13,2.2], target:[7.45,6.5,1.11], width:16.4, height:9.11 },
  boy: { world: "studio", eye:[6.94,3.25,1.86], target:[3.92,4.65,.825], width:1.69, height:2.69 },
  desk: { world: "studio", eye:[7.77,5.6,2.4], target:[3.75,11,1.76], width:7.13, height:4.58 },
  puppy: { world: "studio", eye:[4.1,.33,1.61], target:[1.35,1.93,1.04], width:2.13, height:1.27 },
} satisfies Record<string,Shot>;
export type View = keyof typeof shots | "follow";
const point = ([x,y,z]: Point) => new T.Vector3(x,z,-y);
const setup = {
  island: {
    sun: [19,-10,23], center:[0,0,0], radius:19,
    lanterns: [
      [-5.96,-2.29,.59],[2.48,-2.31,.59],[-1.51,-6.57,-1.76],[-8.67,-5.94,-1.76],
      [6.13,.27,.59],[1.1,3.66,.59],[-7.87,4.61,.59],[9.62,3.84,3.98],[12.72,3.84,3.98],
      [13.57,.4,3.74],[13.57,5.2,3.74],
    ],
    bulbs: [
      [-3.36,.18,2.1,12],[-7.12,3.9,1.96,8],[11.16,2.48,4.29,14],
      [-5.95,-2.29,1.1,4.6],[2.48,-2.31,1.1,4.6],[-1.51,-6.57,-1.2,4.6],
    ],
  },
  studio: {
    sun: [-10,-2,11], center:[8,4,0], radius:12.5,
    lanterns: [[.73,3.53,1.17],[.72,6.85,1.13],[7.17,5.27,1.05],[2,11.39,1.36],[1.26,11.08,2.97],
      [10.98,8.58,2.76],[12.45,8.58,2.76],[13.92,8.58,2.76],[14.52,-.774,1.18],[8.71,-3.42,1.41]],
    bulbs: [
      [.72,3.53,1.57,2.96],[.8,6.82,1.42,1.03],[7.17,5.27,1.37,2.72],
      [1.27,11.1,2.79,3.87],[2,11.28,1.74,1.4],[4.51,11.22,2.34,1.28],
      [4.45,11.24,3.19,.67],[12.45,8.58,2.37,5.7],[14.52,-.774,1.56,3.9],
      [8.71,-3.34,1.8,3.2],[6,-3.37,2.27,2.8],
    ],
  },
} satisfies Record<World,{sun:Point;center:Point;radius:number;lanterns:Point[];bulbs:[number,number,number,number][]}>;

function falloff() {
  const image = document.createElement("canvas");
  image.width = image.height = 128;
  const ctx = image.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,"#ffffffff");
  gradient.addColorStop(.29,"#ffffff88");
  gradient.addColorStop(.58,"#ffffff23");
  gradient.addColorStop(1,"#ffffff00");
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  return new T.CanvasTexture(image);
}

function rig(world: World, model: T.Group, soft: T.Texture) {
  const config = setup[world];
  const room = world === "studio";
  const sun = new T.DirectionalLight();
  sun.position.copy(point(config.sun));
  sun.target.position.copy(point(config.center));
  sun.castShadow = true;
  const r = config.radius;
  Object.assign(sun.shadow.camera,{left:-r,right:r,bottom:-r,top:r,near:.1,far:62});
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.bias = -.00016;
  sun.shadow.normalBias = room ? .011 : .034;
  const hemi = new T.HemisphereLight(0xd9e4ff,0xffd6d0);
  const fill = new T.DirectionalLight(0xffe6d0,room ? .95 : .62);
  fill.position.set(room ? 5 : -8,6,7);
  model.add(sun,sun.target,hemi,fill);
  const lights = config.bulbs.map(([x,y,z,power])=>{
    const lamp = new T.PointLight(0xffab47, power, room ? 3.93 : 6.6, 1.81);
    lamp.position.copy(point([x,y,z]));
    model.add(lamp);
    return lamp;
  });
  const flare = new T.SpriteMaterial({
    map:soft, color:0xff9b2a, blending:T.AdditiveBlending,
    transparent:true, depthTest:true, depthWrite:false, toneMapped:false,
  });
  const glows = config.lanterns.map(xyz=>{
    const sprite = new T.Sprite(flare);
    sprite.position.copy(point(xyz));
    sprite.scale.setScalar(room ? 1.52 : 2.8);
    model.add(sprite);
    return sprite;
  });
  if(room) {
    // Reparent lights with their fixtures when the authoring groups are split.
    for(const [i,key] of [[0,"BedLight"],[2,"ReadingLight"],[3,"Desk"]] as const)glows[i].name=key+"Glow";
    lights[0].name="BedLightFX";
    lights[2].name="ReadingLightFX";
    lights[4].name="DeskLampFX";
    lights[5].name="DeskDisplayFX";
  }
  const backdrop = new Set<T.MeshStandardMaterial>();
  const adjusted = new Set<T.MeshStandardMaterial>();
  model.traverse(child=>{
    if (!(child instanceof T.Mesh)) return;
    const material: T.MeshStandardMaterial = child.material;
    if (material.name === "Vista") {
      backdrop.add(material);
      material.emissive.setHex(0x000000);
    }
    child.castShadow = !["Lantern","Window","Vista","Sunbeam","LED"].includes(material.name)
      && !child.name.startsWith("Clouds");
    child.receiveShadow = true;
    material.side = T.FrontSide;
    if (material.emissiveIntensity > 2 && !adjusted.has(material)) {
      material.emissiveIntensity *= .61;
      adjusted.add(material);
    }
  });
  if (room) {
    // Broad contact shadows anchor furniture on the cutaway floor.
    const footprints = [[1.85,2.03,4.78,3.39],[.71,6.65,1.56,3.43],[3.53,11.1,8.35,2.61],
      [7.25,7.8,2.65,4.47],[7,5.23,2.42,1.82],[3.86,9.95,1.87,1.61],[2.3,-2.72,2.7,1.48],
      [12.45,8.53,6,3.72],[12.66,11.4,8.34,2.3],[14.48,2.52,3.2,7.5],
      [9.44,2.39,2.27,6.16],[10.1,-3.41,5.87,1.62],[7.45,-3.38,1.62,1.42]];
    const shape=new T.PlaneGeometry();
    const shade=new T.MeshBasicMaterial({
      color:0x301119,transparent:true,map:soft,opacity:.6,depthWrite:false,
    });
    for (const [x,y,w,h] of footprints) {
      const contact=new T.Mesh(shape,shade);
      contact.position.set(x,.004,-y);
      contact.rotation.x=-Math.PI/2;
      contact.scale.set(w,h,1);
      contact.name=({1.85:"Bed",3.53:"Desk",7.25:"Reading",7:"Reading",3.86:"TaskChair",12.45:"KitchenBar"} as Record<number,string>)[x]??"";
      contact.raycast=()=>{};
      model.add(contact);
    }
  }
  const anchor = new T.Vector3();
  const difference = new T.Vector3();
  function illuminate(night: boolean) {
    hemi.intensity = night ? (room ? 1.06 : .84) : (room ? 1.63 : 1.98);
    hemi.color.setHex(night ? 0x779bff : 0xdce7ff);
    hemi.groundColor.setHex(night ? 0x8b83d8 : 0xffd6d3);
    sun.color.setHex(night ? 0x7196ff : 0xffdeb0);
    sun.intensity = night ? 1.25 : (room ? 2.28 : 2.95);
    fill.intensity = night ? .18 : (room ? .78 : .49);
    for(const m of backdrop) m.color.setHex(night ? 0x99b3e1 : 0xffffff);
    flare.opacity = night ? .71 : .4;
    lights.forEach((l,i)=>{l.intensity=config.bulbs[i][3]*(night ? 1.12 : .79);});
  }
  function moveGlow(camera: T.Camera) {
    glows.forEach((g,i)=>{
      const [x,y,z] = config.lanterns[i];
      anchor.set(x,z,-y);
      difference.copy(camera.position);
      if(g.parent && g.parent!==model)g.parent.worldToLocal(difference);
      difference.sub(anchor).normalize();
      g.position.copy(anchor).addScaledVector(difference,room ? .32 : .51);
    });
  }
  return { illuminate, moveGlow, dispose:()=>sun.shadow.dispose() };
}

function spray(model: T.Group) {
  const drops = new T.InstancedMesh(new T.BoxGeometry(.067,.15,.067),
    new T.MeshBasicMaterial({color:0xd7f9ff}),72);
  drops.frustumCulled = false;
  model.add(drops);
  const m = new T.Matrix4();
  const clouds = model.getObjectByName("Clouds");
  const falls = [[2.82,.1,1.9],[4.07,-1.75,1.51],[4.98,-3.2,1.09]];
  return (t:number) => {
    if (clouds) clouds.position.x = Math.sin(t*.125)*1.44;
    for(let i=0;i<drops.count;i++){
      const [z,y,h] = falls[i%3];
      const progress = (t*1.07 + i*.61803399)%1;
      const x = 4.66 + (Math.sin(i*5.41)*.87);
      const scale = Math.sin(progress * Math.PI);
      m.makeScale(scale*.64,scale,scale);
      m.setPosition(x,y-h*progress**1.43,z+.4+progress*.11);
      drops.setMatrixAt(i,m);
    }
    drops.instanceMatrix.needsUpdate = true;
  };
}

function release(root: T.Object3D) {
  root.traverse(node=>{
    if(node instanceof T.InstancedMesh) node.dispose();
    if(node instanceof T.Mesh || node instanceof T.Sprite) {
      if(node instanceof T.Mesh) node.geometry.dispose();
      node.material.dispose();
    }
  });
}

export async function openScene(canvas: HTMLCanvasElement, sources: Record<World,string>,
  updateView:(view:View,world:World)=>void, signal: AbortSignal, actions?:Interactions) {
  if(signal.aborted)return;
  const loader = new GLTFLoader();
  const result = await Promise.all([loader.loadAsync(sources.island), loader.loadAsync(sources.studio)]);
  const worlds = {island:result[0].scene,studio:result[1].scene};
  if(signal.aborted) { Object.values(worlds).forEach(release); return; }
  const renderer = new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"high-performance"});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(40,1,.055,230);
  const controls = new OrbitControls(camera,canvas);
  controls.enableDamping = true;
  controls.dampingFactor = .115;
  controls.maxPolarAngle = Math.PI*.495;
  controls.minPolarAngle = .04;
  controls.zoomSpeed = .82;
  controls.rotateSpeed = .68;
  controls.screenSpacePanning = true;
  const texture = falloff();
  const rigs = {island:rig("island",worlds.island,texture),studio:rig("studio",worlds.studio,texture)};
  const people = residents(worlds.studio,texture);
  const screen=actions ? projectScreen(worlds.studio) : null;
  const cascade = spray(worlds.island);
  scene.add(worlds.island,worlds.studio,people.actor);
  const rim = new T.PointLight(0xffdaac, 3.7, 2.54, 2);
  scene.add(rim);
  const furniture=actions?furnish(worlds,scene,canvas,texture):null;
  if(furniture)people.align(furniture.current());
  let follow = followCamera(worlds);
  const ceiling = worlds.studio.children.filter(o=>o.name.startsWith("Ceiling"));
  ceiling.forEach(obj=>obj.traverse(mesh=>{mesh.castShadow=false;}));
  const south = worlds.studio.children.filter(o=>o.name.startsWith("South"));
  const east = worlds.studio.children.filter(o=>o.name.startsWith("East"));
  const leaves = {
    studio: south.filter(o=>o.name.startsWith("SouthDoor")),
    island: worlds.island.children.filter(o=>o.name.startsWith("PorchDoor")),
  };
  let view:View = "island";
  let world:World = "island";
  let last = 0, elapsed = 0;
  const dim = new T.Vector2();
  let raf = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const focus = new T.Vector3();
  const tracking = new T.Vector3();
  const yAxis = new T.Vector3(0,1,0);
  let activeCamera=camera;
  let snap=true;
  let locked=false;
  let pose:"nap"|"stroll"|null=null;
  let nearby:ReturnType<typeof activityAt>=null;
  const stroll=[{x:1.6,y:-.64},{x:3.32,y:2.92},{x:11.1,y:2.42},
    {x:1.64,y:2.78},{x:-4.27,y:-.89},{x:-7.75,y:-6.62},{x:-4.13,y:-6.17}];
  let waypoint=0;
  let afterDoor: keyof typeof destinations | null=null;
  const destination=(zone:keyof typeof destinations)=>furniture?approach(furniture.current(),zone):{
    world:activities.find(a=>a.zone===zone)!.world,...destinations[zone],
  };
  function syncWorld() {
    world=people.world();
    worlds.studio.visible=world==="studio";
    worlds.island.visible=world==="island";
    snap=true;
    updateView(view,world);
  }
  function actorTarget(){
    return focus.copy(people.position).setY(people.groundY() + (view==="boy" ? .825 : 1.14));
  }
  let steerRoute=false;
  controls.addEventListener("start",()=>{steerRoute=false;});
  function frameShot(next:View,reset=false,crossing=false) {
    afterDoor=null;
    people.typeAtDesk(false);
    view=next;
    const dest = next==="follow" || next==="boy" ? world : shots[next].world;
    if(!crossing) {
      people.stop();
      if(reset || dest!==world) people.reset(dest);
    }
    steerRoute=false;
    syncWorld();
    controls.enableDamping=false;
    controls.update();
    controls.enablePan=next!=="follow" && next!=="boy";
    controls.maxPolarAngle=next==="follow"?1.49:Math.PI*.495;
    controls.minPolarAngle=next==="follow" ? .38 : .04;
    controls.minDistance=next==="follow"?2.85:world==="island" && next!=="boy"?3.5:.5;
    controls.maxDistance=next==="follow"?7.5:world==="island"?136:115;
    if(next==="follow"){
      controls.target.copy(actorTarget());
      const yaw=crossing ? (world==="island" ? 0 : Math.PI) : people.heading();
      const length=camera.aspect<.76?4.86:4.1;
      camera.position.set(-Math.sin(yaw)*length,1.45,-Math.cos(yaw)*length).add(controls.target);
      camera.fov=camera.aspect<.76?62:51;
    } else {
      if(next==="welcome" && reset)people.face(Math.PI-.28);
      if(next==="work")people.typeAtDesk(true);
      const s=shots[next];
      const aim=point(s.target);
      const offset=point(s.eye).sub(aim);
      const station=next==="work" || next==="desk"?"desk_study":next==="nap" || next==="puppy"?"sleep_bed":null;
      const mounted=station && furniture?.current().zones.get(station);
      if(mounted){
        const at=fromBind(mounted,aim.x,-aim.z,aim.y);
        aim.set(at.x,at.up,-at.y);
        offset.applyAxisAngle(yAxis,mounted.yaw);
      }
      if(next==="boy") {
        aim.copy(actorTarget());
        offset.applyAxisAngle(yAxis,people.yaw());
      }
      const span=mounted?Math.min(s.width/Math.max(camera.aspect,.01),s.width*1.16):s.width/camera.aspect;
      const visible=next==="welcome" ? (camera.aspect<.8 ? 10.6 : Math.max(7.76,Math.min(10.2,span))) : Math.max(s.height,span);
      if(mounted && (mounted.yaw || !mounted.original)){
        const side=offset.clone().applyAxisAngle(yAxis,-mounted.yaw);
        side.x*=-1;
        side.applyAxisAngle(yAxis,mounted.yaw);
        const clearance=(delta:T.Vector3)=>{
          const eye=aim.clone().add(delta);
          return Math.min(eye.x,15.95-eye.x,12+eye.z,4-eye.z);
        };
        if(clearance(offset)<.8 && clearance(side)>clearance(offset))offset.copy(side);
      }
      camera.fov=Math.min(88,2*T.MathUtils.radToDeg(Math.atan(visible/(2*offset.length()))));
      const distance=visible/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)));
      camera.position.copy(aim).add(offset.setLength(distance));
      controls.target.copy(aim);
    }
    controls.update();
    controls.enableDamping=true;
    camera.updateProjectionMatrix();
  }

  function size() {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if(!h || !w || (dim.x===w && dim.y===h)) return;
    dim.set(w,h);
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    if(furniture?.active()){furniture.frame();return;}
    if(view==="follow"){
      camera.fov=camera.aspect<.76?62:51;
      camera.updateProjectionMatrix();
    } else frameShot(view);
  }
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  size();
  let night=false;
  function light(n:boolean) {
    night=n;
    rigs.island.illuminate(n);
    rigs.studio.illuminate(n);
    renderer.toneMappingExposure=n ? 1.22 : 1.08;
  }
  light(false);

  function draw(time:number) {
    if(furniture?.active()){
      const area=furniture.world(), lens=furniture.camera;
      worlds.studio.visible=area==="studio";
      worlds.island.visible=area==="island";
      people.actor.visible=false;
      south.forEach(o=>{o.visible=false;});
      east.forEach(o=>{o.visible=lens.position.x<0;});
      ceiling.forEach(o=>{o.visible=false;});
      for(const obj of worlds.studio.children){
        if(/^(KitchenTrack|Ceiling)/.test(obj.name))obj.visible=false;
        if(/^Station-sleep_bed/.test(obj.name))obj.visible=true;
      }
      rim.intensity=0;
      rigs[area].moveGlow(lens);
      renderer.render(scene,lens);
      last=time;
      raf=requestAnimationFrame(draw);
      return;
    }
    if (locked && time-last<120) {
      raf=requestAnimationFrame(draw);
      return;
    }
    const dt = Math.min(.05,(time-last)/1000);
    last=time;
    if (!reduced) elapsed+=dt;
    if(pose==="stroll" && !locked && !people.navigating()){
      people.walkTo(stroll[waypoint++%stroll.length]);
    }
    people.tick(camera,elapsed,dt);
    const p=people.position;
    if(actions) {
      const next=furniture?nearbyZone(furniture.current(),people.world(),p.x,-p.z):activityAt(people.world(),p.x,-p.z);
      if(next!==nearby){ nearby=next; actions.nearby(next); }
    }
    if (people.world()!==world) {
      if(view==="follow") syncWorld();
      else frameShot("follow",false,true);
      if(afterDoor) {
        steerRoute=people.walkTo(destination(afterDoor));
        afterDoor=null;
      }
      if(!reduced) canvas.animate([{opacity:.16},{opacity:1}],{duration:230,easing:"ease-out"});
    }
    if(world==="island")cascade(elapsed);
    rim.intensity=night ? .87 : world==="island" ? 1.25 : 3.7;
    rim.position.set(p.x-.83,people.groundY()+2.77,p.z+.36);
    const door=doors[world];
    const proximity=Math.hypot(p.x-door.x,p.z+door.y);
    const opening=1-T.MathUtils.smoothstep(proximity,.38,1.48);
    for(const leaf of leaves[world]){
      const dir=leaf.name.endsWith("Left")?-1:1;
      leaf.position.x=dir*opening*(world==="island" ? .79 : -.82);
      leaf.position.z=opening*(world==="island"?-.11:.13);
    }
    if(view==="follow" || view==="boy"){
      tracking.subVectors(actorTarget(),controls.target);
      if(!snap && view==="follow" && !reduced) tracking.multiplyScalar(1-Math.exp(-dt*13));
      camera.position.add(tracking);
      controls.target.add(tracking);
      if(steerRoute && view==="follow" && people.navigating() && !reduced) {
        // Only turn behind the character during automatic routes. Dragging
        // immediately returns the orbit to the player.
        const delta=people.heading()+Math.PI-controls.getAzimuthalAngle();
        const angle=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*5));
        camera.position.sub(controls.target).applyAxisAngle(yAxis,angle).add(controls.target);
      }
    }
    controls.update();
    if(world==="studio"){
      south.forEach(o=>{o.visible=camera.position.z<3.85;});
      east.forEach(o=>{o.visible=camera.position.x<15.88;});
      ceiling.forEach(o=>{o.visible=camera.position.y<4.17;});
    }
    // Cut away walls between the camera and a relocated workstation or bed.
    const clip=view==="work" || view==="desk"?1.51:view==="nap"?2.05:view==="puppy"?.91:0;
    const near=clip?Math.max(.055,camera.position.distanceTo(controls.target)-clip):.055;
    if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix();}
    activeCamera=camera;
    if(view==="follow" || view==="boy"){
      worlds[world].updateMatrixWorld();
      activeCamera=follow(world,camera,controls.target,dt,snap);
    }
    snap=false;
    rigs[world].moveGlow(activeCamera);
    renderer.render(scene,activeCamera);
    raf = requestAnimationFrame(draw);
  }
  raf=requestAnimationFrame(draw);

  function toggleFollow() {
    frameShot(view==="follow" ? world : "follow");
  }
  function doorway() {
    afterDoor=null;
    if(view!=="follow") frameShot("follow");
    steerRoute=people.toDoor();
  }
  function visit(zone:keyof typeof destinations){
    if(view!=="follow")frameShot("follow");
    const target=destination(zone);
    if(world!==target.world){
      doorway();
      if(steerRoute)afterDoor=zone;
    } else {
      afterDoor=null;
      steerRoute=people.walkTo(target);
    }
    return steerRoute;
  }
  const raycaster = new T.Raycaster();
  const down = new T.Vector2();
  let pointer = -1;
  canvas.addEventListener("pointerdown",e=>{
    if(locked || pose)return;
    pointer = e.isPrimary && e.button===0 ? e.pointerId : -1;
    down.set(e.clientX,e.clientY);
  },{signal});
  canvas.addEventListener("pointerup",e=>{
    if(locked || pose || pointer!==e.pointerId || down.distanceTo(new T.Vector2(e.clientX,e.clientY))>6) return;
    const rect=canvas.getBoundingClientRect();
    raycaster.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-2*(e.clientY-rect.top)/rect.height),activeCamera);
    const objects=worlds[world].children.filter(obj=>obj.visible);
    if(view!=="follow")objects.push(people.actor);
    const hit=raycaster.intersectObjects(objects,true).find(h=>h.object instanceof T.Mesh);
    if(!hit)return;
    let object:T.Object3D=hit.object;
    while(object.parent && object.parent!==worlds[world] && object!==people.actor) object=object.parent;
    const name=object.name;
    const activity=actions && activities.find(a=>a.world===world && a.mesh.test(name));
    if(actions && object.userData.zone)actions.open(object.userData.zone);
    else if(actions && activity)actions.open(activity.zone);
    else if(object.userData.instance && furniture){
      const def=furniture.current().frames.find(f=>f.p.instanceId===object.userData.instance);
      const host=def && furniture.current().frames.find(f=>f.p.instanceId===def.p.parentInstanceId);
      const zone=host && activities.find(a=>furniture.current().zones.get(a.zone)===host)?.zone;
      if(zone)actions?.open(zone);
      else if(def?.p.itemKey==="decor_checker_rug" || def?.p.itemKey==="decor_round_rug" || def?.p.itemKey==="decor_shiba_cushion")
        people.walkTo({x:hit.point.x,y:-hit.point.z});
    }
    else if(object===people.actor) frameShot("boy");
    else if(/^(Cottage|Slate|PorchDoor|SouthDoor|Welcome)/.test(name) ||
      (name.startsWith("South") && Math.abs(hit.point.x-6)<1.06)) doorway();
    else if(view!=="follow" && /^Lookout/.test(name))frameShot("lookout");
    else if(view!=="follow" && /^(Bed|Biscuit|Ears|Wag)/.test(name)) frameShot("puppy");
    else if(view!=="follow" && /^(Desk|TaskChair|Library)/.test(name)) frameShot("desk");
    else if(/^(Wool|Parquet|Carpet|Fitness|Turf|Paths|Stairs|Meadow|Lookout)/.test(name)){
      if(view==="work")frameShot("follow");
      afterDoor=null;
      steerRoute=people.walkTo({x:hit.point.x,y:-hit.point.z});
    }
  },{signal});
  function keyboard(event:KeyboardEvent) {
    if(locked || pose || event.isComposing ||
       (event.type==="keydown" && (event.ctrlKey || event.metaKey || event.altKey ||
       (event.target instanceof HTMLElement && (event.target.isContentEditable ||
       event.target.matches("input,select,textarea,[role=textbox]"))))))return;
    const k=event.key.toLowerCase();
    if(event.type==="keydown" && /^[wasd]$/.test(k))afterDoor=null;
    if(event.type==="keydown" && (view==="welcome" || view==="work") && /^[wasd]$/.test(k)) frameShot("follow");
    if(/^[wasd]$|^shift$/.test(k))people.key(k,event.type==="keydown");
    if(event.type==="keydown" && !event.repeat) {
      if(k==="f") toggleFollow();
      if(k==="e") doorway();
      if(k==="r" && nearby)actions?.open(nearby);
    }
  }
  window.addEventListener("keydown",keyboard,{signal});
  window.addEventListener("keyup",keyboard,{signal});
  window.addEventListener("blur",people.stop,{signal});
  signal.addEventListener("abort",()=>{
    cancelAnimationFrame(raf);
    observer.disconnect();
    controls.dispose();
    rigs.island.dispose();
    rigs.studio.dispose();
    screen?.dispose();
    furniture?.dispose();
    texture.dispose();
    release(scene);
    renderer.dispose();
  },{once:true});
  function block(value:boolean){
    locked=value;
    pointer=-1;
    controls.enabled=!value;
    if(value){people.stop();afterDoor=null;}
  }
  function companion(next:typeof pose){
    if(pose===next)return;
    const wasNap=pose==="nap";
    pose=next;
    people.stop();
    people.rest(next==="nap");
    if(next==="nap")frameShot("nap",true);
    else if(next==="stroll"){
      waypoint=0;
      frameShot("island",true);
    } else if(wasNap) frameShot("welcome",true);
  }
  return {frameShot,light,doorway,block,companion,visit,callDog:people.callDog,
    projects:screen?.update, furniture,
    applyLayout(list:Piece[]){
      if(!furniture)return;
      furniture.show(list);
      people.align(furniture.current());
      follow=followCamera(worlds);
      if(view==="work" || view==="desk" || view==="nap" || view==="puppy")frameShot(view);
      snap=true;
    },
    edit(active:boolean,stayInArea=false){
      if(!furniture)return;
      block(active);
      const dog=worlds.studio.getObjectByName("Biscuit");
      if(dog)dog.visible=!active;
      if(active)furniture.start(world);
      else{
        furniture.end();
        people.actor.visible=true;
        for(const obj of worlds.studio.children)if(obj.name.startsWith("KitchenTrack"))obj.visible=true;
        syncWorld();
        camera.aspect=canvas.clientWidth/Math.max(canvas.clientHeight,1);
        frameShot(stayInArea && world!==furniture.world()?furniture.world():view);
      }
    },
    celebrate:people.celebrate,stick(x:number,y:number){
      afterDoor=null;
      people.stick(x,y);
    }};
}
