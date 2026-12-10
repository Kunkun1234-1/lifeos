import { api } from "@/lib/fetcher";

export async function uploadImage(file: File): Promise<{ url: string }> {
  const form = new FormData();
  form.append("file", file);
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
