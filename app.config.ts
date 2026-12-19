import type { ConfigContext, ExpoConfig } from 'expo/config';

// Version nur an einer Stelle pflegen (package.json) – sie landet im APK-Namen
// und in den Android-Einstellungen.
import packageJson from './package.json';

export default ({ config }: ConfigContext): ExpoConfig => {
  const developmentHttp = process.env.SMEMO_DEV_HTTP === '1';
  // Die Release-APK (GitHub Actions) soll die App direkt starten. Mit dem
  // expo-dev-client-Plugin beginnt sie dagegen im Dev-Launcher und erwartet
  // einen Metro-Server.
  const releaseApk = process.env.SMEMO_RELEASE_APK === '1';
  // Fortlaufende Build-Nummer: Android bietet ein Update nur an, wenn sie
  // mindestens so groß ist wie die installierte.
  const versionCode = Number.parseInt(process.env.SMEMO_VERSION_CODE ?? '', 10) || 1;
  const plugins: NonNullable<ExpoConfig['plugins']> = [
    'expo-router',
    'expo-secure-store',
    'expo-asset',
    'expo-system-ui',
    ['expo-splash-screen', {
      image: './assets/splash-icon.png',
      imageWidth: 168,
      backgroundColor: '#FFFFFF',
      resizeMode: 'contain',
    }],
    // enableBackgroundRecording lässt die Aufnahme beim Minimieren weiterlaufen
    // und zeigt auf Android eine dauerhafte Benachrichtigung während der Aufnahme.
    ['expo-audio', { microphonePermission: 'Smemo benötigt dein Mikrofon, um Gespräche aufzunehmen.', enableBackgroundRecording: true, enableBackgroundPlayback: false }],
    ['expo-build-properties', { android: { usesCleartextTraffic: developmentHttp } }],
    // Android vertraut Nutzer-CAs (lokale Smemo-CA) erst mit passender
    // Netzwerksicherheitskonfiguration. Details: smemo-docker/docs/TLS.md.
    ['./plugins/with-android-network-security-config', { allowCleartext: developmentHttp }],
  ];
  if (!releaseApk) {
    plugins.push('expo-dev-client');
  }
  return {
    ...config,
    name: 'Smemo', slug: 'smemo-mobile', scheme: 'smemo', version: packageJson.version,
    orientation: 'portrait', userInterfaceStyle: 'automatic',
    ios: {
      supportsTablet: true, bundleIdentifier: 'com.singular2635.smemo',
      infoPlist: {
        NSLocalNetworkUsageDescription: 'Smemo verbindet sich mit deinem eigenen Server im lokalen Netzwerk.',
        NSAppTransportSecurity: developmentHttp
          ? { NSAllowsLocalNetworking: true, NSAllowsArbitraryLoads: true }
          : { NSAllowsArbitraryLoads: false },
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: 'com.singular2635.smemo',
      adaptiveIcon: config.android?.adaptiveIcon,
      permissions: ['RECORD_AUDIO'],
      versionCode,
    },
    plugins,
  };
};

