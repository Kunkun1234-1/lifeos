// One-off: build companion (手机陪伴) art assets from the desktop-pet renderer PNGs.
// node scripts/companion-assets.mjs
import sharp from "sharp";

const SRC = "apps/desktop/renderer/assets";
const OUT = "public/art-packs/desktop-pet";

// boy.png (1312x1199): head occupies roughly x 200..1110, y 0..800
await sharp(`${SRC}/boy.png`)
  .extract({ left: 195, top: 0, width: 922, height: 800 })
  .resize(256, 256, { fit: "cover" })
  .webp({ quality: 88 })
  .toFile(`${OUT}/companion-head.webp`);

await sharp(`${SRC}/boy.png`)
  .resize({ width: 600 })
  .webp({ quality: 88 })
  .toFile(`${OUT}/companion-work.webp`);

await sharp(`${SRC}/boy-sleep.png`)
  .resize({ width: 600 })
  .webp({ quality: 88 })
  .toFile(`${OUT}/companion-rest.webp`);

console.log("written: companion-head.webp companion-work.webp companion-rest.webp");
