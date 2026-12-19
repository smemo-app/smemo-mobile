import { Text } from 'react-native';
import { RecordingCheckSettings } from '@/components/recording-check-settings';
import { Screen } from '@/components/ui';
import { useSettings } from '@/lib/settings';
import { space, type, usePalette } from '@/theme';

export default function RecordingCheckScreen() {
  const c = usePalette();
  const { t } = useSettings();
  return <Screen contentContainerStyle={{ gap: space.md, paddingTop: space.xs }}>
    <Text style={[type.subhead, { color: c.muted }]}>{t('recordingCheck.intro')}</Text>
    <RecordingCheckSettings />
  </Screen>;
}
