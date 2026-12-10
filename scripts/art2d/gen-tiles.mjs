// Master-guided tile refinement: for each tile, refs =
//   [0] upscaled master crop (colour/lighting truth)
//   [1] blockout tile crop (geometry truth)
//   + style refs; prompt = terrainTile with the lead's {extra}.
import { execFile } from 'node:child_process';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
const ROOT='/Users/kaiwang/Documents/ChatGPT/game life';
const DIR='/tmp/lifeos-2d-h1/master';
const RAW=path.join(ROOT,'2D素材库/raw');
const CODEX='/Users/kaiwang/.local/bin/codex';
const prompts=JSON.parse(fs.readFileSync(ROOT+'/scripts/art2d/prompts.json','utf8'));
const styleRefs=prompts.styleRefs.map(p=>path.join(ROOT,p));
const meta=JSON.parse(fs.readFileSync(DIR+'/crops.json','utf8'));
const EXTRA='The first attached image is a low-resolution painted version of exactly this tile: keep its colours, lighting and every shape exactly, only add crisp detail at the higher resolution; the second image is the precise geometry reference.';
const EXTRA_RETRY='IMPORTANT: the previous attempt drifted from the painted guide. Keep the colours and shapes of the FIRST image pixel-exact where possible.';
const isSky=(r,g,b)=>{const dr=r-0x8f,dg=g-0xc1,db=b-0xf0;return dr*dr+dg*dg+db*db<30*30};
function codex(prompt,imgs){
  return new Promise((res,rej)=>{
    const args=['exec','--skip-git-repo-check','-s','read-only'];
    for(const i of imgs)args.push('-i',i);
    args.push('-');
    const ch=execFile(CODEX,args,{maxBuffer:32<<20},(e,so,se)=>e?rej(new Error(String(se||e).slice(0,500))):res(so));
    ch.stdin.end(prompt);
  });
}
async function metrics(genPath, m){
  const gen=await sharp(genPath).resize(912,912).ensureAlpha().raw().toBuffer();
  const crop=await sharp(`${DIR}/crop-${m.id}.png`).ensureAlpha().raw().toBuffer();
  const mask=await sharp(`${DIR}/mask-${m.id}.png`).raw().toBuffer();
  let cd=0,cdN=0;
  // chamfer: distance transform of blockout land edge vs repaint land silhouette edge
  const W=912;const landM=new Uint8Array(W*W),landG=new Uint8Array(W*W);
  for(let p=0;p<W*W;p++){landM[p]=mask[p*4]>128;landG[p]=!isSky(gen[p*4],gen[p*4+1],gen[p*4+2])}
  // naive chamfer: collect mask-edge px, then for each gen-edge px find min dist via small window search approx -> use two-pass DT
  const dt=new Float32Array(W*W);
  for(let i=0;i<W*W;i++)dt[i]=landM[i]?0:1e9;
  for(let y=0;y<W;y++)for(let x=0;x<W;x++){const q=y*W+x;if(dt[q]>0){let d=dt[q];if(x>0)d=Math.min(d,dt[q-1]+1);if(y>0)d=Math.min(d,dt[q-W]+1);if(x>0&&y>0)d=Math.min(d,dt[q-W-1]+1.414);if(x<W-1&&y>0)d=Math.min(d,dt[q-W+1]+1.414);dt[q]=d}}
  for(let y=W-1;y>=0;y--)for(let x=W-1;x>=0;x--){const q=y*W+x;let d=dt[q];if(x<W-1)d=Math.min(d,dt[q+1]+1);if(y<W-1)d=Math.min(d,dt[q+W]+1);if(x<W-1&&y<W-1)d=Math.min(d,dt[q+W+1]+1.414);if(x>0&&y<W-1)d=Math.min(d,dt[q+W-1]+1.414);dt[q]=d}
  let cham=0,en=0;
  for(let y=1;y<W-1;y++)for(let x=1;x<W-1;x++){const q=y*W+x;
    if(landG[q]&&(!landG[q-1]||!landG[q+1]||!landG[q-W]||!landG[q+W])){cham+=dt[q];en++}}
  for(let p=0;p<W*W;p++){if(landM[p]){cd+=Math.abs(gen[p*4]-crop[p*4])+Math.abs(gen[p*4+1]-crop[p*4+1])+Math.abs(gen[p*4+2]-crop[p*4+2]);cdN+=3}}
  return {chamfer:en?cham/en:99,colourDiff:cd/cdN};
}
const log=[];
async function genTile(m){
  const prompt=prompts.templates.terrainTile.replace('{extra}',EXTRA);
  const promptRetry=prompts.templates.terrainTile.replace('{extra}',EXTRA+' '+EXTRA_RETRY);
  const imgs=[`${DIR}/crop-${m.id}.png`,`${DIR}/block-${m.id}.png`,...styleRefs];
  const jobDir=path.join(RAW,m.id);fs.mkdirSync(jobDir,{recursive:true});
  let best=null;
  for(let att=1;att<=3;att++){
    const t0=Date.now();
    let out;
    try{out=await codex(att===1?prompt:promptRetry,imgs)}catch(e){log.push({id:m.id,att,err:String(e).slice(0,200)});continue}
    const last=out.trim().split('\n').pop().trim();
    const gp=last.endsWith('.png')?last:(out.match(/\/[^\s]+\.png/)||[])[0];
    if(!gp||!fs.existsSync(gp)){log.push({id:m.id,att,err:'no png: '+last.slice(0,120)});continue}
    const dst=path.join(jobDir,`raw-${att}.png`);
    fs.copyFileSync(gp,dst);
    fs.writeFileSync(path.join(jobDir,`meta-${att}.json`),JSON.stringify({prompt:att===1?prompt:promptRetry,refs:imgs,src:gp,ms:Date.now()-t0},null,1));
    const mt=await metrics(dst,m);
    const rec={id:m.id,att,ms:Date.now()-t0,...mt};
    log.push(rec);console.log(JSON.stringify(rec));
    if(!best||mt.colourDiff<best.colourDiff)best={...mt,dst,att};
    if(mt.chamfer<=16&&mt.colourDiff<=55){best={...mt,dst,att};break}
  }
  return best;
}
const queue=[...meta];
const only=process.argv[2]?process.argv[2].split(','):null;
const results={};
async function worker(){while(queue.length){const m=queue.shift();if(only&&!only.includes(m.id))continue;results[m.id]=await genTile(m)}}
await Promise.all([worker(),worker(),worker()]);
fs.writeFileSync(DIR+'/gen-metrics.json',JSON.stringify({log,results:Object.fromEntries(Object.entries(results).map(([k,v])=>[k,v&&{att:v.att,chamfer:v.chamfer,colourDiff:v.colourDiff}]))},null,1));
console.log('DONE');
