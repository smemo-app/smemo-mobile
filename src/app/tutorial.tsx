import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { RecordingCheckSettings } from '@/components/recording-check-settings';
import { SmemoLogo } from '@/components/smemo-logo';
import { useRecordingCheck } from '@/lib/recording-check-preferences';
import { Icon } from '@/components/icon';
import { Button, ErrorNotice, Screen } from '@/components/ui';
import { useConnection } from '@/lib/connection';
import { markTutorialSeen, skipTutorialThisLaunch } from '@/lib/tutorial';
import { motion, radius, size, space, type, usePalette } from '@/theme';

const steps = [
  {
    icon: 'logo', title: 'Bei Smemo anmelden',
    body: 'Gib unter „Verbindung“ die HTTPS-Adresse deines Servers, deinen Benutzernamen und dein Passwort ein. Falls du die Zwei-Faktor-Anmeldung nutzt, ergänze den aktuellen 2FA-Code.',
    hintIcon: 'shield', hint: 'Tippe auf „Anmelden“. Du verwendest dasselbe Konto wie in der Web-App.',
  },
  {
    icon: 'mic', title: 'Aufnehmen oder importieren',
    body: 'Tippe unter „Gespräche“ auf „Neue Aufnahme“. Starte mit dem Mikrofon oder importiere eine Datei. Mit „Pause“ und „Fortsetzen“ kannst du die Aufnahme unterbrechen. Smemo protokolliert die Pausen.',
    hintIcon: 'info', hint: 'Lass Smemo beim Aufnehmen im Vordergrund. Nach dem Stoppen oder Import tippe auf „Hochladen & transkribieren“.',
  },
  { icon: 'clock', title: 'Aufnahme-Check' },
  {
    icon: 'person', title: 'Stimmen wiedererkennen',
    body: 'Wenn du weißt, wie viele Personen sprechen, wähle vor dem Hochladen die „Anzahl der Stimmen“. Im fertigen Gespräch kannst du unter „Stimmen zuordnen“ Vorschläge prüfen und Namen oder Rollen eintragen.',
    hintIcon: 'shield', hint: 'Aktiviere „Stimme für künftige Gespräche merken“ nur mit Zustimmung der Person. Ohne diese Wahl bleibt deine Änderung im Gespräch.',
  },
  {
    icon: 'sparkle', title: 'Das Wichtigste nachlesen',
    body: 'Öffne ein fertiges Gespräch. Im „Transkript“ kannst du nach Begriffen suchen. Für eine Zusammenfassung tippe auf „Neue Auswertung“.',
    hintIcon: 'text', hint: 'Lass dir zum Beispiel die wichtigsten Entscheidungen zusammenfassen.',
  },
  {
    icon: 'chat', title: 'Im Chat nachfragen',
    body: 'Tippe im Gespräch auf „Im Chat fragen“. In einem leeren Chat kannst du mit „Aufnahmen wählen“ auch mehrere Gespräche einbeziehen.',
    hintIcon: 'clock', hint: 'Frage etwa „Wer übernimmt welche Aufgabe?“ Tippe auf eine angezeigte Quelle, um die Stelle im Transkript zu lesen.',
  },
  {
    icon: 'folder', title: 'Gespräche ordnen',
    body: 'Tippe auf „Auswählen“ und markiere die Gespräche, die du verschieben möchtest. Wähle dann einen Ordner aus oder erstelle einen neuen.',
    hintIcon: 'tag', hint: 'Das Ordnersymbol oben öffnet die Zeit- und Ordnerfilter. Die Suche findet Titel, Tags und Ordner. Der Stern daneben zeigt deine Favoriten.',
  },
] as const;

export default function TutorialScreen() {
  const navigation = useNavigation();
  const { saving: savingInterval } = useRecordingCheck();
  const { configured } = useConnection();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const c = usePalette();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const step = steps[index];
  const blocked = busy || savingInterval;
  const last = index === steps.length - 1;
  const replay = from === 'settings';
  const finishTitle = replay ? 'Zurück zur Verbindung' : configured ? 'Zu den Gesprächen' : 'Zur Anmeldung';
  const violet = step.icon === 'sparkle' || step.icon === 'chat';
  const accent = violet ? c.violet : c.accent;

  async function finishFor(scope: 'persistent' | 'launch') {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      if (scope === 'launch') skipTutorialThisLaunch();
      else await markTutorialSeen();
    } catch {
      setError('Speichern fehlgeschlagen. Wenn du nur für diesen Start überspringst, kann das Tutorial beim nächsten Start wieder erscheinen.');
      setBusy(false);
      saving.current = false;
      return;
    }
    // A deep link or a system back gesture may have changed focus during the write.
    if (!navigation.isFocused()) {
      setBusy(false);
      saving.current = false;
      return;
    }
    if (replay && router.canGoBack()) router.back();
    else router.replace(configured ? '/(tabs)/(home)' : '/settings');
  }

  const finish = () => finishFor('persistent');

  return <Screen key={index} contentContainerStyle={{ flexGrow: 1, gap: space.md, paddingTop: space.xs }}>
    <View style={{ gap: space.xs }}>
      <View style={{ minHeight: size.button, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[type.subhead, { color: c.muted }]}>Schritt {index + 1} von {steps.length}</Text>
        {!last && <Button title="Überspringen" variant="ghost" testID="tutorial-skip" onPress={finish} disabled={blocked} />}
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityLabel="Tutorial" accessibilityValue={{ min: 0, now: index + 1, max: steps.length }}
        style={{ flexDirection: 'row', gap: space.xs }}>
        {steps.map((item, i) => <View key={item.icon} style={{ flex: 1, height: space.xxs, borderRadius: radius.pill, backgroundColor: i <= index ? c.accent : c.line }} />)}
      </View>
    </View>
    <Animated.View entering={reduced ? undefined : FadeIn.duration(motion.feedback)} style={{ flexGrow: 1, gap: space.lg, justifyContent: 'center' }}>
      {step.icon === 'logo' ? <SmemoLogo variant="tutorial" /> : step.icon !== 'clock' && <View style={{ width: size.record, height: size.record, borderRadius: radius.hero, alignItems: 'center', justifyContent: 'center',
        backgroundColor: step.icon === 'mic' ? c.hero : violet ? c.violetTint : c.tint }}>
        <Icon name={step.icon} color={step.icon === 'mic' ? c.heroAccent : accent} size={space.huge} />
      </View>}
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[type.title, { color: c.text }]}>{step.title}</Text>
      {step.icon === 'clock' ? <RecordingCheckSettings embedded /> : <>
        <Text style={[type.body, { color: c.text }]}>{step.body}</Text>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <Icon name={step.hintIcon} color={accent} />
          <Text style={[type.subhead, { flex: 1, color: c.muted }]}>{step.hint}</Text>
        </View>
      </>}
    </Animated.View>
    {!!error && <View style={{ gap: space.xs }}>
      <ErrorNotice message={error} onRetry={blocked ? undefined : finish} />
      <Button title="Für diesen Start überspringen" variant="secondary" testID="tutorial-skip-once"
        disabled={blocked} onPress={() => finishFor('launch')} />
    </View>}
    <View style={{ gap: space.xxs }}>
      <Button title={last ? finishTitle : 'Weiter'} icon={last && replay ? 'check' : 'arrow'} testID={last ? 'tutorial-finish' : 'tutorial-next'}
        busy={busy} disabled={savingInterval} onPress={last ? finish : () => setIndex(index + 1)} />
      {index > 0 ? <Button title="Zurück" variant="ghost" testID="tutorial-back" disabled={blocked} onPress={() => setIndex(index - 1)} />
        : null}
    </View>
  </Screen>;
}
