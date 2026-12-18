import { useEffect, useRef, useState } from 'react';
import { router, usePathname, useRootNavigationState, useSegments } from 'expo-router';
import { tutorialSeen } from '@/lib/tutorial';
import { Stack } from 'expo-router/stack';
import { ThemeProvider, DefaultTheme, DarkTheme } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ConnectionProvider, useConnection } from '@/lib/connection';
import { RecordingCheckProvider } from '@/lib/recording-check-preferences';
import { usePalette } from '@/theme';

function Navigation() {
  const { ready } = useConnection();
  const scheme = useColorScheme();
  const c = usePalette();
  const reduced = useReducedMotion();
  const [seen, setSeen] = useState<boolean | null>(null);
  const checked = useRef(false);
  const root = useRootNavigationState();
  const pathname = usePathname();
  const segments: readonly string[] = useSegments();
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
      <Stack.Screen name="tutorial" options={{ title: 'App-Tutorial', headerBackVisible: false, animation: 'none' }} />
      <Stack.Screen name="record" options={{ title: 'Aufnahme', presentation: 'modal' }} />
      <Stack.Screen name="session/[id]" options={{ title: 'Gespräch' }} />
      <Stack.Screen name="chat/[id]" options={{ title: 'Chat' }} />
      <Stack.Screen name="analysis/[id]" options={{ title: 'Neue Auswertung', presentation: 'formSheet', sheetAllowedDetents: [1], sheetGrabberVisible: true }} />
    </Stack>
  </ThemeProvider>;
}
export default function Layout() {
  return <ConnectionProvider><RecordingCheckProvider><Navigation /></RecordingCheckProvider></ConnectionProvider>;
}
