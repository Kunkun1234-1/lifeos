import type { HomeZoneId } from "@lifeos/contracts";
import type { World } from "./navigation";

// A prop and its walk-up area resolve to the same LifeOS action. Coordinates
// are on the Blender plan, not projected screen rectangles.
type Activity = {
  zone: HomeZoneId;
  world: World;
  mesh: RegExp;
  areas: [x: number, y: number, radius: number][];
};
export const activities: Activity[] = [
  {zone:"desk_study",world:"studio",mesh:/^(Desk|TaskChair|Sconce)/,areas:[[3.8,10.1,2.35],[1.7,10.7,1.76]]},
  {zone:"bookshelf_notes",world:"studio",mesh:/^(Library|Windowseat)/,areas:[[7.28,11.6,2.03],[.6,6.7,2]]},
  {zone:"finance_desk",world:"studio",mesh:/^(Kitchen|Hall)/,areas:[[12.45,8.54,3.2],[10.15,-3.34,2.6]]},
  {zone:"courtyard_workout",world:"studio",mesh:/^(Fitness|Gym)/,areas:[[2.68,-1.16,2.25]]},
  {zone:"sleep_bed",world:"studio",mesh:/^Bed/,areas:[[2,2,2.61]]},
  {zone:"lounge_sofa",world:"studio",mesh:/^(Reading|Media|Salon)/,areas:[[7.21,7.8,2.13],[14.3,2.5,2.98],[9.48,2.62,1.86]]},
  {zone:"courtyard_stroll",world:"island",mesh:/^(Tree|Lookout|Cascade|Rill)/,areas:[[11,2.5,3.3],[-7.6,-6.5,2.8],[3.24,-.12,1.9],[-8.75,.7,2.6]]},
];

export function activityAt(world:World,x:number,y:number) {
  let closest:HomeZoneId|null=null;
  let best=Infinity;
  for(const item of activities){
    if(item.world!==world)continue;
    for(const [cx,cy,r] of item.areas){
      const distance=Math.hypot(x-cx,y-cy);
      if(distance<r && distance<best) {
        closest=item.zone;
        best=distance;
      }
    }
  }
  return closest;
}
export interface Interactions {
  open: (zone:HomeZoneId)=>void;
  nearby: (zone:HomeZoneId|null)=>void;
}


// Accessible points next to the interaction surfaces, including a clear
// approach on the correct side of each table.
export const destinations = {
  desk_study: {x:3.85,y:8.87},
  finance_desk: {x:12.4,y:6.01},
  lounge_sofa: {x:12.72,y:4.61},
  sleep_bed: {x:2.56,y:3.67},
  bookshelf_notes: {x:8.49,y:10.06},
  courtyard_workout: {x:2.85,y:-1.12},
  courtyard_stroll: {x:11.1,y:2.42},
} satisfies Record<HomeZoneId,{x:number;y:number}>;
