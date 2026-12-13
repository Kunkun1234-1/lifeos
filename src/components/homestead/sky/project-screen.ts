import * as T from "three";
import type { ProjectDTO } from "@/lib/types";

type Progress = Pick<ProjectDTO,"title"|"taskCount"|"taskDoneCount">;

// Local canvas texture, refreshed only when the project data changes.
export function projectScreen(studio:T.Group){
  const canvas=document.createElement("canvas");
  canvas.width=1000;
  canvas.height=494;
  const ctx=canvas.getContext("2d")!;
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  const panel=new T.Mesh(new T.PlaneGeometry(1.859,.915),
    new T.MeshBasicMaterial({map:texture,toneMapped:false}));
  panel.name="DeskBoard";
  panel.position.set(3.88,1.826,-11.295);
  panel.visible=false;
  studio.add(panel);

  function update(projects:Progress[]){
    panel.visible=projects.length>0;
    if(!panel.visible)return;
    ctx.fillStyle="#152137";
    ctx.fillRect(0,0,1000,494);
    ctx.fillStyle="#293e5f";
    ctx.fillRect(0,0,1000,92);
    ctx.fillStyle="#fff3d0";
    ctx.font="bold 42px system-ui";
    ctx.fillText("项目进度",41,62);
    ctx.fillStyle="#a7c8ec";
    ctx.font="bold 31px system-ui";
    ctx.fillText("LIFE OS",815,60);
    ctx.font="600 42px system-ui";
    projects.slice(0,4).forEach(({taskDoneCount,taskCount,title},i)=>{
      const progress=taskCount?T.MathUtils.clamp(taskDoneCount/taskCount,0,1):0;
      const y=166+i*91;
      const color=["#8ecbff","#83d5b1","#ffc776","#d3b9fa"][i];
      ctx.fillStyle="#f6f8ff";
      let label=title;
      if(ctx.measureText(label).width>378)label=Array.from(label).slice(0,8).join("")+"…";
      ctx.fillText(label,42,y,390);
      ctx.fillStyle="#344764";
      ctx.fillRect(467,y-28,336,22);
      ctx.fillStyle=color;
      ctx.fillRect(467,y-28,336*progress,22);
      ctx.fillText(Math.round(progress*100)+"%",841,y,138);
    });
    texture.needsUpdate=true;
  }
  return {update,dispose:()=>texture.dispose()};
}
