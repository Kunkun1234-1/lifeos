/**
 * Reflection bodies are standard Markdown. Image size is stored in the URL
 * fragment `![alt](url#w=NN)` where NN is a percent of the prose column —
 * the same scheme the knowledge-base Vditor editor uses. Older reviews used
 * the custom block editor's `![alt](url){width=N}` pixel format; those are
 * normalized on load (720px was that editor's column width).
 */

export type ReflectionImage = {
  id: string;
  url: string;
  name: string;
};

const LEGACY_COLUMN_WIDTH = 720;
const IMAGE_TOKEN =
  /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)(?:\{width=(\d+)\})?/g;

function widthToPercent(px: number): number {
  if (!Number.isFinite(px)) return 100;
  return Math.min(100, Math.max(10, Math.round((px / LEGACY_COLUMN_WIDTH) * 100)));
}

/** Converts legacy `![alt](url){width=N}` tokens to `![alt](url#w=P)`. Idempotent. */
export function normalizeReflectionMarkdown(markdown: string): string {
  if (!markdown) return markdown ?? "";
  const pattern = new RegExp(IMAGE_TOKEN.source, "g");
  return markdown.replace(pattern, (whole, alt: string, url: string, width?: string) => {
    if (width === undefined) return whole;
    const cleanUrl = url.replace(/#w=\d+$/, "");
    const pct = widthToPercent(Number(width));
    return pct >= 100 ? `![${alt}](${cleanUrl})` : `![${alt}](${cleanUrl}#w=${pct})`;
  });
}

/** Image tokens in either format; `url` is returned without the `#w=` fragment. */
export function extractReflectionImages(markdown: string): ReflectionImage[] {
  const images: ReflectionImage[] = [];
  const pattern = new RegExp(IMAGE_TOKEN.source, "g");
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(markdown)) !== null) {
    images.push({
      id: `md-img-${index++}`,
      url: match[2].trim().replace(/#w=\d+$/, ""),
      name: match[1].trim() || "插入图片",
    });
  }
  return images;
}

export function appendImagesAsMarkdown(
  body: string,
  images: Array<{ url: string; name?: string; width?: number }>,
) {
  const existing = new Set(extractReflectionImages(body).map((image) => image.url));
  let next = body.trim();
  for (const image of images) {
    const url = (image.url ?? "").replace(/#w=\d+$/, "");
    if (!url || existing.has(url)) continue;
    const alt = (image.name || "插入图片").replace(/[\[\]]/g, "");
    const pct = widthToPercent(image.width ?? Number.NaN);
    next = `${next}${next ? "\n\n" : ""}![${alt}](${url}${pct >= 100 ? "" : `#w=${pct}`})`;
    existing.add(url);
  }
  return next;
}

const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

function isoWeek(date: Date): { year: number; week: number } {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: utc.getUTCFullYear(), week };
}

/**
 * Replaces template placeholders with local-time values:
 * {{date}} → 2026-12-09, {{weekday}} → 星期三, {{week}} → 2026-W50,
 * {{month}} → 2026-12, {{quarter}} → 2026-Q4.
 */
export function renderTemplate(body: string, now: Date): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const week = isoWeek(now);
  const replacements: Record<string, string> = {
    date: `${year}-${String(month).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
    weekday: WEEKDAYS[now.getDay()],
    week: `${week.year}-W${String(week.week).padStart(2, "0")}`,
    month: `${year}-${String(month).padStart(2, "0")}`,
    quarter: `${year}-Q${Math.ceil(month / 3)}`,
  };
  return body.replace(/\{\{(date|weekday|week|month|quarter)\}\}/g, (match, key: string) => replacements[key] ?? match);
}

/** `##`/`###` heading texts, in order — the template's questions list. */
export function templateQuestions(markdown: string): string[] {
  const headings = (markdown ?? "")
    .split("\n")
    .map((line) => line.match(/^(#{2,3})\s+(.+?)\s*$/))
    .filter((match): match is RegExpMatchArray => Boolean(match));
  const level = headings.some((match) => match[1] === "###") ? "###" : "##";
  return headings.filter((match) => match[1] === level).map((match) => match[2]);
}
