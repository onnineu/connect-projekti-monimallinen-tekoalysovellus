/** Muuttaa Markdownin puhuttavaksi tekstiksi. */
export function toPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?(```|$)/g, ' (Koodiesimerkki ohitetaan.) ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'linkki')
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, '')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/^\s{0,3}#{1,6}\s+(.*?)([.!?:])?$/gm, (_, text: string, end?: string) => `${text}${end ?? '.'}`)
    .replace(/^\s*(?:[-*+]|\d+\.)\s+(.*?)([.,;!?:])?$/gm, (_, text: string, end?: string) => `${text}${end ?? '.'}`)
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ', ')
    .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replace(/(^|\s)[*_]([^*_\n]+)[*_]/g, '$1$2')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** Jakaa tekstin virkkeittäin lyhyisiin paloihin: osa selaimista katkaisee pitkät puheet. */
export function splitForSpeech(text: string, maxLength = 200): string[] {
  const sentences = text.split(/(?<=[.!?…:])\s+|\n+/).filter((s) => /[\p{L}\p{N}]/u.test(s));
  const parts: string[] = [];
  for (const sentence of sentences) {
    let rest = sentence.trim();
    while (rest.length > maxLength) {
      const window = rest.slice(0, maxLength);
      const cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf(' '));
      const at = cut > maxLength / 3 ? cut + 1 : maxLength;
      parts.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    const previous = parts.at(-1);
    if (previous && previous.length + rest.length < maxLength / 2) parts[parts.length - 1] = `${previous} ${rest}`;
    else if (rest) parts.push(rest);
  }
  return parts;
}
