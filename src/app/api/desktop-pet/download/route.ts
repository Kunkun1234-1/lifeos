import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const release = () => path.join(process.cwd(), "dist/desktop/LifeOS-Pet-mac-arm64.zip");
async function headers() {
  // Development-only distribution. A hosted release should use its own download URL.
  if (process.env.NODE_ENV !== "development") return null;
  try {
    const file = await stat(release());
    return { "Content-Type": "application/zip", "Content-Length": String(file.size), "Content-Disposition": 'attachment; filename="LifeOS-Pet-mac-arm64.zip"' };
  } catch { return null; }
}
export async function HEAD() { const h = await headers(); return new Response(null, { status: h ? 200 : 404, headers: h || {} }); }
export async function GET() {
  const h = await headers();
  if (!h) return Response.json({ error: "此站点尚未提供桌宠安装包，请在项目本机运行 npm run desktop:package。" }, { status: 404 });
  return new Response(Readable.toWeb(createReadStream(release())) as ReadableStream, { headers: h });
}
