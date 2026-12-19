'use strict';

// Expo-Config-Plugin: hinterlegt eine `network_security_config` im
// Android-Manifest und legt die zugehörige XML-Ressource an. Dadurch vertraut
// die Android-App auch einer vom Nutzer installierten CA (lokale Smemo-CA im
// LAN). Details und Hintergrund: smemo-docker/docs/TLS.md.
const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const { networkSecurityConfigXml } = require('./network-security-config');

const RESOURCE_NAME = 'network_security_config';

/** @type {import('expo/config-plugins').ConfigPlugin<{ allowCleartext?: boolean }>} */
function withAndroidNetworkSecurityConfig(config, options = {}) {
  const allowCleartext = options.allowCleartext === true;

  config = withAndroidManifest(config, config => {
    const application = config.modResults.manifest.application?.[0];
    if (application) {
      application.$ = application.$ || {};
      application.$['android:networkSecurityConfig'] = `@xml/${RESOURCE_NAME}`;
    }
    return config;
  });

  config = withDangerousMod(config, ['android', async config => {
    const directory = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    await fs.promises.mkdir(directory, { recursive: true });
    await fs.promises.writeFile(
      path.join(directory, `${RESOURCE_NAME}.xml`),
      networkSecurityConfigXml({ allowCleartext }),
      'utf8',
    );
    return config;
  }]);

  return config;
}

module.exports = withAndroidNetworkSecurityConfig;
