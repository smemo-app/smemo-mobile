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

export type FolderNode = { folder: Folder; children: FolderNode[] };

// Ordnet die flache Ordnerliste zu einem Baum. Waisen (unbekannter oder
// zyklischer Elternknoten) landen auf der obersten Ebene, damit nie Ordner
// verloren gehen.
export function folderTree(folders: Folder[]): FolderNode[] {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const nodes = new Map<string, FolderNode>(folders.map(folder => [folder.id, { folder, children: [] }]));
  const roots: FolderNode[] = [];
  for (const folder of folders) {
    const node = nodes.get(folder.id)!;
    const parentId = folder.parent_id ?? '';
    const parent = parentId && parentId !== folder.id ? nodes.get(parentId) : undefined;
    if (parent && !createsCycle(folder.id, parentId, byId)) parent.children.push(node);
    else roots.push(node);
  }
  const collator = new Intl.Collator('de', { numeric: true });
  const sort = (list: FolderNode[]) => {
    list.sort((a, b) => collator.compare(a.folder.name, b.folder.name) || a.folder.id.localeCompare(b.folder.id));
    for (const node of list) sort(node.children);
  };
  sort(roots);
  return roots;
}

function createsCycle(id: string, parentId: string, byId: Map<string, Folder>): boolean {
  const seen = new Set<string>();
  let current = parentId;
  while (current) {
    if (current === id) return true;
    if (seen.has(current)) return false;
    seen.add(current);
    current = byId.get(current)?.parent_id ?? '';
  }
  return false;
}

// IDs des Ordners und aller Unterordner (für Löschprüfung/Trefferlisten).
export function descendantIds(folders: Folder[], id: string): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const folder of folders) {
    const key = folder.parent_id ?? '';
    childrenOf.set(key, [...(childrenOf.get(key) || []), folder.id]);
  }
  const result = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const current = stack.pop()!;
    if (result.has(current)) continue;
    result.add(current);
    for (const child of childrenOf.get(current) || []) stack.push(child);
  }
  return result;
}

// Anzahl Aufnahmen je Ordner (direkt) sowie rekursiv je Knoten.
export function sessionCounts(sessions: { folder_id?: string | null }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const session of sessions) {
    const key = session.folder_id ?? 'root';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

export function subtreeCount(node: FolderNode, counts: Map<string, number>): number {
  return (counts.get(node.folder.id) || 0) + node.children.reduce((sum, child) => sum + subtreeCount(child, counts), 0);
}

export type FolderListRow<T> =
  | { kind: 'folder'; folder: Folder; depth: number; count: number; expandable: boolean }
  | { kind: 'unfiled'; depth: 0; count: number }
  | { kind: 'item'; item: T; depth: number };

// Flache, einrückbare Zeilen für die Gesprächsliste: Ordner erscheinen als
// Überschriften, Aufnahmen darunter. Beim Suchen/Filter werden leere Zweige
// ausgeblendet, damit nur Treffer sichtbar bleiben.
export function folderRows<T extends { folder_id?: string | null }>(
  items: T[],
  folders: Folder[],
  { collapsed = new Set<string>(), showEmpty = false }: { collapsed?: ReadonlySet<string>; showEmpty?: boolean } = {},
): FolderListRow<T>[] {
  const known = new Set(folders.map(folder => folder.id));
  const byFolder = new Map<string, T[]>();
  const unfiled: T[] = [];
  for (const item of items) {
    const id = item.folder_id && known.has(item.folder_id) ? item.folder_id : '';
    if (!id) { unfiled.push(item); continue; }
    byFolder.set(id, [...(byFolder.get(id) || []), item]);
  }
  const tree = folderTree(folders);
  const counts = new Map<string, number>();
  function count(node: FolderNode): number {
    const total = (byFolder.get(node.folder.id)?.length || 0)
      + node.children.reduce((sum, child) => sum + count(child), 0);
    counts.set(node.folder.id, total);
    return total;
  }
  tree.forEach(count);

  const rows: FolderListRow<T>[] = [];
  function walk(node: FolderNode, depth: number) {
    const total = counts.get(node.folder.id) || 0;
    if (!showEmpty && !total) return;
    const own = byFolder.get(node.folder.id)?.length || 0;
    rows.push({ kind: 'folder', folder: node.folder, depth, count: total, expandable: node.children.length > 0 || own > 0 });
    if (collapsed.has(node.folder.id)) return;
    for (const child of node.children) walk(child, depth + 1);
    for (const item of byFolder.get(node.folder.id) || []) rows.push({ kind: 'item', item, depth: depth + 1 });
  }
  tree.forEach(node => walk(node, 0));

  if (unfiled.length || showEmpty) {
    rows.push({ kind: 'unfiled', depth: 0, count: unfiled.length });
    if (!collapsed.has('root')) {
      for (const item of unfiled) rows.push({ kind: 'item', item, depth: 1 });
    }
  }
  return rows;
}

// Aufnahmen nach Ordner gruppieren, in Baumreihenfolge für Chat/Auswahl.
export function groupByFolder<T extends { folder_id?: string | null }>(items: T[], folders: Folder[]): { node: FolderNode | null; folderId: string; items: T[] }[] {
  const tree = folderTree(folders);
  const groups: { node: FolderNode | null; folderId: string; items: T[] }[] = [];
  const walk = (nodes: FolderNode[]) => {
    for (const node of nodes) {
      const own = items.filter(item => (item.folder_id ?? '') === node.folder.id);
      groups.push({ node, folderId: node.folder.id, items: own });
      walk(node.children);
    }
  };
  walk(tree);
  const unfiled = items.filter(item => !item.folder_id || !folders.some(folder => folder.id === item.folder_id));
  groups.push({ node: null, folderId: 'root', items: unfiled });
  return groups;
}
