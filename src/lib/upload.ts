import { api } from "@/lib/fetcher";

const MAX_UPLOAD_EDGE = 1600;
const TARGET_IMAGE_BYTES = 900 * 1024;
const HARD_IMAGE_BYTES = 2.5 * 1024 * 1024;

async function materializeFile(file: File): Promise<File> {
  try {
    const buf = await file.arrayBuffer();
    return new File([buf], file.name || "upload.jpg", {
      type: file.type || "application/octet-stream",
    });
  } catch {
    return file;
  }
}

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

async function prepareImageForUpload(rawFile: File): Promise<File> {
  // Copy picker file bytes into an in-memory File first so iOS WKWebView
  // cannot invalidate the temporary sandbox file handle during async work.
  const file = await materializeFile(rawFile);
  if (typeof document === "undefined") return file;
  const type = (file.type || "").toLowerCase();
  if (type === "image/svg+xml" || (type === "image/gif" && file.size <= HARD_IMAGE_BYTES)) {
    return file;
  }

  let decoded: Awaited<ReturnType<typeof decodeImageFile>>;
  try {
    decoded = await decodeImageFile(file);
  } catch (e) {
    const allowed = new Set(["image/png", "image/jpeg", "image/webp"]);
    if (allowed.has(type) && file.size <= HARD_IMAGE_BYTES) return file;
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

    const qualities = [0.84, 0.72, 0.6];
    let lastBlob: Blob | null = null;
    for (const q of qualities) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", q),
      );
      if (blob) {
        lastBlob = blob;
        if (blob.size <= TARGET_IMAGE_BYTES) break;
      }
    }
    if (lastBlob) {
      const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
      return new File([lastBlob], `${baseName}.jpg`, { type: "image/jpeg" });
    }
    return file;
  } finally {
    decoded.cleanup();
  }
}

function isTransientNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /load failed|failed to fetch|networkerror|network request failed/i.test(msg);
}

async function postUploadForm(file: File): Promise<{ url: string }> {
  const attempt = () => {
    const form = new FormData();
    form.append("file", file, file.name || "image.jpg");
    return api<{ url: string }>("/api/upload", {
      method: "POST",
      body: form,
      backend: true,
      cache: "no-store",
    });
  };
  try {
    return await attempt();
  } catch (err) {
    // iOS WKWebView frequently drops the idle HTTP/2 connection while the
    // native Photos picker is open; a fresh retry establishes a clean socket.
    if (isTransientNetworkError(err)) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        return await attempt();
      } catch (retryErr) {
        const sizeKb = Math.round(file.size / 1024);
        const detail = retryErr instanceof Error ? retryErr.message : String(retryErr);
        throw new Error(`上传请求失败 (${sizeKb} KB · ${file.type || "unknown"}): ${detail}`);
      }
    }
    throw err;
  }
}

export async function uploadImage(file: File): Promise<{ url: string }> {
  const ready = await prepareImageForUpload(file);
  return postUploadForm(ready);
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

  return postUploadForm(await materializeFile(file));
}
