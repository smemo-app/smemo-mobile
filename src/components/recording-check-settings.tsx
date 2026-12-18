import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import { Icon } from '@/components/icon';
import { Button, Chip, ErrorNotice, Input } from '@/components/ui';
import { MAX_RECORDING_CHECK_MINUTES, MIN_RECORDING_CHECK_MINUTES, RECORDING_CHECK_RESPONSE_MS } from '@/lib/recording-check';
import { parseIntervalMinutes, useRecordingCheck } from '@/lib/recording-check-preferences';
import { radius, space, type, usePalette } from '@/theme';

export function RecordingCheckSettings({ embedded = false }: { embedded?: boolean }) {
  const c = usePalette();
  const { ready, intervalMinutes, stored, saving, readError, retry, setIntervalMinutes } = useRecordingCheck();
  const [draft, setDraft] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const value = draft ?? String(intervalMinutes);
  const minutes = parseIntervalMinutes(value);
  const changed = minutes !== intervalMinutes || readError;
  const frequency = intervalMinutes === 1 ? 'Jede Minute' : 'Alle ' + intervalMinutes + ' Minuten';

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
      <Text accessibilityRole="header" style={[type.heading, { color: c.text, flex: 1 }]}>Aufnahme-Check</Text>
    </View>}
    {!ready ? <Text style={[type.subhead, { color: c.muted }]}>Intervall wird geladen …</Text> : <>
      <Text accessibilityLiveRegion="polite" testID="recording-check-current" style={[type.headline, { color: c.text }]}>
        {frequency}{stored ? ' · Gespeichert' : ' · Standard'}
      </Text>
      <Text style={[type.subhead, { color: c.muted }]}>Bestätige „Noch dabei?“ innerhalb von {RECORDING_CHECK_RESPONSE_MS / 1000} Sekunden. Sonst stoppt die Aufnahme und bleibt als Entwurf auf deinem Gerät. In Pausen ruht der Check. Beim Fortsetzen beginnt das Intervall neu.</Text>
      {readError && <ErrorNotice message={'Dein Intervall konnte nicht geladen werden. Es gelten ' + intervalMinutes + ' Minuten.'} onRetry={saving ? undefined : retry} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {[5, 15, 30].map(item => <Chip key={item} label={item + ' Min.'} testID={'recording-check-preset-' + item}
          selected={item === minutes} disabled={saving} onPress={() => { Keyboard.dismiss(); edit(String(item)); }} />)}
      </View>
      <Input label={'Intervall in Minuten (' + MIN_RECORDING_CHECK_MINUTES + '–' + MAX_RECORDING_CHECK_MINUTES + ')'}
        keyboardType="number-pad" selectTextOnFocus value={value} onChangeText={edit} editable={!saving} testID="recording-check-minutes" />
      {minutes === undefined && <Text accessibilityRole="alert" style={[type.subhead, { color: c.danger }]}>
        Gib eine ganze Zahl von {MIN_RECORDING_CHECK_MINUTES} bis {MAX_RECORDING_CHECK_MINUTES} ein.
      </Text>}
      {embedded && changed && !failed && minutes !== undefined && !saving && <Text style={[type.caption, { color: c.muted }]}>
        Ohne Speichern bleibt das bisherige Intervall aktiv.
      </Text>}
      {failed && <ErrorNotice message="Speichern fehlgeschlagen. Das bisherige Intervall bleibt aktiv." />}
      {changed && minutes !== undefined && <Button title={failed ? 'Erneut speichern' : 'Intervall speichern'} icon="check"
        variant={embedded ? 'secondary' : 'primary'} busy={saving} onPress={save} testID="recording-check-save" />}
    </>}
  </View>;
}
