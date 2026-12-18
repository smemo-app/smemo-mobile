import assert from 'node:assert/strict';
import test from 'node:test';
import { retainSources, sourceTime, sourceSegment } from '../src/lib/transcript-position.ts';

const segments = [{ start_ms: 0, end_ms: 500 }, { start_ms: 500, end_ms: 900 }, { start_ms: 1200, end_ms: 1500 }];

test('source links accept milliseconds including zero and ignore invalid params', () => {
  for (const value of [undefined, null, '', ' ', '0x10', '5ms', '-1', -1, '1.5', NaN, Infinity, ['5'], Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(sourceTime(value), undefined);
  }
  assert.equal(sourceTime('0'), 0);
  assert.equal(sourceTime(1200), 1200);
});

test('source jumps honor shared boundaries, pauses and missing segments', () => {
  assert.equal(sourceSegment(segments, 0), segments[0]);
  assert.equal(sourceSegment(segments, 500), segments[1]);
  assert.equal(sourceSegment(segments, 710), segments[1]);
  assert.equal(sourceSegment(segments, 1150), segments[2]);
  assert.equal(sourceSegment(segments, 1501), undefined);
  assert.equal(sourceSegment(segments, undefined), undefined);
  assert.equal(sourceSegment([], 0), undefined);
});

test('returning from a citation preserves streamed sources only for unchanged replies', () => {
  const reply = { id: 'a', role: 'assistant', content: 'Example' };
  const previous = [{ ...reply, sources: [{ session_id: 's', start_ms: 0 }] }];
  assert.deepEqual(retainSources([reply], previous), previous);
  assert.equal(reply.sources, undefined);
  for (const change of [{ id: 'b' }, { content: 'Edited' }, { role: 'user' }, { sources: [] }]) {
    const history = [{ ...reply, ...change }];
    assert.deepEqual(retainSources(history, previous), history);
  }
  assert.deepEqual(retainSources([], previous), []);
});
