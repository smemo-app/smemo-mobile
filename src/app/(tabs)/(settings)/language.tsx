import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Icon } from '@/components/icon';
import { ErrorNotice, Screen } from '@/components/ui';
import { languages, type Language } from '@/lib/i18n';
import { useSettings } from '@/lib/settings';
import { errorMessage } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';

export default function LanguageScreen() {
  const c = usePalette();
  const { t, language, setLanguage } = useSettings();
  const [error, setError] = useState('');
  async function choose(value: Language) {
    setError('');
    try { await setLanguage(value); }
    catch (e) { setError(errorMessage(e) || t('language.saveError')); }
  }
  return <Screen contentContainerStyle={{ gap: space.sm, paddingTop: space.xs }}>
    <Text style={[type.subhead, { color: c.muted }]}>{t('language.intro')}</Text>
    {languages.map(item => {
      const active = language === item.value;
      return <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ selected: active }} accessibilityLabel={item.label}
        testID={'language-' + item.value} onPress={() => { void choose(item.value); }}
        style={({ pressed }) => ({ minHeight: size.button, flexDirection: 'row', alignItems: 'center', gap: space.md,
          paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.lg, borderCurve: 'continuous',
          borderWidth: 1, borderColor: active ? c.accent : c.line, backgroundColor: active ? c.tint : pressed ? c.inset : c.surface })}>
        <Text style={[type.headline, { color: c.text, flex: 1 }]}>{item.label}</Text>
        <Icon name={active ? 'select' : 'circle'} color={active ? c.accent : c.muted} />
      </Pressable>;
    })}
    <Text style={[type.caption, { color: c.muted }]}>{t('language.note')}</Text>
    <ErrorNotice message={error} />
  </Screen>;
}
