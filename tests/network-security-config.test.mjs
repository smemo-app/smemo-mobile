import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { networkSecurityConfigXml } = require('../plugins/network-security-config.js');

test('network security config trusts system and user certificates', () => {
  const xml = networkSecurityConfigXml();
  assert.match(xml, /<network-security-config>/);
  assert.match(xml, /<base-config cleartextTrafficPermitted="false">/);
  assert.match(xml, /<certificates src="system" \/>/);
  assert.match(xml, /<certificates src="user" \/>/);
});

test('network security config allows cleartext only when requested', () => {
  assert.match(networkSecurityConfigXml({ allowCleartext: true }), /cleartextTrafficPermitted="true"/);
  assert.doesNotMatch(networkSecurityConfigXml({ allowCleartext: false }), /cleartextTrafficPermitted="true"/);
});
