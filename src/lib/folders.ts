import { searchable } from './presentation.ts';
import type { Folder, Session } from './types';

export function folderPaths(folders: Folder[]): Map<string, string> {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const paths = folders.map(folder => {
    const seen = new Set<string>();
    const names: string[] = [];
    let current: Folder | undefined = folder;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      names.push(current.name);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
    return [folder.id, names.reverse().join(' / ')] as const;
  });
  const collator = new Intl.Collator('de', { numeric: true });
  return new Map(paths.sort(([aId, a], [bId, b]) => collator.compare(a, b) || aId.localeCompare(bId)));
}

export function matchesSessionSearch(session: Session, query: string, paths: Map<string, string>): boolean {
  const needle = searchable(query);
  if (!needle) return true;
  const path = session.folder_id ? paths.get(session.folder_id) : '';
  const tags = session.tags?.map(tag => tag.label).join(' ');
  const text = searchable([session.title, tags, path].join(' '));
  return needle.split(/\s+/).every(term => text.includes(term));
}

export function matchesPeriod(createdAt: string, period: 'all' | 'today' | 'week', now = new Date()): boolean {
  if (period === 'all') return true;
  const created = Date.parse(createdAt);
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  // Local midnights also bound 23- and 25-hour days at daylight saving changes.
  const start = new Date(year, month, day - (period === 'week' ? 6 : 0));
  const tomorrow = new Date(year, month, day + 1);
  return created >= start.getTime() && created < tomorrow.getTime();
}
