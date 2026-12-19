import assert from 'node:assert/strict';
import { test } from 'node:test';
import { descendantIds, folderTree, groupByFolder, sessionCounts, subtreeCount } from '../src/lib/folders.ts';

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

test('groupByFolder keeps tree order and collects unfiled recordings last', () => {
  const groups = groupByFolder([
    { id: 's1', folder_id: 'b' }, { id: 's2', folder_id: null }, { id: 's3', folder_id: 'u' },
  ], folders);
  assert.deepEqual(groups.map(group => group.folderId), ['team', 'a', 'b', 'u', 'root']);
  assert.deepEqual(groups[2].items.map(item => item.id), ['s1']);
  assert.deepEqual(groups.at(-1).items.map(item => item.id), ['s2']);
});
