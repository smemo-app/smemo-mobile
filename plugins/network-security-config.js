'use strict';

// Reine Funktion (bewusst ohne Expo-/Node-Abhängigkeiten, damit testbar):
// erzeugt den Inhalt der Android-Netzwerksicherheitskonfiguration
// (android/app/src/main/res/xml/network_security_config.xml).
//
// Android vertraut seit API 24 einer vom Nutzer installierten CA nicht mehr
// automatisch. `<certificates src="user" />` nimmt die Nutzer-CAs (z. B. die
// lokale Smemo-CA im LAN) zusätzlich in den Truststore der App auf.
function networkSecurityConfigXml({ allowCleartext = false } = {}) {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!-- Automatisch erzeugt von plugins/with-android-network-security-config.js -->',
    '<network-security-config>',
    `  <base-config cleartextTrafficPermitted="${allowCleartext ? 'true' : 'false'}">`,
    '    <trust-anchors>',
    '      <certificates src="system" />',
    '      <certificates src="user" />',
    '    </trust-anchors>',
    '  </base-config>',
    '</network-security-config>',
    '',
  ].join('\n');
}

module.exports = { networkSecurityConfigXml };
