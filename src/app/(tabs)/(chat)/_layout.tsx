import { Stack } from 'expo-router';
import { useSettings } from '@/lib/settings';
import { usePalette } from '@/theme';

export default function ChatLayout() {
  const c = usePalette();
  const { t } = useSettings();
  return <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, contentStyle: { backgroundColor: c.bg } }}>
    <Stack.Screen name="index" options={{ title: t('tabs.chat'), headerLargeTitleEnabled: true }} />
  </Stack>;
}
