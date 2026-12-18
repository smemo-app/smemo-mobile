import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rememberBlockedReason, speakerFeedback } from '../src/lib/speaker-profile.ts';

const cluster = { embedding_path: 'sample.npy' };

test('remember requires a personal name and available voice features', () => {
  for (const name of ['', '  ', 'Sprecher 1', ' Sprecher 23 (2) ', 'SPEAKER_00', 'Stimme 7']) {
    assert.ok(rememberBlockedReason(cluster, name), name);
  }
  for (const embedding_path of [null, undefined, '']) {
    assert.ok(rememberBlockedReason({ embedding_path }, 'Anna'));
  }
});

test('known samples need 1.5 seconds, legacy samples with features remain eligible', () => {
  for (const voice_sample_ms of [0, 1499]) {
    assert.ok(rememberBlockedReason({ ...cluster, voice_sample_ms }, 'Anna'));
  }
  for (const voice_sample_ms of [1500, null, undefined]) {
    assert.equal(rememberBlockedReason({ ...cluster, voice_sample_ms }, 'Anna'), '');
  }
});

test('success requires a returned link, never just a suggestion or HTTP success', () => {
  assert.equal(speakerFeedback(true, null).warning, true);
  assert.equal(speakerFeedback(true, null, { suggested_profile_id: 'p1' }).warning, true);
  assert.equal(speakerFeedback(true, null, { profile_id: 'p1' }).warning, false);
  assert.equal(speakerFeedback(false, 'p1', { profile_id: 'p2' }).warning, true);
  assert.equal(speakerFeedback(false, 'p1', { profile_id: 'p1' }).warning, false);
  assert.equal(speakerFeedback(false, null, { profile_id: null }).warning, false);
});
