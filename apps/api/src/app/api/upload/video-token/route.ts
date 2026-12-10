import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getCurrentUserId } from "@/lib/user";

const VIDEO_MIME = new Set(["video/mp4", "video/webm"]);
const MAX_VIDEO_BYTES = 60 * 1024 * 1024; // 60 MB

export async function POST(req: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ mode: "disk" }, { status: 404 });
  }
  try {
    const userId = await getCurrentUserId();
    const body = (await req.json()) as {
      filename?: string;
      contentType?: string;
      size?: number;
    };
    const contentType = body.contentType ?? "";
    const size = body.size ?? 0;
    if (!VIDEO_MIME.has(contentType)) {
      return NextResponse.json(
        { error: `Unsupported type ${contentType}. Allowed: video/mp4, video/webm.` },
        { status: 400 },
      );
    }
    if (size <= 0 || size > MAX_VIDEO_BYTES) {
      return NextResponse.json(
        { error: `File too large. Max 60 MB.` },
        { status: 400 },
      );
    }

    const ext = contentType === "video/webm" ? ".webm" : ".mp4";
    const pathname = `uploads/${userId.slice(-6)}-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}${ext}`;

    const { generateClientTokenFromReadWriteToken } = await import("@vercel/blob/client");
    const token = await generateClientTokenFromReadWriteToken({
      token: process.env.BLOB_READ_WRITE_TOKEN,
      pathname,
      allowedContentTypes: [...VIDEO_MIME],
      maximumSizeInBytes: MAX_VIDEO_BYTES,
      validUntil: Date.now() + 10 * 60 * 1000,
    });
    return NextResponse.json({ token, pathname });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[/api/upload/video-token] failed:", msg);
    return NextResponse.json({ error: `Token failed: ${msg}` }, { status: 500 });
  }
}
