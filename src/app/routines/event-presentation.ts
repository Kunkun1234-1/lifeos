// Visual identity belongs to the event title, not its occurrence date or category.
// Repeating classes therefore keep the same color even when the month changes.
const EVENT_COLORS = [
  { bg: "#e7f2fc", fg: "#266395", dot: "#5590c8" },
  { bg: "#f2eafb", fg: "#69469a", dot: "#9a75c8" },
  { bg: "#e4f4e9", fg: "#246943", dot: "#4c9d68" },
  { bg: "#fcebe3", fg: "#9b4b35", dot: "#d48364" },
  { bg: "#fff1d5", fg: "#866419", dot: "#cc9c3d" },
  { bg: "#e0f3f2", fg: "#236c70", dot: "#49a5a7" },
  { bg: "#fae7ef", fg: "#9b426b", dot: "#ca7298" },
  { bg: "#e9edf9", fg: "#475b9a", dot: "#788cca" },
  { bg: "#edf3df", fg: "#58712a", dot: "#91aa53" },
  { bg: "#f4e8e5", fg: "#845448", dot: "#b98272" },
  { bg: "#eeeafa", fg: "#5b4a91", dot: "#8979cb" },
  { bg: "#e3f3fa", fg: "#246b86", dot: "#58a8c3" },
] as const;

function normalizeTitle(title: string) {
  return title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function colorIndex(normalized: string) {
  let hash = 2166136261;
  for (const char of normalized) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  }
  return (hash >>> 0) % EVENT_COLORS.length;
}

export function eventColor(title: string) {
  return EVENT_COLORS[colorIndex(normalizeTitle(title))];
}

// Resolve palette collisions deterministically over the whole loaded schedule,
// not just visible occurrences, so changing month or filters cannot change colors.
export function createEventColors(titles: string[]) {
  const assigned = new Map<string, (typeof EVENT_COLORS)[number]>();
  const used = new Set<number>();
  for (const title of [...new Set(titles.map(normalizeTitle))].sort()) {
    const preferred = colorIndex(title);
    let index = preferred;
    if (used.size < EVENT_COLORS.length) {
      while (used.has(index)) index = (index + 1) % EVENT_COLORS.length;
    }
    used.add(index);
    assigned.set(title, EVENT_COLORS[index]);
  }
  return (title: string) => assigned.get(normalizeTitle(title)) ?? eventColor(title);
}

export function shortEventTitle(title: string, limit = 5) {
  const chars = Array.from(title.trim());
  return chars.length > limit ? chars.slice(0, limit).join("") + "…" : chars.join("");
}
