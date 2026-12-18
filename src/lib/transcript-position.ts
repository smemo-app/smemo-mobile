import type { ChatMessage, Segment } from './types';

export function sourceTime(value: unknown): number | undefined {
  const ms = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof ms === 'number' && Number.isSafeInteger(ms) && ms >= 0 ? ms : undefined;
}

// Prefer an exact segment start, then speech at the timestamp. In a pause
// use the closest speech boundary, without jumping past the transcript.
export function sourceSegment(segments: Segment[], ms: number | undefined) {
  if (ms === undefined) return;
  let nearest: Segment | undefined;
  let distance = Infinity;
  let lastEnd = -1;
  for (const segment of segments) {
    const { start_ms: start, end_ms: end } = segment;
    if (sourceTime(start) === undefined || sourceTime(end) === undefined || end < start) continue;
    if (start === ms) return segment;
    lastEnd = Math.max(lastEnd, end);
    const gap = Math.max(start - ms, ms - end, 0);
    if (gap < distance) {
      distance = gap;
      nearest = segment;
    }
  }
  return ms <= lastEnd ? nearest : undefined;
}

// The streaming response includes citations, but the history endpoint can omit them.
export function retainSources(history: ChatMessage[], previous: ChatMessage[]) {
  const cited = new Map(previous.filter(item => item.sources?.length).map(item => [item.id, item]));
  if (!cited.size) return history;
  return history.map(item => {
    const old = cited.get(item.id);
    if (item.sources !== undefined || item.role !== 'assistant' || !old || old.content !== item.content) return item;
    return { ...item, sources: old.sources };
  });
}
