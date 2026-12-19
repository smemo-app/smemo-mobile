import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Button, Chip, ErrorNotice, Input } from '@/components/ui';
import { MAX_RECORDING_CHECK_MINUTES, MIN_RECORDING_CHECK_MINUTES, RECORDING_CHECK_RESPONSE_MS } from '@/lib/recording-check';
import { parseIntervalMinutes, useRecordingCheck } from '@/lib/recording-check-preferences';
import { useSettings } from '@/lib/settings';
import { radius, space, type, usePalette } from '@/theme';

export function RecordingCheckSettings({ embedded = false }: { embedded?: boolean }) {
  const c = usePalette();
  const { t } = useSettings();
  const { ready, intervalMinutes, stored, saving, readError, retry, setIntervalMinutes } = useRecordingCheck();
  const [draft, setDraft] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const value = draft ?? String(intervalMinutes);
  const minutes = parseIntervalMinutes(value);
  const changed = minutes !== intervalMinutes || readError;
  const frequency = intervalMinutes === 1 ? t('recordingCheck.everyMinute') : t('recordingCheck.everyNMinutes', { count: intervalMinutes });

  function edit(text: string) {
    setDraft(text);
    setFailed(false);
  }

  async function save() {
    if (minutes === undefined || !changed || saving) return;
    Keyboard.dismiss();
    setFailed(false);
    try {
      await setIntervalMinutes(minutes);
      setDraft(null);
    } catch { setFailed(true); }
  }

  return <View style={[{ gap: space.xs }, !embedded && { padding: space.md, borderRadius: radius.lg, backgroundColor: c.inset }]}>
    {!embedded && <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <Icon name="clock" color={c.accent} />
      <Text accessibilityRole="header" style={[type.heading, { color: c.text, flex: 1 }]}>{t('recordingCheck.title')}</Text>
    </View>}
    {!ready ? <Text style={[type.subhead, { color: c.muted }]}>{t('recordingCheck.loading')}</Text> : <>
      <Text accessibilityLiveRegion="polite" testID="recording-check-current" style={[type.headline, { color: c.text }]}>
        {frequency}{stored ? ' · ' + t('recordingCheck.stateStored') : ' · ' + t('recordingCheck.stateDefault')}
      </Text>
      <Text style={[type.subhead, { color: c.muted }]}>{t('recordingCheck.explain', { seconds: RECORDING_CHECK_RESPONSE_MS / 1000 })}</Text>
      {readError && <ErrorNotice message={t('recordingCheck.loadFailed', { count: intervalMinutes })} onRetry={saving ? undefined : retry} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {[5, 15, 30].map(item => <Chip key={item} label={item + ' Min.'} testID={'recording-check-preset-' + item}
          selected={item === minutes} disabled={saving} onPress={() => { Keyboard.dismiss(); edit(String(item)); }} />)}
      </View>
      <Input label={t('recordingCheck.labelMinutes', { min: MIN_RECORDING_CHECK_MINUTES, max: MAX_RECORDING_CHECK_MINUTES })}
        keyboardType="number-pad" selectTextOnFocus value={value} onChangeText={edit} editable={!saving} testID="recording-check-minutes" />
      {minutes === undefined && <Text accessibilityRole="alert" style={[type.subhead, { color: c.danger }]}>
        {t('recordingCheck.invalid', { min: MIN_RECORDING_CHECK_MINUTES, max: MAX_RECORDING_CHECK_MINUTES })}
      </Text>}
      {embedded && changed && !failed && minutes !== undefined && !saving && <Text style={[type.caption, { color: c.muted }]}>
        {t('recordingCheck.unsaved')}
      </Text>}
      {failed && <ErrorNotice message={t('recordingCheck.saveFailed')} />}
      {changed && minutes !== undefined && <Button title={failed ? t('recordingCheck.saveAgain') : t('recordingCheck.save')} icon="check"
        variant={embedded ? 'secondary' : 'primary'} busy={saving} onPress={save} testID="recording-check-save" />}
    </>}
  </View>;
}
