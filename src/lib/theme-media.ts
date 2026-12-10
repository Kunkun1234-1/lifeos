import { extractPalette } from "@/lib/theme-palette";
import type { ThemeTokens } from "@/lib/theme";

const SAMPLE_W = 64;
const SAMPLE_H = 36;

function pixelsFromSource(source: CanvasImageSource): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_W;
  canvas.height = SAMPLE_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, SAMPLE_W, SAMPLE_H);
  return ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
}

export async function paletteFromImageUrl(url: string): Promise<ThemeTokens> {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const px = pixelsFromSource(bitmap);
  bitmap.close();
  return extractPalette(px, SAMPLE_W, SAMPLE_H);
}

export async function paletteFromFile(file: File): Promise<ThemeTokens> {
  if (file.type.startsWith("video/")) {
    const frame = await videoFrameFromFile(file);
    const px = pixelsFromSource(frame.bitmap);
    frame.bitmap.close();
    frame.release();
    return extractPalette(px, SAMPLE_W, SAMPLE_H);
  }
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      const px = pixelsFromSource(bitmap);
      bitmap.close();
      return extractPalette(px, SAMPLE_W, SAMPLE_H);
    } catch {
      // Fallback to HTMLImageElement on iOS WebKit for HEIC or very large photos.
    }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("图片读取失败"));
      el.src = objectUrl;
    });
    const px = pixelsFromSource(img);
    return extractPalette(px, SAMPLE_W, SAMPLE_H);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function videoFrameFromFile(
  file: File,
): Promise<{ bitmap: ImageBitmap; release: () => void }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.playsInline = true;
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("video decode failed"));
    });
    video.currentTime = Math.min(1, (video.duration || 2) / 2);
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });
    const bitmap = await createImageBitmap(video);
    return { bitmap, release: () => URL.revokeObjectURL(url) };
  } finally {
    video.src = "";
    video.load();
  }
}

export async function posterFromVideoFile(file: File): Promise<Blob> {
  const { bitmap, release } = await videoFrameFromFile(file);
  try {
    const w = Math.min(1920, bitmap.width);
    const h = Math.round((bitmap.height * w) / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
    const type = "image/webp";
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type, 0.8),
    );
    if (blob) return blob;
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("poster encode failed"))), "image/jpeg", 0.85),
    );
  } finally {
    bitmap.close();
    release();
  }
}
