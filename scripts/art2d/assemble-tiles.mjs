// Assemble refined tiles: alpha from blockout land mask ONLY (1-2px feather),
// content gaps filled from the upscaled master crop, edge-distance^2 overlap blend,
// then a low-frequency colour transfer toward the master per tile.
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
const ROOT='/Users/kaiwang/Documents/ChatGPT/game life';
const DIR='/tmp/lifeos-2d-h1/master';
const OUT=path.join(ROOT,'public/models/art2d');
const tiles=JSON.parse(fs.readFileSync(OUT+'/tiles.json'));
const COLS=tiles.grid.cols,ROWS=tiles.grid.rows,TP=1024,OV=128,STEP=TP-OV;
const W=COLS*STEP+OV,H=ROWS*STEP+OV;
const args=fs.readFileSync(DIR+'/gen-metrics.json','utf8');
const gm=JSON.parse(args).results;
const meta=JSON.parse(fs.readFileSync(DIR+'/crops.json','utf8'));
const isSky=(r,g,b)=>{const dr=r-0x8f,dg=g-0xc1,db=b-0xf0;return dr*dr+dg*dg+db*db<30*30};
// per tile: best repaint resized to 912, masked by land mask (feathered), gaps->master
const tilePix=[];
for(const m of meta){
  const r=gm[m.id];
  if(!r){console.log('no gen for',m.id);continue}
  const raw=`${ROOT}/2D素材库/raw/${m.id}/raw-${r.att}.png`;
  const gen=await sharp(raw).resize(912,912).ensureAlpha().raw().toBuffer();
  const crop=await sharp(`${DIR}/crop-${m.id}.png`).ensureAlpha().raw().toBuffer();
  const mask=await sharp(`${DIR}/mask-${m.id}.png`).ensureAlpha().raw().toBuffer();
  // feathered land mask: alpha = smoothstep over distance to mask edge (approx via 2 blur passes on mask channel)
  const a=Buffer.alloc(912*912);
  for(let p=0;p<912*912;p++)a[p]=mask[p*4]>128?255:0;
  // simple feather: box blur radius 1 twice
  const blur=(buf)=>{const t=Buffer.alloc(buf.length);for(let y=0;y<912;y++)for(let x=0;x<912;x++){let s=0,n=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx>=0&&xx<912&&yy>=0&&yy<912){s+=buf[yy*912+xx];n++}}t[y*912+x]=s/n}buf.set(t)};
  blur(a);blur(a);
  const px=Buffer.alloc(912*912*4);
  for(let p=0;p<912*912;p++){
    const inM=mask[p*4]>128;
    const gSky=isSky(gen[p*4],gen[p*4+1],gen[p*4+2]);
    const src=(inM&&!gSky)?gen:crop; // inside mask w/o repaint content -> master crop
    px[p*4]=src[p*4];px[p*4+1]=src[p*4+1];px[p*4+2]=src[p*4+2];px[p*4+3]=a[p];
  }
  tilePix.push({m,px,maskA:a});
}
// alpha comes ONLY from the feathered land mask (interior land = 255). No
// share modulation: tiles are cropped to their non-overlapping cell below so
// translucent overlap stacking cannot produce seam bands.
// composite in blockout space, edge-distance^2 weights
const facc=new Float32Array(W*H*3),wsum=new Float32Array(W*H);
for(const {m,px} of tilePix){
  const x0=m.i*STEP,y0=m.j*STEP; // texture placed at +56 (centre 9.5m)
  // tile texture 912px covers QUAD region = centre 9.5m of the 10.67m canvas tile ->
  // place at canvas (i*896+56, j*896+56)..(+912)
  for(let y=0;y<912;y++){const gy=y0+56+y;if(gy>=H)continue;
    for(let x=0;x<912;x++){const gx=x0+56+x;if(gx>=W)continue;
      const al=px[(y*912+x)*4+3];if(!al)continue;
      const w=al/255;
      const q=gy*W+gx;
      facc[q*3]+=px[(y*912+x)*4]*w;facc[q*3+1]+=px[(y*912+x)*4+1]*w;facc[q*3+2]+=px[(y*912+x)*4+2]*w;wsum[q]+=w;
    }}
}
const comp=Buffer.alloc(W*H*4);
for(let q=0;q<W*H;q++){const w=wsum[q];if(w>0){comp[q*4]=facc[q*3]/w;comp[q*4+1]=facc[q*3+1]/w;comp[q*4+2]=facc[q*3+2]/w;comp[q*4+3]=255}}
await sharp(comp,{raw:{width:W,height:H,channels:4}}).png().toFile(DIR+'/assembled.png');
// low-frequency colour transfer toward master per tile:
// compare assembled tile region mean vs master-crop mean inside land mask, apply offset
const transfer=[];
for(const {m,px} of tilePix){
  const crop=await sharp(`${DIR}/crop-${m.id}.png`).ensureAlpha().raw().toBuffer();
  const mask=await sharp(`${DIR}/mask-${m.id}.png`).ensureAlpha().raw().toBuffer();
  // low-freq means (gaussian-ish: compute on masked region mean of tile vs master crop)
  let tR=0,tG=0,tB=0,mR=0,mG=0,mB=0,n=0;
  for(let p=0;p<912*912;p++){if(mask[p*4]>128){tR+=px[p*4];tG+=px[p*4+1];tB+=px[p*4+2];mR+=crop[p*4];mG+=crop[p*4+1];mB+=crop[p*4+2];n++}}
  let dR=mR/n-tR/n,dG=mG/n-tG/n,dB=mB/n-tB/n;
  const cap=60;const mag=Math.sqrt(dR*dR+dG*dG+dB*dB);if(mag>cap){dR*=cap/mag;dG*=cap/mag;dB*=cap/mag}
  const dev=Math.sqrt(dR*dR+dG*dG+dB*dB);
  transfer.push({id:m.id,shift:[+dR.toFixed(1),+dG.toFixed(1),+dB.toFixed(1)],dev:+dev.toFixed(1)});
  // low-frequency correction: pull each tile's smooth colour field toward the
  // master crop (blurred per-pixel diff), not just the mean — kills both
  // constant offsets and gradient washes that show as pale rectangles.
  if(n>0){
    const diff=new Float32Array(912*912*3);
    for(let p=0;p<912*912;p++){
      if(mask[p*4]>128){
        diff[p*3]=crop[p*4]-px[p*4];diff[p*3+1]=crop[p*4+1]-px[p*4+1];diff[p*3+2]=crop[p*4+2]-px[p*4+2];
      }}
    const R=48, tmp=new Float32Array(912*912*3), bl=new Float32Array(912*912*3);
    const box=(src,dst,rx,ry)=>{ // separable box blur, edge-clamped
      for(let y=0;y<912;y++)for(let x=0;x<912;x++){
        let sr=0,sg=0,sb=0,c=0;
        for(let dy=-ry;dy<=ry;dy++){const yy=Math.min(911,Math.max(0,y+dy));
          for(let dx=-rx;dx<=rx;dx++){const xx=Math.min(911,Math.max(0,x+dx));
            const q=(yy*912+xx)*3;sr+=src[q];sg+=src[q+1];sb+=src[q+2];c++}}
        const o=(y*912+x)*3;dst[o]=sr/c;dst[o+1]=sg/c;dst[o+2]=sb/c;
      }};
    box(diff,tmp,R,0);box(tmp,bl,0,R);
    for(let p=0;p<912*912;p++){if(mask[p*4]>128){
      for(let c=0;c<3;c++)px[p*4+c]=Math.max(0,Math.min(255,px[p*4+c]+bl[p*3+c]*0.85));}}
  }
}
console.log('colour transfer:',JSON.stringify(transfer));
// seam equalization: crossfade a band across every shared cell edge so two
// repaints converge to their mean at the boundary (kills luminance seams)
{
  const byId=new Map(tilePix.map(t=>[t.m.id,t]));
  const CELL=896, OFF=(912-CELL)/2, BAND=40;
  const pairs=[];
  for(const {m} of tilePix){
    for(const [di,dj,side] of [[1,0,'r'],[0,1,'b']]){
      const nb=byId.get(`terrain-${m.i+di}-${m.j+dj}`);
      if(nb)pairs.push([tilePix.find(t=>t.m===m),nb,side]);
    }}
  for(const [a,b,side] of pairs){
    for(let d=0;d<BAND;d++){
      const w=1-(d+0.5)/BAND; // 1.0 at the shared edge (both sides -> mean) -> ~0 inside
      for(let k=0;k<CELL;k++){
        let pa,pb;
        if(side==='r'){
          pa=((OFF+k)*912+OFF+CELL-1-d)*4;
          pb=((OFF+k)*912+OFF+d)*4;
        } else {
          // j+1 is ABOVE j on screen, so the shared edge is TOP of a (OFF+d) and BOTTOM of b (OFF+CELL-1-d)
          pa=((OFF+d)*912+OFF+k)*4;
          pb=((OFF+CELL-1-d)*912+OFF+k)*4;
        }
        // Never blend transparent sky pixels into opaque land pixels
        if(a.px[pa+3]<200 || b.px[pb+3]<200) continue;
        for(let c=0;c<3;c++){
          const av=a.px[pa+c],bv=b.px[pb+c],mid=(av+bv)/2;
          a.px[pa+c]=av+(mid-av)*w; b.px[pb+c]=bv+(mid-bv)*w;
        }
      }
    }
  }
}
// crop every tile to its non-overlapping cell: texture covers the centre
// 9.5m quad; the cell is the centre 9.333m (896px of the 912) so quads butt
// exactly. Add a 2px duplicated-edge gutter (900px) so linear filtering never
// samples texels outside the cell — the 2px overlap is opaque duplicated
// edge, invisible.
const CELL=896,GUT=2,TEXP=CELL+2*GUT;
const masters=path.join(ROOT,'2D素材库/masters');fs.mkdirSync(masters,{recursive:true});
for(const {m,px} of tilePix){
  const out=Buffer.alloc(TEXP*TEXP*4);
  const off=(912-CELL)/2;
  for(let y=0;y<TEXP;y++){
    const sy=Math.min(911,Math.max(0,off+Math.min(CELL-1,Math.max(0,y-GUT))));
    for(let x=0;x<TEXP;x++){
      const sx=Math.min(911,Math.max(0,off+Math.min(CELL-1,Math.max(0,x-GUT))));
      const sp=(sy*912+sx)*4,dp=(y*TEXP+x)*4;
      out[dp]=px[sp];out[dp+1]=px[sp+1];out[dp+2]=px[sp+2];out[dp+3]=px[sp+3];
    }}
  await sharp(out,{raw:{width:TEXP,height:TEXP,channels:4}}).png().toFile(`${masters}/${m.id}.png`);
  await sharp(out,{raw:{width:TEXP,height:TEXP,channels:4}}).webp({quality:90}).toFile(`${OUT}/${m.id}.webp`);
}
console.log('tiles written',TEXP+'px (cell '+CELL+' + '+GUT+'px gutter)');
