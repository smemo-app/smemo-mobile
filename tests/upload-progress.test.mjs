import assert from 'node:assert/strict';
import { test } from 'node:test';
import { uploadPercent } from '../src/lib/upload-progress.ts';

test('resumed progress starts at the server offset and only reaches 100 after the last byte', () => {
  assert.equal(uploadPercent(0, 1000), 0);
  assert.equal(uploadPercent(425, 1000), 42);
  assert.equal(uploadPercent(999, 1000, 425 + 574), 99);
  assert.equal(uploadPercent(1000, 1000, 999 + 1), 100);
});

test('invalid offsets and incomplete chunk acknowledgements stop before finish', () => {
  for (const offset of [-1, 0.5, NaN, 11, undefined]) assert.throws(() => uploadPercent(offset, 10));
  assert.throws(() => uploadPercent(0, 0));
  assert.throws(() => uploadPercent(8, 10, 10));
});
