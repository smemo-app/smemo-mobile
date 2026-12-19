import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Icon, type IconName } from '@/components/icon';
import { contentStyle, Screen } from '@/components/ui';
import { languageLabels, useSettings } from '@/lib/settings';
import { radius, size, space, type, usePalette } from '@/theme';

function Row({ icon, title, subtitle, onPress, testID }: {
  icon: IconName; title: string; subtitle: string; onPress: () => void; testID: string;
}) {
  const c = usePalette();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={subtitle} testID={testID} onPress={onPress}
    style={({ pressed }) => ({ minHeight: size.button, flexDirection: 'row', alignItems: 'center', gap: space.md,
      paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.lg, borderCurve: 'continuous',
      backgroundColor: pressed ? c.inset : c.surface })}>
    <View style={{ width: size.avatar, height: size.avatar, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={c.accent} />
    </View>
    <View style={{ flex: 1, gap: space.xxs }}>
      <Text style={[type.headline, { color: c.text }]}>{title}</Text>
      <Text style={[type.subhead, { color: c.muted }]}>{subtitle}</Text>
    </View>
    <Icon name="chevron" color={c.muted} size={size.smallIcon} />
  </Pressable>;
}

export default function SettingsIndex() {
  const c = usePalette();
  const { t, language, theme } = useSettings();
  const themeLabel = theme === 'system' ? t('appearance.system') : theme === 'dark' ? t('appearance.dark') : t('appearance.light');

  return <Screen contentContainerStyle={[contentStyle, { gap: space.sm, paddingTop: space.xs }]}>
    <Text style={[type.subhead, { color: c.muted }]}>{t('settings.intro')}</Text>
    <Row icon="server" testID="settings-server" title={t('settings.server')} subtitle={t('settings.serverHint')}
      onPress={() => router.push('/settings/server')} />
    <Row icon="settings" testID="settings-appearance" title={t('settings.appearance')}
      subtitle={t('appearance.current', { value: themeLabel })} onPress={() => router.push('/settings/appearance')} />
    <Row icon="text" testID="settings-language" title={t('settings.language')}
      subtitle={t('language.current', { value: languageLabels[language] })} onPress={() => router.push('/settings/language')} />
    <Row icon="play" testID="settings-tutorial" title={t('settings.tutorial')} subtitle={t('settings.tutorialHint')}
      onPress={() => router.push({ pathname: '/tutorial', params: { from: 'settings' } })} />
    <Row icon="clock" testID="settings-recording-check" title={t('settings.recordingCheck')} subtitle={t('settings.recordingCheckHint')}
      onPress={() => router.push('/settings/recording-check')} />
  </Screen>;
}
