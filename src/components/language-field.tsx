import { useState } from 'react';
import { Modal, Text, View } from 'react-native';
import { Host, Picker } from '@expo/ui';
import { Button } from '@/components/ui';
import { useSettings } from '@/lib/settings';
import { AUTO_MULTI, isLanguageCode, languageCodes, languageLabelKeys, parsePickerValue, pickerValue } from '@/lib/languages';
import type { LanguageMode } from '@/lib/types';
import { radius, space, type, usePalette } from '@/theme';

// Ein einzelner nativer Picker mit den drei Gruppen (automatisch einsprachig,
// automatisch mehrsprachig, feste Sprachen). Wählt man eine automatische
// Option, bietet ein Dialog an, doch direkt eine Sprache zu wählen – das geht
// schneller. Der Picker-Wert kodiert die Wahl (siehe lib/languages.ts).
export function LanguageField({ label, language, languageMode, onChange, enabled = true, accessibilityLabel, testID }: {
  label: string;
  language: string;
  languageMode: LanguageMode;
  onChange: (language: string, languageMode: LanguageMode) => void;
  enabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const c = usePalette();
  const { t } = useSettings();
  const [confirming, setConfirming] = useState(false);
  const [choice, setChoice] = useState<string>(isLanguageCode(language) ? language : 'de');
  const value = pickerValue(language, languageMode);

  function select(next: string) {
    const parsed = parsePickerValue(next);
    onChange(parsed.language, parsed.languageMode);
    // Nur bei „automatisch erkennen“ nachfragen – eine feste Sprache ist klar.
    if (!parsed.language) {
      setChoice(isLanguageCode(language) ? language : 'de');
      setConfirming(true);
    }
  }

  return <>
    <View style={{ gap: space.xxs }}>
      <Text style={[type.subhead, { color: c.muted }]}>{label}</Text>
      <Host matchContents seedColor={c.accent}>
        <Picker selectedValue={value} onValueChange={next => select(String(next))} enabled={enabled}
          accessibilityLabel={accessibilityLabel ?? label} testID={testID}>
          <Picker.Item key="auto-single" value="" label={t('record.langAutoSingle')} />
          <Picker.Item key="auto-multi" value={AUTO_MULTI} label={t('record.langAutoMulti')} />
          {languageCodes.map(code => <Picker.Item key={code} value={code} label={t(languageLabelKeys[code])} />)}
        </Picker>
      </Host>
    </View>
    <Modal visible={confirming} transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.lg, backgroundColor: '#00000088' }}>
        <View accessibilityViewIsModal style={{ maxWidth: 440, width: '100%', borderRadius: radius.xl, backgroundColor: c.surface, padding: space.lg, gap: space.md }}>
          <Text accessibilityRole="header" style={[type.title, { color: c.text }]}>{t('record.langConfirmTitle')}</Text>
          <Text style={[type.body, { color: c.text }]}>{t('record.langConfirmHint')}</Text>
          <Host matchContents seedColor={c.accent}>
            <Picker selectedValue={choice} onValueChange={next => setChoice(String(next))}
              accessibilityLabel={t('record.languageLabel')} testID={testID ? testID + '-confirm' : undefined}>
              {languageCodes.map(code => <Picker.Item key={code} value={code} label={t(languageLabelKeys[code])} />)}
            </Picker>
          </Host>
          <Button title={t('record.langConfirmUse')} icon="check" onPress={() => { onChange(choice, 'single'); setConfirming(false); }} />
          <Button title={t('record.langConfirmKeep')} variant="ghost" onPress={() => setConfirming(false)} />
        </View>
      </View>
    </Modal>
  </>;
}
