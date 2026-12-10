import * as THREE from 'three';
import sharp from 'sharp';
import fs from 'fs';
const OUT='/Users/kaiwang/Documents/ChatGPT/game life/public/models/art2d';
const DIR='/tmp/lifeos-2d-h1/master';
const tiles=JSON.parse(fs.readFileSync(OUT+'/tiles.json'));
// recompute screen vectors directly (same as iso.ts)
const camDir=new THREE.Vector3(-1,Math.tan(Math.atan(0.5))*Math.SQRT2,1).normalize();
const viewDir=camDir.clone().negate();
const screenRight=new THREE.Vector3().crossVectors(viewDir,new THREE.Vector3(0,1,0)).normalize();
const screenUp=new THREE.Vector3().crossVectors(screenRight,viewDir).normalize();
const P=new THREE.Vector3(-0.678,-3.839,2.037); // master frame centre
const PPM=17.4, MW=1216, MH=1024, REP_SCALE=1367/1216; // repaint px per blockout px
const QUAD=9.5; // terrain quad size in metres
const meta=[];
for(const t of tiles.tiles){
  const v=new THREE.Vector3(t.cx,t.cy,t.cz);
  const dx=v.clone().sub(P).dot(screenRight), dy=v.clone().sub(P).dot(screenUp);
  const bx=MW/2+dx*PPM, by=MH/2-dy*PPM; // blockout-frame px centre
  const half=QUAD/2*PPM;
  const r={x:bx-half,y:by-half,w:half*2,h:half*2};
  const rr={x:Math.round(r.x*REP_SCALE),y:Math.round(r.y*REP_SCALE),w:Math.round(r.w*REP_SCALE),h:Math.round(r.h*REP_SCALE)};
  meta.push({id:`terrain-${t.i}-${t.j}`,i:t.i,j:t.j,crop:rr});
}
fs.writeFileSync(DIR+'/crops.json',JSON.stringify(meta,null,1));
// emit master crops upscaled to 912 + blockout 912 crops + land masks
const isSky=(r,g,b)=>{const dr=r-0x8f,dg=g-0xc1,db=b-0xf0;return dr*dr+dg*dg+db*db<30*30};
for(const m of meta){
  // clamp to repaint bounds, pad with flat sky so the crop stays exactly the tile view
  const RW=1367,RH=1151;
  const cx0=Math.max(0,m.crop.x),cy0=Math.max(0,m.crop.y),cx1=Math.min(RW,m.crop.x+m.crop.w),cy1=Math.min(RH,m.crop.y+m.crop.h);
  let img=sharp({create:{width:m.crop.w,height:m.crop.h,channels:3,background:{r:0x8f,g:0xc1,b:0xf0}}});
  if(cx1>cx0&&cy1>cy0){
    const part=await sharp(DIR+'/cand-3.png').extract({left:cx0,top:cy0,width:cx1-cx0,height:cy1-cy0}).png().toBuffer();
    img=sharp(await img.composite([{input:part,left:cx0-m.crop.x,top:cy0-m.crop.y}]).png().toBuffer());
  }
  await img.resize(912,912,{kernel:'cubic'}).png().toFile(`${DIR}/crop-${m.id}.png`);
  const b=await sharp(`/tmp/lifeos-2d-h1/blockout/${m.id}.png`).extract({left:56,top:56,width:912,height:912}).png().toBuffer();
  await sharp(b).png().toFile(`${DIR}/block-${m.id}.png`);
  const {data}=await sharp(b).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const mask=Buffer.alloc(912*912*4);
  for(let p=0;p<912*912;p++){const land=!isSky(data[p*4],data[p*4+1],data[p*4+2]);mask[p*4]=mask[p*4+1]=mask[p*4+2]=land?255:0;mask[p*4+3]=255}
  await sharp(mask,{raw:{width:912,height:912,channels:4}}).png().toFile(`${DIR}/mask-${m.id}.png`);
}
console.log('crops written',meta.length);
