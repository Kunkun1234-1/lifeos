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
  const response = await fetch(url);
  if (!response.ok) throw new Error("壁纸读取失败");
  return paletteFromFile(await response.blob());
}

export async function paletteFromFile(file: Blob): Promise<ThemeTokens> {
  if (file.type.startsWith("video/")) {
    const frame = await videoFrameFromFile(file);
    return extractPalette(pixelsFromSource(frame), SAMPLE_W, SAMPLE_H);
  }
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        return extractPalette(pixelsFromSource(bitmap), SAMPLE_W, SAMPLE_H);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to HTMLImageElement for unsupported formats and iOS WebKit.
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

async function videoFrameFromFile(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.playsInline = true;
  let timeout: number | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      timeout = window.setTimeout(() => reject(new Error("视频解码超时")), 10000);
      video.onerror = () => reject(new Error("视频读取失败"));
      video.onseeked = () => resolve();
      video.onloadeddata = () => {
        const time = Math.min(1, video.duration / 2);
        if (time > 0) video.currentTime = time;
        else resolve();
      };
      video.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(1920, video.videoWidth);
    canvas.height = Math.round((video.videoHeight * canvas.width) / video.videoWidth);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    window.clearTimeout(timeout);
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function posterFromVideoFile(file: File): Promise<Blob> {
  const canvas = await videoFrameFromFile(file);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("封面生成失败"))), "image/webp", 0.8),
  );
}
