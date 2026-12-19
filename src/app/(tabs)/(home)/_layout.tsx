import { Stack, router } from 'expo-router';
import { SmemoLogo } from '@/components/smemo-logo';
import { IconButton } from '@/components/ui';
import { useConnection } from '@/lib/connection';
import { LibraryProvider, useLibrary } from '@/lib/library';
import { useSettings } from '@/lib/settings';
import { usePalette } from '@/theme';

function LibraryStack() {
  const c = usePalette();
  const { t } = useSettings();
  const { configured } = useConnection();
  const { selection, setSelection } = useLibrary();
  return <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, contentStyle: { backgroundColor: c.bg } }}>
    <Stack.Screen name="index" options={{
      title: selection ? t('home.selectedCount', { count: selection.length }) : t('tabs.meetings'),
      headerLargeTitleEnabled: !selection,
      headerLeft: () => selection
        ? <IconButton label={t('home.exitSelection')} testID="close-selection" icon="close" onPress={() => setSelection(null)} />
        : <SmemoLogo variant="header" />,
      headerRight: () => configured && !selection
        ? <IconButton label={t('home.foldersPeriod')} testID="library-folders" icon="folder" onPress={() => router.push('/folders')} />
        : null,
    }} />
    <Stack.Screen name="folders" options={{
      title: selection?.length ? t('home.moveTitle') : t('home.foldersPeriod'),
      headerBackButtonDisplayMode: 'minimal',
    }} />
  </Stack>;
}

export default function HomeLayout() {
  const { connection } = useConnection();
  // Never reuse the previous account's selection, paths or private results.
  return <LibraryProvider key={JSON.stringify([connection.url, connection.username])}><LibraryStack /></LibraryProvider>;
}
