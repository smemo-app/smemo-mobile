import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from '@/components/icon';
import { ErrorNotice, Screen } from '@/components/ui';
import { themeModes, useSettings, type ThemeMode } from '@/lib/settings';
import { errorMessage } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';

export default function AppearanceScreen() {
  const c = usePalette();
  const { t, theme, setTheme } = useSettings();
  const [error, setError] = useState('');
  const hint: Record<ThemeMode, string> = {
    system: t('appearance.systemHint'), light: t('appearance.lightHint'), dark: t('appearance.darkHint'),
  };
  const label: Record<ThemeMode, string> = {
    system: t('appearance.system'), light: t('appearance.light'), dark: t('appearance.dark'),
  };
  async function choose(value: ThemeMode) {
    setError('');
    try { await setTheme(value); }
    catch (e) { setError(errorMessage(e) || t('appearance.saveError')); }
  }
  return <Screen contentContainerStyle={{ gap: space.sm, paddingTop: space.xs }}>
    <Text style={[type.subhead, { color: c.muted }]}>{t('appearance.intro')}</Text>
    {themeModes.map(mode => {
      const active = theme === mode;
      return <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ selected: active }} accessibilityLabel={label[mode]}
        testID={'appearance-' + mode} onPress={() => { void choose(mode); }}
        style={({ pressed }) => ({ minHeight: size.button, flexDirection: 'row', alignItems: 'center', gap: space.md,
          paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.lg, borderCurve: 'continuous',
          borderWidth: 1, borderColor: active ? c.accent : c.line, backgroundColor: active ? c.tint : pressed ? c.inset : c.surface })}>
        <View style={{ flex: 1, gap: space.xxs }}>
          <Text style={[type.headline, { color: c.text }]}>{label[mode]}</Text>
          <Text style={[type.subhead, { color: c.muted }]}>{hint[mode]}</Text>
        </View>
        <Icon name={active ? 'select' : 'circle'} color={active ? c.accent : c.muted} />
      </Pressable>;
    })}
    <ErrorNotice message={error} />
  </Screen>;
}
