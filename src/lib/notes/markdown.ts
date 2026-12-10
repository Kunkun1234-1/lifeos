/** Exclude code examples before indexing headings or note references. */
export function proseLines(body: string) {
  let fence: { char: string; length: number } | null = null;
  return body.split(/\r?\n/).map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = { char: marker[0], length: marker.length };
      else if (marker[0] === fence.char && marker.length >= fence.length) fence = null;
      return "";
    }
    return fence ? "" : line;
  });
}

export function extractWikiLinks(body: string): string[] {
  const prose = proseLines(body).join("\n").replace(/`+[^`\n]*`+/g, "");
  const links = new Set<string>();
  // BlockNote escapes literal wiki brackets when exporting Markdown.
  const normalized = prose.replace(/\\([\[\]])/g, "$1");
  for (const match of normalized.matchAll(/\[\[([^\]|#\n]+)(?:[|#][^\]\n]*)?\]\]/g)) {
    if (match[1].trim()) links.add(match[1].trim());
  }
  for (const match of prose.matchAll(/\[[^\]\n]*\]\(\/notes\/([^\s)#]+)(?:#[^)]*)?\)/g)) {
    try { links.add(decodeURIComponent(match[1])); } catch { /* Invalid URI. */ }
  }
  return [...links];
}

export function matchesNoteLink(link: string, note: { id: string; title: string }) {
  const target = link.replace(/\.md$/i, "").toLocaleLowerCase();
  return target === note.id.toLocaleLowerCase() || target === note.title.toLocaleLowerCase();
}

export function extractHeadings(body: string) {
  return proseLines(body).flatMap((line, lineIndex) => {
    const match = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    return match ? [{ level: match[1].length, text: match[2].replace(/[*_`]/g, ""), line: lineIndex }] : [];
  });
}
