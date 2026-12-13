// Package the same React + Three.js renderer and local GLBs for file:// use.
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const inputs = {};
for (const model of ["island","studio"]) {
  const file = await readFile("public/models/sky-home/"+model+".glb");
  inputs[model] = gzipSync(file,{level:9}).toString("base64");
}
const result = await build({
  stdin: {
    contents: `
      import {createRoot} from "react-dom/client";
      import Viewer from "./src/components/homestead/sky/viewer";
      async function decode(data) {
        const compressed = await fetch("data:application/gzip;base64,"+data);
        const glb = await new Response(compressed.body.pipeThrough(new DecompressionStream("gzip"))).blob();
        return URL.createObjectURL(glb);
      }
      (async()=>{
        const models = {};
        for (const [id, bytes] of Object.entries(${JSON.stringify(inputs)})) models[id] = await decode(bytes);
        createRoot(document.getElementById("home")).render(<Viewer standalone models={models}/>);
      })().catch(e=>{
        document.getElementById("home").textContent="请使用支持 WebGL 2 和解压缩流的现代浏览器打开";
        console.error(e);
      });
    `,
    resolveDir: process.cwd(),loader:"tsx"
  },
  bundle:true, minify:true, write:false, outfile:"sky.js", jsx:"automatic",
  define:{"process.env.NODE_ENV":'"production"'},
});
const source = ext => result.outputFiles.find(f=>f.path.endsWith(ext)).text;
const html = `<!doctype html><html lang="zh-CN">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>云上家园 · LifeOS</title><style>body{margin:0;color:white;background:#253550}*{box-sizing:border-box}${source(".css")}</style>
<div id="home">正在加载云上家园…</div>
<script>${source(".js").replaceAll("</script","<\\/script")}</script></html>`;
await writeFile("3D归档/07_云上家园/云上家园.html",html);
