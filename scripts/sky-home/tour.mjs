// Reproducible 20 fps capture of the interactive viewer using only its controls.
// Step the browser frame clock independently of the GPU's offline render speed.
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const dir=await mkdtemp(path.join(tmpdir(),"sky-tour-"));
console.log(dir);
const browser=await chromium.launch({args:["--enable-unsafe-swiftshader"]});
try {
  const page=await browser.newPage({viewport:{width:1024,height:576},reducedMotion:"no-preference"});
  await page.addInitScript(()=>{
    const scheduled=new Map();
    let handle=0,time=0;
    window.requestAnimationFrame=fn=>{scheduled.set(++handle,fn);return handle;};
    window.cancelAnimationFrame=id=>scheduled.delete(id);
    window.advance=()=>{
      const callbacks=[...scheduled.values()];
      scheduled.clear();
      time+=50;
      for(const render of callbacks)render(time);
    };
  });
  page.on("pageerror",e=>console.error(e));
  const url=pathToFileURL("3D归档/07_云上家园/云上家园.html").href;
  await page.goto(url+"#follow");
  await page.waitForFunction(()=>document.querySelector('[data-status="ready"]'),null,{polling:100});
  for(let i=0;i<161;i++) {
    if(i===9) await page.keyboard.down("w");
    if(i===57) await page.keyboard.up("w");
    if(i===64) {await page.mouse.move(274,268); await page.mouse.down();}
    if(i>64 && i<=104){
      const s=(1-Math.cos((i-64)*Math.PI/40))*.5;
      await page.mouse.move(274+423.5*s,268+22*Math.sin(Math.PI*s));
    }
    if(i===105)await page.mouse.up();
    if(i===113)await page.keyboard.press("e");
    await page.evaluate(()=>window.advance());
    const file=path.join(dir,String(i).padStart(3,"0")+".jpg");
    await page.screenshot({path:file,quality:94});
    if(i%20===0)console.log(i,await page.locator("[data-sky]").getAttribute("data-sky"));
    if(i===56 || i===160)assert.equal(await page.locator("[data-sky]").getAttribute("data-sky"),i===56?"studio":"island");
  }
} finally {await browser.close();}
