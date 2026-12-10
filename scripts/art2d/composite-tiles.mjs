import sharp from 'sharp';
import fs from 'fs';
const DIR='/tmp/lifeos-2d-h1', OUT='/Users/kaiwang/Documents/ChatGPT/game life/public/models/art2d';
const tiles=JSON.parse(fs.readFileSync(OUT+'/tiles.json'));
const COLS=tiles.grid.cols, ROWS=tiles.grid.rows, TP=1024, OV=128, STEP=TP-OV;
const W=COLS*STEP+OV, H=ROWS*STEP+OV;
const args=fs.readFileSync(DIR+'/align-args.txt','utf8').trim().split(',');
const ids=args.map(p=>p.match(/terrain-\d+-\d+/)[0]).slice(0,26); // first 26 = raw list
console.log('tile count',ids.length,'canvas',W,'x',H);

// blockout colour composite (for land mask + repaint pick guidance)
const bcol=new Uint8Array(W*H*4), bany=new Uint8Array(W*H);
const land=new Uint8Array(W*H);
const SKY=[0x8f,0xc1,0xf0];
for(let n=0;n<ids.length;n++){
  const bp=`${DIR}/blockout/${ids[n]}.png`; if(!fs.existsSync(bp))continue;
  const {data,info}=await sharp(bp).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const m=ids[n].match(/terrain-(\d+)-(\d+)/); const x0=+m[1]*STEP, y0=+m[2]*STEP;
  for(let y=0;y<info.height;y++){const gy=y0+y; if(gy<0||gy>=H)continue;
    for(let x=0;x<info.width;x++){const gx=x0+x; if(gx<0||gx>=W)continue;
      const p=(y*info.width+x)*4,q=gy*W+gx;
      bcol[q*4]=data[p];bcol[q*4+1]=data[p+1];bcol[q*4+2]=data[p+2];bany[q]=1;
      const dr=data[p]-SKY[0],dg=data[p+1]-SKY[1],db=data[p+2]-SKY[2];
      if(dr*dr+dg*dg+db*db>30*30) land[q]=1;
    }}
}
// winner-take-all per pixel: best blockout colour match; centre-distance tie-break
const facc=new Float32Array(W*H*3);
const best=new Float32Array(W*H);
for(let n=0;n<ids.length;n++){
  const files=fs.readdirSync(DIR+'/aligned').filter(f=>f.startsWith(`aligned-${n}-raw-`));
  if(!files.length){console.log('missing aligned',n,ids[n]);continue}
  const f=files.sort().pop();
  const {data,info}=await sharp(`${DIR}/aligned/${f}`).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const m=ids[n].match(/terrain-(\d+)-(\d+)/); const x0=+m[1]*STEP, y0=+m[2]*STEP;
  for(let y=0;y<info.height;y++){const gy=y0+y; if(gy<0||gy>=H)continue;
    for(let x=0;x<info.width;x++){const gx=x0+x; if(gx<0||gx>=W)continue;
      const p=(y*info.width+x)*4;
      const a=data[p+3]; if(a<200)continue;
      const q=gy*W+gx;
      const dc=Math.min(x,y,info.width-1-x,info.height-1-y);
      const w=(dc+1)*(dc+1);
      best[q]+=w; // reuse as weight sum
      facc[q*3]+=data[p]*w;facc[q*3+1]+=data[p+1]*w;facc[q*3+2]+=data[p+2]*w;
    }}
}
const comp=Buffer.alloc(W*H*4);
for(let q=0;q<W*H;q++){const w=best[q];if(w>0){comp[q*4]=Math.min(255,facc[q*3]/w);comp[q*4+1]=Math.min(255,facc[q*3+1]/w);comp[q*4+2]=Math.min(255,facc[q*3+2]/w);comp[q*4+3]=255}}
// fill: transparent&land + enclosed pockets -> nearest solid colour (BFS)
const isT=q=>comp[q*4+3]<60;
const fill=new Uint8Array(W*H);
for(let q=0;q<W*H;q++) if(isT(q)&&land[q])fill[q]=1;
{
  const reach=new Uint8Array(W*H); const st=[];
  const push=q=>{if(!reach[q]){reach[q]=1;st.push(q)}};
  for(let x=0;x<W;x++){if(isT(x)&&!land[x])push(x);const q=(H-1)*W+x;if(isT(q)&&!land[q])push(q);}
  for(let y=0;y<H;y++){const a=y*W,b=y*W+W-1;if(isT(a)&&!land[a])push(a);if(isT(b)&&!land[b])push(b);}
  while(st.length){const q=st.pop();const x=q%W,y=(q-x)/W;
    if(x>0){const n=q-1;if(isT(n)&&!land[n])push(n)}
    if(x<W-1){const n=q+1;if(isT(n)&&!land[n])push(n)}
    if(y>0){const n=q-W;if(isT(n)&&!land[n])push(n)}
    if(y<H-1){const n=q+W;if(isT(n)&&!land[n])push(n)}}
  for(let q=0;q<W*H;q++) if(isT(q)&&!reach[q])fill[q]=1;
}
const dist=new Int32Array(W*H).fill(-1); const queue=[];
for(let q=0;q<W*H;q++){if(!fill[q]&&!isT(q)){dist[q]=0;queue.push(q)}}
let head=0;
while(head<queue.length){const q=queue[head++];const x=q%W,y=(q-x)/W;const d=dist[q];
  const try_=(n)=>{if(dist[n]<0){dist[n]=d+1;comp[n*4]=comp[q*4];comp[n*4+1]=comp[q*4+1];comp[n*4+2]=comp[q*4+2];comp[n*4+3]=255;queue.push(n)}};
  if(x>0)try_(q-1);if(x<W-1)try_(q+1);if(y>0)try_(q-W);if(y<H-1)try_(q+W);}
let filled=0; for(let q=0;q<W*H;q++) if(fill[q])filled++;
console.log('filled px',filled);
await sharp(comp,{raw:{width:W,height:H,channels:4}}).png().toFile(DIR+'/composite-filled.png');
for(let n=0;n<ids.length;n++){
  const m=ids[n].match(/terrain-(\d+)-(\d+)/); const x0=+m[1]*STEP, y0=+m[2]*STEP;
  const region=Buffer.alloc(TP*TP*4);
  for(let y=0;y<TP;y++) comp.copy(region,y*TP*4,(y0+y)*W*4+x0*4,(y0+y)*W*4+(x0+TP)*4);
  const small=await sharp(region,{raw:{width:TP,height:TP,channels:4}}).resize(912,912).raw().toBuffer();
  for(let p=0;p<912*912;p++){small[p*4+3]=small[p*4+3]>=128?255:0}
  await sharp(small,{raw:{width:912,height:912,channels:4}}).png().toFile(`${OUT}/${ids[n]}.png`);
  await sharp(small,{raw:{width:912,height:912,channels:4}}).webp({quality:88}).toFile(`${OUT}/${ids[n]}.webp`);
}
console.log('tiles written');
