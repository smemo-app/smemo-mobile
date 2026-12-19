import { Stack } from 'expo-router';
import { useSettings } from '@/lib/settings';
import { usePalette } from '@/theme';

export default function SettingsLayout() {
  const c = usePalette();
  const { t } = useSettings();
  return <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, contentStyle: { backgroundColor: c.bg } }}>
    <Stack.Screen name="index" options={{ title: t('settings.title'), headerLargeTitleEnabled: true }} />
    <Stack.Screen name="server" options={{ title: t('server.title') }} />
    <Stack.Screen name="appearance" options={{ title: t('appearance.title') }} />
    <Stack.Screen name="language" options={{ title: t('language.screenTitle') }} />
    <Stack.Screen name="recording-check" options={{ title: t('recordingCheck.title') }} />
  </Stack>;
}
