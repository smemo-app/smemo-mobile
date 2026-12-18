import assert from 'node:assert/strict';
import test from 'node:test';
import { beginRecordingCheck, recordingCheckStatus, confirmRecordingCheck, validRecordingCheckMinutes,
  beginRecordingPause, finishRecordingPause } from '../src/lib/recording-check.ts';

test('recording checks enforce bounds and absolute response deadlines', () => {
  for (const v of [undefined, null, '15', 0, 121, 1.5, Infinity]) assert.equal(validRecordingCheckMinutes(v), false);
  for (const v of [1, 15, 120]) assert.equal(validRecordingCheckMinutes(v), true);
  assert.throws(() => beginRecordingCheck(0, 0));
  const check = beginRecordingCheck(10_000, 1);
  assert.equal(recordingCheckStatus(check, 69_999).phase, 'waiting');
  assert.deepEqual(recordingCheckStatus(check, 70_000), { phase: 'confirm', seconds: 60 });
  assert.deepEqual(recordingCheckStatus(check, 129_999), { phase: 'confirm', seconds: 1 });
  assert.equal(recordingCheckStatus(check, 130_000).phase, 'expired');
  assert.equal(recordingCheckStatus(check, 800_000).phase, 'expired');
});

test('confirmation starts a full interval and cannot revive an expired check', () => {
  const check = beginRecordingCheck(0, 1);
  assert.equal(confirmRecordingCheck(check, 90_000).dueAt, 150_000);
  assert.equal(confirmRecordingCheck(check, 120_000), undefined);
  // Resume starts a new check, independent of time spent paused.
  assert.equal(beginRecordingCheck(900_000, 1).dueAt, 960_000);
});

test('pause logs preserve the audio position and monotonic duration through clock changes', () => {
  const pause = beginRecordingPause(12_345.9, 3000, Date.parse('2026-12-18T10:00:00Z'));
  assert.deepEqual(finishRecordingPause(pause, 10_500), {
    started_at: '2026-12-18T10:00:00.000Z', ended_at: '2026-12-18T10:00:07.500Z',
    audio_position_ms: 12_345, duration_ms: 7500,
  });
  assert.equal(finishRecordingPause(pause, 2000).duration_ms, 0);
});
