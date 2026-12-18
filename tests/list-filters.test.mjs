import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableTags, clearFilters, hasFilters, matchesMetadata } from '../src/lib/list-filters.ts';
import { activeStatuses } from '../src/lib/types.ts';

const tag = { id: '1', label: 'Team', color: '#123456' };
const rows = [
  { favorite: true, tags: [tag], status: 'done' },
  { favorite: false, tags: [tag], status: 'completed' },
  { favorite: true, status: 'capturing' },
  { status: 'transcribing' },
  { status: 'failed' },
];
const visible = filters => rows.filter(row => matchesMetadata(row, { ...clearFilters, ...filters }, activeStatuses));

test('each filter activates the filtered count and empty state', () => {
  for (const change of [{ query: 'Team' }, { status: 'active' }, { favorites: true }, { tag: tag.id }]) {
    assert.equal(hasFilters({ ...clearFilters, ...change }), true);
  }
  assert.equal(hasFilters({ ...clearFilters, query: '   ' }), false);
  assert.equal(hasFilters(clearFilters), false);
  assert.deepEqual(visible(clearFilters), rows);
});

test('favorite, tag and status filters intersect and support empty results', () => {
  assert.deepEqual(visible({ status: 'ready' }), rows.slice(0, 2));
  assert.deepEqual(visible({ status: 'active' }), rows.slice(2, 4));
  assert.deepEqual(visible({ tag: tag.id, favorites: true }), [rows[0]]);
  assert.deepEqual(visible({ tag: tag.id, favorites: true, status: 'active' }), []);
});

test('chat tags are distinct and missing tags do not match active filters', () => {
  assert.deepEqual(availableTags(rows), [tag]);
  const filters = { ...clearFilters, tag: tag.id, favorites: true };
  assert.equal(matchesMetadata({ favorite: true }, filters), false);
  assert.equal(matchesMetadata({ favorite: true, tags: [tag] }, filters), true);
});
