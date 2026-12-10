import { api } from "@/lib/fetcher";

const MAX_UPLOAD_EDGE = 2048;
const TARGET_IMAGE_BYTES = 3 * 1024 * 1024;
const DIRECT_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
]);

async function decodeImageFile(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file);
      return { source: bmp, width: bmp.width, height: bmp.height, cleanup: () => bmp.close() };
    } catch {
      // Fall through to HTMLImageElement for formats/sizes iOS createImageBitmap rejects.
    }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("图片解码失败，请换一张 JPG/PNG 图片重试"));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (e) {
    URL.revokeObjectURL(objectUrl);
    throw e;
  }
}

async function prepareImageForUpload(file: File): Promise<File> {
  if (typeof document === "undefined") return file;
  const type = (file.type || "").toLowerCase();
  // Keep vector SVG and small GIFs intact so animations/vectors are preserved.
  if (type === "image/svg+xml" || (type === "image/gif" && file.size <= TARGET_IMAGE_BYTES)) {
    return file;
  }
  const needsTranscode = !DIRECT_IMAGE_TYPES.has(type);
  if (!needsTranscode && file.size <= 1.6 * 1024 * 1024) {
    return file;
  }

  let decoded: Awaited<ReturnType<typeof decodeImageFile>>;
  try {
    decoded = await decodeImageFile(file);
  } catch (e) {
    if (!needsTranscode && file.size <= 3.9 * 1024 * 1024) return file;
    throw e;
  }

  try {
    const maxDim = Math.max(decoded.width, decoded.height);
    const ratio = maxDim > MAX_UPLOAD_EDGE ? MAX_UPLOAD_EDGE / maxDim : 1;
    const width = Math.max(1, Math.round(decoded.width * ratio));
    const height = Math.max(1, Math.round(decoded.height * ratio));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(decoded.source, 0, 0, width, height);

    const qualities = [0.86, 0.74, 0.62];
    for (const q of qualities) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", q),
      );
      if (blob && (blob.size <= TARGET_IMAGE_BYTES || q === qualities[qualities.length - 1])) {
        const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
        return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
      }
    }
    return file;
  } finally {
    decoded.cleanup();
  }
}

export async function uploadImage(file: File): Promise<{ url: string }> {
  const ready = await prepareImageForUpload(file);
  const form = new FormData();
  form.append("file", ready);
  return api<{ url: string }>("/api/upload", {
    method: "POST",
    body: form,
  });
}

/** Video upload: Vercel Blob client token when configured, else the disk /api/upload route. */
export async function uploadVideo(file: File): Promise<{ url: string }> {
  const token = await api<{ token?: string; pathname?: string }>(
    "/api/upload/video-token",
    {
      method: "POST",
      json: { filename: file.name, contentType: file.type, size: file.size },
    },
  ).catch(() => null);

  if (token?.token && token.pathname) {
    const { put } = await import("@vercel/blob/client");
    const blob = await put(token.pathname, file, {
      access: "public",
      token: token.token,
    });
    return { url: blob.url };
  }

  const form = new FormData();
  form.append("file", file);
  return api<{ url: string }>("/api/upload", {
    method: "POST",
    body: form,
  });
}
