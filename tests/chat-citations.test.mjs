import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupSources, sourceCaption, splitMarkers } from '../src/lib/chat-citations.ts';

const source = { session_id: 's', title: 'Team', citation: 2, cited: true, kind: 'retrieval' };

test('links use unique server numbers, independent of order and repeated references', () => {
  const other = { ...source, citation: 1, cited: false };
  const groups = groupSources('**[2]** [1] und [2][9]', [source, other]);
  assert.deepEqual([...groups.links], [['[2]', source]]);
  assert.deepEqual(groups.referenced, [source]);
  assert.deepEqual(groups.context, [other]);
  assert.deepEqual(splitMarkers('[2][9]'), ['', '[2]', '', '[9]', '']);
});

test('ambiguous markers, absent sources and unconfirmed matches never navigate', () => {
  const groups = groupSources('[2] [3] [4] [0] [8]', [
    source, { ...source, session_id: 'other' }, { ...source, citation: 3, session_id: '' },
    { ...source, citation: 4, cited: undefined }, { ...source, citation: 0 }, { ...source, citation: 5 },
  ]);
  assert.equal(groups.links.size, 0);
  assert.equal(groups.context.length, 5);
  assert.equal(groups.context[0].citation, undefined);
  assert.equal(groups.context[1].citation, undefined);
});

test('non-citations stay intact', () => {
  for (const text of ['[02]', '[2.0]', '[-2]', '[2](url)', '[2][link]', '[123456789]', '[[2]]', '\\[2]', '`[2]`', '![2](image)']) {
    assert.deepEqual(splitMarkers(text), [text]);
    assert.equal(groupSources(text, [source]).links.size, 0);
  }
});

test('legacy messages remain context without invented anchors or search mode', () => {
  const old = { session_id: 'old', start_ms: 0, title: 'Alt' };
  const groups = groupSources('Test [1]', [old]);
  assert.equal(groups.links.size, 0);
  assert.equal(groups.context[0].session_id, 'old');
  assert.equal(sourceCaption(old), '');
  assert.equal(sourceCaption(source), 'Semantische Suche');
  assert.equal(sourceCaption({ kind: 'full', truncated: true }), 'Volltext · Kontext gekürzt');
});
