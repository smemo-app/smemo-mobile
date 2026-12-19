import { useEffect, useRef, useState } from 'react';
import { router, usePathname, useRootNavigationState, useSegments } from 'expo-router';
import { tutorialSeen } from '@/lib/tutorial';
import { Stack } from 'expo-router/stack';
import { ThemeProvider, DefaultTheme, DarkTheme } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import { useReducedMotion } from 'react-native-reanimated';
import * as SystemUI from 'expo-system-ui';
import { ConnectionProvider, useConnection } from '@/lib/connection';
import { RecordingCheckProvider } from '@/lib/recording-check-preferences';
import { SettingsProvider, useSettings } from '@/lib/settings';
import { useAppColorScheme, usePalette } from '@/theme';

function Navigation() {
  const { ready } = useConnection();
  const { t } = useSettings();
  const scheme = useAppColorScheme();
  const c = usePalette();
  const reduced = useReducedMotion();
  const [seen, setSeen] = useState<boolean | null>(null);
  const checked = useRef(false);
  const root = useRootNavigationState();
  const pathname = usePathname();
  const segments: readonly string[] = useSegments();
  // Fensterhintergrund an die Palette angleichen (kein weißes Aufblitzen hinter
  // der Tab-Bar bzw. beim Overscroll im Dunkelmodus).
  useEffect(() => {
    if (process.env.EXPO_OS !== 'android') return;
    void Promise.resolve(SystemUI.setBackgroundColorAsync(c.bg)).catch(() => { /* Farbwert nicht unterstützt. */ });
  }, [c.bg]);
  useEffect(() => {
    let active = true;
    tutorialSeen().catch(() => false).then(value => { if (active) setSeen(value); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    // Only inspect the very first mounted route. Never redirect a deep link or a later visit.
    if (!ready || seen === null || checked.current || !root?.key) return;
    if (!segments.length || segments[0] === 'index' || (segments[0] === '(tabs)' && !segments[1])) return;
    checked.current = true;
    if (!seen && pathname === '/' && segments[0] === '(tabs)' && segments[1] === '(home)') {
      router.replace('/tutorial');
    }
  }, [ready, seen, root, pathname, segments]);
  if (!ready || seen === null) return null;
  return <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}><StatusBar style="auto" />
    <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, contentStyle: { backgroundColor: c.bg }, headerShadowVisible: false,
      headerBackButtonDisplayMode: 'minimal', ...(reduced ? { animation: 'fade' as const } : {}) }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="tutorial" options={{ title: t('tutorial.title'), headerBackVisible: false, animation: 'none' }} />
      <Stack.Screen name="record" options={{ title: t('record.title'), presentation: 'modal' }} />
      <Stack.Screen name="session/[id]" options={{ title: t('session.title') }} />
      <Stack.Screen name="chat/[id]" options={{ title: t('tabs.chat') }} />
      <Stack.Screen name="analysis/[id]" options={{ title: t('analysis.title'), presentation: 'formSheet', sheetAllowedDetents: [1], sheetGrabberVisible: true }} />
    </Stack>
  </ThemeProvider>;
}
export default function Layout() {
  return <SettingsProvider><ConnectionProvider><RecordingCheckProvider><Navigation /></RecordingCheckProvider></ConnectionProvider></SettingsProvider>;
}
