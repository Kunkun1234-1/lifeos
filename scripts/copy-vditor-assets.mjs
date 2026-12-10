// Copies Vditor's dist assets into public/ so the editor can be served
// locally (cdn: "/vditor") instead of loading from unpkg.
import { existsSync } from "node:fs";
import { cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "node_modules", "vditor", "dist");
const dest = path.join(root, "public", "vditor", "dist");

if (!existsSync(src)) {
  console.log("Skipping Vditor asset copy (node_modules/vditor/dist not found).");
  process.exit(0);
}

await mkdir(dest, { recursive: true });
await cp(src, dest, { recursive: true });
console.log(`Copied Vditor assets -> ${path.relative(root, dest)}`);
