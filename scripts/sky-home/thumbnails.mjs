import { build } from "esbuild";
import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";

// Render each catalog entry from the very meshes used by the editor.
const folder="public/models/sky-home/items";
await mkdir(folder,{recursive:true});
const result=await build({
  stdin:{contents:`
    import * as T from "three";
    import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
    import { HOME_ITEM_CATALOG } from "@lifeos/domain";
    import { splitFurniture,template } from "./src/components/homestead/sky/furnishings";
    import { accessory } from "./src/components/homestead/sky/props";
    import { starter } from "./src/components/homestead/sky/layout";
    window.renderItems=async bytes=>{
      const {scene:model}=await new GLTFLoader().parseAsync(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)).buffer,"");
      const parts=splitFurniture(model);
      const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
      renderer.setSize(256,192);
      renderer.toneMapping=T.ACESFilmicToneMapping;
      const scene=new T.Scene();
      const sun=new T.DirectionalLight(0xffe4c6,2.54);
      sun.position.set(5,9,3);
      const fill=new T.DirectionalLight(0xffffff,1);
      fill.position.set(-3,4,-6);
      scene.add(sun,fill,new T.HemisphereLight(0xf1f6ff,0xffe4df,1.86));
      const camera=new T.OrthographicCamera(-4/3,4/3,1,-1,.01,100);
      const images={};
      for(const d of HOME_ITEM_CATALOG){
        const p=starter.find(a=>a.itemKey===d.itemKey);
        const obj=(p && parts.get(template(p)))||accessory(d.itemKey);
        scene.add(obj);
        camera.position.set(d.itemKey==="core_lounge_sofa"?-6:5,d.surfaceType==="wall"?2:6,10);
        camera.lookAt(0,0,0);
        camera.updateMatrixWorld();
        obj.updateMatrixWorld();
        const box=new T.Box3(),v=new T.Vector3();
        obj.traverse(node=>{
          if(!node.isMesh)return;
          const a=node.geometry.attributes.position;
          for(let j=0;j<a.count;j++)box.expandByPoint(v.fromBufferAttribute(a,j).applyMatrix4(node.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
        });
        const center=box.getCenter(new T.Vector3());
        camera.position.add(new T.Vector3(center.x,center.y,0).applyQuaternion(camera.quaternion));
        const dim=box.getSize(v);
        camera.zoom=Math.min(2.41/dim.x,1.73/dim.y);
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
        images[d.itemKey]=renderer.domElement.toDataURL("image/webp",.95).split(",")[1];
        scene.remove(obj);
      }
      renderer.dispose();
      return images;
    };
  `,resolveDir:process.cwd(),loader:"ts"},bundle:true,write:false,minify:true,
});
const browser=await chromium.launch({args:["--enable-unsafe-swiftshader"]});
try{
  const page=await browser.newPage();
  await page.addScriptTag({content:result.outputFiles[0].text});
  const images=await page.evaluate(data=>window.renderItems(data),await readFile("public/models/sky-home/studio.glb","base64"));
  for(const [key,data] of Object.entries(images))await writeFile(folder+"/"+key+".webp",Buffer.from(data,"base64"));
  console.log(Object.keys(images).length,"furniture icons rendered");
}finally{await browser.close();}
