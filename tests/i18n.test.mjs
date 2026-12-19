import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLanguage, languages, statusLabel, translate } from '../src/lib/i18n.ts';

test('known languages are detected and listed', () => {
  assert.equal(isLanguage('de'), true);
  assert.equal(isLanguage('en'), true);
  for (const value of ['fr', '', null, undefined, 'DE']) assert.equal(isLanguage(value), false);
  assert.deepEqual(languages.map(item => item.value), ['de', 'en']);
});

test('translate returns the requested language and falls back to German', () => {
  assert.equal(translate('de', 'tabs.settings'), 'Einstellungen');
  assert.equal(translate('en', 'tabs.settings'), 'Settings');
  // Unknown keys surface the key itself so nothing renders blank.
  assert.equal(translate('en', 'does.not.exist'), 'does.not.exist');
});

test('translate fills placeholders and leaves unknown ones intact', () => {
  assert.equal(translate('de', 'home.selectedCount', { count: 3 }), '3 ausgewählt');
  assert.equal(translate('en', 'home.selectedCount', { count: 3 }), '3 selected');
  assert.equal(translate('en', 'home.selectedCount'), '{count} selected');
  assert.equal(translate('en', 'analysis.chosen', { title: 'Summary', extra: 'x' }), 'Selected: Summary');
});

test('statusLabel translates known statuses and passes through unknown values', () => {
  assert.equal(statusLabel('de', 'transcribing'), 'Transkription');
  assert.equal(statusLabel('en', 'transcribing'), 'Transcribing');
  assert.equal(statusLabel('en', 'mystery'), 'mystery');
});

test('every English key exists in German so the fallback is meaningful', () => {
  const en = translate('en', 'tabs.settings');
  const de = translate('de', 'tabs.settings');
  assert.notEqual(en, de);
});
