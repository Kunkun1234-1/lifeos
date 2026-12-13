import * as T from "three";
import type { World } from "./navigation";

// OrbitControls owns the requested orbit. Only adjust the rendering lens, so
// passing a wall never overwrites a player's zoom or reverses their input.
export function followCamera(worlds: Record<World,T.Group>) {
  const lens = new T.PerspectiveCamera();
  const ray = new T.Raycaster();
  const offset = new T.Vector3();
  function meshes(world: World) {
    const solids:T.Mesh[]=[];
    for(const obj of worlds[world].children) {
      if (/^(Parquet|Landscape|Wool|Carpet|Welcome|Paths|Meadow|Lagoon|Water|Clouds|Basalt|Arm|Leg|Eyes|Hoodie|Fringe)/.test(obj.name)) continue;
      obj.traverse(child=>{
        if(child instanceof T.Mesh && !(child instanceof T.InstancedMesh)) solids.push(child);
      });
    }
    return solids;
  }
  const solids={island:meshes("island"),studio:meshes("studio")};
  let distance=0;
  return (world:World, orbit:T.PerspectiveCamera, focus:T.Vector3, dt:number, snap:boolean)=>{
    lens.copy(orbit,false);
    offset.subVectors(orbit.position,focus);
    const wanted=offset.length();
    offset.normalize();
    ray.set(focus,offset);
    ray.far=wanted+.23;
    const hits=ray.intersectObjects(solids[world],false);
    const obstruction=hits.find(hit=>{
      for(let node:T.Object3D | null=hit.object;node;node=node.parent) if(!node.visible) return false;
      return true;
    });
    const allowed=obstruction ? Math.min(wanted,Math.max(2.85,obstruction.distance-.28)):wanted;
    distance=snap ? allowed : Math.min(allowed,T.MathUtils.damp(distance,allowed,6,dt));
    lens.position.copy(focus).addScaledVector(offset,distance);
    // If backed against a wall, cut away geometry between the lens and the
    // backpack instead of pushing the camera into the character's head.
    if(obstruction && obstruction.distance<distance+.11) {
      lens.near=Math.max(.055,distance-Math.max(.68,obstruction.distance-.23));
    }
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    return lens;
  };
}
