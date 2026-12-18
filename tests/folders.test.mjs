import assert from 'node:assert/strict';
import { test } from 'node:test';
import { folderPaths, matchesPeriod, matchesSessionSearch } from '../src/lib/folders.ts';

const folders = [
  { id: 'b', name: 'Zürich', parent_id: 'team' },
  { id: 'team', name: 'Team', parent_id: null },
  { id: 'a', name: 'Zürich', parent_id: 'team' },
  { id: 'u', name: 'Unterlagen', parent_id: null },
];

test('paths sort by full name with predictable ties regardless of server order', () => {
  const expected = [['team', 'Team'], ['a', 'Team / Zürich'], ['b', 'Team / Zürich'], ['u', 'Unterlagen']];
  assert.deepEqual([...folderPaths(folders)], expected);
  assert.deepEqual([...folderPaths([...folders].reverse())], expected);
});

test('broken ancestry stops at missing or repeated parents', () => {
  const paths = folderPaths([
    { id: 'a', name: 'A', parent_id: 'b' },
    { id: 'b', name: 'B', parent_id: 'a' },
    { id: 'c', name: 'C', parent_id: 'missing' },
    { id: 'd', name: 'D', parent_id: 'd' },
  ]);
  assert.equal(paths.get('a'), 'B / A');
  assert.equal(paths.get('b'), 'A / B');
  assert.equal(paths.get('c'), 'C');
  assert.equal(paths.get('d'), 'D');
});

test('all words must occur across title, tags and path regardless of accents or order', () => {
  const paths = folderPaths(folders);
  const item = { title: 'Résumé', tags: [{ id: 't', label: 'Lösung' }], folder_id: 'a' };
  assert.ok(matchesSessionSearch(item, '  ZURICH  losung team resu ', paths));
  assert.ok(!matchesSessionSearch(item, 'team Bern', paths));
  assert.ok(matchesSessionSearch({ title: 'Plan' }, '  ', paths));
  assert.ok(!matchesSessionSearch({ title: 'Plan', folder_id: 'missing' }, 'undefined', paths));
});

test('today uses local midnight and excludes tomorrow even across a year boundary', () => {
  const now = new Date(2026, 11, 31, 12);
  assert.ok(matchesPeriod(new Date(2026, 11, 31).toISOString(), 'today', now));
  assert.ok(!matchesPeriod(new Date(2026, 11, 30, 23, 59, 59, 999).toISOString(), 'today', now));
  assert.ok(!matchesPeriod(new Date(2027, 0, 1).toISOString(), 'today', now));
  assert.ok(matchesPeriod('', 'all', now));
  assert.ok(!matchesPeriod('invalid', 'week', now));
});

test('seven calendar days include today and six prior days across both Swiss DST changes', () => {
  for (const [month, day] of [[3, 1], [9, 28]]) {
    const now = new Date(2026, month, day, 13);
    const first = new Date(2026, month, day - 6);
    assert.ok(matchesPeriod(first.toISOString(), 'week', now));
    assert.ok(!matchesPeriod(new Date(first.getTime() - 1).toISOString(), 'week', now));
    assert.ok(matchesPeriod(new Date(2026, month, day, 23, 59).toISOString(), 'week', now));
    assert.ok(!matchesPeriod(new Date(2026, month, day + 1).toISOString(), 'week', now));
  }
});
