import assert from 'node:assert/strict';
import { test } from 'node:test';
import { descendantIds, folderRows, folderTree, groupByFolder, sessionCounts, subtreeCount } from '../src/lib/folders.ts';

const folders = [
  { id: 'b', name: 'Zürich', parent_id: 'team' },
  { id: 'team', name: 'Team', parent_id: null },
  { id: 'a', name: 'Zürich', parent_id: 'team' },
  { id: 'u', name: 'Unterlagen', parent_id: null },
];

test('folderTree nests children and sorts names with stable ties', () => {
  const tree = folderTree(folders);
  assert.deepEqual(tree.map(node => node.folder.id), ['team', 'u']);
  assert.deepEqual(tree[0].children.map(node => node.folder.id), ['a', 'b']);
  assert.deepEqual(tree[1].children, []);
  // Broken parents and self-references become roots instead of vanishing.
  const broken = folderTree([{ id: 'x', name: 'X', parent_id: 'missing' }, { id: 'y', name: 'Y', parent_id: 'y' }]);
  assert.deepEqual(broken.map(node => node.folder.id), ['x', 'y']);
});

test('descendantIds cover the whole subtree including the folder itself', () => {
  assert.deepEqual([...descendantIds(folders, 'team')].sort(), ['a', 'b', 'team']);
  assert.deepEqual([...descendantIds(folders, 'a')], ['a']);
  assert.deepEqual([...descendantIds(folders, 'missing')], ['missing']);
});

test('subtree counts sum direct and nested recordings for the delete guard', () => {
  const counts = sessionCounts([
    { folder_id: 'a' }, { folder_id: 'a' }, { folder_id: 'team' }, { folder_id: null },
  ]);
  const tree = folderTree(folders);
  const team = tree.find(node => node.folder.id === 'team');
  assert.equal(subtreeCount(team, counts), 3);
  assert.equal(counts.get('root'), 1);
  assert.equal(subtreeCount({ folder: { id: 'u', name: 'Unterlagen' }, children: [] }, counts), 0);
});

test('folderRows nests sessions under folder headings and hides empty branches', () => {
  const items = [
    { id: 's1', folder_id: 'b' },
    { id: 's2', folder_id: null },
    { id: 's3', folder_id: 'team' },
  ];
  const rows = folderRows(items, folders);
  assert.deepEqual(rows.map(row => row.kind === 'folder' ? 'f:' + row.folder.id
    : row.kind === 'unfiled' ? 'unfiled' : 'i:' + row.item.id),
  ['f:team', 'f:b', 'i:s1', 'i:s3', 'unfiled', 'i:s2']);
  // Folder "a" has no recordings of its own and is removed without showEmpty.
  assert.equal(rows.some(row => row.kind === 'folder' && row.folder.id === 'a'), false);
});

test('folderRows collapses a branch and can show the empty structure', () => {
  const items = [{ id: 's1', folder_id: 'b' }, { id: 's2', folder_id: null }];
  const collapsed = folderRows(items, folders, { collapsed: new Set(['team']) });
  assert.deepEqual(collapsed.map(row => row.kind === 'folder' ? 'f:' + row.folder.id
    : row.kind === 'unfiled' ? 'unfiled' : 'i:' + row.item.id), ['f:team', 'unfiled', 'i:s2']);
  const full = folderRows(items, folders, { showEmpty: true });
  assert.deepEqual(full.map(row => row.kind === 'folder' ? 'f:' + row.folder.id
    : row.kind === 'unfiled' ? 'unfiled' : 'i:' + row.item.id),
  ['f:team', 'f:a', 'f:b', 'i:s1', 'f:u', 'unfiled', 'i:s2']);
});

test('folderRows treats unknown folder ids as unfiled', () => {
  const rows = folderRows([{ id: 's1', folder_id: 'missing' }], folders);
  assert.deepEqual(rows.map(row => row.kind === 'unfiled' ? 'unfiled' : row.kind === 'item' ? 'i:' + row.item.id : 'f:' + row.folder?.id),
    ['unfiled', 'i:s1']);
});

test('groupByFolder keeps tree order and collects unfiled recordings last', () => {
  const groups = groupByFolder([
    { id: 's1', folder_id: 'b' }, { id: 's2', folder_id: null }, { id: 's3', folder_id: 'u' },
  ], folders);
  assert.deepEqual(groups.map(group => group.folderId), ['team', 'a', 'b', 'u', 'root']);
  assert.deepEqual(groups[2].items.map(item => item.id), ['s1']);
  assert.deepEqual(groups.at(-1).items.map(item => item.id), ['s2']);
});
