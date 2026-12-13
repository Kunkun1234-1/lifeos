import {useRef,type PointerEvent} from "react";

export function useStick(move:(x:number,y:number)=>void){
  const thumb=useRef<HTMLSpanElement>(null);
  const finger=useRef<number | null>(null);
  function steer(e:PointerEvent<HTMLDivElement>){
    if(e.type==="pointerdown" && finger.current===null){
      e.currentTarget.setPointerCapture(e.pointerId);
      finger.current=e.pointerId;
    }
    if(e.pointerId!==finger.current)return;
    const rect=e.currentTarget.getBoundingClientRect();
    const x=e.clientX-rect.left-rect.width/2, y=e.clientY-rect.top-rect.height/2;
    const limit=rect.width*.31;
    const scale=Math.max(limit,Math.hypot(x,y));
    if(thumb.current)thumb.current.style.transform="translate("+(x/scale*limit)+"px,"+(y/scale*limit)+"px)";
    move(x/scale,-y/scale);
  }
  function release(){
    finger.current=null;
    if(thumb.current)thumb.current.style.transform="";
    move(0,0);
  }
  return {thumb,steer,release};
}
