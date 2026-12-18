import type { Tag } from './types';

export type ListFilters = {
  query: string;
  favorites: boolean;
  tag: string;
  status: 'all' | 'ready' | 'active';
};

export const clearFilters: ListFilters = { query: '', favorites: false, tag: '', status: 'all' };

export function hasFilters({ query, favorites, tag, status }: ListFilters) {
  return !!(query.trim() || favorites || tag || status !== 'all');
}

export function matchesMetadata(item: { favorite?: boolean; tags?: Tag[]; status?: string }, filters: ListFilters, activeStatuses?: ReadonlySet<string>) {
  if (filters.favorites && !item.favorite) return false;
  if (filters.tag && !item.tags?.some(tag => tag.id === filters.tag)) return false;
  if (filters.status === 'ready') return item.status === 'done' || item.status === 'completed';
  if (filters.status === 'active') return item.status === 'capturing' || !!activeStatuses?.has(item.status || '');
  return true;
}

export function availableTags(items: { tags?: Tag[] }[]) {
  const tags = new Map<string, Tag>();
  for (const item of items) {
    for (const tag of item.tags || []) tags.set(tag.id, tag);
  }
  return [...tags.values()].sort((a, b) => a.label.localeCompare(b.label, 'de'));
}
