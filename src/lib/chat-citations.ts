import type { ChatSource } from './types';

export function splitMarkers(text: string) {
  // Keep malformed numbers, escaped brackets, and Markdown links as plain text.
  const parts: string[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/`+[^`]*`+|\[[1-9]\d{0,7}\]/g)) {
    const marker = match[0];
    const start = match.index;
    const end = start + marker.length;
    if (marker.startsWith('`') || ['\\', '[', '!'].includes(text[start - 1])
      || [']', '('].includes(text[end]) || (text[end] === '[' && !/^\[[1-9]\d{0,7}\]/.test(text.slice(end, end + 10)))) continue;
    parts.push(text.slice(cursor, start), marker);
    cursor = end;
  }
  parts.push(text.slice(cursor));
  return parts;
}

export function groupSources(content: string, sources: ChatSource[]) {
  const numbers = new Set<number>();
  const ambiguous = new Set<number>();
  for (const { citation } of sources) {
    if (!citation || !Number.isSafeInteger(citation) || citation < 1) continue;
    if (numbers.has(citation)) ambiguous.add(citation);
    numbers.add(citation);
  }
  const markers = new Set(splitMarkers(content).filter((_, i) => i % 2));
  const links = new Map<string, ChatSource>();
  const referenced: ChatSource[] = [];
  const context: ChatSource[] = [];
  for (const source of sources) {
    if (!source.session_id?.trim()) continue;
    const n = source.citation;
    const marker = n && numbers.has(n) && !ambiguous.has(n) ? `[${n}]` : '';
    if (marker && source.cited === true && markers.has(marker)) {
      links.set(marker, source);
      referenced.push(source);
    } else {
      context.push(marker ? source : { ...source, citation: undefined });
    }
  }
  return { links, referenced, context };
}

export function sourceCaption(source: ChatSource) {
  const mode = source.kind === 'full' ? 'Volltext' : source.kind === 'retrieval' ? 'Semantische Suche' : '';
  return [mode, source.truncated && 'Kontext gekürzt'].filter(Boolean).join(' · ');
}
