const phrases = /「[^」]*」|“[^”]*”|"[^"]*"|《[^》]*》|『[^』]*』|\[\[[^\]]+\]\]/g;

export function maskQuoted(text: string, replacement = "") {
  return text.replace(phrases, replacement);
}

export function afterCommand(text: string, command: RegExp) {
  const masked = text.replace(phrases, phrase => "·".repeat(phrase.length));
  const match = command.exec(masked);
  return match ? text.slice(match.index + match[0].length).trim() : "";
}

export function quoted(text: string) {
  return (text.match(phrases) ?? []).map(item => {
    const width = item.startsWith("[[") ? 2 : 1;
    return item.slice(width, -width).trim();
  }).filter(Boolean);
}
