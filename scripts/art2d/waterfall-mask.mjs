// Derive the waterfall shimmer mask from the blockout's water-material pixels.
// Finds the connected water component at the waterfall's projected position in
// blockout-master.png, keeps only the falling sheet (the narrow vertical part
// above where the water widens into the pond), and writes:
//   public/models/art2d/waterfall-mask.png  (alpha mask over the sheet rect)
//   tiles.json waterfallRegion -> { rect:[x0,y0,x1,y1] screen-m vs centre, depth }
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = '/tmp/lifeos-2d-h1/master';
const OUT = path.join(ROOT, 'public/models/art2d');

const MW = 1216, MH = 1024, PPM = 17.4;
const P = [-0.678, -3.839, 2.037];            // master frame world centre
const WF = [5.325, -3.2, 8.016];              // waterfall node anchor
const SR = [0.7071068, 0, 0.7071068];
const SU = [0.3162278, 0.8944272, -0.3162278];
const CD = [-0.6324555, 0.4472136, 0.6324555];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const tiles = JSON.parse(fs.readFileSync(OUT + '/tiles.json'));
const C = tiles.center;
const pOffR = dot([P[0] - C[0], P[1] - C[1], P[2] - C[2]], SR);
const pOffU = dot([P[0] - C[0], P[1] - C[1], P[2] - C[2]], SU);

const { data, info } = await sharp(DIR + '/blockout-master.png').raw().toBuffer({ resolveWithObject: true });
const ch = info.channels;
const px = (x, y) => (y * info.width + x) * ch;
const isWater = (r, g, b) => b > 115 && b > r * 1.6 && b > g * 1.12 && r < 110;

// seed at the waterfall's projected screen position
// seed inside the falling sheet (verified water pixel in the blockout)
const seedX = 785, seedY = 442;
// walk to the nearest water pixel
let sx = -1, sy = -1;
outer: for (let r = 0; r < 120; r++)
  for (let y = seedY - r; y <= seedY + r; y++)
    for (let x = seedX - r; x <= seedX + r; x++) {
      const p = px(x, y);
      if (isWater(data[p], data[p + 1], data[p + 2])) { sx = x; sy = y; break outer; }
    }
if (sx < 0) throw new Error('no water pixel near waterfall seed');

// flood fill the water component
const seen = new Uint8Array(info.width * info.height);
const comp = [];
const st = [sy * info.width + sx];
seen[st[0]] = 1;
while (st.length) {
  const q = st.pop(); comp.push(q);
  const x = q % info.width, y = (q / info.width) | 0;
  for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
    if (nx < 0 || ny < 0 || nx >= info.width || ny >= info.height) continue;
    const n = ny * info.width + nx;
    if (seen[n]) continue;
    const p = px(nx, ny);
    if (isWater(data[p], data[p + 1], data[p + 2])) { seen[n] = 1; st.push(n); }
  }
}

// the falling sheet is the narrow column before the water widens into the
// pond: keep water pixels inside a fixed window around the stream
const X0 = 755, X1 = 805, YMAX = 486;
const sheetPx = []; for (let y = 0; y < info.height; y++) for (let x = X0; x <= X1; x++) { if (y > YMAX) continue; const p = px(x, y); if (isWater(data[p], data[p+1], data[p+2])) sheetPx.push(y * info.width + x); }
const _c = comp.filter((q) => {
  const y = (q / info.width) | 0, x = q % info.width;
  return x >= X0 && x <= X1 && y <= YMAX;
});
void _c;
const sheetTop = Math.min(...sheetPx.map((q) => (q / info.width) | 0));
const sheetBot = Math.max(...sheetPx.map((q) => (q / info.width) | 0));
let bx0 = info.width, bx1 = 0, by0 = info.height, by1 = 0;
for (const q of sheetPx) {
  const y = (q / info.width) | 0, x = q % info.width;
  if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
  if (y < by0) by0 = y; if (y > by1) by1 = y;
}
console.log(`sheet rows ${sheetTop}..${sheetBot}, bbox ${bx0},${by0} ${bx1 - bx0 + 1}x${by1 - by0 + 1}px`);

// mask image over the bbox at 4x blockout resolution
const S = 4, mw = (bx1 - bx0 + 1) * S, mh = (by1 - by0 + 1) * S;
const mask = Buffer.alloc(mw * mh * 4);
for (const q of sheetPx) {
  const y = (q / info.width) | 0, x = q % info.width;
  for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) {
    const o = ((y - by0) * S + dy) * mw + (x - bx0) * S + dx;
    mask[o * 4] = mask[o * 4 + 1] = mask[o * 4 + 2] = 255; mask[o * 4 + 3] = 255;
  }
}
// feather: erode the sheet shape then blur, so alpha reaches 0 a few px inside
// the quad border — hard rect edges would otherwise be visible under additive
// blending. Done in raw space before encoding.
{
  const a = (x, y) => mask[(y * mw + x) * 4 + 3];
  const er = Buffer.alloc(mw * mh);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
    let m = 255;
    for (let dy = -2; dy <= 2 && m; dy++) for (let dx = -2; dx <= 2 && m; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= mw || ny >= mh || !a(nx, ny)) m = 0;
    }
    er[y * mw + x] = m;
  }
  for (let i = 0; i < mw * mh; i++) mask[i * 4 + 3] = er[i] ? 255 : 0;
}
const blurred = await sharp(mask, { raw: { width: mw, height: mh, channels: 4 } })
  .blur(3).raw().toBuffer();
for (let i = 0; i < mw * mh; i++) mask[i * 4 + 3] = blurred[i * 4 + 3];
await sharp(mask, { raw: { width: mw, height: mh, channels: 4 } })
  .png().toFile(OUT + '/waterfall-mask.png');
await sharp(mask, { raw: { width: mw, height: mh, channels: 4 } })
  .webp({ quality: 90 }).toFile(OUT + '/waterfall-mask.webp');

// rect in screen metres relative to the runtime centre
const rx0 = pOffR + (bx0 - MW / 2) / PPM, rx1 = pOffR + (bx1 - MW / 2) / PPM;
const ry0 = pOffU + (MH / 2 - by1) / PPM, ry1 = pOffU + (MH / 2 - by0) / PPM;
const depth = dot(WF, CD) + 0.35; // in front of the cliff face
tiles.waterfallRegion = { rect: [rx0, ry0, rx1, ry1], depth, texW: mw, texH: mh };
fs.writeFileSync(OUT + '/tiles.json', JSON.stringify(tiles, null, 1));
console.log('waterfallRegion', JSON.stringify(tiles.waterfallRegion));
